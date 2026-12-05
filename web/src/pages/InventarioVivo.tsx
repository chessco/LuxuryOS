import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '../services/api';

const csvCell = (value: unknown): string => {
    const raw = value === null || value === undefined ? '' : String(value);
    const safe = /^[\t\r\n ]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replace(/"/g, '""')}"`;
};

interface CommerceProduct {
    id: string;
    sku: string;
    name: string;
    description?: string | null;
    category?: string | null;
    imageUrl?: string | null;
    unitCost?: number | string | null;
    unitPrice: number | string;
    resellerPrice?: number | string | null;
    wholesalePrice?: number | string | null;
    currency?: string;
    stockOnHand: number;
    availableQty?: number;
    availableToResellers: boolean;
    status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
    createdAt?: string;
}

interface CommerceSale {
    id: string;
    status: string;
    createdAt: string;
    items?: Array<{
        productId?: string;
        sku?: string;
        quantity?: number;
    }>;
}

type InventoryTab = 'catalog' | 'scanner' | 'csv';
type InlineField = 'unitPrice' | 'unitCost' | 'resellerPrice' | 'category';

const toNum = (value: unknown): number => {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
};

const formatMxn = (value: number): string =>
    new Intl.NumberFormat('es-MX', {
        style: 'currency',
        currency: 'MXN',
        maximumFractionDigits: 0,
    }).format(value);

const daysSince = (iso?: string): number => {
    if (!iso) return 0;
    const ms = Date.now() - new Date(iso).getTime();
    return Math.max(0, Math.floor(ms / 86_400_000));
};

const parseCsvLine = (line: string): string[] => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === '"') {
            if (inQuotes && line[i + 1] === '"') {
                current += '"';
                i += 1;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (ch === ',' && !inQuotes) {
            out.push(current.trim());
            current = '';
        } else {
            current += ch;
        }
    }
    out.push(current.trim());
    return out;
};

const InventarioVivo: React.FC = () => {
    const [products, setProducts] = useState<CommerceProduct[]>([]);
    const [sales, setSales] = useState<CommerceSale[]>([]);
    const [loading, setLoading] = useState(true);
    const [savingId, setSavingId] = useState<string | null>(null);
    const [tab, setTab] = useState<InventoryTab>('catalog');
    const [search, setSearch] = useState('');
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    // Inline editing
    const [editing, setEditing] = useState<{ id: string; field: InlineField; value: string } | null>(null);

    // Scanner state
    const [scanSku, setScanSku] = useState('');
    const [scanQty, setScanQty] = useState('1');
    const [scanCost, setScanCost] = useState('');
    const [scanNotes, setScanNotes] = useState('');
    const [scanLog, setScanLog] = useState<Array<{ sku: string; name: string; qty: number; stockAfter: number; at: string }>>([]);
    const scanInputRef = useRef<HTMLInputElement | null>(null);

    // CSV import state
    const [csvRows, setCsvRows] = useState<Array<Record<string, string>>>([]);
    const [importingCsv, setImportingCsv] = useState(false);

    // New product modal
    const [showNewModal, setShowNewModal] = useState(false);
    const [newSku, setNewSku] = useState('');
    const [newName, setNewName] = useState('');
    const [newCategory, setNewCategory] = useState('Joyería');
    const [newPrice, setNewPrice] = useState('');
    const [newCost, setNewCost] = useState('');
    const [newResellerPrice, setNewResellerPrice] = useState('');
    const [newStock, setNewStock] = useState('1');
    const [newAvailableResellers, setNewAvailableResellers] = useState(true);
    const [newDescription, setNewDescription] = useState('');

    const loadData = useCallback(async () => {
        setLoading(true);
        try {
            const [prodRes, salesRes] = await Promise.all([
                api.get('/commerce/products'),
                api.get('/commerce/sales'),
            ]);
            setProducts(Array.isArray(prodRes.data) ? prodRes.data : []);
            setSales(Array.isArray(salesRes.data) ? salesRes.data : []);
        } catch (err: any) {
            setFeedback({ type: 'err', text: err?.response?.data?.message || 'No se pudo cargar el inventario en vivo.' });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadData();
    }, [loadData]);

    useEffect(() => {
        if (tab === 'scanner') {
            setTimeout(() => scanInputRef.current?.focus(), 60);
        }
    }, [tab]);

    const monthlySalesByProduct = useMemo(() => {
        const cutoff = Date.now() - 30 * 86_400_000;
        const map = new Map<string, number>();
        for (const s of sales) {
            if (String(s.status || '').toUpperCase() === 'CANCELLED') continue;
            if (new Date(s.createdAt).getTime() < cutoff) continue;
            for (const item of s.items || []) {
                const key = item.productId || item.sku || '';
                if (!key) continue;
                map.set(key, (map.get(key) || 0) + Number(item.quantity || 0));
            }
        }
        return map;
    }, [sales]);

    const activeProducts = useMemo(
        () => products.filter((p) => p.status !== 'ARCHIVED'),
        [products]
    );

    const kpis = useMemo(() => {
        let costValue = 0;
        let saleValue = 0;
        let totalUnits = 0;
        for (const p of activeProducts) {
            const qty = Math.max(0, Number(p.stockOnHand || 0));
            totalUnits += qty;
            costValue += qty * toNum(p.unitCost);
            saleValue += qty * toNum(p.unitPrice);
        }
        const potentialProfit = saleValue - costValue;
        const avgMargin = saleValue > 0 ? (potentialProfit / saleValue) * 100 : 0;
        return {
            costValue,
            saleValue,
            potentialProfit,
            avgMargin,
            totalUnits,
            skuCount: activeProducts.length,
        };
    }, [activeProducts]);

    const filteredProducts = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return activeProducts;
        return activeProducts.filter(
            (p) =>
                p.name.toLowerCase().includes(q) ||
                p.sku.toLowerCase().includes(q) ||
                (p.category || '').toLowerCase().includes(q)
        );
    }, [activeProducts, search]);

    const saveInlineEdit = async () => {
        if (!editing) return;
        const { id, field, value } = editing;
        setEditing(null);
        const payload: Record<string, unknown> = {};
        if (field === 'category') {
            payload.category = value.trim() || null;
        } else {
            const parsed = value.trim() === '' ? null : Number(value);
            if (field === 'unitPrice' && (parsed === null || !Number.isFinite(parsed) || parsed < 0)) {
                setFeedback({ type: 'err', text: 'El precio debe ser un número válido mayor o igual a 0.' });
                return;
            }
            if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0)) {
                setFeedback({ type: 'err', text: 'El monto debe ser válido y mayor o igual a 0.' });
                return;
            }
            payload[field] = parsed;
        }

        setSavingId(id);
        setFeedback(null);
        try {
            const res = await api.patch(`/commerce/products/${id}`, payload);
            setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, ...res.data } : p)));
            setFeedback({ type: 'ok', text: 'Producto actualizado en vivo.' });
        } catch (err: any) {
            setFeedback({ type: 'err', text: err?.response?.data?.message || 'Error al actualizar producto.' });
        } finally {
            setSavingId(null);
        }
    };

    const adjustStock = async (product: CommerceProduct, delta: number, customComments?: string, customCost?: number | null) => {
        if (delta === 0) return;
        if (delta < 0 && product.stockOnHand + delta < 0) {
            setFeedback({ type: 'err', text: `No hay existencias suficientes para descontar ${Math.abs(delta)} de ${product.sku}.` });
            return;
        }
        setSavingId(product.id);
        setFeedback(null);
        try {
            const res = await api.post(`/commerce/products/${product.id}/movements`, {
                type: delta > 0 ? 'ENTRY' : 'EXIT',
                quantityDelta: delta,
                ...(customCost !== undefined ? { unitCost: customCost } : {}),
                comments: customComments || 'Ajuste rápido desde Inventario en Vivo',
            });
            const updatedStock = res.data?.product?.stockOnHand ?? product.stockOnHand + delta;
            setProducts((prev) =>
                prev.map((p) =>
                    p.id === product.id
                        ? {
                              ...p,
                              stockOnHand: updatedStock,
                              availableQty: res.data?.product?.availableQty ?? updatedStock,
                              ...(customCost !== undefined && customCost !== null ? { unitCost: customCost } : {}),
                          }
                        : p
                )
            );
            setFeedback({ type: 'ok', text: `${product.name}: existencias actualizadas a ${updatedStock}.` });
            return updatedStock;
        } catch (err: any) {
            setFeedback({ type: 'err', text: err?.response?.data?.message || 'No se pudo ajustar el inventario.' });
            return null;
        } finally {
            setSavingId(null);
        }
    };

    const toggleReseller = async (product: CommerceProduct) => {
        setSavingId(product.id);
        setFeedback(null);
        try {
            const res = await api.patch(`/commerce/products/${product.id}`, {
                availableToResellers: !product.availableToResellers,
            });
            setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, ...res.data } : p)));
        } catch (err: any) {
            setFeedback({ type: 'err', text: err?.response?.data?.message || 'Error al cambiar disponibilidad para revendedores.' });
        } finally {
            setSavingId(null);
        }
    };

    const toggleStatus = async (product: CommerceProduct) => {
        const nextStatus = product.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
        setSavingId(product.id);
        setFeedback(null);
        try {
            const res = await api.patch(`/commerce/products/${product.id}`, { status: nextStatus });
            setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, ...res.data } : p)));
        } catch (err: any) {
            setFeedback({ type: 'err', text: err?.response?.data?.message || 'Error al cambiar estado del producto.' });
        } finally {
            setSavingId(null);
        }
    };

    const duplicateProduct = async (product: CommerceProduct) => {
        const suffix = Math.floor(100 + Math.random() * 900);
        setSavingId(product.id);
        setFeedback(null);
        try {
            const res = await api.post('/commerce/products', {
                sku: `${product.sku}-${suffix}`,
                name: `${product.name} (Copia)`,
                category: product.category || 'Joyería',
                description: product.description || undefined,
                unitPrice: toNum(product.unitPrice),
                unitCost: product.unitCost !== null && product.unitCost !== undefined ? toNum(product.unitCost) : undefined,
                resellerPrice: product.resellerPrice !== null && product.resellerPrice !== undefined ? toNum(product.resellerPrice) : undefined,
                stockOnHand: 0,
                availableToResellers: product.availableToResellers,
                status: 'ACTIVE',
            });
            setProducts((prev) => [res.data, ...prev]);
            setFeedback({ type: 'ok', text: `Producto duplicado como ${res.data.sku}.` });
        } catch (err: any) {
            setFeedback({ type: 'err', text: err?.response?.data?.message || 'No se pudo duplicar el producto.' });
        } finally {
            setSavingId(null);
        }
    };

    const deleteProduct = async (product: CommerceProduct) => {
        setSavingId(product.id);
        setFeedback(null);
        try {
            await api.delete(`/commerce/products/${product.id}`);
            setProducts((prev) => prev.filter((p) => p.id !== product.id));
            setFeedback({ type: 'ok', text: `Producto ${product.sku} eliminado / archivado.` });
        } catch (err: any) {
            setFeedback({ type: 'err', text: err?.response?.data?.message || 'No se pudo eliminar el producto.' });
        } finally {
            setSavingId(null);
        }
    };

    const handleCreateProduct = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newSku.trim() || !newName.trim() || !newPrice.trim()) {
            setFeedback({ type: 'err', text: 'SKU, nombre y precio son obligatorios.' });
            return;
        }
        setSavingId('new');
        setFeedback(null);
        try {
            const res = await api.post('/commerce/products', {
                sku: newSku.trim().toUpperCase(),
                name: newName.trim(),
                category: newCategory.trim() || 'Joyería',
                description: newDescription.trim() || undefined,
                unitPrice: Number(newPrice),
                ...(newCost.trim() !== '' ? { unitCost: Number(newCost) } : {}),
                ...(newResellerPrice.trim() !== '' ? { resellerPrice: Number(newResellerPrice) } : {}),
                stockOnHand: Math.max(0, parseInt(newStock || '0', 10) || 0),
                availableToResellers: newAvailableResellers,
                status: 'ACTIVE',
            });
            setProducts((prev) => [res.data, ...prev]);
            setShowNewModal(false);
            setNewSku('');
            setNewName('');
            setNewPrice('');
            setNewCost('');
            setNewResellerPrice('');
            setNewStock('1');
            setNewDescription('');
            setFeedback({ type: 'ok', text: `Producto "${res.data.name}" agregado al inventario.` });
        } catch (err: any) {
            setFeedback({ type: 'err', text: err?.response?.data?.message || 'No se pudo crear el producto.' });
        } finally {
            setSavingId(null);
        }
    };

    const handleScannerSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const code = scanSku.trim().toLowerCase();
        const qty = Math.max(1, parseInt(scanQty || '1', 10) || 1);
        if (!code) return;
        const found = activeProducts.find((p) => p.sku.toLowerCase() === code);
        if (!found) {
            setFeedback({ type: 'err', text: `No se encontró ningún SKU igual a "${scanSku.trim()}".` });
            return;
        }
        const costVal = scanCost.trim() !== '' ? Number(scanCost) : undefined;
        const stockAfter = await adjustStock(
            found,
            qty,
            scanNotes.trim() || 'Entrada por escáner SKU',
            costVal
        );
        if (stockAfter !== null && stockAfter !== undefined) {
            setScanLog((prev) => [
                {
                    sku: found.sku,
                    name: found.name,
                    qty,
                    stockAfter,
                    at: new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
                },
                ...prev.slice(0, 14),
            ]);
            setScanSku('');
            setScanQty('1');
            setScanCost('');
            setScanNotes('');
            scanInputRef.current?.focus();
        }
    };

    const exportCsv = (templateOnly = false) => {
        const headers = ['sku', 'name', 'category', 'unitPrice', 'unitCost', 'resellerPrice', 'stockOnHand', 'availableToResellers', 'status'];
        const rows = templateOnly
            ? [['CARED-ANI-01', 'Anillo Oro 14K Solitario', 'Anillos', '8500', '4200', '7200', '5', 'true', 'ACTIVE']]
            : activeProducts.map((p) => [
                  p.sku,
                  p.name,
                  p.category || 'Joyería',
                  toNum(p.unitPrice),
                  p.unitCost ?? '',
                  p.resellerPrice ?? '',
                  p.stockOnHand,
                  p.availableToResellers ? 'true' : 'false',
                  p.status,
              ]);
        const csv = [headers.join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n');
        const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = templateOnly ? 'plantilla-inventario-cared.csv' : `inventario-cared-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const handleCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const text = await file.text();
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
        if (lines.length < 2) {
            setFeedback({ type: 'err', text: 'El archivo CSV no contiene filas de datos.' });
            return;
        }
        const headers = parseCsvLine(lines[0]).map((h) => h.replace(/^\uFEFF/, '').trim());
        const parsed: Array<Record<string, string>> = [];
        for (let i = 1; i < lines.length; i += 1) {
            const cols = parseCsvLine(lines[i]);
            const row: Record<string, string> = {};
            headers.forEach((h, idx) => {
                row[h] = cols[idx] ?? '';
            });
            if (row.sku) parsed.push(row);
        }
        setCsvRows(parsed);
        setFeedback({ type: 'ok', text: `${parsed.length} fila(s) listas para importar.` });
    };

    const applyCsvImport = async () => {
        if (csvRows.length === 0) return;
        setImportingCsv(true);
        setFeedback(null);
        let created = 0;
        let updated = 0;
        let errors = 0;
        for (const row of csvRows) {
            const sku = (row.sku || '').trim();
            if (!sku) continue;
            const existing = products.find((p) => p.sku.toLowerCase() === sku.toLowerCase());
            const payload: Record<string, unknown> = {
                name: row.name || existing?.name || sku,
                category: row.category || existing?.category || 'Joyería',
                unitPrice: row.unitPrice !== '' ? Number(row.unitPrice) : toNum(existing?.unitPrice),
                ...(row.unitCost !== '' ? { unitCost: Number(row.unitCost) } : {}),
                ...(row.resellerPrice !== '' ? { resellerPrice: Number(row.resellerPrice) } : {}),
                availableToResellers: row.availableToResellers ? row.availableToResellers.toLowerCase() === 'true' : true,
                status: row.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
            };
            try {
                if (existing) {
                    await api.patch(`/commerce/products/${existing.id}`, payload);
                    updated += 1;
                } else {
                    await api.post('/commerce/products', {
                        sku,
                        ...payload,
                        stockOnHand: row.stockOnHand !== '' ? Math.max(0, parseInt(row.stockOnHand, 10) || 0) : 0,
                    });
                    created += 1;
                }
            } catch {
                errors += 1;
            }
        }
        await loadData();
        setCsvRows([]);
        setImportingCsv(false);
        setFeedback({
            type: errors > 0 ? 'err' : 'ok',
            text: `Importación finalizada: ${created} creado(s), ${updated} actualizado(s)${errors > 0 ? `, ${errors} error(es)` : ''}.`,
        });
    };

    return (
        <div className="max-w-7xl mx-auto p-4 md:p-6 space-y-6">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-serif font-semibold text-neutral-900 dark:text-white tracking-tight">
                        Inventario y Costos
                    </h1>
                    <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
                        Gestiona precios, costos unitarios, entradas por escáner SKU y carga o descarga en CSV para Excel — Cared Joyería.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => exportCsv(false)}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 text-sm font-medium hover:bg-neutral-50 dark:hover:bg-neutral-800 transition"
                    >
                        <span className="material-symbols-outlined text-[18px]">download</span>
                        Descargar Excel / CSV
                    </button>
                    <button
                        type="button"
                        onClick={() => setShowNewModal(true)}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-neutral-900 dark:bg-amber-500 text-white dark:text-neutral-950 text-sm font-semibold hover:opacity-90 transition"
                    >
                        <span className="material-symbols-outlined text-[18px]">add</span>
                        Nuevo producto
                    </button>
                </div>
            </div>

            {feedback && (
                <div
                    className={`rounded-xl px-4 py-3 text-sm border ${
                        feedback.type === 'ok'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
                            : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/40 dark:border-red-800 dark:text-red-200'
                    }`}
                >
                    {feedback.text}
                </div>
            )}

            {/* Mode tabs */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <button
                    type="button"
                    onClick={() => setTab('catalog')}
                    className={`text-left rounded-xl p-4 border transition ${
                        tab === 'catalog'
                            ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-amber-500 dark:text-neutral-950 dark:border-amber-500'
                            : 'bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 border-neutral-200 dark:border-neutral-800 hover:border-neutral-400'
                    }`}
                >
                    <div className="flex items-center gap-2 font-semibold text-sm">
                        <span className="material-symbols-outlined text-[18px]">inventory_2</span>
                        Catálogo y Costos
                    </div>
                    <div className={`text-xs mt-1 ${tab === 'catalog' ? 'opacity-80' : 'text-neutral-500'}`}>
                        Precios, costos, márgenes y existencias
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => setTab('scanner')}
                    className={`text-left rounded-xl p-4 border transition ${
                        tab === 'scanner'
                            ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-amber-500 dark:text-neutral-950 dark:border-amber-500'
                            : 'bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 border-neutral-200 dark:border-neutral-800 hover:border-neutral-400'
                    }`}
                >
                    <div className="flex items-center gap-2 font-semibold text-sm">
                        <span className="material-symbols-outlined text-[18px]">qr_code_scanner</span>
                        Recibir por SKU (Escáner)
                    </div>
                    <div className={`text-xs mt-1 ${tab === 'scanner' ? 'opacity-80' : 'text-neutral-500'}`}>
                        Escanear entradas y sumar unidades
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => setTab('csv')}
                    className={`text-left rounded-xl p-4 border transition ${
                        tab === 'csv'
                            ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-amber-500 dark:text-neutral-950 dark:border-amber-500'
                            : 'bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 border-neutral-200 dark:border-neutral-800 hover:border-neutral-400'
                    }`}
                >
                    <div className="flex items-center gap-2 font-semibold text-sm">
                        <span className="material-symbols-outlined text-[18px]">table_view</span>
                        Excel / CSV: Exportar / Importar
                    </div>
                    <div className={`text-xs mt-1 ${tab === 'csv' ? 'opacity-80' : 'text-neutral-500'}`}>
                        Descargar plantilla y carga masiva
                    </div>
                </button>
            </div>

            {/* KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4">
                    <div className="text-xs text-neutral-500">Valor del inventario al costo</div>
                    <div className="text-2xl font-bold text-neutral-900 dark:text-white mt-1">{formatMxn(kpis.costValue)}</div>
                    <div className="text-xs text-neutral-500 mt-1">{kpis.totalUnits} unidades en stock</div>
                </div>
                <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4">
                    <div className="text-xs text-neutral-500">Valor a precio de venta</div>
                    <div className="text-2xl font-bold text-neutral-900 dark:text-white mt-1">{formatMxn(kpis.saleValue)}</div>
                    <div className="text-xs text-neutral-500 mt-1">{kpis.skuCount} SKUs en catálogo</div>
                </div>
                <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4">
                    <div className="text-xs text-neutral-500">Ganancia potencial en stock</div>
                    <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{formatMxn(kpis.potentialProfit)}</div>
                    <div className="text-xs text-neutral-500 mt-1">Margen bruto proyectado al liquidar stock</div>
                </div>
                <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4">
                    <div className="text-xs text-neutral-500">Margen bruto promedio</div>
                    <div className="text-2xl font-bold text-neutral-900 dark:text-white mt-1">{kpis.avgMargin.toFixed(1)}%</div>
                    <div className="text-xs text-neutral-500 mt-1">Ponderado sobre existencias actuales</div>
                </div>
            </div>

            {/* Tab 1: Catalog */}
            {tab === 'catalog' && (
                <div className="space-y-4">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="relative flex-1 max-w-md">
                            <span className="material-symbols-outlined text-[18px] text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2">
                                search
                            </span>
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Buscar por nombre, SKU o categoría..."
                                className="w-full pl-9 pr-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm text-neutral-900 dark:text-white"
                            />
                        </div>
                        <p className="text-xs text-neutral-500">
                            Haz clic en cualquier categoría, precio, costo o precio revendedor para editarlo al instante.
                        </p>
                    </div>

                    <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead className="bg-neutral-50 dark:bg-neutral-800/60 text-neutral-500 text-xs uppercase tracking-wider">
                                <tr>
                                    <th className="text-left px-4 py-3">Producto</th>
                                    <th className="text-left px-3 py-3">Categoría</th>
                                    <th className="text-right px-3 py-3">Precio</th>
                                    <th className="text-right px-3 py-3">Costo</th>
                                    <th className="text-right px-3 py-3">Revendedor</th>
                                    <th className="text-right px-3 py-3">Margen</th>
                                    <th className="text-center px-3 py-3">Existencias</th>
                                    <th className="text-center px-3 py-3">Canal Rev.</th>
                                    <th className="text-center px-3 py-3">Estado</th>
                                    <th className="text-right px-4 py-3">Acciones</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                                {loading ? (
                                    <tr>
                                        <td colSpan={10} className="px-4 py-8 text-center text-neutral-500">
                                            Cargando inventario en vivo...
                                        </td>
                                    </tr>
                                ) : filteredProducts.length === 0 ? (
                                    <tr>
                                        <td colSpan={10} className="px-4 py-8 text-center text-neutral-500">
                                            No hay productos que coincidan con la búsqueda.
                                        </td>
                                    </tr>
                                ) : (
                                    filteredProducts.map((p) => {
                                        const price = toNum(p.unitPrice);
                                        const cost = toNum(p.unitCost);
                                        const profit = price - cost;
                                        const marginPct = price > 0 ? (profit / price) * 100 : 0;
                                        const monthly = monthlySalesByProduct.get(p.id) || monthlySalesByProduct.get(p.sku) || 0;
                                        const isBusy = savingId === p.id;

                                        return (
                                            <tr key={p.id} className="hover:bg-neutral-50/70 dark:hover:bg-neutral-800/40">
                                                <td className="px-4 py-3">
                                                    <div className="font-medium text-neutral-900 dark:text-white">{p.name}</div>
                                                    <div className="text-xs text-neutral-500">
                                                        {p.sku} · {daysSince(p.createdAt)}d · {monthly} vtas/mes
                                                    </div>
                                                </td>
                                                <td className="px-3 py-3">
                                                    {editing?.id === p.id && editing.field === 'category' ? (
                                                        <input
                                                            autoFocus
                                                            value={editing.value}
                                                            onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                                                            onBlur={saveInlineEdit}
                                                            onKeyDown={(e) => e.key === 'Enter' && saveInlineEdit()}
                                                            className="w-28 px-2 py-1 rounded border border-amber-500 bg-white dark:bg-neutral-950 text-xs"
                                                        />
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => setEditing({ id: p.id, field: 'category', value: p.category || '' })}
                                                            className="text-neutral-700 dark:text-neutral-300 underline decoration-dotted underline-offset-4 hover:text-amber-600"
                                                        >
                                                            {p.category || 'Joyería'}
                                                        </button>
                                                    )}
                                                </td>
                                                <td className="px-3 py-3 text-right">
                                                    {editing?.id === p.id && editing.field === 'unitPrice' ? (
                                                        <input
                                                            autoFocus
                                                            type="number"
                                                            min="0"
                                                            step="0.01"
                                                            value={editing.value}
                                                            onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                                                            onBlur={saveInlineEdit}
                                                            onKeyDown={(e) => e.key === 'Enter' && saveInlineEdit()}
                                                            className="w-24 px-2 py-1 rounded border border-amber-500 bg-white dark:bg-neutral-950 text-right text-xs"
                                                        />
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => setEditing({ id: p.id, field: 'unitPrice', value: String(price) })}
                                                            className="font-medium text-neutral-900 dark:text-white underline decoration-dotted underline-offset-4 hover:text-amber-600"
                                                        >
                                                            {formatMxn(price)}
                                                        </button>
                                                    )}
                                                </td>
                                                <td className="px-3 py-3 text-right">
                                                    {editing?.id === p.id && editing.field === 'unitCost' ? (
                                                        <input
                                                            autoFocus
                                                            type="number"
                                                            min="0"
                                                            step="0.01"
                                                            value={editing.value}
                                                            onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                                                            onBlur={saveInlineEdit}
                                                            onKeyDown={(e) => e.key === 'Enter' && saveInlineEdit()}
                                                            className="w-24 px-2 py-1 rounded border border-amber-500 bg-white dark:bg-neutral-950 text-right text-xs"
                                                        />
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => setEditing({ id: p.id, field: 'unitCost', value: p.unitCost !== null && p.unitCost !== undefined ? String(toNum(p.unitCost)) : '' })}
                                                            className="text-neutral-700 dark:text-neutral-300 underline decoration-dotted underline-offset-4 hover:text-amber-600"
                                                        >
                                                            {p.unitCost !== null && p.unitCost !== undefined ? formatMxn(cost) : '—'}
                                                        </button>
                                                    )}
                                                </td>
                                                <td className="px-3 py-3 text-right">
                                                    {editing?.id === p.id && editing.field === 'resellerPrice' ? (
                                                        <input
                                                            autoFocus
                                                            type="number"
                                                            min="0"
                                                            step="0.01"
                                                            value={editing.value}
                                                            onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                                                            onBlur={saveInlineEdit}
                                                            onKeyDown={(e) => e.key === 'Enter' && saveInlineEdit()}
                                                            className="w-24 px-2 py-1 rounded border border-amber-500 bg-white dark:bg-neutral-950 text-right text-xs"
                                                        />
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => setEditing({ id: p.id, field: 'resellerPrice', value: p.resellerPrice !== null && p.resellerPrice !== undefined ? String(toNum(p.resellerPrice)) : '' })}
                                                            className="text-neutral-700 dark:text-neutral-300 underline decoration-dotted underline-offset-4 hover:text-amber-600"
                                                        >
                                                            {p.resellerPrice !== null && p.resellerPrice !== undefined ? formatMxn(toNum(p.resellerPrice)) : '—'}
                                                        </button>
                                                    )}
                                                </td>
                                                <td className="px-3 py-3 text-right">
                                                    <div className="font-semibold text-neutral-900 dark:text-white">{marginPct.toFixed(1)}%</div>
                                                    <div className="text-[11px] text-emerald-600 dark:text-emerald-400">+{formatMxn(profit)}</div>
                                                </td>
                                                <td className="px-3 py-3">
                                                    <div className="flex items-center justify-center gap-2">
                                                        <button
                                                            type="button"
                                                            disabled={isBusy || p.stockOnHand <= 0}
                                                            onClick={() => adjustStock(p, -1)}
                                                            className="w-7 h-7 rounded border border-neutral-300 dark:border-neutral-700 flex items-center justify-center hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40"
                                                        >
                                                            −
                                                        </button>
                                                        <span className="w-8 text-center font-semibold">{p.stockOnHand}</span>
                                                        <button
                                                            type="button"
                                                            disabled={isBusy}
                                                            onClick={() => adjustStock(p, 1)}
                                                            className="w-7 h-7 rounded border border-neutral-300 dark:border-neutral-700 flex items-center justify-center hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40"
                                                        >
                                                            +
                                                        </button>
                                                    </div>
                                                </td>
                                                <td className="px-3 py-3 text-center">
                                                    <button
                                                        type="button"
                                                        disabled={isBusy}
                                                        onClick={() => toggleReseller(p)}
                                                        className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
                                                            p.availableToResellers
                                                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-300'
                                                                : 'bg-neutral-100 border-neutral-200 text-neutral-600 dark:bg-neutral-800 dark:border-neutral-700 dark:text-neutral-400'
                                                        }`}
                                                    >
                                                        {p.availableToResellers ? 'Sí' : 'No'}
                                                    </button>
                                                </td>
                                                <td className="px-3 py-3 text-center">
                                                    <button
                                                        type="button"
                                                        disabled={isBusy}
                                                        onClick={() => toggleStatus(p)}
                                                        className={`text-xs font-medium underline decoration-dotted underline-offset-4 ${
                                                            p.status === 'ACTIVE' ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-400'
                                                        }`}
                                                    >
                                                        {p.status === 'ACTIVE' ? 'Activo' : 'Inactivo'}
                                                    </button>
                                                </td>
                                                <td className="px-4 py-3 text-right">
                                                    <div className="inline-flex items-center gap-1">
                                                        <button
                                                            type="button"
                                                            title="Duplicar producto"
                                                            disabled={isBusy}
                                                            onClick={() => duplicateProduct(p)}
                                                            className="p-1.5 rounded hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500"
                                                        >
                                                            <span className="material-symbols-outlined text-[18px]">content_copy</span>
                                                        </button>
                                                        <button
                                                            type="button"
                                                            title="Eliminar producto"
                                                            disabled={isBusy}
                                                            onClick={() => deleteProduct(p)}
                                                            className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/40 text-neutral-500 hover:text-red-600"
                                                        >
                                                            <span className="material-symbols-outlined text-[18px]">delete</span>
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Tab 2: Scanner */}
            {tab === 'scanner' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <form
                        onSubmit={handleScannerSubmit}
                        className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-4"
                    >
                        <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">
                            Recibir mercancía por escáner SKU
                        </h2>
                        <p className="text-xs text-neutral-500">
                            Escanea el código de barras o escribe el SKU exacto y presiona Enter para sumar unidades al inventario en vivo.
                        </p>
                        <div className="space-y-3">
                            <div>
                                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">SKU / Código de barras</label>
                                <input
                                    ref={scanInputRef}
                                    type="text"
                                    value={scanSku}
                                    onChange={(e) => setScanSku(e.target.value)}
                                    placeholder="Ej. CADE14"
                                    className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Unidades a sumar</label>
                                    <input
                                        type="number"
                                        min="1"
                                        value={scanQty}
                                        onChange={(e) => setScanQty(e.target.value)}
                                        className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Costo unitario (opcional)</label>
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={scanCost}
                                        onChange={(e) => setScanCost(e.target.value)}
                                        placeholder="Mantener actual"
                                        className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Nota de entrada (opcional)</label>
                                <input
                                    type="text"
                                    value={scanNotes}
                                    onChange={(e) => setScanNotes(e.target.value)}
                                    placeholder="Ej. Reposición de taller / proveedor"
                                    className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                                />
                            </div>
                        </div>
                        <button
                            type="submit"
                            className="w-full py-2.5 rounded-lg bg-neutral-900 dark:bg-amber-500 text-white dark:text-neutral-950 text-sm font-semibold hover:opacity-90"
                        >
                            Registrar entrada al inventario
                        </button>
                    </form>

                    <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-3">
                        <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">Entradas escaneadas en esta sesión</h3>
                        {scanLog.length === 0 ? (
                            <p className="text-xs text-neutral-500 py-6 text-center">
                                Aún no has registrado entradas en esta sesión.
                            </p>
                        ) : (
                            <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                                {scanLog.map((item, idx) => (
                                    <div key={`${item.sku}-${idx}`} className="py-2.5 flex items-center justify-between text-xs">
                                        <div>
                                            <div className="font-medium text-neutral-900 dark:text-white">{item.name}</div>
                                            <div className="text-neutral-500">{item.sku} · {item.at}</div>
                                        </div>
                                        <div className="text-right">
                                            <div className="font-semibold text-emerald-600">+{item.qty} uds.</div>
                                            <div className="text-neutral-500">Stock: {item.stockAfter}</div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Tab 3: CSV / Excel */}
            {tab === 'csv' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-4">
                        <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">Exportar catálogo para Excel</h2>
                        <p className="text-xs text-neutral-500">
                            Descarga el inventario completo en formato CSV UTF-8 compatible con Excel, o baja una plantilla vacía para capturar productos nuevos.
                        </p>
                        <div className="flex flex-wrap gap-3">
                            <button
                                type="button"
                                onClick={() => exportCsv(false)}
                                className="px-4 py-2 rounded-lg bg-neutral-900 dark:bg-amber-500 text-white dark:text-neutral-950 text-sm font-semibold"
                            >
                                Descargar catálogo actual
                            </button>
                            <button
                                type="button"
                                onClick={() => exportCsv(true)}
                                className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-sm font-medium"
                            >
                                Descargar plantilla vacía
                            </button>
                        </div>
                    </div>

                    <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-4">
                        <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">Importar cambios masivos (CSV)</h2>
                        <p className="text-xs text-neutral-500">
                            Sube un archivo CSV con columnas <code className="px-1 bg-neutral-100 dark:bg-neutral-800 rounded">sku,name,category,unitPrice,unitCost,resellerPrice,stockOnHand,availableToResellers,status</code>.
                        </p>
                        <input
                            type="file"
                            accept=".csv,text/csv"
                            onChange={handleCsvFile}
                            className="block w-full text-xs text-neutral-500 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-neutral-100 dark:file:bg-neutral-800 file:text-neutral-800 dark:file:text-neutral-200 file:font-medium"
                        />
                        {csvRows.length > 0 && (
                            <div className="space-y-3">
                                <div className="text-xs text-neutral-600 dark:text-neutral-300">
                                    {csvRows.length} producto(s) listos para aplicar.
                                </div>
                                <button
                                    type="button"
                                    disabled={importingCsv}
                                    onClick={applyCsvImport}
                                    className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
                                >
                                    {importingCsv ? 'Importando...' : 'Aplicar importación al inventario'}
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* New Product Modal */}
            {showNewModal && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                    <form
                        onSubmit={handleCreateProduct}
                        className="w-full max-w-lg rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4"
                    >
                        <div className="flex items-center justify-between">
                            <h3 className="text-lg font-semibold text-neutral-900 dark:text-white">Nuevo producto en catálogo Cared</h3>
                            <button type="button" onClick={() => setShowNewModal(false)} className="text-neutral-400 hover:text-neutral-700">
                                ✕
                            </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">SKU *</label>
                                <input
                                    required
                                    value={newSku}
                                    onChange={(e) => setNewSku(e.target.value)}
                                    placeholder="Ej. CADE14"
                                    className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Categoría</label>
                                <input
                                    value={newCategory}
                                    onChange={(e) => setNewCategory(e.target.value)}
                                    placeholder="Anillos, Cadenas, Pulseras..."
                                    className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                                />
                            </div>
                            <div className="sm:col-span-2">
                                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Nombre de la pieza *</label>
                                <input
                                    required
                                    value={newName}
                                    onChange={(e) => setNewName(e.target.value)}
                                    placeholder="Ej. Cadena Oro 14K Eslabón Cubano"
                                    className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Precio público MXN *</label>
                                <input
                                    required
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={newPrice}
                                    onChange={(e) => setNewPrice(e.target.value)}
                                    className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Costo unitario MXN</label>
                                <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={newCost}
                                    onChange={(e) => setNewCost(e.target.value)}
                                    className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Precio revendedor MXN</label>
                                <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={newResellerPrice}
                                    onChange={(e) => setNewResellerPrice(e.target.value)}
                                    className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Existencias iniciales</label>
                                <input
                                    type="number"
                                    min="0"
                                    value={newStock}
                                    onChange={(e) => setNewStock(e.target.value)}
                                    className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                                />
                            </div>
                            <div className="sm:col-span-2">
                                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Descripción</label>
                                <input
                                    value={newDescription}
                                    onChange={(e) => setNewDescription(e.target.value)}
                                    placeholder="Kilataje, peso aproximado o detalles"
                                    className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                                />
                            </div>
                            <label className="sm:col-span-2 flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300">
                                <input
                                    type="checkbox"
                                    checked={newAvailableResellers}
                                    onChange={(e) => setNewAvailableResellers(e.target.checked)}
                                />
                                Disponible en Portal de Revendedores
                            </label>
                        </div>

                        <div className="flex justify-end gap-2 pt-2">
                            <button
                                type="button"
                                onClick={() => setShowNewModal(false)}
                                className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-sm"
                            >
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                disabled={savingId === 'new'}
                                className="px-4 py-2 rounded-lg bg-neutral-900 dark:bg-amber-500 text-white dark:text-neutral-950 text-sm font-semibold"
                            >
                                {savingId === 'new' ? 'Guardando...' : 'Crear producto'}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
};

export default InventarioVivo;
