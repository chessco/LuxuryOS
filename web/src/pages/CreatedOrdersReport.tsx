import React, { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    CreatedOrderReportItem,
    CreatedOrdersReportFilters,
    CreatedOrdersReportService,
} from '../services/created-orders-report.service';

const dateInputValue = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const initialFilters = (): CreatedOrdersReportFilters => {
    const to = new Date();
    const from = new Date(to);
    from.setDate(from.getDate() - 30);
    return { from: dateInputValue(from), to: dateInputValue(to), status: 'ALL', limit: 500 };
};

const money = (value?: number | null) => new Intl.NumberFormat('es-MX', {
    style: 'currency', currency: 'MXN', maximumFractionDigits: 2,
}).format(Number(value || 0));

// Spreadsheet applications interpret these prefixes as formulas, even when
// preceded by whitespace/control characters. Prefixing the original value with
// an apostrophe keeps the visible content while forcing a literal cell value.
const DANGEROUS_CSV_PREFIX = /^[\u0000-\u0020]*[=+\-@]/;
const csvCell = (value: unknown) => {
    const text = String(value ?? '');
    const safeValue = DANGEROUS_CSV_PREFIX.test(text) ? `'${text}` : text;
    return `"${safeValue.replaceAll('"', '""')}"`;
};

export default function CreatedOrdersReport() {
    const [draftFilters, setDraftFilters] = useState<CreatedOrdersReportFilters>(initialFilters);
    const [appliedFilters, setAppliedFilters] = useState<CreatedOrdersReportFilters>(initialFilters);
    const [items, setItems] = useState<CreatedOrderReportItem[]>([]);
    const [summary, setSummary] = useState({ total: 0, active: 0, deleted: 0 });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const response = await CreatedOrdersReportService.getAll(appliedFilters);
            setItems(Array.isArray(response?.items) ? response.items : []);
            setSummary(response?.summary || { total: 0, active: 0, deleted: 0 });
        } catch (err: any) {
            setError(err?.response?.data?.message || err?.message || 'No fue posible cargar el reporte de órdenes creadas.');
        } finally {
            setLoading(false);
        }
    }, [appliedFilters]);

    useEffect(() => { void load(); }, [load]);

    const applyFilters = (event: FormEvent) => {
        event.preventDefault();
        setAppliedFilters({ ...draftFilters, limit: 500 });
    };

    const exportCsv = () => {
        const headers = ['Orden', 'Creada', 'Cliente', 'Teléfono', 'Tipo', 'Piezas', 'Importe', 'Creada por', 'Asignada a', 'Estado operativo', 'Estado de registro', 'Borrada', 'Motivo'];
        const rows = items.map((order) => [
            order.orderCode || order.id,
            new Date(order.createdAt).toLocaleString('es-MX'),
            order.client?.name,
            order.client?.phone,
            order.type,
            order.pieces.join(' | '),
            Number(order.totalAmount || 0).toFixed(2),
            order.createdBy?.name || order.createdBy?.email,
            order.assignedTo,
            order.status,
            order.recordStatus,
            order.deletedAt ? new Date(order.deletedAt).toLocaleString('es-MX') : '',
            order.deletionReason,
        ]);
        const csv = `\uFEFF${[headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `Ordenes_creadas_${appliedFilters.from || 'inicio'}_${appliedFilters.to || 'hoy'}.csv`;
        link.click();
        URL.revokeObjectURL(url);
    };

    return (
        <section className="space-y-6">
            <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
                <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-indigo-500">Auditoría administrativa</p>
                    <h1 className="mt-1 text-3xl font-black tracking-tight text-foreground">Órdenes Creadas</h1>
                    <p className="mt-1 text-sm text-muted-foreground">Consulta quién registró cada orden, sus piezas y si continúa activa o fue borrada.</p>
                </div>
                <button type="button" onClick={exportCsv} disabled={loading || items.length === 0} className="h-11 rounded-xl bg-foreground px-5 text-xs font-black uppercase tracking-widest text-background disabled:opacity-50">
                    Exportar CSV
                </button>
            </header>

            <form onSubmit={applyFilters} className="grid gap-3 rounded-3xl border border-border bg-card p-5 sm:grid-cols-2 xl:grid-cols-6">
                <label className="space-y-1.5 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Desde
                    <input type="date" value={draftFilters.from || ''} onChange={(e) => setDraftFilters({ ...draftFilters, from: e.target.value })} className="block h-11 w-full rounded-xl border border-border bg-muted px-3 text-sm font-medium text-foreground" />
                </label>
                <label className="space-y-1.5 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Hasta
                    <input type="date" value={draftFilters.to || ''} onChange={(e) => setDraftFilters({ ...draftFilters, to: e.target.value })} className="block h-11 w-full rounded-xl border border-border bg-muted px-3 text-sm font-medium text-foreground" />
                </label>
                <label className="space-y-1.5 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Tipo
                    <select value={draftFilters.type || ''} onChange={(e) => setDraftFilters({ ...draftFilters, type: e.target.value || undefined })} className="block h-11 w-full rounded-xl border border-border bg-muted px-3 text-sm font-medium text-foreground">
                        <option value="">Todos</option><option value="REPAIR">Reparación</option><option value="MANUFACTURE">Fabricación</option><option value="DESIGN">Diseño</option><option value="LASER">Láser</option><option value="STANDARD">Pedido</option>
                    </select>
                </label>
                <label className="space-y-1.5 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Registro
                    <select value={draftFilters.status || 'ALL'} onChange={(e) => setDraftFilters({ ...draftFilters, status: e.target.value as CreatedOrdersReportFilters['status'] })} className="block h-11 w-full rounded-xl border border-border bg-muted px-3 text-sm font-medium text-foreground">
                        <option value="ALL">Activas y borradas</option><option value="ACTIVE">Sólo activas</option><option value="DELETED">Sólo borradas</option>
                    </select>
                </label>
                <label className="space-y-1.5 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Creada por
                    <input value={draftFilters.createdBy || ''} onChange={(e) => setDraftFilters({ ...draftFilters, createdBy: e.target.value || undefined })} placeholder="Nombre o correo" className="block h-11 w-full rounded-xl border border-border bg-muted px-3 text-sm font-medium normal-case tracking-normal text-foreground" />
                </label>
                <label className="space-y-1.5 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Buscar
                    <div className="flex gap-2"><input value={draftFilters.search || ''} onChange={(e) => setDraftFilters({ ...draftFilters, search: e.target.value || undefined })} placeholder="Orden, cliente o pieza" className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-muted px-3 text-sm font-medium normal-case tracking-normal text-foreground" /><button type="submit" disabled={loading} className="h-11 rounded-xl bg-indigo-600 px-4 text-white disabled:opacity-50"><span className="material-symbols-outlined text-lg">search</span></button></div>
                </label>
            </form>

            <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-border bg-card p-4"><p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Total creadas</p><p className="mt-1 text-2xl font-black">{summary.total}</p></div>
                <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4"><p className="text-[10px] font-black uppercase tracking-widest text-emerald-600">Órdenes activas</p><p className="mt-1 text-2xl font-black">{summary.active}</p></div>
                <div className="rounded-2xl border border-red-500/20 bg-red-500/5 p-4"><p className="text-[10px] font-black uppercase tracking-widest text-red-500">Órdenes borradas</p><p className="mt-1 text-2xl font-black">{summary.deleted}</p></div>
            </div>

            {error && <div role="alert" className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-500">{error}</div>}
            <div className="overflow-x-auto rounded-3xl border border-border bg-card shadow-sm">
                <table className="min-w-[1200px] w-full text-left text-sm">
                    <thead className="border-b border-border bg-muted/40 text-[10px] font-black uppercase tracking-widest text-muted-foreground"><tr><th className="px-4 py-4">Orden</th><th className="px-4 py-4">Creada</th><th className="px-4 py-4">Cliente</th><th className="px-4 py-4">Piezas</th><th className="px-4 py-4">Tipo</th><th className="px-4 py-4">Importe</th><th className="px-4 py-4">Creada por</th><th className="px-4 py-4">Asignada a</th><th className="px-4 py-4">Estado</th></tr></thead>
                    <tbody>
                        {items.map((order) => <tr key={order.id} className={`border-b border-border/60 last:border-0 ${order.recordStatus === 'DELETED' ? 'bg-red-500/[0.04]' : ''}`}>
                            <td className="px-4 py-4 font-mono font-black">{order.recordStatus === 'ACTIVE' ? <Link to={`/orders/${order.id}`} className="text-indigo-600 hover:underline">{order.orderCode || order.id.slice(0, 8).toUpperCase()}</Link> : (order.orderCode || order.id.slice(0, 8).toUpperCase())}</td>
                            <td className="whitespace-nowrap px-4 py-4 text-muted-foreground">{new Date(order.createdAt).toLocaleString('es-MX')}</td>
                            <td className="px-4 py-4"><p className="font-bold">{order.client?.name || '—'}</p><p className="text-xs text-muted-foreground">{order.client?.phone || '—'}</p></td>
                            <td className="max-w-xs px-4 py-4">{order.pieces.length ? order.pieces.join(', ') : '—'}</td><td className="px-4 py-4">{order.type || '—'}</td><td className="px-4 py-4 font-bold">{money(order.totalAmount)}</td>
                            <td className="px-4 py-4">{order.createdBy?.name || order.createdBy?.email || '—'}</td><td className="px-4 py-4">{order.assignedTo || '—'}</td>
                            <td className="px-4 py-4"><span className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase ${order.recordStatus === 'DELETED' ? 'bg-red-500/10 text-red-500' : 'bg-emerald-500/10 text-emerald-600'}`}>{order.recordStatus === 'DELETED' ? 'Borrada' : order.status || 'Activa'}</span>{order.deletionReason && <p className="mt-1 max-w-48 text-xs text-muted-foreground">{order.deletionReason}</p>}</td>
                        </tr>)}
                        {!loading && items.length === 0 && <tr><td colSpan={9} className="px-5 py-16 text-center text-muted-foreground">No se encontraron órdenes en este periodo.</td></tr>}
                        {loading && <tr><td colSpan={9} className="px-5 py-16 text-center text-muted-foreground">Cargando reporte…</td></tr>}
                    </tbody>
                </table>
            </div>
        </section>
    );
}
