import React, { FormEvent, useEffect, useMemo, useState } from 'react';
import {
    LoyaltyAccrualMethod,
    LoyaltyMember,
    LoyaltyProgram,
    LoyaltyService,
    LoyaltyTier,
} from '../services/loyalty.service';

const defaultProgram: LoyaltyProgram = {
    name: '40 Aniversario',
    active: false,
    accrualMethod: 'PERCENTAGE',
    spendBlockAmount: 20,
    pointValue: 1,
    minimumRedemptionPoints: 100,
    maximumRedemptionPercent: 50,
    welcomeBonusPoints: 0,
    anniversaryBonusPoints: 0,
    referralBonusPoints: 0,
    inactivityExpirationMonths: 12,
    evaluationMonths: 12,
    campaignMultiplier: 1,
    campaignName: '',
};

const defaultTiers: LoyaltyTier[] = [
    {
        name: 'Silver',
        minimumSpend: 0,
        pointsPerBlock: 1,
        rewardRatePercent: 5,
        color: 'Silver',
        icon: 'diamond',
        description: 'Nivel inicial con acumulación en cada compra liquidada.',
        freeShipping: false,
        benefits: 'Acumulación de puntos · Beneficios de cumpleaños · Promociones especiales',
        isActive: true,
        sortOrder: 0,
    },
    {
        name: 'Gold',
        minimumSpend: 30000,
        pointsPerBlock: 2,
        rewardRatePercent: 10,
        color: 'Gold',
        icon: 'diamond',
        description: 'Mayor retorno en puntos y atención preferencial en joyería.',
        freeShipping: true,
        benefits: 'Mayor acumulación de puntos · Atención preferencial · Limpiezas de cortesía · Preventas · Beneficios especiales en servicios',
        isActive: true,
        sortOrder: 1,
    },
    {
        name: 'Black Diamond',
        minimumSpend: 75000,
        pointsPerBlock: 3,
        rewardRatePercent: 15,
        color: 'Black Diamond',
        icon: 'workspace_premium',
        description: 'Membresía VIP con máxima acumulación y experiencias exclusivas.',
        freeShipping: true,
        benefits: 'Máxima acumulación de puntos · Atención personalizada · Eventos privados · Acceso anticipado a colecciones · Beneficios VIP',
        isActive: true,
        sortOrder: 2,
    },
];

const money = (value: number) =>
    new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(value || 0));

function tierVisualClasses(
    color: string,
    name: string,
): {
    badge: string;
    cardBg: string;
    cardBorder: string;
    iconColor: string;
    mutedText: string;
    strongText: string;
    inputClass: string;
} {
    const token = `${color} ${name}`.toLowerCase();
    if (token.includes('black') || token.includes('diamante')) {
        return {
            badge: 'bg-neutral-900 text-amber-300 border border-amber-400/50',
            cardBg: 'bg-gradient-to-br from-neutral-950 via-neutral-900 to-stone-950 text-amber-100 shadow-md',
            cardBorder: 'border-amber-500/45',
            iconColor: 'text-amber-400',
            mutedText: 'text-amber-200/80',
            strongText: 'text-amber-300',
            inputClass: 'rounded-lg border border-amber-500/35 bg-neutral-900/90 px-3 py-2 text-sm text-amber-50 placeholder:text-amber-200/40',
        };
    }
    if (token.includes('gold') || token.includes('oro')) {
        return {
            badge: 'bg-amber-200/80 text-amber-950 border border-amber-400/80',
            cardBg: 'bg-gradient-to-br from-amber-50 via-amber-100/90 to-yellow-200/70 text-amber-950 shadow-sm',
            cardBorder: 'border-amber-400/75',
            iconColor: 'text-amber-800',
            mutedText: 'text-amber-900/80',
            strongText: 'text-amber-950',
            inputClass: 'rounded-lg border border-amber-300 bg-white/90 px-3 py-2 text-sm text-amber-950',
        };
    }
    if (token.includes('rojo') || token.includes('red') || token.includes('cared')) {
        return {
            badge: 'bg-red-600 text-white border border-red-700/40',
            cardBg: 'bg-gradient-to-br from-red-50 via-rose-100/85 to-red-200/70 text-red-950 shadow-sm',
            cardBorder: 'border-red-300/80',
            iconColor: 'text-red-700',
            mutedText: 'text-red-900/80',
            strongText: 'text-red-950',
            inputClass: 'rounded-lg border border-red-200 bg-white/90 px-3 py-2 text-sm text-red-950',
        };
    }
    return {
        badge: 'bg-white/85 text-slate-800 border border-slate-300',
        cardBg: 'bg-gradient-to-br from-slate-100 via-zinc-200/85 to-slate-300/75 text-slate-900 shadow-sm',
        cardBorder: 'border-slate-300/90',
        iconColor: 'text-slate-700',
        mutedText: 'text-slate-700',
        strongText: 'text-slate-950',
        inputClass: 'rounded-lg border border-slate-300 bg-white/90 px-3 py-2 text-sm text-slate-900',
    };
}

