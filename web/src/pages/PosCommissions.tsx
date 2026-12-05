import React, { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../services/api';
import type { PromoCodeRecord } from './PromoCodes';

type CommissionTab = 'RESELLERS' | 'EMPLOYEES' | 'CODES' | 'DETAILS';

type CommerceSale = {
    id: string;
    handoffCode: string;
    resellerId: string;
    resellerName?: string | null;
    resellerEmail?: string | null;
    salesChannel: 'JEWELRY_INTERNAL' | 'RESELLER_POS';
    status: string;
    totalAmount: number;
    paidAmount?: number;
    commissionTotal?: number | null;
    commissionStatus?: string | null;
    customerName?: string | null;
    notes?: string | null;
    createdAt: string;
};

type CommissionEntry = {
    saleId: string;
    handoffCode: string;
    date: string;
    channelLabel: string;
    kind: 'RESELLER' | 'CODE';
    beneficiaryKey: string;
    beneficiaryName: string;
    beneficiarySublabel: string;
    code: string;
    ratePct: number | null;
    netBase: number;
    commissionAmount: number;
    paid: boolean;
};

const PROMO_CODES_SETTING_KEY = 'pos_promo_codes';
const SETTLED_COMMISSIONS_SETTING_KEY = 'pos_settled_commissions';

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

export default function PosCommissions() {
    const [activeTab, setActiveTab] = useState<CommissionTab>('RESELLERS');
    const [sales, setSales] = useState<CommerceSale[]>([]);
    const [promos, setPromos] = useState<PromoCodeRecord[]>([]);
    const [settledIds, setSettledIds] = useState<string[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const loadAll = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const [salesRes, settingsRes] = await Promise.all([
                api.get<CommerceSale[]>('/commerce/sales'),
                api.get<Record<string, string>>('/settings'),
            ]);
            setSales(Array.isArray(salesRes.data) ? salesRes.data : []);
            try {
                const parsedPromos = JSON.parse(settingsRes.data?.[PROMO_CODES_SETTING_KEY] || '[]');
                setPromos(Array.isArray(parsedPromos) ? parsedPromos : []);
            } catch {
                setPromos([]);
            }
            try {
                const parsedSettled = JSON.parse(settingsRes.data?.[SETTLED_COMMISSIONS_SETTING_KEY] || '[]');
                setSettledIds(Array.isArray(parsedSettled) ? parsedSettled : []);
            } catch {
                setSettledIds([]);
            }
        } catch (err: any) {
            setError(err?.response?.data?.message || 'No se pudieron cargar las comisiones.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadAll();
    }, [loadAll]);

    const settledSet = useMemo(() => new Set(settledIds), [settledIds]);

    const entries = useMemo<CommissionEntry[]>(() => {
        const promoByCode = new Map<string, PromoCodeRecord>();
        for (const p of promos) promoByCode.set(p.code.toUpperCase(), p);

        const list: CommissionEntry[] = [];
        for (const sale of sales) {
            if (String(sale.status).toUpperCase() !== 'PAID') continue;
            const netBase = Number(sale.paidAmount ?? sale.totalAmount ?? 0);
            const isPaid = settledSet.has(sale.id);

            // 1. Comisiones de revendedores (canal RESELLER_POS)
            if (sale.salesChannel === 'RESELLER_POS' && Number(sale.commissionTotal || 0) > 0) {
                const amount = Number(sale.commissionTotal || 0);
                list.push({
                    saleId: sale.id,
                    handoffCode: sale.handoffCode,
                    date: sale.createdAt,
                    channelLabel: 'Revendedor',
                    kind: 'RESELLER',
                    beneficiaryKey: `reseller:${sale.resellerId}`,
                    beneficiaryName: sale.resellerName || sale.resellerEmail || 'Revendedor Cared',
                    beneficiarySublabel: sale.resellerEmail || 'Canal Revendedores',
                    code: 'REVENDEDOR',
                    ratePct: netBase > 0 ? Math.round((amount / netBase) * 1000) / 10 : null,
                    netBase,
                    commissionAmount: amount,
                    paid: isPaid,
                });
            }

            // 2. Comisiones por código promocional detectado en notas (si aplica)
            const notesUpper = String(sale.notes || '').toUpperCase();
            for (const promo of promos) {
                if (promo.commissionMode === 'NONE' || promo.commissionPercent <= 0) continue;
                if (!notesUpper.includes(promo.code.toUpperCase())) continue;
                const amount = Number(((netBase * promo.commissionPercent) / 100).toFixed(2));
                if (amount <= 0) continue;
                const name =
                    promo.commissionMode === 'USER'
                        ? promo.commissionUserName || 'Empleado Cared'
                        : promo.commissionExternalName || 'Beneficiario externo';
                list.push({
                    saleId: sale.id,
                    handoffCode: sale.handoffCode,
                    date: sale.createdAt,
                    channelLabel: sale.salesChannel === 'RESELLER_POS' ? 'Revendedor' : 'Mostrador',
                    kind: 'CODE',
                    beneficiaryKey: `code:${promo.id}:${name}`,
                    beneficiaryName: name,
                    beneficiarySublabel:
                        promo.commissionMode === 'USER' ? 'Empleado con cuenta Cared' : 'Beneficiario / Campaña externa',
                    code: promo.code,
                    ratePct: promo.commissionPercent,
                    netBase,
                    commissionAmount: amount,
                    paid: isPaid,
                });
            }
        }
        return list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    }, [sales, promos, settledSet]);

    const resellerEntries = useMemo(() => entries.filter((e) => e.kind === 'RESELLER'), [entries]);
    const codeEntries = useMemo(() => entries.filter((e) => e.kind === 'CODE'), [entries]);

    const aggregateBy = useCallback((rows: CommissionEntry[], mode: 'BENEFICIARY' | 'CODE') => {
        const map = new Map<
            string,
            {
                key: string;
                name: string;
                sublabel: string;
                codes: Set<string>;
                ratePct: number | null;
                count: number;
                netBase: number;
                paidAmount: number;
                pendingAmount: number;
                pendingSaleIds: string[];
            }
        >();
        for (const r of rows) {
            const key = mode === 'CODE' ? r.code : r.beneficiaryKey;
            const cur = map.get(key) || {
                key,
                name: mode === 'CODE' ? r.code : r.beneficiaryName,
                sublabel: mode === 'CODE' ? r.beneficiaryName : r.beneficiarySublabel,
                codes: new Set<string>(),
                ratePct: r.ratePct,
                count: 0,
                netBase: 0,
                paidAmount: 0,
                pendingAmount: 0,
                pendingSaleIds: [],
            };
            cur.codes.add(r.code);
            cur.count += 1;
            cur.netBase += r.netBase;
            if (r.paid) {
                cur.paidAmount += r.commissionAmount;
            } else {
                cur.pendingAmount += r.commissionAmount;
                cur.pendingSaleIds.push(r.saleId);
            }
            map.set(key, cur);
        }
        return Array.from(map.values()).sort((a, b) => b.pendingAmount - a.pendingAmount || b.netBase - a.netBase);
    }, []);

    const resellerGroups = useMemo(() => aggregateBy(resellerEntries, 'BENEFICIARY'), [resellerEntries, aggregateBy]);
    const employeeGroups = useMemo(() => aggregateBy(codeEntries, 'BENEFICIARY'), [codeEntries, aggregateBy]);
    const codeGroups = useMemo(() => aggregateBy(codeEntries, 'CODE'), [codeEntries, aggregateBy]);

    const totals = useMemo(() => {
        const pending = entries.filter((e) => !e.paid).reduce((sum, e) => sum + e.commissionAmount, 0);
        const paid = entries.filter((e) => e.paid).reduce((sum, e) => sum + e.commissionAmount, 0);
        const total = pending + paid;
        const netBase = entries.reduce((sum, e) => sum + e.netBase, 0);
        return { pending, paid, total, netBase, count: entries.length };
    }, [entries]);

    const markSalesPaid = async (saleIds: string[]) => {
        if (saleIds.length === 0 || saving) return;
        setSaving(true);
        try {
            const next = Array.from(new Set([...settledIds, ...saleIds]));
            await api.post('/settings', {
                [SETTLED_COMMISSIONS_SETTING_KEY]: JSON.stringify(next),
            });
            setSettledIds(next);
        } catch (err: any) {
            setError(err?.response?.data?.message || 'No se pudo registrar la liquidación de comisión.');
        } finally {
            setSaving(false);
        }
    };

    const handleExportCsv = () => {
        const headers = ['Pedido', 'Fecha', 'Canal', 'Codigo', 'Beneficiario', 'Base_Neta', 'Comision', 'Estado'];
        const rows = entries.map((e) => [
            e.handoffCode,
            e.date,
            e.channelLabel,
            e.code,
            e.beneficiaryName,
            e.netBase.toFixed(2),
            e.commissionAmount.toFixed(2),
            e.paid ? 'Pagada' : 'Pendiente',
        ]);
        const csv = [headers, ...rows].map((row) => row.map(sanitizeCsvCell).join(',')).join('\n');
        const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `cared-comisiones-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div className="max-w-[1500px] mx-auto w-full px-4 sm:px-6 py-6 space-y-6">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.25em] text-muted-foreground">
                        ADMIN POS · CARED JOYERÍA
                    </p>
                    <h1 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight">
                        Comisiones por revendedor, empleado y código
                    </h1>
                    <p className="text-xs text-muted-foreground mt-1">
                        Calculadas automáticamente sobre ventas cobradas en Cared (sin pedidos cancelados).
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => void loadAll()}
                        disabled={loading}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card hover:bg-muted px-3.5 py-2 text-xs font-bold text-foreground cursor-pointer"
                    >
                        <span className={`material-symbols-outlined text-[16px] ${loading ? 'animate-spin' : ''}`}>refresh</span>
                        <span>Refrescar</span>
                    </button>
                    <button
                        type="button"
                        onClick={handleExportCsv}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card hover:bg-muted px-3.5 py-2 text-xs font-bold text-foreground cursor-pointer"
                    >
                        <span className="material-symbols-outlined text-[16px]">download</span>
                        <span>Exportar nómina CSV</span>
                    </button>
                </div>
            </header>

            {error && (
                <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-bold text-red-600 dark:text-red-400">
                    {error}
                </div>
            )}

            {/* 4 KPI Cards */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <article className="rounded-2xl border border-border bg-card p-4 space-y-1">
                    <span className="text-[11px] font-bold text-muted-foreground">Pendiente por pagar</span>
                    <strong className="block text-2xl font-black text-amber-500 tabular-nums">{formatMxn(totals.pending)}</strong>
                    <span className="block text-[11px] text-muted-foreground">Saldo listo para liquidación</span>
                </article>
                <article className="rounded-2xl border border-border bg-card p-4 space-y-1">
                    <span className="text-[11px] font-bold text-muted-foreground">Comisiones pagadas</span>
                    <strong className="block text-2xl font-black text-foreground tabular-nums">{formatMxn(totals.paid)}</strong>
                    <span className="block text-[11px] text-muted-foreground">Liquidaciones confirmadas</span>
                </article>
                <article className="rounded-2xl border border-border bg-card p-4 space-y-1">
                    <span className="text-[11px] font-bold text-muted-foreground">Total generado</span>
                    <strong className="block text-2xl font-black text-foreground tabular-nums">{formatMxn(totals.total)}</strong>
                    <span className="block text-[11px] text-muted-foreground">
                        {totals.count} venta(s) comisionable(s)
                    </span>
                </article>
                <article className="rounded-2xl border border-border bg-card p-4 space-y-1">
                    <span className="text-[11px] font-bold text-muted-foreground">Venta neta atribuida</span>
                    <strong className="block text-2xl font-black text-foreground tabular-nums">{formatMxn(totals.netBase)}</strong>
                    <span className="block text-[11px] text-muted-foreground">Base comisionable Cared</span>
                </article>
            </section>

            {/* Selector de 4 pestañas (empezando por Para revendedores) */}
            <div className="inline-flex flex-wrap gap-1 rounded-xl border border-border bg-muted/50 p-1">
                {(
                    [
                        { id: 'RESELLERS', label: `Para revendedores (${resellerGroups.length})` },
                        { id: 'EMPLOYEES', label: `Por empleado / beneficiario (${employeeGroups.length})` },
                        { id: 'CODES', label: `Por código (${codeGroups.length})` },
                        { id: 'DETAILS', label: `Detalle por pedido (${entries.length})` },
                    ] as const
                ).map((tab) => (
                    <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                            activeTab === tab.id
                                ? 'bg-card text-foreground shadow-xs'
                                : 'text-muted-foreground hover:text-foreground'
                        }`}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            {activeTab === 'RESELLERS' && (
                <section className="rounded-2xl border border-border bg-card overflow-hidden">
                    <div className="px-5 py-4 border-b border-border">
                        <h2 className="text-sm font-black text-foreground">Comisiones para revendedores</h2>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead className="bg-muted/40 border-b border-border text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                                <tr>
                                    <th className="py-3 px-4">Revendedor</th>
                                    <th className="py-3 px-4 text-right">Ventas</th>
                                    <th className="py-3 px-4 text-right">Base neta</th>
                                    <th className="py-3 px-4 text-right">Pagado</th>
                                    <th className="py-3 px-4 text-right">Por pagar</th>
                                    <th className="py-3 px-4 text-right">Liquidación</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border/60">
                                {resellerGroups.length === 0 ? (
                                    <tr>
                                        <td colSpan={6} className="py-8 text-center text-muted-foreground">
                                            No hay comisiones de revendedores registradas todavía.
                                        </td>
                                    </tr>
                                ) : (
                                    resellerGroups.map((row) => (
                                        <tr key={row.key} className="hover:bg-muted/25">
                                            <td className="py-3 px-4">
                                                <strong className="block font-bold text-foreground">{row.name}</strong>
                                                <span className="text-[11px] text-muted-foreground">{row.sublabel}</span>
                                            </td>
                                            <td className="py-3 px-4 text-right tabular-nums">{row.count}</td>
                                            <td className="py-3 px-4 text-right tabular-nums">{formatMxn(row.netBase)}</td>
                                            <td className="py-3 px-4 text-right tabular-nums">{formatMxn(row.paidAmount)}</td>
                                            <td className="py-3 px-4 text-right font-black text-amber-500 tabular-nums">{formatMxn(row.pendingAmount)}</td>
                                            <td className="py-3 px-4 text-right">
                                                {row.pendingSaleIds.length > 0 ? (
                                                    <button
                                                        type="button"
                                                        disabled={saving}
                                                        onClick={() => void markSalesPaid(row.pendingSaleIds)}
                                                        className="inline-flex items-center gap-1.5 rounded-lg bg-foreground text-background px-3 py-1.5 text-[11px] font-bold hover:opacity-90 cursor-pointer"
                                                    >
                                                        <span className="material-symbols-outlined text-[14px]">payments</span>
                                                        <span>Marcar pagada</span>
                                                    </button>
                                                ) : (
                                                    <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">Liquidada</span>
                                                )}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            {activeTab === 'EMPLOYEES' && (
                <section className="rounded-2xl border border-border bg-card overflow-hidden">
                    <div className="px-5 py-4 border-b border-border">
                        <h2 className="text-sm font-black text-foreground">Pago acumulado por empleado o beneficiario</h2>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead className="bg-muted/40 border-b border-border text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                                <tr>
                                    <th className="py-3 px-4">Empleado / Beneficiario</th>
                                    <th className="py-3 px-4">Códigos</th>
                                    <th className="py-3 px-4 text-right">Ventas</th>
                                    <th className="py-3 px-4 text-right">Base neta</th>
                                    <th className="py-3 px-4 text-right">Pagado</th>
                                    <th className="py-3 px-4 text-right">Por pagar</th>
                                    <th className="py-3 px-4 text-right">Liquidación</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border/60">
                                {employeeGroups.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} className="py-8 text-center text-muted-foreground">
                                            No hay comisiones por empleado o beneficiario todavía.
                                        </td>
                                    </tr>
                                ) : (
                                    employeeGroups.map((row) => (
                                        <tr key={row.key} className="hover:bg-muted/25">
                                            <td className="py-3 px-4">
                                                <strong className="block font-bold text-foreground">{row.name}</strong>
                                                <span className="text-[11px] text-muted-foreground">{row.sublabel}</span>
                                            </td>
                                            <td className="py-3 px-4 font-bold text-foreground">{Array.from(row.codes).join(', ')}</td>
                                            <td className="py-3 px-4 text-right tabular-nums">{row.count}</td>
                                            <td className="py-3 px-4 text-right tabular-nums">{formatMxn(row.netBase)}</td>
                                            <td className="py-3 px-4 text-right tabular-nums">{formatMxn(row.paidAmount)}</td>
                                            <td className="py-3 px-4 text-right font-black text-amber-500 tabular-nums">{formatMxn(row.pendingAmount)}</td>
                                            <td className="py-3 px-4 text-right">
                                                {row.pendingSaleIds.length > 0 ? (
                                                    <button
                                                        type="button"
                                                        disabled={saving}
                                                        onClick={() => void markSalesPaid(row.pendingSaleIds)}
                                                        className="inline-flex items-center gap-1.5 rounded-lg bg-foreground text-background px-3 py-1.5 text-[11px] font-bold hover:opacity-90 cursor-pointer"
                                                    >
                                                        <span>Marcar pagada</span>
                                                    </button>
                                                ) : (
                                                    <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">Liquidada</span>
                                                )}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            {activeTab === 'CODES' && (
                <section className="rounded-2xl border border-border bg-card overflow-hidden">
                    <div className="px-5 py-4 border-b border-border">
                        <h2 className="text-sm font-black text-foreground">Comisiones acumuladas por código promocional</h2>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead className="bg-muted/40 border-b border-border text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                                <tr>
                                    <th className="py-3 px-4">Código</th>
                                    <th className="py-3 px-4">Asignado a</th>
                                    <th className="py-3 px-4 text-right">% Com.</th>
                                    <th className="py-3 px-4 text-right">Pedidos</th>
                                    <th className="py-3 px-4 text-right">Venta neta</th>
                                    <th className="py-3 px-4 text-right">Pagado</th>
                                    <th className="py-3 px-4 text-right">Por pagar</th>
                                    <th className="py-3 px-4 text-right">Acción</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border/60">
                                {codeGroups.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="py-8 text-center text-muted-foreground">
                                            No hay comisiones por código registradas todavía.
                                        </td>
                                    </tr>
                                ) : (
                                    codeGroups.map((row) => (
                                        <tr key={row.key} className="hover:bg-muted/25">
                                            <td className="py-3 px-4 font-black text-foreground">{row.name}</td>
                                            <td className="py-3 px-4 text-muted-foreground">{row.sublabel}</td>
                                            <td className="py-3 px-4 text-right tabular-nums">{row.ratePct ?? 0}%</td>
                                            <td className="py-3 px-4 text-right tabular-nums">{row.count}</td>
                                            <td className="py-3 px-4 text-right tabular-nums">{formatMxn(row.netBase)}</td>
                                            <td className="py-3 px-4 text-right tabular-nums">{formatMxn(row.paidAmount)}</td>
                                            <td className="py-3 px-4 text-right font-black text-amber-500 tabular-nums">{formatMxn(row.pendingAmount)}</td>
                                            <td className="py-3 px-4 text-right">
                                                {row.pendingSaleIds.length > 0 ? (
                                                    <button
                                                        type="button"
                                                        disabled={saving}
                                                        onClick={() => void markSalesPaid(row.pendingSaleIds)}
                                                        className="inline-flex items-center gap-1.5 rounded-lg bg-foreground text-background px-3 py-1.5 text-[11px] font-bold hover:opacity-90 cursor-pointer"
                                                    >
                                                        <span>Liquidar código</span>
                                                    </button>
                                                ) : (
                                                    <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">Liquidado</span>
                                                )}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            {activeTab === 'DETAILS' && (
                <section className="rounded-2xl border border-border bg-card overflow-hidden">
                    <div className="px-5 py-4 border-b border-border">
                        <h2 className="text-sm font-black text-foreground">Detalle de comisiones por pedido</h2>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead className="bg-muted/40 border-b border-border text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                                <tr>
                                    <th className="py-3 px-4">Pedido</th>
                                    <th className="py-3 px-4">Código / Canal</th>
                                    <th className="py-3 px-4">Beneficiario</th>
                                    <th className="py-3 px-4 text-right">Base neta</th>
                                    <th className="py-3 px-4 text-right">Comisión</th>
                                    <th className="py-3 px-4 text-right">Estado</th>
                                    <th className="py-3 px-4 text-right">Acción</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border/60">
                                {entries.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} className="py-8 text-center text-muted-foreground">
                                            No hay pedidos comisionables registrados todavía.
                                        </td>
                                    </tr>
                                ) : (
                                    entries.map((e, idx) => (
                                        <tr key={`${e.saleId}-${idx}`} className="hover:bg-muted/25">
                                            <td className="py-3 px-4">
                                                <strong className="block font-bold text-foreground">{e.handoffCode}</strong>
                                                <span className="text-[11px] text-muted-foreground">
                                                    {new Date(e.date).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' })} · {e.channelLabel}
                                                </span>
                                            </td>
                                            <td className="py-3 px-4 font-bold text-foreground">{e.code}</td>
                                            <td className="py-3 px-4 text-muted-foreground">{e.beneficiaryName}</td>
                                            <td className="py-3 px-4 text-right tabular-nums">
                                                {formatMxn(e.netBase)} {e.ratePct !== null ? `(${e.ratePct}%)` : ''}
                                            </td>
                                            <td className="py-3 px-4 text-right font-black text-foreground tabular-nums">{formatMxn(e.commissionAmount)}</td>
                                            <td className="py-3 px-4 text-right">
                                                <span className={`font-bold ${e.paid ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-500'}`}>
                                                    {e.paid ? 'Pagada' : 'Pendiente'}
                                                </span>
                                            </td>
                                            <td className="py-3 px-4 text-right">
                                                {!e.paid ? (
                                                    <button
                                                        type="button"
                                                        disabled={saving}
                                                        onClick={() => void markSalesPaid([e.saleId])}
                                                        className="font-bold text-foreground hover:underline cursor-pointer"
                                                    >
                                                        Marcar pagada
                                                    </button>
                                                ) : (
                                                    <span className="text-muted-foreground">—</span>
                                                )}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}
        </div>
    );
}
