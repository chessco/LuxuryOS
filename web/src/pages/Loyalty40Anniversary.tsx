import React, { FormEvent, useEffect, useMemo, useState } from 'react';
import { LoyaltyMember, LoyaltyProgram, LoyaltyService, LoyaltyTier } from '../services/loyalty.service';

const defaultProgram: LoyaltyProgram = {
    name: '40 Aniversario', active: false, spendBlockAmount: 20, pointValue: 1,
    minimumRedemptionPoints: 25, maximumRedemptionPercent: 50,
    welcomeBonusPoints: 0, anniversaryBonusPoints: 0, referralBonusPoints: 0,
    inactivityExpirationMonths: 12, campaignMultiplier: 1, campaignName: '',
};

const defaultTiers: LoyaltyTier[] = [
    { name: 'Bronce', minimumSpend: 0, pointsPerBlock: 1, color: 'Bronce', freeShipping: false, benefits: 'Acumulación base en cada compra liquidada.' },
    { name: 'Plata', minimumSpend: 501, pointsPerBlock: 2, color: 'Plata', freeShipping: false, benefits: 'Doble acumulación para revendedores frecuentes.' },
    { name: 'Oro', minimumSpend: 2501, pointsPerBlock: 3, color: 'Oro', freeShipping: true, benefits: 'Triple acumulación y beneficios preferentes.' },
    { name: 'Diamante', minimumSpend: 6001, pointsPerBlock: 5, color: 'Diamante', freeShipping: true, benefits: 'Máxima acumulación y atención prioritaria.' },
];

const money = (value: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(value || 0));

