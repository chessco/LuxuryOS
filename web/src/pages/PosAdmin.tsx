import React, { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../services/api';
import { useTenantBranding } from '../context/TenantBrandingContext';

type AdminProduct = {
    id: string;
    sku: string;
    name: string;
    category?: string | null;
    unitCost?: number | null;
    unitPrice: number;
    stockOnHand: number;
    status: string;
};

type SaleItem = {
    productId: string;
    skuSnapshot: string;
    nameSnapshot: string;
    quantity: number;
    unitPrice: number;
    commissionAmount?: number | null;
    lineTotal: number;
};

type AdminSale = {
    id: string;
    handoffCode: string;
    status: string;
    totalAmount: number;
    paidAmount?: number;
    commissionTotal?: number | null;
    customerName?: string | null;
    customerPhone?: string | null;
    createdAt: string;
    items: SaleItem[];
};

const formatMxn = (value: number) =>
    new Intl.NumberFormat('es-MX', {
        style: 'currency',
        currency: 'MXN',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    }).format(Number.isFinite(value) ? value : 0);

const sanitizeCsvCell = (value: unknown) => {
    const raw = String(value ?? '');
    const neutralized = /^[\t\r ]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
    return `"${neutralized.replace(/"/g, '""')}"`;
};

const toDayKey = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export default function PosAdmin() {
    const { branding } = useTenantBranding();
    const isFabiolaBrand =
        branding.slug === 'fabiola' || (branding.name || '').toLowerCase().includes('fabiola');
    const [products, setProducts] = useState<AdminProduct[]>([]);
    const [sales, setSales] = useState<AdminSale[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [showPosOrdersGrid, setShowPosOrdersGrid] = useState(false);
    const [savingGridSetting, setSavingGridSetting] = useState(false);
    const [gridSettingNotice, setGridSettingNotice] = useState<string | null>(null);

    const loadData = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const [prodRes, salesRes, settingsRes] = await Promise.all([
                api.get<AdminProduct[]>('/commerce/products'),
                api.get<AdminSale[]>('/commerce/sales'),
                api.get<Record<string, string>>('/settings').catch(() => ({ data: {} as Record<string, string> })),
            ]);
            setProducts(Array.isArray(prodRes.data) ? prodRes.data : []);
            setSales(Array.isArray(salesRes.data) ? salesRes.data : []);
            setShowPosOrdersGrid(settingsRes.data?.pos_show_orders_grid === 'true');
        } catch (err: any) {
            setError(err?.response?.data?.message || 'No se pudieron cargar los reportes de Admin POS.');
        } finally {
            setLoading(false);
        }
    }, []);

    const handleTogglePosOrdersGrid = async () => {
        if (savingGridSetting) return;
        const next = !showPosOrdersGrid;
        setSavingGridSetting(true);
        setError(null);
        setGridSettingNotice(null);
        try {
            await api.post('/settings', { pos_show_orders_grid: next ? 'true' : 'false' });
            setShowPosOrdersGrid(next);
            setGridSettingNotice(
                next
                    ? 'Grid de órdenes en Caja POS (/pos) activado.'
                    : 'Grid de órdenes en Caja POS (/pos) desactivado.',
            );
        } catch (err: any) {
            setError(err?.response?.data?.message || 'No fue posible guardar la preferencia de Caja POS.');
        } finally {
            setSavingGridSetting(false);
        }
    };

    useEffect(() => {
        void loadData();
    }, [loadData]);

    const productById = useMemo(() => {
        const map = new Map<string, AdminProduct>();
        for (const p of products) map.set(p.id, p);
        return map;
    }, [products]);

    const metrics = useMemo(() => {
        const now = new Date();
        const currentMonth = now.getMonth();
        const currentYear = now.getFullYear();
        const todayKey = toDayKey(now);

        const paidSales = sales.filter((s) => String(s.status).toUpperCase() === 'PAID');
        const monthSales = paidSales.filter((s) => {
            const d = new Date(s.createdAt);
            return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
        });
        const todaySales = paidSales.filter((s) => toDayKey(new Date(s.createdAt)) === todayKey);

        const sumSaleCost = (sale: AdminSale) =>
            (sale.items || []).reduce((sum, item) => {
                const prod = productById.get(item.productId);
                const unitCost = Number(prod?.unitCost ?? 0);
                return sum + unitCost * Number(item.quantity || 0);
            }, 0);

        const historicalRevenue = paidSales.reduce((sum, s) => sum + Number(s.paidAmount ?? s.totalAmount ?? 0), 0);
        const monthRevenue = monthSales.reduce((sum, s) => sum + Number(s.paidAmount ?? s.totalAmount ?? 0), 0);
        const monthCost = monthSales.reduce((sum, s) => sum + sumSaleCost(s), 0);
        const monthCommissions = monthSales.reduce((sum, s) => sum + Number(s.commissionTotal ?? 0), 0);
        const monthGrossProfit = monthRevenue - monthCost;
        const monthNetProfit = monthGrossProfit - monthCommissions;
        const grossMarginPct = monthRevenue > 0 ? (monthGrossProfit / monthRevenue) * 100 : 0;

        const todayRevenue = todaySales.reduce((sum, s) => sum + Number(s.paidAmount ?? s.totalAmount ?? 0), 0);
        const todayCost = todaySales.reduce((sum, s) => sum + sumSaleCost(s), 0);
        const todayProfit = todayRevenue - todayCost;

        const monthUnits = monthSales.reduce(
            (sum, s) => sum + (s.items || []).reduce((acc, it) => acc + Number(it.quantity || 0), 0),
            0,
        );
        const uniqueClients = new Set(
            monthSales.map((s) => String(s.customerPhone || s.customerName || '').trim()).filter(Boolean),
        ).size;
        const avgTicket = monthSales.length > 0 ? monthRevenue / monthSales.length : 0;

        const inventoryCostValue = products.reduce(
            (sum, p) => sum + Number(p.unitCost ?? 0) * Math.max(0, Number(p.stockOnHand || 0)),
            0,
        );
        const inventoryRetailValue = products.reduce(
            (sum, p) => sum + Number(p.unitPrice ?? 0) * Math.max(0, Number(p.stockOnHand || 0)),
            0,
        );
        const potentialProfit = Math.max(0, inventoryRetailValue - inventoryCostValue);
        const lowStockCount = products.filter((p) => Number(p.stockOnHand || 0) <= 2).length;

        // Últimos 7 días
        const last7Days: Array<{ key: string; label: string; revenue: number; profit: number }> = [];
        for (let i = 6; i >= 0; i--) {
            const d = new Date(now);
            d.setDate(now.getDate() - i);
            const key = toDayKey(d);
            const daySales = paidSales.filter((s) => toDayKey(new Date(s.createdAt)) === key);
            const rev = daySales.reduce((sum, s) => sum + Number(s.paidAmount ?? s.totalAmount ?? 0), 0);
            const cost = daySales.reduce((sum, s) => sum + sumSaleCost(s), 0);
            last7Days.push({
                key,
                label: d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' }),
                revenue: rev,
                profit: rev - cost,
            });
        }
        const maxDailyRevenue = Math.max(1, ...last7Days.map((d) => d.revenue));

        // Rentabilidad por categoría
        const categoryMap = new Map<string, { category: string; units: number; revenue: number; cost: number }>();
        const productSalesMap = new Map<string, { sku: string; name: string; category: string; price: number; cost: number; units: number; stock: number }>();

        for (const sale of monthSales) {
            for (const item of sale.items || []) {
                const prod = productById.get(item.productId);
                const category = String(prod?.category || 'Joyería').trim() || 'Joyería';
                const qty = Number(item.quantity || 0);
                const rev = Number(item.lineTotal || Number(item.unitPrice || 0) * qty);
                const cost = Number(prod?.unitCost ?? 0) * qty;

                const catEntry = categoryMap.get(category) || { category, units: 0, revenue: 0, cost: 0 };
                catEntry.units += qty;
                catEntry.revenue += rev;
                catEntry.cost += cost;
                categoryMap.set(category, catEntry);

                const pEntry = productSalesMap.get(item.productId) || {
                    sku: prod?.sku || item.skuSnapshot,
                    name: prod?.name || item.nameSnapshot,
                    category,
                    price: Number(prod?.unitPrice ?? item.unitPrice ?? 0),
                    cost: Number(prod?.unitCost ?? 0),
                    units: 0,
                    stock: Number(prod?.stockOnHand ?? 0),
                };
                pEntry.units += qty;
                productSalesMap.set(item.productId, pEntry);
            }
        }

        const categories = Array.from(categoryMap.values()).sort((a, b) => b.revenue - a.revenue);
        const maxCategoryRev = Math.max(1, ...categories.map((c) => c.revenue));
        const topProducts = Array.from(productSalesMap.values())
            .sort((a, b) => b.units - a.units)
            .slice(0, 10);

        return {
            historicalRevenue,
            monthRevenue,
            monthSalesCount: monthSales.length,
            monthCost,
            monthCommissions,
            monthGrossProfit,
            monthNetProfit,
            grossMarginPct,
            todayRevenue,
            todayCost,
            todayProfit,
            todaySalesCount: todaySales.length,
            monthUnits,
            uniqueClients,
            avgTicket,
            inventoryCostValue,
            potentialProfit,
            lowStockCount,
            last7Days,
            maxDailyRevenue,
            categories,
            maxCategoryRev,
            topProducts,
        };
    }, [products, sales, productById]);

    const handleDownloadCsv = () => {
        const headers = ['Producto', 'SKU', 'Categoria', 'Precio', 'Costo', 'Ganancia_Unidad', 'Unidades_Mes', 'Stock'];
        const rows = metrics.topProducts.map((p) => [
            p.name,
            p.sku,
            p.category,
            p.price.toFixed(2),
            p.cost.toFixed(2),
            (p.price - p.cost).toFixed(2),
            p.units,
            p.stock,
        ]);
        const csv = [headers, ...rows].map((row) => row.map(sanitizeCsvCell).join(',')).join('\n');
        const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `cared-admin-pos-${toDayKey(new Date())}.csv`;
        link.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div className="max-w-[1600px] mx-auto w-full px-4 sm:px-6 py-6 space-y-6">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.25em] text-muted-foreground">
                        ADMIN POS · CARED JOYERÍA
                    </p>
                    <h1 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight">
                        Reportes de ventas y ganancias
                    </h1>
                    <p className="text-xs text-muted-foreground mt-1">
                        Ingresos, costo de mercancía (COGS), margen bruto y utilidad neta sincronizados en vivo.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => void loadData()}
                        disabled={loading}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card hover:bg-muted px-3.5 py-2 text-xs font-bold text-foreground cursor-pointer"
                    >
                        <span className={`material-symbols-outlined text-[16px] ${loading ? 'animate-spin' : ''}`}>refresh</span>
                        <span>Refrescar datos</span>
                    </button>
                    <button
                        type="button"
                        onClick={handleDownloadCsv}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card hover:bg-muted px-3.5 py-2 text-xs font-bold text-foreground cursor-pointer"
                    >
                        <span className="material-symbols-outlined text-[16px]">download</span>
                        <span>Descargar CSV</span>
                    </button>
                </div>
            </header>

            {error && (
                <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-bold text-red-600 dark:text-red-400">
                    {error}
                </div>
            )}

            {gridSettingNotice && (
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    {gridSettingNotice}
                </div>
            )}

            {/* Configuración de Caja POS (/pos) */}
            <section className="rounded-2xl border border-border bg-card p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                    <div className="flex items-center gap-2">
                        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">
                            Configuración de Caja POS
                        </p>
                        <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                                showPosOrdersGrid
                                    ? isFabiolaBrand
                                        ? 'bg-[#FEB505]/20 text-amber-800 dark:text-[#FEB505]'
                                        : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                    : 'bg-muted text-muted-foreground'
                            }`}
                        >
                            {showPosOrdersGrid ? 'Activo' : 'Desactivado'}
                        </span>
                    </div>
                    <h2 className="text-sm font-black text-foreground">
                        Grid de órdenes en Caja POS (/pos)
                    </h2>
                    <p className="text-xs text-muted-foreground">
                        Muestra u oculta la barra de filtros y la tabla inferior de órdenes de venta debajo del banner principal. Desactivado por defecto.
                    </p>
                </div>

                <button
                    type="button"
                    role="switch"
                    aria-checked={showPosOrdersGrid}
                    aria-label="Activar o desactivar grid de órdenes en Caja POS"
                    disabled={savingGridSetting}
                    onClick={() => void handleTogglePosOrdersGrid()}
                    className={`inline-flex items-center gap-3 px-4 py-2.5 rounded-xl border text-xs font-black uppercase tracking-widest transition-all cursor-pointer disabled:opacity-50 ${
                        showPosOrdersGrid
                            ? isFabiolaBrand
                                ? 'bg-[#FEB505] border-[#FEB505] text-neutral-950 shadow-sm'
                                : 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                            : 'bg-muted/50 border-border text-muted-foreground hover:text-foreground'
                    }`}
                >
                    <span
                        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                            showPosOrdersGrid
                                ? isFabiolaBrand
                                    ? 'bg-neutral-950/25'
                                    : 'bg-white/30'
                                : 'bg-border'
                        }`}
                    >
                        <span
                            className={`inline-block size-3.5 transform rounded-full bg-white shadow-sm transition-transform ${
                                showPosOrdersGrid ? 'translate-x-4' : 'translate-x-1'
                            }`}
                        />
                    </span>
                    <span>
                        {savingGridSetting
                            ? 'Guardando…'
                            : showPosOrdersGrid
                              ? 'Grid visible'
                              : 'Activar grid'}
                    </span>
                </button>
            </section>

            {/* 8 KPI Cards */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <article className="rounded-2xl border border-border bg-card p-4 space-y-1">
                    <span className="text-[11px] font-bold text-muted-foreground">Ingresos del mes</span>
                    <strong className="block text-2xl font-black text-foreground tabular-nums">{formatMxn(metrics.monthRevenue)}</strong>
                    <span className="block text-[11px] text-muted-foreground">
                        {metrics.monthSalesCount} pedidos · Total histórico {formatMxn(metrics.historicalRevenue)}
                    </span>
                </article>
                <article className="rounded-2xl border border-border bg-card p-4 space-y-1">
                    <span className="text-[11px] font-bold text-muted-foreground">Ganancia bruta</span>
                    <strong className="block text-2xl font-black text-foreground tabular-nums">{formatMxn(metrics.monthGrossProfit)}</strong>
                    <span className="block text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                        Margen bruto {metrics.grossMarginPct.toFixed(1)}%
                    </span>
                </article>
                <article className="rounded-2xl border border-border bg-card p-4 space-y-1">
                    <span className="text-[11px] font-bold text-muted-foreground">Costo de mercancía (COGS)</span>
                    <strong className="block text-2xl font-black text-foreground tabular-nums">{formatMxn(metrics.monthCost)}</strong>
                    <span className="block text-[11px] text-muted-foreground">
                        Costo de hoy: {formatMxn(metrics.todayCost)}
                    </span>
                </article>
                <article className="rounded-2xl border border-border bg-card p-4 space-y-1">
                    <span className="text-[11px] font-bold text-muted-foreground">Ganancia neta (post-comisiones)</span>
                    <strong className="block text-2xl font-black text-foreground tabular-nums">{formatMxn(metrics.monthNetProfit)}</strong>
                    <span className="block text-[11px] text-muted-foreground">
                        Comisiones: {formatMxn(metrics.monthCommissions)}
                    </span>
                </article>
                <article className="rounded-2xl border border-border bg-card p-4 space-y-1">
                    <span className="text-[11px] font-bold text-muted-foreground">Ventas de hoy</span>
                    <strong className="block text-2xl font-black text-foreground tabular-nums">{formatMxn(metrics.todayRevenue)}</strong>
                    <span className="block text-[11px] text-muted-foreground">
                        Ganancia hoy: {formatMxn(metrics.todayProfit)} ({metrics.todaySalesCount} ped.)
                    </span>
                </article>
                <article className="rounded-2xl border border-border bg-card p-4 space-y-1">
                    <span className="text-[11px] font-bold text-muted-foreground">Ticket promedio</span>
                    <strong className="block text-2xl font-black text-foreground tabular-nums">{formatMxn(metrics.avgTicket)}</strong>
                    <span className="block text-[11px] text-muted-foreground">
                        {metrics.monthUnits} uds. · {metrics.uniqueClients} clientes
                    </span>
                </article>
                <article className="rounded-2xl border border-border bg-card p-4 space-y-1">
                    <span className="text-[11px] font-bold text-muted-foreground">Inventario valuado al costo</span>
                    <strong className="block text-2xl font-black text-foreground tabular-nums">{formatMxn(metrics.inventoryCostValue)}</strong>
                    <span className="block text-[11px] text-muted-foreground">
                        Ganancia potencial: {formatMxn(metrics.potentialProfit)}
                    </span>
                </article>
                <article className="rounded-2xl border border-border bg-card p-4 space-y-1">
                    <span className="text-[11px] font-bold text-muted-foreground">Inventario en alerta</span>
                    <strong className="block text-2xl font-black text-amber-500 tabular-nums">{metrics.lowStockCount}</strong>
                    <span className="block text-[11px] text-muted-foreground">
                        Piezas con stock menor o igual a 2
                    </span>
                </article>
            </section>

            {/* Gráfica 7 días + Rentabilidad por categoría */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <article className="lg:col-span-7 rounded-2xl border border-border bg-card p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="text-sm font-black text-foreground">Ingresos vs. Ganancia diaria (últimos 7 días)</h2>
                            <p className="text-[11px] text-muted-foreground">Comparativa en MXN de ventas cobradas y margen bruto diario</p>
                        </div>
                        <div className="flex items-center gap-3 text-[11px] font-bold text-muted-foreground">
                            <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-foreground" /> Ingresos</span>
                            <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-amber-500" /> Ganancia bruta</span>
                        </div>
                    </div>
                    <div className="grid grid-cols-7 gap-2 items-end h-52 pt-4">
                        {metrics.last7Days.map((day) => {
                            const revPct = Math.round((day.revenue / metrics.maxDailyRevenue) * 100);
                            const profPct = Math.round((Math.max(0, day.profit) / metrics.maxDailyRevenue) * 100);
                            return (
                                <div key={day.key} className="flex flex-col items-center gap-1.5 h-full justify-end">
                                    <span className="text-[10px] font-bold text-muted-foreground tabular-nums">
                                        {day.revenue > 0 ? formatMxn(day.revenue) : '$0'}
                                    </span>
                                    <div className="w-full flex items-end justify-center gap-1 h-36">
                                        <div
                                            className="w-3 sm:w-4 rounded-t bg-foreground transition-all"
                                            style={{ height: `${Math.max(4, revPct)}%` }}
                                            title={`Ingresos: ${formatMxn(day.revenue)}`}
                                        />
                                        <div
                                            className="w-3 sm:w-4 rounded-t bg-amber-500 transition-all"
                                            style={{ height: `${Math.max(4, profPct)}%` }}
                                            title={`Ganancia: ${formatMxn(day.profit)}`}
                                        />
                                    </div>
                                    <span className="text-[10px] text-muted-foreground">{day.label}</span>
                                </div>
                            );
                        })}
                    </div>
                </article>

                <article className="lg:col-span-5 rounded-2xl border border-border bg-card p-5 space-y-4">
                    <div>
                        <h2 className="text-sm font-black text-foreground">Rentabilidad por categoría</h2>
                        <p className="text-[11px] text-muted-foreground">Ingresos, ganancia bruta y margen porcentual en joyería</p>
                    </div>
                    {metrics.categories.length === 0 ? (
                        <p className="py-10 text-center text-xs text-muted-foreground">Aún no hay ventas cobradas este mes.</p>
                    ) : (
                        <div className="space-y-3.5">
                            {metrics.categories.map((cat) => {
                                const profit = cat.revenue - cat.cost;
                                const margin = cat.revenue > 0 ? (profit / cat.revenue) * 100 : 0;
                                const barWidth = Math.max(6, Math.round((cat.revenue / metrics.maxCategoryRev) * 100));
                                return (
                                    <div key={cat.category} className="space-y-1">
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="font-bold text-foreground">
                                                {cat.category} <span className="text-muted-foreground font-normal">· {cat.units} uds.</span>
                                            </span>
                                            <strong className="font-black text-foreground tabular-nums">{formatMxn(cat.revenue)}</strong>
                                        </div>
                                        <div className="h-2 rounded-full bg-muted overflow-hidden">
                                            <div className="h-full rounded-full bg-foreground" style={{ width: `${barWidth}%` }} />
                                        </div>
                                        <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                                            <span>Costo: {formatMxn(cat.cost)}</span>
                                            <span className="font-bold text-foreground">
                                                Ganancia: {formatMxn(profit)} ({margin.toFixed(1)}%)
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </article>
            </section>

            {/* Productos más vendidos */}
            <section className="rounded-2xl border border-border bg-card overflow-hidden">
                <div className="px-5 py-4 border-b border-border">
                    <h2 className="text-sm font-black text-foreground">Productos más vendidos y margen unitario</h2>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                        <thead className="bg-muted/40 border-b border-border text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                            <tr>
                                <th className="py-3 px-4">Producto</th>
                                <th className="py-3 px-4">Categoría</th>
                                <th className="py-3 px-4 text-right">Precio</th>
                                <th className="py-3 px-4 text-right">Costo</th>
                                <th className="py-3 px-4 text-right">Ganancia / ud.</th>
                                <th className="py-3 px-4 text-right">Ventas mes</th>
                                <th className="py-3 px-4 text-right">Stock</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                            {metrics.topProducts.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="py-8 text-center text-muted-foreground">
                                        No hay ventas registradas este mes.
                                    </td>
                                </tr>
                            ) : (
                                metrics.topProducts.map((item) => {
                                    const unitProfit = item.price - item.cost;
                                    const unitMargin = item.price > 0 ? (unitProfit / item.price) * 100 : 0;
                                    return (
                                        <tr key={item.sku} className="hover:bg-muted/30">
                                            <td className="py-3 px-4 font-bold text-foreground">
                                                {item.name} <span className="text-muted-foreground font-normal">{item.sku}</span>
                                            </td>
                                            <td className="py-3 px-4 text-muted-foreground">{item.category}</td>
                                            <td className="py-3 px-4 text-right tabular-nums">{formatMxn(item.price)}</td>
                                            <td className="py-3 px-4 text-right text-muted-foreground tabular-nums">{formatMxn(item.cost)}</td>
                                            <td className="py-3 px-4 text-right font-bold text-foreground tabular-nums">
                                                +{formatMxn(unitProfit)} <span className="text-muted-foreground font-normal">({unitMargin.toFixed(1)}%)</span>
                                            </td>
                                            <td className="py-3 px-4 text-right font-black tabular-nums">{item.units}</td>
                                            <td className="py-3 px-4 text-right text-muted-foreground tabular-nums">{item.stock} uds.</td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </section>
        </div>
    );
}
