import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';

const WA_CONFIG_KEY = 'pos_mostrador_wa_config';
const ACCOUNTS_KEY = 'pos_mostrador_accounts';

type PermissionKey =
    | 'applyDiscounts'
    | 'editPrices'
    | 'cancelSales'
    | 'viewDailyCut'
    | 'sendDailyCutWa'
    | 'adjustStock'
    | 'publishFlashOffers';

const PERMISSION_LABELS: Array<{ key: PermissionKey; label: string }> = [
    { key: 'applyDiscounts', label: 'Aplicar descuentos en caja' },
    { key: 'editPrices', label: 'Modificar precios en mostrador' },
    { key: 'cancelSales', label: 'Cancelar ventas / reembolsos' },
    { key: 'viewDailyCut', label: 'Ver corte diario de ventas' },
    { key: 'sendDailyCutWa', label: 'Enviar corte diario por WhatsApp' },
    { key: 'adjustStock', label: 'Ajustar stock desde kiosko' },
    { key: 'publishFlashOffers', label: 'Publicar ofertas relámpago' },
];

type MostradorAccount = {
    id: string;
    name: string;
    username: string;
    pin: string;
    active: boolean;
    permissions: Record<PermissionKey, boolean>;
    createdAt: string;
};

type WaCutConfig = {
    phone: string;
    recipientName: string;
    autoSendOnClose: boolean;
    cutTime: string;
};

type PaidSale = {
    id: string;
    salesChannel: 'JEWELRY_INTERNAL' | 'RESELLER_POS';
    status: string;
    totalAmount: number;
    paidAmount?: number;
    createdAt: string;
    payments?: Array<{ amount: number; method: string }>;
};

const formatMxn = (value: number) =>
    new Intl.NumberFormat('es-MX', {
        style: 'currency',
        currency: 'MXN',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    }).format(Number.isFinite(value) ? value : 0);

const isToday = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return false;
    const now = new Date();
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
};

const defaultPermissions = (): Record<PermissionKey, boolean> => ({
    applyDiscounts: true,
    editPrices: false,
    cancelSales: false,
    viewDailyCut: true,
    sendDailyCutWa: true,
    adjustStock: true,
    publishFlashOffers: false,
});