function validateProgramAndTiers(program: LoyaltyProgram, tiers: LoyaltyTier[]): { errors: string[]; warnings: string[] } {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!String(program.name || '').trim()) {
        errors.push('El nombre del programa es obligatorio.');
    }
    if (!Number.isFinite(Number(program.pointValue)) || Number(program.pointValue) <= 0) {
        errors.push('El valor monetario del punto debe ser mayor a cero.');
    }
    if (!Number.isInteger(Number(program.minimumRedemptionPoints)) || Number(program.minimumRedemptionPoints) < 0) {
        errors.push('El mínimo de puntos para canjear debe ser un entero no negativo.');
    }
    if (
        !Number.isFinite(Number(program.maximumRedemptionPercent)) ||
        Number(program.maximumRedemptionPercent) < 0 ||
        Number(program.maximumRedemptionPercent) > 100
    ) {
        errors.push('El tope de canje por compra debe estar entre 0% y 100%.');
    }
    if (!Number.isInteger(Number(program.inactivityExpirationMonths)) || Number(program.inactivityExpirationMonths) < 1) {
        errors.push('La vigencia de puntos en meses debe ser al menos 1.');
    }
    if (!Number.isInteger(Number(program.evaluationMonths)) || Number(program.evaluationMonths) < 1) {
        errors.push('El periodo de evaluación de membresía en meses debe ser al menos 1.');
    }

    const activeTiers = tiers.filter((t) => t.isActive !== false);
    if (activeTiers.length === 0) {
        errors.push('Debe existir al menos un nivel de membresía activo.');
    }

    const names = new Set<string>();
    const activeThresholds = new Set<number>();
    for (const tier of tiers) {
        const nameKey = String(tier.name || '').trim().toLowerCase();
        if (!nameKey) {
            errors.push('Todos los niveles deben tener nombre.');
        } else if (names.has(nameKey)) {
            errors.push(`Nombre de nivel duplicado: "${tier.name}".`);
        }
        names.add(nameKey);

        const minSpend = Number(tier.minimumSpend);
        if (!Number.isFinite(minSpend) || minSpend < 0) {
            errors.push(`El umbral de "${tier.name || 'Nivel'}" no puede ser negativo.`);
        }
        if (tier.isActive !== false) {
            if (activeThresholds.has(minSpend)) {
                errors.push(`Umbral duplicado (${money(minSpend)}) entre niveles activos.`);
            }
            activeThresholds.add(minSpend);
        }

        const rate = Number(tier.rewardRatePercent);
        if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
            errors.push(`La tasa de "${tier.name || 'Nivel'}" debe estar entre 0% y 100%.`);
        }
    }

    const sortedActive = [...activeTiers].sort((a, b) => Number(a.minimumSpend) - Number(b.minimumSpend));
    if (sortedActive.length > 0 && Number(sortedActive[0].minimumSpend) !== 0) {
        errors.push('Debe existir una membresía activa inicial con umbral de $0 MXN.');
    }

    for (let i = 1; i < sortedActive.length; i += 1) {
        if (Number(sortedActive[i].rewardRatePercent) < Number(sortedActive[i - 1].rewardRatePercent)) {
            warnings.push(
                `Advertencia: la tasa de ${sortedActive[i].name} (${sortedActive[i].rewardRatePercent}%) es menor que la de ${sortedActive[i - 1].name} (${sortedActive[i - 1].rewardRatePercent}%).`,
            );
        }
    }

    return { errors, warnings };
}

