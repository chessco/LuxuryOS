import React, { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../services/api';
import { UsersService } from '../services/users.service';

export type PromoDiscountType = 'PERCENT' | 'FIXED';
export type PromoCommissionMode = 'NONE' | 'USER' | 'EXTERNAL';

export interface PromoCodeRecord {
    id: string;
    code: string;
    description: string;
    discountType: PromoDiscountType;
    discountValue: number;
    minPurchaseMxn: number;
    pointsMultiplier: number;
    bonusPoints: number;
    categoryFilter: string;
    productIdFilter: string;
    minInventoryDays: number;
    startsAt: string;
    endsAt: string;
    commissionMode: PromoCommissionMode;
    commissionUserId: string;
    commissionUserName: string;
    commissionExternalName: string;
    commissionPercent: number;
    active: boolean;
    createdAt: string;
}

type AdminProduct = {
    id: string;
    sku: string;
    name: string;
    category?: string | null;
    stockOnHand: number;
    status: string;
    createdAt?: string;
};

type StaffUser = {
    id: string;
    name?: string | null;
    email: string;
    role: string;
    isActive?: boolean;
};

const PROMO_CODES_SETTING_KEY = 'pos_promo_codes';

const daysInInventory = (createdAt?: string) => {
    if (!createdAt) return 0;
    const ms = Date.now() - new Date(createdAt).getTime();
    return Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 86_400_000) : 0;
};

const toLocalDateTimeInput = (date: Date) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const emptyDraft = (): Omit<PromoCodeRecord, 'id' | 'active' | 'createdAt'> => ({
    code: '',
    description: '',
    discountType: 'PERCENT',
    discountValue: 15,
    minPurchaseMxn: 0,
    pointsMultiplier: 1,
    bonusPoints: 0,
    categoryFilter: 'ALL',
    productIdFilter: 'ALL',
    minInventoryDays: 0,
    startsAt: '',
    endsAt: '',
    commissionMode: 'NONE',
    commissionUserId: '',
    commissionUserName: '',
    commissionExternalName: '',
    commissionPercent: 0,
});

