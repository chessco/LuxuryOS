import React, { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { getStatusLabel } from './Orders';
import { ClientWhatsAppModal } from '../components/orders/ClientWhatsAppModal';

interface ReadyWithoutMessageItem {
    id: string;
    orderCode: string;
    type: string;
    status: string;
    clientName: string;
    clientPhone?: string | null;
    hasWhatsApp?: boolean | null;
    totalAmount: number;
    paidAmount: number;
    balance: number;
    updatedAt: string;
    createdAt: string;
    reason: 'SIN_TELEFONO' | 'MENSAJE_NO_ENVIADO';
    lastError?: string | null;
    lastAttemptAt?: string | null;
}

const dateInputValue = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const hermosilloYmd = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Hermosillo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(d);
};

const initialFilters = () => {
    const to = new Date();
    const from = new Date(to);
    from.setDate(from.getDate() - 30);
    return {
        from: dateInputValue(from),
        to: dateInputValue(to),
        type: 'ALL',
        q: '',
        includeDelivered: false,
    };
};

const money = (value?: number | null) =>
    new Intl.NumberFormat('es-MX', {
        style: 'currency',
        currency: 'MXN',
        maximumFractionDigits: 2,
    }).format(Number(value || 0));

const DANGEROUS_CSV_PREFIX = /^[\u0000-\u0020]*[=+\-@]/;
const csvCell = (value: unknown) => {
    const text = String(value ?? '');
    const safeValue = DANGEROUS_CSV_PREFIX.test(text) ? `'${text}` : text;
    return `"${safeValue.replaceAll('"', '""')}"`;
};