export default function Loyalty40Anniversary({ embedded = false }: { embedded?: boolean } = {}) {
    const [program, setProgram] = useState<LoyaltyProgram>(defaultProgram);
    const [tiers, setTiers] = useState<LoyaltyTier[]>(defaultTiers);
    const [members, setMembers] = useState<LoyaltyMember[]>([]);
    const [search, setSearch] = useState('');
    const [simulatorAmount, setSimulatorAmount] = useState<string>('14000');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [adjusting, setAdjusting] = useState<LoyaltyMember | null>(null);
    const [adjustmentPoints, setAdjustmentPoints] = useState('');
    const [adjustmentReason, setAdjustmentReason] = useState('');

    const load = async () => {
        setLoading(true);
        setError('');
        try {
            const [configuration, memberResponse] = await Promise.all([
                LoyaltyService.getConfiguration(),
                LoyaltyService.getMembers(search),
            ]);
            setProgram(configuration.program || defaultProgram);
            setTiers(configuration.tiers?.length ? configuration.tiers : defaultTiers);
            setMembers(memberResponse.items || []);
        } catch (requestError: any) {
            setError(requestError?.response?.data?.message || 'No fue posible cargar 40 Aniversario.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void load();
    }, []);

    const sortedMembers = useMemo(
        () => [...members].sort((a, b) => b.pointsBalance - a.pointsBalance),
        [members],
    );

    const validation = useMemo(() => validateProgramAndTiers(program, tiers), [program, tiers]);

    const sortedTiers = useMemo(
        () => [...tiers].sort((a, b) => Number(a.minimumSpend || 0) - Number(b.minimumSpend || 0)),
        [tiers],
    );

    const simulationResults = useMemo(() => {
        const amount = Math.max(0, Number(simulatorAmount || 0));
        const pointValue = Math.max(0.01, Number(program.pointValue || 1));
        const block = Math.max(0.01, Number(program.spendBlockAmount || 20));
        return sortedTiers
            .filter((t) => t.isActive !== false)
            .map((tier) => {
                let earnedPoints = 0;
                let rewardMxn = 0;
                if (program.accrualMethod === 'SPEND_BLOCK') {
                    earnedPoints = Math.floor(amount / block) * Number(tier.pointsPerBlock || 1);
                    rewardMxn = Math.round(earnedPoints * pointValue * 100) / 100;
                } else {
                    const exactReward = (amount * Number(tier.rewardRatePercent || 0)) / 100;
                    earnedPoints = Math.floor((exactReward + 1e-9) / pointValue);
                    rewardMxn = Math.round(earnedPoints * pointValue * 100) / 100;
                }
                const effectivePct = amount > 0 ? (rewardMxn / amount) * 100 : 0;
                return {
                    tier,
                    earnedPoints,
                    rewardMxn,
                    effectivePct,
                };
            });
    }, [simulatorAmount, program, sortedTiers]);

    const updateTier = (index: number, patch: Partial<LoyaltyTier>) =>
        setTiers((current) => current.map((tier, i) => (i === index ? { ...tier, ...patch } : tier)));

    const addTier = () => {
        const maxMin = tiers.reduce((acc, t) => Math.max(acc, Number(t.minimumSpend || 0)), 0);
        setTiers((current) => [
            ...current,
            {
                name: `Nivel ${current.length + 1}`,
                minimumSpend: maxMin + 25000,
                pointsPerBlock: Math.max(1, (current[current.length - 1]?.pointsPerBlock || 1) + 1),
                rewardRatePercent: Math.min(100, Number(current[current.length - 1]?.rewardRatePercent || 5) + 5),
                color: 'Gold',
                icon: 'diamond',
                description: 'Membresía configurable en joyería.',
                freeShipping: true,
                benefits: 'Acumulación de puntos · Beneficios preferenciales',
                isActive: true,
                sortOrder: current.length,
            },
        ]);
    };

    const toggleTierActive = (index: number) => {
        updateTier(index, { isActive: tiers[index]?.isActive === false });
    };

    const save = async (event: FormEvent) => {
        event.preventDefault();
        setError('');
        setMessage('');
        if (validation.errors.length > 0) {
            setError(validation.errors[0]);
            return;
        }
        setSaving(true);
        try {
            const response = await LoyaltyService.saveConfiguration(program, tiers);
            setProgram(response.program || program);
            setTiers(response.tiers || tiers);
            setMessage('Programa de lealtad guardado correctamente.');
        } catch (requestError: any) {
            setError(requestError?.response?.data?.message || 'No fue posible guardar el programa.');
        } finally {
            setSaving(false);
        }
    };

    const submitAdjustment = async (event: FormEvent) => {
        event.preventDefault();
        if (!adjusting || !adjustmentReason.trim() || !Number.isInteger(Number(adjustmentPoints)) || Number(adjustmentPoints) === 0) return;
        setSaving(true);
        setError('');
        try {
            await LoyaltyService.adjustPoints(adjusting.resellerId, Number(adjustmentPoints), adjustmentReason.trim());
            setAdjusting(null);
            setAdjustmentPoints('');
            setAdjustmentReason('');
            setMessage('Ajuste registrado en el historial.');
            const response = await LoyaltyService.getMembers(search);
            setMembers(response.items || []);
        } catch (requestError: any) {
            setError(requestError?.response?.data?.message || 'No fue posible registrar el ajuste.');
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <div className="p-8 text-muted-foreground">Cargando 40 Aniversario…</div>;

    return (
        <div className={embedded ? 'space-y-6' : 'min-h-full bg-background p-4 sm:p-8 space-y-7'}>
            <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between border-b border-border pb-6">
                <div>
                    <p className="text-[10px] font-black uppercase tracking-[.25em] text-red-500">
                        Loyalty & Rewards Management · Joyería
                    </p>
                    <h1 className="mt-2 text-3xl sm:text-4xl font-black tracking-tight">{program.name || '40 Aniversario'}</h1>
                    <p className="mt-2 text-sm text-muted-foreground">
                        Motor de recompensas por porcentaje directo sobre ventas liquidadas, membresías escalonadas y cashback aplicable a compras futuras.
                    </p>
                </div>
                <label className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm font-bold cursor-pointer">
                    <input
                        type="checkbox"
                        checked={program.active}
                        onChange={(e) => setProgram({ ...program, active: e.target.checked })}
                        className="size-4 accent-red-600"
                    />
                    Programa activo
                </label>
            </header>

            {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-500">{error}</p>}
            {message && <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-600">{message}</p>}
            {validation.warnings.map((w) => (
                <p key={w} className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-300">
                    {w}
                </p>
            ))}

            <form onSubmit={save} className="space-y-7">
                {/* Sección A. Economía de puntos */}
                <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <div>
                            <h2 className="font-black">Sección A · Economía de puntos</h2>
                            <p className="text-xs text-muted-foreground">
                                Configura el método de acumulación, equivalencia monetaria y topes de canje.
                            </p>
                        </div>
                        <span className="h-fit rounded-lg bg-muted px-3 py-1.5 text-xs font-mono">
                            1 pt = {money(program.pointValue)} MXN
                        </span>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <label className="grid gap-2 text-xs text-muted-foreground">
                            Nombre del programa
                            <input
                                type="text"
                                value={program.name}
                                onChange={(e) => setProgram({ ...program, name: e.target.value })}
                                className="rounded-xl border border-border bg-muted px-3 py-2.5 text-sm text-foreground"
                            />
                        </label>

                        <label className="grid gap-2 text-xs text-muted-foreground">
                            Método de acumulación
                            <select
                                value={program.accrualMethod}
                                onChange={(e) =>
                                    setProgram({ ...program, accrualMethod: e.target.value as LoyaltyAccrualMethod })
                                }
                                className="rounded-xl border border-border bg-muted px-3 py-2.5 text-sm text-foreground"
                            >
                                <option value="PERCENTAGE">Porcentaje directo (%)</option>
                                <option value="SPEND_BLOCK">Bloque de gasto fijo ($ MXN)</option>
                            </select>
                        </label>

                        <label className="grid gap-2 text-xs text-muted-foreground">
                            Valor monetario del punto (MXN)
                            <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={program.pointValue}
                                onChange={(e) => setProgram({ ...program, pointValue: Number(e.target.value) })}
                                className="rounded-xl border border-border bg-muted px-3 py-2.5 text-sm text-foreground"
                            />
                        </label>

                        <label className="grid gap-2 text-xs text-muted-foreground">
                            Mínimo de puntos para canjear
                            <input
                                type="number"
                                min="0"
                                step="1"
                                value={program.minimumRedemptionPoints}
                                onChange={(e) =>
                                    setProgram({ ...program, minimumRedemptionPoints: Number(e.target.value) })
                                }
                                className="rounded-xl border border-border bg-muted px-3 py-2.5 text-sm text-foreground"
                            />
                        </label>

                        <label className="grid gap-2 text-xs text-muted-foreground">
                            Tope de canje por compra (%)
                            <input
                                type="number"
                                min="0"
                                max="100"
                                step="0.01"
                                value={program.maximumRedemptionPercent}
                                onChange={(e) =>
                                    setProgram({ ...program, maximumRedemptionPercent: Number(e.target.value) })
                                }
                                className="rounded-xl border border-border bg-muted px-3 py-2.5 text-sm text-foreground"
                            />
                        </label>

                        <label className="grid gap-2 text-xs text-muted-foreground">
                            Vigencia de puntos (meses)
                            <input
                                type="number"
                                min="1"
                                step="1"
                                value={program.inactivityExpirationMonths}
                                onChange={(e) =>
                                    setProgram({ ...program, inactivityExpirationMonths: Number(e.target.value) })
                                }
                                className="rounded-xl border border-border bg-muted px-3 py-2.5 text-sm text-foreground"
                            />
                        </label>

                        <label className="grid gap-2 text-xs text-muted-foreground">
                            Periodo de evaluación (meses)
                            <input
                                type="number"
                                min="1"
                                step="1"
                                value={program.evaluationMonths}
                                onChange={(e) => setProgram({ ...program, evaluationMonths: Number(e.target.value) })}
                                className="rounded-xl border border-border bg-muted px-3 py-2.5 text-sm text-foreground"
                            />
                        </label>

                        {program.accrualMethod === 'SPEND_BLOCK' && (
                            <label className="grid gap-2 text-xs text-muted-foreground">
                                Bloque de gasto (MXN)
                                <input
                                    type="number"
                                    min="0.01"
                                    step="0.01"
                                    value={program.spendBlockAmount}
                                    onChange={(e) => setProgram({ ...program, spendBlockAmount: Number(e.target.value) })}
                                    className="rounded-xl border border-border bg-muted px-3 py-2.5 text-sm text-foreground"
                                />
                            </label>
                        )}
                    </div>
                </section>

                {/* Sección B. Niveles de lealtad */}
                <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="font-black">Sección B · Niveles de lealtad ({tiers.length})</h2>
                            <p className="text-xs text-muted-foreground">
                                Configura umbrales de gasto acumulado, porcentaje de recompensa, identidad visual, iconografía y beneficios.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={addTier}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background hover:bg-muted px-3.5 py-2 text-xs font-black uppercase tracking-wider cursor-pointer"
                        >
                            <span className="material-symbols-outlined text-[16px]">add</span>
                            <span>Agregar nivel</span>
                        </button>
                    </div>

                    {tiers.map((tier, index) => {
                        const activeSorted = [...tiers]
                            .filter((t) => t.isActive !== false)
                            .sort((a, b) => Number(a.minimumSpend || 0) - Number(b.minimumSpend || 0));
                        const posInSorted = activeSorted.findIndex((t) => t === tier);
                        const nextTier = posInSorted >= 0 ? activeSorted[posInSorted + 1] : undefined;
                        const rangeLabel =
                            tier.isActive === false
                                ? 'Desactivada'
                                : nextTier
                                  ? `Desde ${money(tier.minimumSpend)} hasta antes de ${money(nextTier.minimumSpend)}`
                                  : `Desde ${money(tier.minimumSpend)} en adelante`;
                        const visuals = tierVisualClasses(tier.color, tier.name);
                        return (
                            <article
                                key={tier.id || `${tier.name}-${index}`}
                                className={`rounded-xl border ${visuals.cardBorder} ${visuals.cardBg} p-4 space-y-3 transition-colors ${
                                    tier.isActive === false ? 'opacity-60' : ''
                                }`}
                            >
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex items-center gap-2.5">
                                        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black ${visuals.badge}`}>
                                            <span className="material-symbols-outlined text-[15px]">{tier.icon || 'diamond'}</span>
                                            <span>{tier.name || 'Membresía'}</span>
                                        </span>
                                        <span className={`text-xs font-mono ${visuals.mutedText}`}>
                                            {tier.name} — {rangeLabel} — <strong className={visuals.strongText}>{tier.rewardRatePercent}% de recompensa</strong>
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <label className={`flex items-center gap-1.5 text-xs font-bold cursor-pointer ${visuals.strongText}`}>
                                            <input
                                                type="checkbox"
                                                checked={tier.isActive !== false}
                                                onChange={() => toggleTierActive(index)}
                                                className="size-4 accent-red-600"
                                            />
                                            Activo
                                        </label>
                                    </div>
                                </div>

                                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6 items-end">
                                    <label className={`grid gap-1 text-[11px] font-bold ${visuals.mutedText}`}>
                                        Nombre del nivel
                                        <input
                                            aria-label="Nombre del nivel"
                                            value={tier.name}
                                            onChange={(e) => updateTier(index, { name: e.target.value })}
                                            className={visuals.inputClass}
                                        />
                                    </label>
                                    <label className={`grid gap-1 text-[11px] font-bold ${visuals.mutedText}`}>
                                        Gasto mínimo (MXN)
                                        <input
                                            aria-label="Gasto mínimo"
                                            type="number"
                                            min="0"
                                            value={tier.minimumSpend}
                                            onChange={(e) => updateTier(index, { minimumSpend: Number(e.target.value) })}
                                            className={visuals.inputClass}
                                        />
                                    </label>
                                    <label className={`grid gap-1 text-[11px] font-bold ${visuals.mutedText}`}>
                                        Recompensa (%)
                                        <input
                                            aria-label="Recompensa (%)"
                                            type="number"
                                            min="0"
                                            max="100"
                                            step="0.01"
                                            value={tier.rewardRatePercent}
                                            onChange={(e) => updateTier(index, { rewardRatePercent: Number(e.target.value) })}
                                            className={visuals.inputClass}
                                        />
                                    </label>
                                    <label className={`grid gap-1 text-[11px] font-bold ${visuals.mutedText}`}>
                                        Color distintivo
                                        <select
                                            aria-label="Color distintivo"
                                            value={tier.color}
                                            onChange={(e) => updateTier(index, { color: e.target.value })}
                                            className={visuals.inputClass}
                                        >
                                            <option value="Silver">Silver (Gris claro)</option>
                                            <option value="Gold">Gold (Dorado claro)</option>
                                            <option value="Black Diamond">Black Diamond (Negro / Dorado)</option>
                                            <option value="Rojo Cared">Rojo Cared</option>
                                        </select>
                                    </label>
                                    <label className={`grid gap-1 text-[11px] font-bold ${visuals.mutedText}`}>
                                        Iconografía
                                        <select
                                            aria-label="Iconografía"
                                            value={tier.icon || 'diamond'}
                                            onChange={(e) => updateTier(index, { icon: e.target.value })}
                                            className={visuals.inputClass}
                                        >
                                            <option value="diamond">Diamante</option>
                                            <option value="workspace_premium">Corona / VIP</option>
                                            <option value="stars">Estrella</option>
                                            <option value="verified">Insignia</option>
                                        </select>
                                    </label>
                                    <label className={`grid gap-1 text-[11px] font-bold ${visuals.mutedText}`}>
                                        Orden
                                        <input
                                            aria-label="Orden"
                                            type="number"
                                            min="0"
                                            value={tier.sortOrder}
                                            onChange={(e) => updateTier(index, { sortOrder: Number(e.target.value) })}
                                            className={visuals.inputClass}
                                        />
                                    </label>
                                </div>

                                <div className="grid gap-3 sm:grid-cols-2">
                                    <label className={`grid gap-1 text-[11px] font-bold ${visuals.mutedText}`}>
                                        Descripción
                                        <input
                                            aria-label="Descripción del nivel"
                                            value={tier.description}
                                            onChange={(e) => updateTier(index, { description: e.target.value })}
                                            placeholder="Descripción breve de la membresía"
                                            className={visuals.inputClass}
                                        />
                                    </label>
                                    <label className={`grid gap-1 text-[11px] font-bold ${visuals.mutedText}`}>
                                        Beneficios configurables
                                        <input
                                            aria-label="Beneficios del nivel"
                                            value={tier.benefits}
                                            onChange={(e) => updateTier(index, { benefits: e.target.value })}
                                            className={visuals.inputClass}
                                        />
                                    </label>
                                </div>
                            </article>
                        );
                    })}
                </section>

                {/* Sección C. Simulador de recompensas */}
                <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                        <div>
                            <h2 className="font-black">Sección C · Simulador de recompensas</h2>
                            <p className="text-xs text-muted-foreground">
                                Simula puntos y cashback en MXN con los valores editados en pantalla (sin afectar saldos ni generar movimientos).
                            </p>
                        </div>
                        <label className="grid gap-1 text-xs text-muted-foreground">
                            Importe de compra (MXN)
                            <input
                                type="number"
                                min="0"
                                step="1"
                                value={simulatorAmount}
                                onChange={(e) => setSimulatorAmount(e.target.value)}
                                className="rounded-xl border border-border bg-muted px-3 py-2 text-sm font-bold text-foreground w-48"
                            />
                        </label>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                        {simulationResults.map(({ tier, earnedPoints, rewardMxn, effectivePct }) => {
                            const visuals = tierVisualClasses(tier.color, tier.name);
                            return (
                                <article key={tier.name} className={`rounded-xl border ${visuals.cardBorder} ${visuals.cardBg} p-4 space-y-2 transition-colors`}>
                                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-black ${visuals.badge}`}>
                                        <span className="material-symbols-outlined text-[14px]">{tier.icon || 'diamond'}</span>
                                        <span>{tier.name}</span>
                                    </span>
                                    <div className={`text-2xl font-black ${visuals.strongText}`}>{earnedPoints.toLocaleString('es-MX')} pts</div>
                                    <div className={`text-xs ${visuals.mutedText}`}>
                                        Equivalente: <strong className={visuals.strongText}>{money(rewardMxn)}</strong> · Retorno efectivo:{' '}
                                        <strong className={visuals.strongText}>{effectivePct.toFixed(2).replace(/\.00$/, '')}%</strong>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                    <div className="flex justify-end pt-2">
                        <button
                            disabled={saving || validation.errors.length > 0}
                            className="rounded-xl bg-foreground px-5 py-3 text-xs font-black uppercase tracking-widest text-background disabled:opacity-50 cursor-pointer"
                        >
                            {saving ? 'Guardando…' : `Guardar ${program.name || '40 Aniversario'}`}
                        </button>
                    </div>
                </section>
            </form>

            {/* Cuentas y movimientos */}
            <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <h2 className="font-black">Cuentas de lealtad</h2>
                        <p className="text-xs text-muted-foreground">
                            Saldos, membresías vigentes y ajustes administrativos registrados en el ledger.
                        </p>
                    </div>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            void load();
                        }}
                        className="flex gap-2"
                    >
                        <input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Buscar cliente o revendedor"
                            className="rounded-xl border border-border bg-muted px-3 py-2 text-sm"
                        />
                        <button className="rounded-xl border border-border px-3 text-sm">Buscar</button>
                    </form>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-sm">
                        <thead>
                            <tr className="border-b border-border text-left text-[10px] uppercase tracking-widest text-muted-foreground">
                                <th className="py-3">Titular</th>
                                <th>Membresía</th>
                                <th>Gasto acumulado</th>
                                <th>Saldo</th>
                                <th>Puntos históricos</th>
                                <th></th>
                            </tr>
                        </thead>
                        <tbody>
                            {sortedMembers.map((member) => (
                                <tr key={member.id} className="border-b border-border/60">
                                    <td className="py-3">
                                        <strong>{member.resellerName}</strong>
                                        <small className="block text-muted-foreground">{member.resellerEmail}</small>
                                    </td>
                                    <td>{member.tierName}</td>
                                    <td>{money(member.lifetimeSpend)}</td>
                                    <td className="font-black">{member.pointsBalance} pts</td>
                                    <td>{member.lifetimePoints} pts</td>
                                    <td className="text-right">
                                        <button
                                            onClick={() => setAdjusting(member)}
                                            className="rounded-lg border border-border px-3 py-2 text-xs font-bold"
                                        >
                                            Ajustar puntos
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {sortedMembers.length === 0 && (
                        <p className="py-10 text-center text-sm text-muted-foreground">
                            Aún no hay cuentas con movimientos de puntos.
                        </p>
                    )}
                </div>
            </section>

            {adjusting && (
                <div className="fixed inset-0 z-[200] grid place-items-center bg-black/60 p-4">
                    <form onSubmit={submitAdjustment} className="w-full max-w-md rounded-2xl border border-border bg-background p-6 space-y-4">
                        <div>
                            <h2 className="font-black">Ajustar puntos</h2>
                            <p className="text-sm text-muted-foreground">
                                {adjusting.resellerName} · saldo {adjusting.pointsBalance} pts
                            </p>
                        </div>
                        <label className="grid gap-2 text-sm">
                            Puntos (+ otorgar / − retirar)
                            <input
                                required
                                type="number"
                                step="1"
                                value={adjustmentPoints}
                                onChange={(e) => setAdjustmentPoints(e.target.value)}
                                className="rounded-xl border border-border bg-muted px-3 py-2.5"
                            />
                        </label>
                        <label className="grid gap-2 text-sm">
                            Motivo del ajuste
                            <textarea
                                required
                                minLength={5}
                                value={adjustmentReason}
                                onChange={(e) => setAdjustmentReason(e.target.value)}
                                className="min-h-24 rounded-xl border border-border bg-muted px-3 py-2.5"
                            />
                        </label>
                        <div className="flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setAdjusting(null)}
                                className="rounded-xl border border-border px-4 py-2"
                            >
                                Cancelar
                            </button>
                            <button
                                disabled={saving || !adjustmentReason.trim()}
                                className="rounded-xl bg-foreground px-4 py-2 font-bold text-background disabled:opacity-50"
                            >
                                Registrar ajuste
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
}