export default function MostradorPermisos() {
    const [waConfig, setWaConfig] = useState<WaCutConfig>({
        phone: '',
        recipientName: 'Dirección Cared',
        autoSendOnClose: true,
        cutTime: '21:00',
    });
    const [accounts, setAccounts] = useState<MostradorAccount[]>([]);
    const [todaySales, setTodaySales] = useState<PaidSale[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    const [opName, setOpName] = useState('');
    const [opUser, setOpUser] = useState('');
    const [opPin, setOpPin] = useState('');
    const [opPerms, setOpPerms] = useState<Record<PermissionKey, boolean>>(defaultPermissions);

    const loadAll = useCallback(async () => {
        setLoading(true);
        try {
            const [settingsRes, salesRes] = await Promise.all([
                api.get<Record<string, string>>('/settings'),
                api.get<PaidSale[]>('/commerce/sales', { params: { status: 'PAID' } }),
            ]);
            const rawWa = settingsRes.data?.[WA_CONFIG_KEY];
            if (rawWa) {
                try {
                    const parsed = JSON.parse(rawWa);
                    setWaConfig((prev) => ({ ...prev, ...parsed }));
                } catch {
                    // keep defaults
                }
            }
            const rawAccounts = settingsRes.data?.[ACCOUNTS_KEY];
            if (rawAccounts) {
                try {
                    const parsed = JSON.parse(rawAccounts);
                    setAccounts(Array.isArray(parsed) ? parsed : []);
                } catch {
                    setAccounts([]);
                }
            }
            const paid = Array.isArray(salesRes.data) ? salesRes.data.filter((s) => isToday(s.createdAt)) : [];
            setTodaySales(paid);
        } catch (err: any) {
            setFeedback({
                type: 'err',
                text: err?.response?.data?.message || 'No se pudo cargar la configuración de Mostrador y Permisos.',
            });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadAll();
    }, [loadAll]);

    const cutSummary = useMemo(() => {
        const methods: Record<string, { amount: number; count: number }> = {
            TARJETA: { amount: 0, count: 0 },
            EFECTIVO: { amount: 0, count: 0 },
            TRANSFERENCIA: { amount: 0, count: 0 },
            OTRO: { amount: 0, count: 0 },
        };
        let mostradorTotal = 0;
        let mostradorCount = 0;
        let resellerTotal = 0;
        let resellerCount = 0;

        for (const sale of todaySales) {
            const amt = Number(sale.paidAmount ?? sale.totalAmount ?? 0);
            if (sale.salesChannel === 'RESELLER_POS') {
                resellerTotal += amt;
                resellerCount += 1;
            } else {
                mostradorTotal += amt;
                mostradorCount += 1;
            }
            const payList = Array.isArray(sale.payments) && sale.payments.length > 0 ? sale.payments : null;
            if (payList) {
                for (const p of payList) {
                    const m = String(p.method || '').toUpperCase();
                    const key = m.includes('TARJETA') || m.includes('CLIP')
                        ? 'TARJETA'
                        : m.includes('EFECTIVO')
                        ? 'EFECTIVO'
                        : m.includes('TRANS') || m.includes('SPEI')
                        ? 'TRANSFERENCIA'
                        : 'OTRO';
                    methods[key].amount += Number(p.amount || 0);
                    methods[key].count += 1;
                }
            } else {
                methods.EFECTIVO.amount += amt;
                methods.EFECTIVO.count += 1;
            }
        }

        const totalDay = mostradorTotal + resellerTotal;
        const todayStr = new Date().toISOString().slice(0, 10);
        const text = [
            `Resumen Diario de Ventas Cared (${todayStr})`,
            `Total del día: ${formatMxn(totalDay)} (${todaySales.length} ventas)`,
            `Mostrador POS: ${formatMxn(mostradorTotal)} (${mostradorCount}) · Revendedores: ${formatMxn(resellerTotal)} (${resellerCount})`,
            '',
            'Desglose por método de pago:',
            `- Tarjeta: ${formatMxn(methods.TARJETA.amount)} (${methods.TARJETA.count} ops.)`,
            `- Efectivo: ${formatMxn(methods.EFECTIVO.amount)} (${methods.EFECTIVO.count} ops.)`,
            `- Transferencia: ${formatMxn(methods.TRANSFERENCIA.amount)} (${methods.TRANSFERENCIA.count} ops.)`,
            ...(methods.OTRO.count > 0 ? [`- Otros: ${formatMxn(methods.OTRO.amount)} (${methods.OTRO.count} ops.)`] : []),
        ].join('\n');

        return { totalDay, todayStr, methods, text };
    }, [todaySales]);

    const handleSaveWa = async () => {
        setSaving(true);
        setFeedback(null);
        try {
            await api.post('/settings', { [WA_CONFIG_KEY]: JSON.stringify(waConfig) });
            setFeedback({ type: 'ok', text: 'Configuración de WhatsApp de corte diario guardada.' });
        } catch (err: any) {
            setFeedback({ type: 'err', text: err?.response?.data?.message || 'No se pudo guardar el número de WhatsApp.' });
        } finally {
            setSaving(false);
        }
    };

    const handleSendCutNow = () => {
        const digits = waConfig.phone.replace(/\D/g, '');
        if (digits.length < 10) {
            setFeedback({ type: 'err', text: 'Captura un número de WhatsApp válido antes de enviar el corte.' });
            return;
        }
        const normalized = digits.length === 10 ? `521${digits}` : digits;
        window.open(`https://wa.me/${normalized}?text=${encodeURIComponent(cutSummary.text)}`, '_blank', 'noopener,noreferrer');
    };

    const handleCreateAccount = async (e: React.FormEvent) => {
        e.preventDefault();
        const name = opName.trim();
        const username = opUser.trim().toLowerCase();
        const pin = opPin.trim();
        if (!name || !username || pin.length < 4) {
            setFeedback({ type: 'err', text: 'Captura nombre, usuario y un PIN de al menos 4 dígitos.' });
            return;
        }
        if (accounts.some((a) => a.username === username)) {
            setFeedback({ type: 'err', text: `El usuario "${username}" ya existe.` });
            return;
        }

        const nextAccounts: MostradorAccount[] = [
            {
                id: `op-${Date.now()}`,
                name,
                username,
                pin,
                active: true,
                permissions: { ...opPerms },
                createdAt: new Date().toISOString(),
            },
            ...accounts,
        ];

        setSaving(true);
        setFeedback(null);
        try {
            await api.post('/settings', { [ACCOUNTS_KEY]: JSON.stringify(nextAccounts) });
            setAccounts(nextAccounts);
            setOpName('');
            setOpUser('');
            setOpPin('');
            setOpPerms(defaultPermissions());
            setFeedback({ type: 'ok', text: `Cuenta de mostrador "${name}" creada.` });
        } catch (err: any) {
            setFeedback({ type: 'err', text: err?.response?.data?.message || 'No se pudo crear la cuenta.' });
        } finally {
            setSaving(false);
        }
    };

    const toggleAccountActive = async (id: string) => {
        const next = accounts.map((a) => (a.id === id ? { ...a, active: !a.active } : a));
        await api.post('/settings', { [ACCOUNTS_KEY]: JSON.stringify(next) });
        setAccounts(next);
    };

    const deleteAccount = async (id: string) => {
        const next = accounts.filter((a) => a.id !== id);
        await api.post('/settings', { [ACCOUNTS_KEY]: JSON.stringify(next) });
        setAccounts(next);
    };

    return (
        <div className="max-w-[1500px] mx-auto w-full px-4 sm:px-6 py-6 space-y-6">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2">
                    <p className="text-[10px] font-black uppercase tracking-[0.25em] text-muted-foreground">
                        ADMIN POS · CARED JOYERÍA
                    </p>
                    <h1 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight">
                        Mostrador POS, permisos y corte diario WhatsApp
                    </h1>
                    <p className="text-xs text-muted-foreground">
                        Administra cuentas de operadores para la pantalla touch de Cared, sus permisos y el resumen diario por WhatsApp.
                    </p>
                    <div>
                        <Link
                            to="/mostrador"
                            className="inline-flex items-center gap-2 rounded-xl bg-foreground text-background px-4 py-2 text-xs font-black hover:opacity-90"
                        >
                            <span className="material-symbols-outlined text-[16px]">storefront</span>
                            <span>Abrir Kiosko Mostrador</span>
                        </Link>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => void loadAll()}
                    disabled={loading}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card hover:bg-muted px-3.5 py-2 text-xs font-bold text-foreground cursor-pointer"
                >
                    <span className={`material-symbols-outlined text-[16px] ${loading ? 'animate-spin' : ''}`}>refresh</span>
                    <span>Refrescar</span>
                </button>
            </header>

            {feedback && (
                <div
                    className={`rounded-2xl border px-4 py-3 text-xs font-bold ${
                        feedback.type === 'ok'
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400'
                    }`}
                >
                    {feedback.text}
                </div>
            )}

            {/* Fila superior: WhatsApp corte diario + Vista previa */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <article className="lg:col-span-6 rounded-2xl border border-border bg-card p-5 space-y-4">
                    <div>
                        <h2 className="text-sm font-black text-foreground">WhatsApp asignado para resumen diario por método de pago</h2>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                            Envía el desglose diario (Tarjeta, Efectivo y Transferencia) directamente al WhatsApp de dirección.
                        </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                            <label className="text-[11px] font-bold text-muted-foreground">Número WhatsApp destino</label>
                            <input
                                type="text"
                                value={waConfig.phone}
                                onChange={(e) => setWaConfig((prev) => ({ ...prev, phone: e.target.value }))}
                                placeholder="+52644..."
                                className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-indigo-500"
                            />
                        </div>
                        <div className="space-y-1">
                            <label className="text-[11px] font-bold text-muted-foreground">Nombre destinatario</label>
                            <input
                                type="text"
                                value={waConfig.recipientName}
                                onChange={(e) => setWaConfig((prev) => ({ ...prev, recipientName: e.target.value }))}
                                placeholder="Dirección Cared"
                                className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground outline-none focus:border-indigo-500"
                            />
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <label className="inline-flex items-center gap-2 text-xs font-bold text-foreground cursor-pointer">
                            <input
                                type="checkbox"
                                checked={waConfig.autoSendOnClose}
                                onChange={(e) => setWaConfig((prev) => ({ ...prev, autoSendOnClose: e.target.checked }))}
                                className="size-4 accent-indigo-500"
                            />
                            <span>Envío automático al cierre</span>
                        </label>
                        <div className="inline-flex items-center gap-2 text-xs">
                            <span className="text-muted-foreground font-bold">Hora corte:</span>
                            <input
                                type="time"
                                value={waConfig.cutTime}
                                onChange={(e) => setWaConfig((prev) => ({ ...prev, cutTime: e.target.value }))}
                                className="rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs font-bold text-foreground"
                            />
                        </div>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                        <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleSaveWa()}
                            className="rounded-xl bg-foreground text-background px-4 py-2 text-xs font-black hover:opacity-90 cursor-pointer"
                        >
                            Guardar número WhatsApp
                        </button>
                        <button
                            type="button"
                            onClick={handleSendCutNow}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-black cursor-pointer"
                        >
                            <span className="material-symbols-outlined text-[15px]">send</span>
                            <span>Enviar corte de hoy ahora</span>
                        </button>
                    </div>
                </article>

                <article className="lg:col-span-6 rounded-2xl border border-border bg-card p-5 space-y-3">
                    <div className="flex items-center justify-between">
                        <h2 className="text-sm font-black text-foreground">Vista previa del corte de hoy ({cutSummary.todayStr})</h2>
                        <strong className="text-base font-black text-foreground tabular-nums">{formatMxn(cutSummary.totalDay)}</strong>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-xl bg-muted/40 px-3 py-2 flex items-center justify-between">
                            <span className="text-muted-foreground">Tarjeta</span>
                            <strong className="tabular-nums">{formatMxn(cutSummary.methods.TARJETA.amount)} ({cutSummary.methods.TARJETA.count})</strong>
                        </div>
                        <div className="rounded-xl bg-muted/40 px-3 py-2 flex items-center justify-between">
                            <span className="text-muted-foreground">Efectivo</span>
                            <strong className="tabular-nums">{formatMxn(cutSummary.methods.EFECTIVO.amount)} ({cutSummary.methods.EFECTIVO.count})</strong>
                        </div>
                        <div className="rounded-xl bg-muted/40 px-3 py-2 flex items-center justify-between">
                            <span className="text-muted-foreground">Transferencia</span>
                            <strong className="tabular-nums">{formatMxn(cutSummary.methods.TRANSFERENCIA.amount)} ({cutSummary.methods.TRANSFERENCIA.count})</strong>
                        </div>
                        <div className="rounded-xl bg-muted/40 px-3 py-2 flex items-center justify-between">
                            <span className="text-muted-foreground">Otros</span>
                            <strong className="tabular-nums">{formatMxn(cutSummary.methods.OTRO.amount)} ({cutSummary.methods.OTRO.count})</strong>
                        </div>
                    </div>
                    <pre className="rounded-xl border border-border bg-muted/30 p-3 text-[11px] text-muted-foreground whitespace-pre-wrap font-mono leading-relaxed">
                        {cutSummary.text}
                    </pre>
                </article>
            </section>

            {/* Fila inferior: Cuentas configuradas + Crear nueva cuenta */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <article className="lg:col-span-6 rounded-2xl border border-border bg-card p-5 space-y-4">
                    <h2 className="text-sm font-black text-foreground">
                        Cuentas de mostrador configuradas ({accounts.length})
                    </h2>
                    {accounts.length === 0 ? (
                        <p className="text-xs text-muted-foreground leading-relaxed">
                            Aún no has creado cuentas de mostrador. Crea tu primera cuenta a la derecha y elige exactamente qué permisos tendrá en el kiosko touch.
                        </p>
                    ) : (
                        <div className="space-y-3">
                            {accounts.map((acc) => {
                                const enabledLabels = PERMISSION_LABELS.filter((p) => acc.permissions?.[p.key]).map((p) => p.label);
                                return (
                                    <div key={acc.id} className="rounded-xl border border-border/80 bg-muted/20 p-3.5 space-y-2">
                                        <div className="flex items-start justify-between gap-2">
                                            <div>
                                                <strong className="text-xs font-black text-foreground">{acc.name}</strong>
                                                <span className="block text-[11px] text-muted-foreground">
                                                    Usuario: <strong>{acc.username}</strong>
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-2 text-xs">
                                                <button
                                                    type="button"
                                                    onClick={() => void toggleAccountActive(acc.id)}
                                                    className={`font-bold cursor-pointer ${
                                                        acc.active ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                                                    }`}
                                                >
                                                    {acc.active ? 'Activo' : 'Pausado'}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => void deleteAccount(acc.id)}
                                                    aria-label={`Eliminar ${acc.name}`}
                                                    className="text-muted-foreground hover:text-red-500 cursor-pointer"
                                                >
                                                    <span className="material-symbols-outlined text-[16px]">delete</span>
                                                </button>
                                            </div>
                                        </div>
                                        <div className="flex flex-wrap gap-1">
                                            {enabledLabels.map((lbl) => (
                                                <span
                                                    key={lbl}
                                                    className="rounded-md bg-background border border-border px-2 py-0.5 text-[10px] font-bold text-muted-foreground"
                                                >
                                                    {lbl}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </article>

                <form onSubmit={handleCreateAccount} className="lg:col-span-6 rounded-2xl border border-border bg-card p-5 space-y-4">
                    <h2 className="text-sm font-black text-foreground">Crear nueva cuenta de mostrador</h2>
                    <div className="space-y-1">
                        <label className="text-[11px] font-bold text-muted-foreground">Nombre del operador o caja</label>
                        <input
                            type="text"
                            maxLength={80}
                            value={opName}
                            onChange={(e) => setOpName(e.target.value)}
                            placeholder="Ej. Caja Principal · Sofía"
                            className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground outline-none focus:border-indigo-500"
                        />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                            <label className="text-[11px] font-bold text-muted-foreground">Usuario</label>
                            <input
                                type="text"
                                maxLength={40}
                                value={opUser}
                                onChange={(e) => setOpUser(e.target.value)}
                                placeholder="caja1"
                                className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground outline-none focus:border-indigo-500"
                            />
                        </div>
                        <div className="space-y-1">
                            <label className="text-[11px] font-bold text-muted-foreground">PIN / Contraseña</label>
                            <input
                                type="password"
                                maxLength={32}
                                value={opPin}
                                onChange={(e) => setOpPin(e.target.value)}
                                placeholder="Mín. 4 dígitos"
                                className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground outline-none focus:border-indigo-500"
                            />
                        </div>
                    </div>

                    <div className="border-t border-border pt-3 space-y-2">
                        <p className="text-xs font-black text-foreground">Permisos habilitados para esta cuenta</p>
                        <div className="space-y-1.5">
                            {PERMISSION_LABELS.map((perm) => (
                                <label key={perm.key} className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={opPerms[perm.key]}
                                        onChange={(e) =>
                                            setOpPerms((prev) => ({
                                                ...prev,
                                                [perm.key]: e.target.checked,
                                            }))
                                        }
                                        className="size-4 accent-indigo-500"
                                    />
                                    <span>{perm.label}</span>
                                </label>
                            ))}
                        </div>
                    </div>

                    <button
                        type="submit"
                        disabled={saving}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-foreground text-background py-2.5 px-4 text-xs font-black hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                        <span className="material-symbols-outlined text-[16px]">add</span>
                        <span>Crear cuenta de mostrador</span>
                    </button>
                </form>
            </section>
        </div>
    );
}