export default function PromoCodes() {
    const [promos, setPromos] = useState<PromoCodeRecord[]>([]);
    const [products, setProducts] = useState<AdminProduct[]>([]);
    const [staffUsers, setStaffUsers] = useState<StaffUser[]>([]);
    const [draft, setDraft] = useState(emptyDraft);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    const loadAll = useCallback(async () => {
        setLoading(true);
        try {
            const [settingsRes, prodRes, usersList] = await Promise.all([
                api.get<Record<string, string>>('/settings'),
                api.get<AdminProduct[]>('/commerce/products'),
                UsersService.getAll().catch(() => []),
            ]);
            const rawPromos = settingsRes.data?.[PROMO_CODES_SETTING_KEY];
            if (rawPromos) {
                try {
                    const parsed = JSON.parse(rawPromos);
                    setPromos(Array.isArray(parsed) ? parsed : []);
                } catch {
                    setPromos([]);
                }
            } else {
                setPromos([]);
            }
            setProducts(Array.isArray(prodRes.data) ? prodRes.data : []);
            const eligibleStaff = (Array.isArray(usersList) ? usersList : []).filter(
                (u: StaffUser) => u.isActive !== false && u.role !== 'REVENDEDOR' && u.role !== 'SYSTEM_ADMIN',
            );
            setStaffUsers(eligibleStaff);
        } catch (err: any) {
            setFeedback({
                type: 'err',
                text: err?.response?.data?.message || 'No se pudieron cargar los códigos promocionales.',
            });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadAll();
    }, [loadAll]);

    const activeProducts = useMemo(
        () => products.filter((p) => String(p.status).toUpperCase() === 'ACTIVE'),
        [products],
    );

    const categories = useMemo(() => {
        const set = new Set<string>();
        for (const p of activeProducts) {
            const c = String(p.category || '').trim();
            if (c) set.add(c);
        }
        return Array.from(set).sort();
    }, [activeProducts]);

    const qualifyingProducts = useMemo(() => {
        return activeProducts.filter((p) => {
            if (draft.categoryFilter !== 'ALL' && String(p.category || '').trim() !== draft.categoryFilter) {
                return false;
            }
            if (draft.productIdFilter !== 'ALL' && p.id !== draft.productIdFilter) {
                return false;
            }
            if (draft.minInventoryDays > 0 && daysInInventory(p.createdAt) < draft.minInventoryDays) {
                return false;
            }
            return true;
        });
    }, [activeProducts, draft.categoryFilter, draft.productIdFilter, draft.minInventoryDays]);

    const persistPromos = async (nextList: PromoCodeRecord[]) => {
        setSaving(true);
        setFeedback(null);
        try {
            await api.post('/settings', {
                [PROMO_CODES_SETTING_KEY]: JSON.stringify(nextList),
            });
            setPromos(nextList);
            return true;
        } catch (err: any) {
            setFeedback({
                type: 'err',
                text: err?.response?.data?.message || 'No se pudo guardar en el servidor.',
            });
            return false;
        } finally {
            setSaving(false);
        }
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        const cleanCode = draft.code.trim().toUpperCase().replace(/\s+/g, '');
        if (!cleanCode) {
            setFeedback({ type: 'err', text: 'Ingresa el código promocional (ej. ROTACION25).' });
            return;
        }
        const duplicate = promos.find((p) => p.code === cleanCode && p.id !== editingId);
        if (duplicate) {
            setFeedback({ type: 'err', text: `Ya existe un código llamado ${cleanCode}.` });
            return;
        }

        const matchedStaff = staffUsers.find((u) => u.id === draft.commissionUserId);
        const record: PromoCodeRecord = {
            id: editingId || `promo-${Date.now()}`,
            code: cleanCode,
            description: draft.description.trim(),
            discountType: draft.discountType,
            discountValue: Math.max(0, Number(draft.discountValue) || 0),
            minPurchaseMxn: Math.max(0, Number(draft.minPurchaseMxn) || 0),
            pointsMultiplier: Math.max(1, Math.min(5, Number(draft.pointsMultiplier) || 1)),
            bonusPoints: Math.max(0, Number(draft.bonusPoints) || 0),
            categoryFilter: draft.categoryFilter,
            productIdFilter: draft.productIdFilter,
            minInventoryDays: Math.max(0, Number(draft.minInventoryDays) || 0),
            startsAt: draft.startsAt,
            endsAt: draft.endsAt,
            commissionMode: draft.commissionMode,
            commissionUserId: draft.commissionMode === 'USER' ? draft.commissionUserId : '',
            commissionUserName: draft.commissionMode === 'USER' ? (matchedStaff?.name || matchedStaff?.email || '') : '',
            commissionExternalName: draft.commissionMode === 'EXTERNAL' ? draft.commissionExternalName.trim() : '',
            commissionPercent: draft.commissionMode === 'NONE' ? 0 : Math.max(0, Number(draft.commissionPercent) || 0),
            active: editingId ? (promos.find((p) => p.id === editingId)?.active ?? true) : true,
            createdAt: editingId ? (promos.find((p) => p.id === editingId)?.createdAt || new Date().toISOString()) : new Date().toISOString(),
        };

        const nextList = editingId
            ? promos.map((p) => (p.id === editingId ? record : p))
            : [record, ...promos];

        const ok = await persistPromos(nextList);
        if (ok) {
            setFeedback({
                type: 'ok',
                text: editingId ? `Código ${cleanCode} actualizado.` : `Código ${cleanCode} guardado.`,
            });
            setEditingId(null);
            setDraft(emptyDraft());
        }
    };

    const applyVigenciaPreset = (hours: number | null) => {
        if (hours === null) {
            setDraft((prev) => ({ ...prev, startsAt: '', endsAt: '' }));
            return;
        }
        const start = new Date();
        const end = new Date(start.getTime() + hours * 3_600_000);
        setDraft((prev) => ({
            ...prev,
            startsAt: toLocalDateTimeInput(start),
            endsAt: toLocalDateTimeInput(end),
        }));
    };

    const startEdit = (promo: PromoCodeRecord) => {
        setEditingId(promo.id);
        setDraft({
            code: promo.code,
            description: promo.description,
            discountType: promo.discountType,
            discountValue: promo.discountValue,
            minPurchaseMxn: promo.minPurchaseMxn,
            pointsMultiplier: promo.pointsMultiplier,
            bonusPoints: promo.bonusPoints,
            categoryFilter: promo.categoryFilter,
            productIdFilter: promo.productIdFilter,
            minInventoryDays: promo.minInventoryDays,
            startsAt: promo.startsAt,
            endsAt: promo.endsAt,
            commissionMode: promo.commissionMode,
            commissionUserId: promo.commissionUserId,
            commissionUserName: promo.commissionUserName,
            commissionExternalName: promo.commissionExternalName,
            commissionPercent: promo.commissionPercent,
        });
        setFeedback(null);
    };

    const toggleActive = async (id: string) => {
        const nextList = promos.map((p) => (p.id === id ? { ...p, active: !p.active } : p));
        await persistPromos(nextList);
    };

    const deletePromo = async (id: string) => {
        const nextList = promos.filter((p) => p.id !== id);
        const ok = await persistPromos(nextList);
        if (ok && editingId === id) {
            setEditingId(null);
            setDraft(emptyDraft());
        }
    };

    return (
        <div className="max-w-[1400px] mx-auto w-full px-4 sm:px-6 py-6 space-y-6">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.25em] text-muted-foreground">
                        POS · CARED JOYERÍA
                    </p>
                    <h1 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight">
                        Creador de códigos promocionales
                    </h1>
                    <p className="text-xs text-muted-foreground mt-1">
                        Configura descuentos por categorías, piezas específicas, días en inventario para acelerar rotación, vigencia exacta y comisiones por empleado o beneficiario.
                    </p>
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

            <form onSubmit={handleSave} className="rounded-2xl border border-border bg-card p-5 space-y-5 shadow-xs">
                <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
                    <div className="flex items-center gap-2 text-sm font-black text-foreground">
                        <span className="material-symbols-outlined text-[18px]">sell</span>
                        <span>{editingId ? 'Editar código promocional' : 'Configurar nuevo código o editar existente'}</span>
                    </div>
                    {editingId && (
                        <button
                            type="button"
                            onClick={() => {
                                setEditingId(null);
                                setDraft(emptyDraft());
                            }}
                            className="text-xs font-bold text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                            Cancelar edición
                        </button>
                    )}
                </div>

                {/* Fila principal */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-3 space-y-1">
                        <label className="text-[11px] font-bold text-muted-foreground">Código promocional</label>
                        <input
                            type="text"
                            maxLength={32}
                            value={draft.code}
                            onChange={(e) => setDraft((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))}
                            placeholder="EJ. ROTACION25"
                            className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs font-black uppercase text-foreground outline-none focus:border-indigo-500"
                        />
                    </div>
                    <div className="sm:col-span-4 space-y-1">
                        <label className="text-[11px] font-bold text-muted-foreground">Descripción visible</label>
                        <input
                            type="text"
                            maxLength={140}
                            value={draft.description}
                            onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
                            placeholder="Ej. 15% OFF en piezas de rotación"
                            className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground outline-none focus:border-indigo-500"
                        />
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                        <label className="text-[11px] font-bold text-muted-foreground">Tipo</label>
                        <select
                            value={draft.discountType}
                            onChange={(e) => setDraft((prev) => ({ ...prev, discountType: e.target.value as PromoDiscountType }))}
                            className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-indigo-500"
                        >
                            <option value="PERCENT">Porcentaje (%)</option>
                            <option value="FIXED">Monto fijo ($)</option>
                        </select>
                    </div>
                    <div className="sm:col-span-1 space-y-1">
                        <label className="text-[11px] font-bold text-muted-foreground">
                            {draft.discountType === 'PERCENT' ? '%' : '$'}
                        </label>
                        <input
                            type="number"
                            min="0"
                            step="any"
                            value={draft.discountValue}
                            onChange={(e) => setDraft((prev) => ({ ...prev, discountValue: Number(e.target.value) }))}
                            className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs font-black text-foreground outline-none focus:border-indigo-500 tabular-nums"
                        />
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                        <label className="text-[11px] font-bold text-muted-foreground">Compra mín. MXN</label>
                        <input
                            type="number"
                            min="0"
                            step="any"
                            value={draft.minPurchaseMxn}
                            onChange={(e) => setDraft((prev) => ({ ...prev, minPurchaseMxn: Number(e.target.value) }))}
                            className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs font-black text-foreground outline-none focus:border-indigo-500 tabular-nums"
                        />
                    </div>
                </div>

                {/* Beneficios 40 Aniversario */}
                <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-black text-foreground">
                        <span className="material-symbols-outlined text-[16px]">workspace_premium</span>
                        <span>Beneficios de puntos 40 Aniversario (combinables con descuento)</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                        <div className="space-y-1.5">
                            <span className="text-[11px] font-bold text-muted-foreground block">
                                Multiplicador de puntos (2x doble · 3x triple)
                            </span>
                            <div className="flex items-center gap-1.5">
                                {[1, 2, 3, 4, 5].map((mult) => (
                                    <button
                                        key={mult}
                                        type="button"
                                        onClick={() => setDraft((prev) => ({ ...prev, pointsMultiplier: mult }))}
                                        className={`px-3.5 py-2 rounded-xl text-xs font-black transition-colors cursor-pointer ${
                                            draft.pointsMultiplier === mult
                                                ? 'bg-foreground text-background'
                                                : 'bg-background border border-border text-muted-foreground hover:text-foreground'
                                        }`}
                                    >
                                        {mult}x
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-[11px] font-bold text-muted-foreground block">Puntos extra fijos (+)</label>
                            <input
                                type="number"
                                min="0"
                                step="1"
                                value={draft.bonusPoints}
                                onChange={(e) => setDraft((prev) => ({ ...prev, bonusPoints: Number(e.target.value) }))}
                                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-black text-foreground outline-none focus:border-indigo-500 tabular-nums"
                            />
                        </div>
                    </div>
                </div>

                {/* Alcance de inventario y rotación */}
                <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="text-xs font-black text-foreground">Alcance basado en el inventario y filtro de rotación</h2>
                            <p className="text-[11px] text-muted-foreground">
                                Si el ticket mezcla piezas elegibles y no elegibles, el descuento se aplica solo a las calificadas.
                            </p>
                        </div>
                        <strong className="text-xs font-black text-foreground tabular-nums">
                            {qualifyingProducts.length} de {activeProducts.length} piezas califican hoy
                        </strong>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="space-y-1">
                            <label className="text-[11px] font-bold text-muted-foreground">Categorías del inventario</label>
                            <select
                                value={draft.categoryFilter}
                                onChange={(e) => setDraft((prev) => ({ ...prev, categoryFilter: e.target.value }))}
                                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-indigo-500"
                            >
                                <option value="ALL">Todas las categorías del inventario</option>
                                {categories.map((c) => (
                                    <option key={c} value={c}>{c}</option>
                                ))}
                            </select>
                        </div>
                        <div className="space-y-1">
                            <label className="text-[11px] font-bold text-muted-foreground">Piezas específicas del inventario</label>
                            <select
                                value={draft.productIdFilter}
                                onChange={(e) => setDraft((prev) => ({ ...prev, productIdFilter: e.target.value }))}
                                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-indigo-500"
                            >
                                <option value="ALL">Sin restricción de pieza específica</option>
                                {activeProducts.map((p) => (
                                    <option key={p.id} value={p.id}>{p.sku} · {p.name}</option>
                                ))}
                            </select>
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-[11px] font-bold text-muted-foreground block">
                                Tiempo mínimo en inventario (rotación)
                            </label>
                            <div className="flex items-center gap-1.5 flex-wrap">
                                {[0, 30, 45, 60, 90].map((days) => (
                                    <button
                                        key={days}
                                        type="button"
                                        onClick={() => setDraft((prev) => ({ ...prev, minInventoryDays: days }))}
                                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                                            draft.minInventoryDays === days
                                                ? 'bg-foreground text-background'
                                                : 'bg-background border border-border text-muted-foreground hover:text-foreground'
                                        }`}
                                    >
                                        {days === 0 ? 'Sin filtro' : `${days}+ d`}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    <div className="rounded-xl border border-border/60 bg-background/70 px-3 py-2.5 text-[11px] text-muted-foreground">
                        <strong className="text-foreground block mb-1">Vista previa de piezas que recibirán el descuento:</strong>
                        {qualifyingProducts.length === 0
                            ? 'Ninguna pieza activa cumple los filtros actuales.'
                            : qualifyingProducts
                                  .slice(0, 12)
                                  .map((p) => `${p.name} (${daysInInventory(p.createdAt)}d)`)
                                  .join(' · ') + (qualifyingProducts.length > 12 ? ` · +${qualifyingProducts.length - 12} más` : '')}
                    </div>
                </div>

                {/* Vigencia */}
                <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-black text-foreground">
                            <span className="material-symbols-outlined text-[16px]">event</span>
                            <span>Vigencia (fecha y hora de inicio y fin)</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                            {[
                                { label: 'Flash 24 h', hours: 24 },
                                { label: '7 días', hours: 24 * 7 },
                                { label: '30 días', hours: 24 * 30 },
                                { label: 'Sin límite', hours: null },
                            ].map((preset) => (
                                <button
                                    key={preset.label}
                                    type="button"
                                    onClick={() => applyVigenciaPreset(preset.hours)}
                                    className="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-muted text-[11px] font-bold text-foreground cursor-pointer"
                                >
                                    {preset.label}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                            <label className="text-[11px] font-bold text-muted-foreground">Fecha y hora de inicio (opcional)</label>
                            <input
                                type="datetime-local"
                                value={draft.startsAt}
                                onChange={(e) => setDraft((prev) => ({ ...prev, startsAt: e.target.value }))}
                                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-indigo-500"
                            />
                        </div>
                        <div className="space-y-1">
                            <label className="text-[11px] font-bold text-muted-foreground">Fecha y hora de fin (opcional)</label>
                            <input
                                type="datetime-local"
                                value={draft.endsAt}
                                onChange={(e) => setDraft((prev) => ({ ...prev, endsAt: e.target.value }))}
                                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-indigo-500"
                            />
                        </div>
                    </div>
                </div>

                {/* Comisiones */}
                <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-3">
                    <div>
                        <h2 className="text-xs font-black text-foreground">Asignación de comisiones por venta</h2>
                        <p className="text-[11px] text-muted-foreground">
                            Asigna este código a un empleado o a un beneficiario externo con porcentaje de comisión sobre venta neta.
                        </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {[
                            { id: 'NONE' as PromoCommissionMode, label: 'Sin comisión asignada' },
                            { id: 'USER' as PromoCommissionMode, label: 'Empleado (cuenta Cared)' },
                            { id: 'EXTERNAL' as PromoCommissionMode, label: 'Beneficiario / Nombre libre' },
                        ].map((mode) => (
                            <button
                                key={mode.id}
                                type="button"
                                onClick={() => setDraft((prev) => ({ ...prev, commissionMode: mode.id }))}
                                className={`rounded-xl border px-3 py-2.5 text-xs font-bold text-left transition-colors cursor-pointer ${
                                    draft.commissionMode === mode.id
                                        ? 'border-foreground bg-background text-foreground'
                                        : 'border-border bg-background/60 text-muted-foreground hover:text-foreground'
                                }`}
                            >
                                {mode.label}
                            </button>
                        ))}
                    </div>

                    {draft.commissionMode !== 'NONE' && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                            {draft.commissionMode === 'USER' ? (
                                <div className="sm:col-span-2 space-y-1">
                                    <label className="text-[11px] font-bold text-muted-foreground">Empleado</label>
                                    <select
                                        value={draft.commissionUserId}
                                        onChange={(e) => setDraft((prev) => ({ ...prev, commissionUserId: e.target.value }))}
                                        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-indigo-500"
                                    >
                                        <option value="">Seleccionar empleado…</option>
                                        {staffUsers.map((u) => (
                                            <option key={u.id} value={u.id}>
                                                {u.name || u.email} ({u.role})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            ) : (
                                <div className="sm:col-span-2 space-y-1">
                                    <label className="text-[11px] font-bold text-muted-foreground">Nombre del beneficiario / campaña</label>
                                    <input
                                        type="text"
                                        maxLength={120}
                                        value={draft.commissionExternalName}
                                        onChange={(e) => setDraft((prev) => ({ ...prev, commissionExternalName: e.target.value }))}
                                        placeholder="Ej. Embajadora Cared / Campaña local"
                                        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-indigo-500"
                                    />
                                </div>
                            )}
                            <div className="space-y-1">
                                <label className="text-[11px] font-bold text-muted-foreground">Comisión (%)</label>
                                <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    step="0.5"
                                    value={draft.commissionPercent}
                                    onChange={(e) => setDraft((prev) => ({ ...prev, commissionPercent: Number(e.target.value) }))}
                                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-black text-foreground outline-none focus:border-indigo-500 tabular-nums"
                                />
                            </div>
                        </div>
                    )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs font-bold">
                        {feedback && (
                            <span className={feedback.type === 'ok' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}>
                                {feedback.text}
                            </span>
                        )}
                    </div>
                    <button
                        type="submit"
                        disabled={saving}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-foreground text-background px-5 py-2.5 text-xs font-black hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                        <span className="material-symbols-outlined text-[16px]">add</span>
                        <span>{saving ? 'Guardando…' : editingId ? 'Actualizar código promocional' : 'Guardar código promocional'}</span>
                    </button>
                </div>
            </form>

            {/* Tabla de códigos registrados */}
            <section className="rounded-2xl border border-border bg-card overflow-hidden">
                <div className="px-5 py-4 border-b border-border">
                    <h2 className="text-sm font-black text-foreground">
                        Códigos promocionales registrados ({promos.length})
                    </h2>
                    <p className="text-[11px] text-muted-foreground">
                        Incluye alcance de inventario, vigencia y comisión asignada.
                    </p>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                        <thead className="bg-muted/40 border-b border-border text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                            <tr>
                                <th className="py-3 px-4">Código y beneficio</th>
                                <th className="py-3 px-4">Alcance / Rotación</th>
                                <th className="py-3 px-4">Vigencia</th>
                                <th className="py-3 px-4">Comisión</th>
                                <th className="py-3 px-4 text-right">Acciones</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                            {promos.length === 0 ? (
                                <tr>
                                    <td colSpan={5} className="py-8 text-center text-muted-foreground">
                                        Aún no hay códigos promocionales registrados.
                                    </td>
                                </tr>
                            ) : (
                                promos.map((promo) => {
                                    const benefitLabel =
                                        promo.discountType === 'PERCENT'
                                            ? `${promo.discountValue}% OFF`
                                            : `$${promo.discountValue} MXN OFF`;
                                    const scopeParts = [
                                        promo.categoryFilter === 'ALL' ? 'Todo el catálogo' : `Cat: ${promo.categoryFilter}`,
                                        promo.minInventoryDays > 0 ? `${promo.minInventoryDays}+ días inv.` : null,
                                        promo.minPurchaseMxn > 0 ? `Mín. $${promo.minPurchaseMxn}` : null,
                                    ].filter(Boolean);
                                    const commissionLabel =
                                        promo.commissionMode === 'NONE'
                                            ? 'Sin comisión'
                                            : `${promo.commissionMode === 'USER' ? promo.commissionUserName || 'Empleado' : promo.commissionExternalName || 'Externo'} (${promo.commissionPercent}%)`;
                                    return (
                                        <tr key={promo.id} className="hover:bg-muted/25">
                                            <td className="py-3 px-4">
                                                <strong className="block font-black text-foreground">{promo.code}</strong>
                                                <span className="block text-[11px] font-bold text-foreground">
                                                    {benefitLabel}
                                                    {promo.pointsMultiplier > 1 ? ` · ${promo.pointsMultiplier}x puntos` : ''}
                                                    {promo.bonusPoints > 0 ? ` · +${promo.bonusPoints} pts` : ''}
                                                </span>
                                                {promo.description && (
                                                    <span className="block text-[11px] text-muted-foreground">{promo.description}</span>
                                                )}
                                            </td>
                                            <td className="py-3 px-4 text-muted-foreground">
                                                {scopeParts.map((part, idx) => (
                                                    <span key={idx} className="block">{part}</span>
                                                ))}
                                            </td>
                                            <td className="py-3 px-4 text-muted-foreground">
                                                {!promo.startsAt && !promo.endsAt
                                                    ? 'Permanente'
                                                    : `${promo.startsAt ? `Inicio: ${promo.startsAt.replace('T', ' ')}` : 'Inmediato'}${promo.endsAt ? ` · Fin: ${promo.endsAt.replace('T', ' ')}` : ''}`}
                                            </td>
                                            <td className="py-3 px-4 text-muted-foreground">{commissionLabel}</td>
                                            <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                                                <button
                                                    type="button"
                                                    onClick={() => startEdit(promo)}
                                                    className="font-bold text-foreground hover:underline cursor-pointer"
                                                >
                                                    Editar
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => void toggleActive(promo.id)}
                                                    className={`font-bold cursor-pointer ${
                                                        promo.active
                                                            ? 'text-emerald-600 dark:text-emerald-400'
                                                            : 'text-amber-600 dark:text-amber-400'
                                                    }`}
                                                >
                                                    {promo.active ? 'Activo' : 'Pausado'}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => void deletePromo(promo.id)}
                                                    aria-label={`Eliminar ${promo.code}`}
                                                    className="text-muted-foreground hover:text-red-500 align-middle cursor-pointer"
                                                >
                                                    <span className="material-symbols-outlined text-[16px]">delete</span>
                                                </button>
                                            </td>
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