export default function ReadyWithoutMessageReport() {
    const [draftFilters, setDraftFilters] = useState(initialFilters);
    const [appliedFilters, setAppliedFilters] = useState(initialFilters);
    const [items, setItems] = useState<ReadyWithoutMessageItem[]>([]);
    const [summary, setSummary] = useState({ totalReady: 0, withoutMessage: 0, noPhone: 0 });
    const [loading, setLoading] = useState(true);
    const [sendingId, setSendingId] = useState<string | null>(null);
    const [verifying, setVerifying] = useState(false);
    const [chatItem, setChatItem] = useState<ReadyWithoutMessageItem | null>(null);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
    const requestIdRef = useRef(0);

    const load = useCallback(async () => {
        const reqId = ++requestIdRef.current;
        setLoading(true);
        try {
            const res = await api.get('/kanban/reports/ready-without-message', {
                params: {
                    from: appliedFilters.from,
                    to: appliedFilters.to,
                    type: appliedFilters.type,
                    q: appliedFilters.q || undefined,
                    includeDelivered: appliedFilters.includeDelivered ? 'true' : 'false',
                },
            });
            if (reqId !== requestIdRef.current) return;
            const rawItems: ReadyWithoutMessageItem[] = Array.isArray(res.data?.items) ? res.data.items : [];
            const filteredItems = rawItems.filter((item) => {
                const ymd = hermosilloYmd(item.updatedAt);
                if (!ymd) return true;
                if (appliedFilters.from && ymd < appliedFilters.from) return false;
                if (appliedFilters.to && ymd > appliedFilters.to) return false;
                return true;
            });
            setItems(filteredItems);
            setSummary(res.data?.summary || { totalReady: 0, withoutMessage: 0, noPhone: 0 });
        } catch (err: any) {
            if (reqId !== requestIdRef.current) return;
            setFeedback({
                type: 'err',
                text: err?.response?.data?.message || 'No se pudo cargar el reporte de órdenes terminadas sin mensaje.',
            });
        } finally {
            if (reqId === requestIdRef.current) {
                setLoading(false);
            }
        }
    }, [appliedFilters]);

    useEffect(() => {
        void load();
    }, [load]);

    const handleSubmit = (e: FormEvent) => {
        e.preventDefault();
        setAppliedFilters({ ...draftFilters });
    };

    const handleSendWhatsApp = async (item: ReadyWithoutMessageItem) => {
        setSendingId(item.id);
        setFeedback(null);
        try {
            const res = await api.post(`/kanban/orders/${item.id}/resend-ready-whatsapp`);
            if (res.data?.success === false) {
                setFeedback({
                    type: 'err',
                    text: `${item.orderCode}: ${res.data?.reason || res.data?.error || 'No se pudo enviar el WhatsApp.'}`,
                });
                await load();
            } else {
                setFeedback({
                    type: 'ok',
                    text: `Mensaje de pieza terminada enviado por WhatsApp para ${item.orderCode}.`,
                });
                await load();
            }
        } catch (err: any) {
            setFeedback({
                type: 'err',
                text: err?.response?.data?.message || `Error al enviar WhatsApp para ${item.orderCode}.`,
            });
        } finally {
            setSendingId(null);
        }
    };

    const handleVerifyWhatsApp = async () => {
        const phones = Array.from(
            new Set(
                items
                    .map((i) => String(i.clientPhone || '').trim())
                    .filter(Boolean),
            ),
        );
        if (phones.length === 0) return;
        setVerifying(true);
        setFeedback(null);
        try {
            const res = await api.post('/kanban/reports/ready-without-message/verify', { phones });
            const checked = Number(res.data?.checked || 0);
            const confirmed = Number(res.data?.confirmed || 0);
            setFeedback({
                type: 'ok',
                text:
                    confirmed > 0
                        ? `Verificación completada: ${confirmed} de ${checked} mensajes previos sí estaban enviados en WhatsApp y se actualizaron.`
                        : `Verificación completada (${checked} mensajes revisados): no se encontraron envíos confirmados en WhatsApp Web para estas órdenes.`,
            });
            await load();
        } catch (err: any) {
            setFeedback({
                type: 'err',
                text: err?.response?.data?.message || 'No se pudo verificar el historial con WhatsApp Web.',
            });
        } finally {
            setVerifying(false);
        }
    };

    const exportCsv = () => {
        const headers = ['Orden', 'Tipo', 'Status', 'Cliente', 'Teléfono', 'Total', 'Saldo', 'Motivo', 'Último Error', 'Actualizada'];
        const rows = items.map((i) => [
            i.orderCode,
            i.type,
            getStatusLabel(i.status),
            i.clientName,
            i.clientPhone || '',
            i.totalAmount,
            i.balance,
            i.reason === 'SIN_TELEFONO' ? 'Sin teléfono válido' : 'Mensaje no enviado',
            i.lastError || '',
            new Date(i.updatedAt).toLocaleString('es-MX'),
        ]);
        const csv = `\uFEFF${[headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `ordenes-terminadas-sin-mensaje-${appliedFilters.from}-${appliedFilters.to}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-600 dark:text-amber-400">
                        Reportes · Seguimiento WhatsApp
                    </p>
                    <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground">
                        Órdenes Terminadas sin Mensaje Enviado
                    </h1>
                    <p className="text-sm text-muted-foreground mt-1">
                        Detecta órdenes marcadas como terminadas que no tienen confirmación de envío de WhatsApp al cliente.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={handleVerifyWhatsApp}
                        disabled={verifying || items.every((i) => !i.clientPhone)}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 text-sm font-bold hover:bg-emerald-600/20 transition disabled:opacity-40 cursor-pointer"
                    >
                        <span className="material-symbols-outlined text-[18px]">fact_check</span>
                        {verifying ? 'Verificando...' : 'Verificar con WhatsApp'}
                    </button>
                    <button
                        type="button"
                        onClick={exportCsv}
                        disabled={items.length === 0}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border bg-card text-sm font-bold hover:bg-muted transition disabled:opacity-40 cursor-pointer"
                    >
                        <span className="material-symbols-outlined text-[18px]">download</span>
                        Exportar CSV
                    </button>
                </div>
            </div>

            {feedback && (
                <div
                    className={`rounded-xl px-4 py-3 text-sm border ${
                        feedback.type === 'ok'
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                    }`}
                >
                    {feedback.text}
                </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-2xl border border-border bg-card p-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Órdenes terminadas</p>
                    <p className="text-3xl font-black mt-1">{summary.totalReady}</p>
                </div>
                <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">Sin mensaje enviado</p>
                    <p className="text-3xl font-black mt-1 text-amber-600 dark:text-amber-400">{summary.withoutMessage}</p>
                </div>
                <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">Sin teléfono válido</p>
                    <p className="text-3xl font-black mt-1 text-rose-600 dark:text-rose-400">{summary.noPhone}</p>
                </div>
            </div>

            <form onSubmit={handleSubmit} className="rounded-2xl border border-border bg-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
                <label className="grid gap-1 text-xs text-muted-foreground">
                    <span>Desde</span>
                    <input
                        type="date"
                        value={draftFilters.from}
                        onChange={(e) => {
                            const next = { ...draftFilters, from: e.target.value };
                            setDraftFilters(next);
                            setAppliedFilters(next);
                        }}
                        className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                    />
                </label>
                <label className="grid gap-1 text-xs text-muted-foreground">
                    <span>Hasta</span>
                    <input
                        type="date"
                        value={draftFilters.to}
                        onChange={(e) => {
                            const next = { ...draftFilters, to: e.target.value };
                            setDraftFilters(next);
                            setAppliedFilters(next);
                        }}
                        className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                    />
                </label>
                <label className="grid gap-1 text-xs text-muted-foreground">
                    <span>Tipo</span>
                    <select
                        value={draftFilters.type}
                        onChange={(e) => {
                            const next = { ...draftFilters, type: e.target.value };
                            setDraftFilters(next);
                            setAppliedFilters(next);
                        }}
                        className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                    >
                        <option value="ALL">Todos</option>
                        <option value="REPAIR">Reparación</option>
                        <option value="MANUFACTURE">Fabricación</option>
                        <option value="DESIGN">Diseño</option>
                        <option value="LASER">Láser</option>
                        <option value="STANDARD">Venta</option>
                    </select>
                </label>
                <label className="grid gap-1 text-xs text-muted-foreground">
                    <span>Buscar</span>
                    <input value={draftFilters.q} onChange={(e) => setDraftFilters({ ...draftFilters, q: e.target.value })} placeholder="Orden, cliente o tel..." className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground" />
                </label>
                <label className="flex items-center gap-2 text-xs text-foreground pb-2.5 cursor-pointer">
                    <input
                        type="checkbox"
                        checked={draftFilters.includeDelivered}
                        onChange={(e) => {
                            const next = { ...draftFilters, includeDelivered: e.target.checked };
                            setDraftFilters(next);
                            setAppliedFilters(next);
                        }}
                    />
                    Incluir entregadas
                </label>
                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            const today = dateInputValue(new Date());
                            const next = { ...draftFilters, from: today, to: today };
                            setDraftFilters(next);
                            setAppliedFilters(next);
                        }}
                        className="rounded-xl border border-border bg-background hover:bg-muted font-bold text-xs py-2.5 px-3 cursor-pointer"
                    >
                        Hoy
                    </button>
                    <button type="submit" className="flex-1 rounded-xl bg-foreground text-background font-bold text-sm py-2.5 px-4 hover:opacity-90 cursor-pointer">
                        Filtrar
                    </button>
                </div>
            </form>

            <div className="rounded-2xl border border-border bg-card overflow-x-auto">
                <table className="w-full text-sm">
                    <thead className="bg-muted/60 text-[11px] font-black uppercase tracking-wider text-muted-foreground">
                        <tr>
                            <th className="text-left px-4 py-3">Orden</th>
                            <th className="text-left px-3 py-3">Cliente</th>
                            <th className="text-left px-3 py-3">Teléfono</th>
                            <th className="text-left px-3 py-3">Status</th>
                            <th className="text-right px-3 py-3">Saldo</th>
                            <th className="text-left px-3 py-3">Motivo</th>
                            <th className="text-left px-3 py-3">Terminada / Act.</th>
                            <th className="text-right px-4 py-3">Acción</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                        {loading ? (
                            <tr>
                                <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                                    Cargando órdenes terminadas sin mensaje...
                                </td>
                            </tr>
                        ) : items.length === 0 ? (
                            <tr>
                                <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                                    ¡Excelente! Todas las órdenes terminadas en este rango tienen mensaje enviado.
                                </td>
                            </tr>
                        ) : (
                            items.map((item) => (
                                <tr key={item.id} className="hover:bg-muted/30">
                                    <td className="px-4 py-3 font-mono font-black">
                                        <Link to={`/orders/${item.id}`} className="text-indigo-600 dark:text-indigo-400 hover:underline">
                                            {item.orderCode}
                                        </Link>
                                        <span className="block text-[10px] font-sans text-muted-foreground">{item.type}</span>
                                    </td>
                                    <td className="px-3 py-3 font-semibold">{item.clientName}</td>
                                    <td className="px-3 py-3 font-mono text-xs">
                                        <div>{item.clientPhone || '—'}</div>
                                        {item.clientPhone && (
                                            <span
                                                className={`inline-block mt-1 px-1.5 py-0.5 rounded text-[9px] font-sans font-black uppercase tracking-wider ${
                                                    item.hasWhatsApp === true
                                                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                                        : item.hasWhatsApp === false
                                                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                                        : 'bg-muted text-muted-foreground'
                                                }`}
                                            >
                                                {item.hasWhatsApp === true
                                                    ? 'Con WhatsApp'
                                                    : item.hasWhatsApp === false
                                                    ? 'Sin WhatsApp'
                                                    : 'Sin verificar'}
                                            </span>
                                        )}
                                    </td>
                                    <td className="px-3 py-3">
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                                            {getStatusLabel(item.status)}
                                        </span>
                                    </td>
                                    <td className="px-3 py-3 text-right font-mono">{money(item.balance)}</td>
                                    <td className="px-3 py-3">
                                        <span
                                            className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                                item.reason === 'SIN_TELEFONO'
                                                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                                    : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                            }`}
                                        >
                                            {item.reason === 'SIN_TELEFONO' ? 'Sin teléfono' : 'Sin mensaje'}
                                        </span>
                                        {item.lastError && <p className="text-[11px] text-rose-500 mt-0.5">{item.lastError}</p>}
                                    </td>
                                    <td className="px-3 py-3 text-xs text-muted-foreground">
                                        {new Date(item.updatedAt).toLocaleDateString('es-MX', {
                                            timeZone: 'America/Hermosillo',
                                            day: '2-digit',
                                            month: '2-digit',
                                            year: 'numeric',
                                        })}
                                    </td>
                                    <td className="px-4 py-3 text-right">
                                        <div className="inline-flex items-center justify-end gap-2">
                                            <button
                                                type="button"
                                                disabled={!item.clientPhone}
                                                onClick={() => setChatItem(item)}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-foreground text-xs font-bold disabled:opacity-40 cursor-pointer"
                                                title="Ver conversación de WhatsApp"
                                            >
                                                <span className="material-symbols-outlined text-[15px]">chat</span>
                                                Ver WhatsApp
                                            </button>
                                            <button
                                                type="button"
                                                disabled={sendingId === item.id || item.reason === 'SIN_TELEFONO'}
                                                onClick={() => handleSendWhatsApp(item)}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                                            >
                                                <span className="material-symbols-outlined text-[15px]">send</span>
                                                {sendingId === item.id ? 'Enviando...' : 'Enviar WhatsApp'}
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            <ClientWhatsAppModal
                isOpen={Boolean(chatItem)}
                onClose={() => setChatItem(null)}
                client={
                    chatItem
                        ? {
                              name: chatItem.clientName,
                              phone: chatItem.clientPhone || undefined,
                          }
                        : null
                }
                orderId={chatItem?.id}
                orderCode={chatItem?.orderCode}
            />
        </div>
    );
}