export default function Loyalty40Anniversary() {
    const [program, setProgram] = useState<LoyaltyProgram>(defaultProgram);
    const [tiers, setTiers] = useState<LoyaltyTier[]>(defaultTiers);
    const [members, setMembers] = useState<LoyaltyMember[]>([]);
    const [search, setSearch] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [adjusting, setAdjusting] = useState<LoyaltyMember | null>(null);
    const [adjustmentPoints, setAdjustmentPoints] = useState('');
    const [adjustmentReason, setAdjustmentReason] = useState('');

    const load = async () => {
        setLoading(true); setError('');
        try {
            const [configuration, memberResponse] = await Promise.all([
                LoyaltyService.getConfiguration(), LoyaltyService.getMembers(search),
            ]);
            setProgram(configuration.program || defaultProgram);
            setTiers(configuration.tiers?.length ? configuration.tiers : defaultTiers);
            setMembers(memberResponse.items || []);
        } catch (requestError: any) {
            setError(requestError?.response?.data?.message || 'No fue posible cargar 40 Aniversario.');
        } finally { setLoading(false); }
    };

    useEffect(() => { void load(); }, []);
    const sortedMembers = useMemo(() => [...members].sort((a, b) => b.pointsBalance - a.pointsBalance), [members]);

    const updateTier = (index: number, patch: Partial<LoyaltyTier>) => setTiers(current => current.map((tier, i) => i === index ? { ...tier, ...patch } : tier));
    const save = async (event: FormEvent) => {
        event.preventDefault(); setSaving(true); setError(''); setMessage('');
        try {
            const response = await LoyaltyService.saveConfiguration(program, tiers);
            setProgram(response.program || program); setTiers(response.tiers || tiers);
            setMessage('Programa 40 Aniversario guardado correctamente.');
        } catch (requestError: any) {
            setError(requestError?.response?.data?.message || 'No fue posible guardar el programa.');
        } finally { setSaving(false); }
    };

    const submitAdjustment = async (event: FormEvent) => {
        event.preventDefault();
        if (!adjusting || !adjustmentReason.trim() || !Number.isInteger(Number(adjustmentPoints)) || Number(adjustmentPoints) === 0) return;
        setSaving(true); setError('');
        try {
            await LoyaltyService.adjustPoints(adjusting.resellerId, Number(adjustmentPoints), adjustmentReason.trim());
            setAdjusting(null); setAdjustmentPoints(''); setAdjustmentReason('');
            setMessage('Ajuste registrado en el historial del revendedor.');
            const response = await LoyaltyService.getMembers(search); setMembers(response.items || []);
        } catch (requestError: any) {
            setError(requestError?.response?.data?.message || 'No fue posible registrar el ajuste.');
        } finally { setSaving(false); }
    };

    if (loading) return <div className="p-8 text-muted-foreground">Cargando 40 Aniversario…</div>;

    return <div className="min-h-full bg-background p-4 sm:p-8 space-y-7">
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between border-b border-border pb-6">
            <div><p className="text-[10px] font-black uppercase tracking-[.25em] text-red-500">Programa de lealtad Cared</p><h1 className="mt-2 text-3xl sm:text-4xl font-black tracking-tight">40 Aniversario</h1><p className="mt-2 text-sm text-muted-foreground">Configura cómo acumulan y canjean puntos los revendedores al liquidar ventas en Cared.</p></div>
            <label className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm font-bold"><input type="checkbox" checked={program.active} onChange={e => setProgram({ ...program, active: e.target.checked })} className="size-4 accent-red-600" /> Programa activo</label>
        </header>
        {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-500">{error}</p>}
        {message && <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-600">{message}</p>}

        <form onSubmit={save} className="space-y-7">
            <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-5">
                <div className="flex justify-between gap-4"><div><h2 className="font-black">Economía de puntos</h2><p className="text-xs text-muted-foreground">Reglas base de acumulación y canje para ventas `RESELLER_POS`.</p></div><span className="h-fit rounded-lg bg-muted px-3 py-1.5 text-xs font-mono">1 pt = {money(program.pointValue)}</span></div>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                    {([
                        ['Nombre del programa', 'name'], ['Bloque de gasto (MXN)', 'spendBlockAmount'], ['Valor de 1 punto (MXN)', 'pointValue'], ['Mínimo para canjear', 'minimumRedemptionPoints'], ['Tope por compra (%)', 'maximumRedemptionPercent'],
                    ] as const).map(([label, key]) => <label key={key} className="grid gap-2 text-xs text-muted-foreground">{label}<input type={key === 'name' ? 'text' : 'number'} min={key === 'name' ? undefined : 0} value={program[key]} disabled={key === 'name'} onChange={e => setProgram({ ...program, [key]: key === 'name' ? e.target.value : Number(e.target.value) })} className="rounded-xl border border-border bg-muted px-3 py-2.5 text-sm text-foreground disabled:cursor-not-allowed disabled:opacity-70" /></label>)}
                </div>
            </section>

            <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
                <div><h2 className="font-black">Niveles de lealtad</h2><p className="text-xs text-muted-foreground">Los umbrales se calculan con gasto liquidado acumulado.</p></div>
                {tiers.map((tier, index) => <article key={tier.id || `${tier.name}-${index}`} className="rounded-xl border border-border bg-muted/40 p-4 space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                        <input aria-label="Nombre del nivel" value={tier.name} onChange={e => updateTier(index, { name: e.target.value })} className="rounded-lg border border-border bg-background px-3 py-2" />
                        <input aria-label="Gasto mínimo" type="number" min="0" value={tier.minimumSpend} onChange={e => updateTier(index, { minimumSpend: Number(e.target.value) })} className="rounded-lg border border-border bg-background px-3 py-2" />
                        <input aria-label="Puntos por bloque" type="number" min="0" value={tier.pointsPerBlock} onChange={e => updateTier(index, { pointsPerBlock: Number(e.target.value) })} className="rounded-lg border border-border bg-background px-3 py-2" />
                        <select aria-label="Color distintivo" value={tier.color} onChange={e => updateTier(index, { color: e.target.value })} className="rounded-lg border border-border bg-background px-3 py-2"><option>Bronce</option><option>Plata</option><option>Oro</option><option>Diamante</option><option>Rojo Cared</option></select>
                        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={tier.freeShipping} onChange={e => updateTier(index, { freeShipping: e.target.checked })} /> Envío preferente</label>
                    </div>
                    <input aria-label="Beneficios del nivel" value={tier.benefits} onChange={e => updateTier(index, { benefits: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                </article>)}
            </section>

            <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4"><div><h2 className="font-black">Reglas avanzadas</h2><p className="text-xs text-muted-foreground">Bonos manuales configurables, caducidad y campañas multiplicadoras auditables.</p></div><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {([['Bono de bienvenida', 'welcomeBonusPoints'], ['Bono aniversario', 'anniversaryBonusPoints'], ['Bono por referido', 'referralBonusPoints'], ['Caducidad por inactividad (meses)', 'inactivityExpirationMonths'], ['Multiplicador de campaña', 'campaignMultiplier']] as const).map(([label, key]) => <label key={key} className="grid gap-2 text-xs text-muted-foreground">{label}<input type="number" min="0" step={key === 'campaignMultiplier' ? '.1' : '1'} value={program[key]} onChange={e => setProgram({ ...program, [key]: Number(e.target.value) })} className="rounded-xl border border-border bg-muted px-3 py-2.5 text-foreground" /></label>)}
                <label className="grid gap-2 text-xs text-muted-foreground sm:col-span-2 xl:col-span-3">Nombre de campaña opcional<input value={program.campaignName || ''} onChange={e => setProgram({ ...program, campaignName: e.target.value })} className="rounded-xl border border-border bg-muted px-3 py-2.5 text-foreground" /></label>
            </div><div className="flex justify-end"><button disabled={saving} className="rounded-xl bg-foreground px-5 py-3 text-xs font-black uppercase tracking-widest text-background disabled:opacity-50">{saving ? 'Guardando…' : 'Guardar 40 Aniversario'}</button></div></section>
        </form>

        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4"><div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h2 className="font-black">Miembros revendedores</h2><p className="text-xs text-muted-foreground">Saldos, niveles y ajustes administrativos registrados en el ledger.</p></div><form onSubmit={e => { e.preventDefault(); void load(); }} className="flex gap-2"><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar revendedor" className="rounded-xl border border-border bg-muted px-3 py-2 text-sm" /><button className="rounded-xl border border-border px-3 text-sm">Buscar</button></form></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm"><thead><tr className="border-b border-border text-left text-[10px] uppercase tracking-widest text-muted-foreground"><th className="py-3">Revendedor</th><th>Nivel</th><th>Gasto acumulado</th><th>Saldo</th><th>Puntos históricos</th><th></th></tr></thead><tbody>{sortedMembers.map(member => <tr key={member.id} className="border-b border-border/60"><td className="py-3"><strong>{member.resellerName}</strong><small className="block text-muted-foreground">{member.resellerEmail}</small></td><td>{member.tierName}</td><td>{money(member.lifetimeSpend)}</td><td className="font-black">{member.pointsBalance} pts</td><td>{member.lifetimePoints} pts</td><td className="text-right"><button onClick={() => setAdjusting(member)} className="rounded-lg border border-border px-3 py-2 text-xs font-bold">Ajustar puntos</button></td></tr>)}</tbody></table>{sortedMembers.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">Aún no hay revendedores con movimientos de puntos.</p>}</div>
        </section>

        {adjusting && <div className="fixed inset-0 z-[200] grid place-items-center bg-black/60 p-4"><form onSubmit={submitAdjustment} className="w-full max-w-md rounded-2xl border border-border bg-background p-6 space-y-4"><div><h2 className="font-black">Ajustar puntos</h2><p className="text-sm text-muted-foreground">{adjusting.resellerName} · saldo {adjusting.pointsBalance} pts</p></div><label className="grid gap-2 text-sm">Puntos (+ otorgar / − retirar)<input required type="number" step="1" value={adjustmentPoints} onChange={e => setAdjustmentPoints(e.target.value)} className="rounded-xl border border-border bg-muted px-3 py-2.5" /></label><label className="grid gap-2 text-sm">Motivo del ajuste<textarea required minLength={5} value={adjustmentReason} onChange={e => setAdjustmentReason(e.target.value)} className="min-h-24 rounded-xl border border-border bg-muted px-3 py-2.5" /></label><div className="flex justify-end gap-2"><button type="button" onClick={() => setAdjusting(null)} className="rounded-xl border border-border px-4 py-2">Cancelar</button><button disabled={saving || !adjustmentReason.trim()} className="rounded-xl bg-foreground px-4 py-2 font-bold text-background disabled:opacity-50">Registrar ajuste</button></div></form></div>}
    </div>;
}
