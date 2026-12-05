import React, { useCallback, useEffect, useMemo, useState } from 'react';
import api, { resolveMediaUrl } from '../services/api';

type CatalogProduct = {
    id: string;
    sku: string;
    name: string;
    description?: string | null;
    category?: string | null;
    imageUrl?: string | null;
    unitPrice: number;
    currency?: string;
    stockOnHand: number;
    availableQuantity: number;
};

type TicketLine = {
    product: CatalogProduct;
    quantity: number;
};

type PaymentMethod = 'EFECTIVO' | 'TARJETA' | 'TRANSFERENCIA';

type SettledSaleSummary = {
    id: string;
    handoffCode: string;
    totalAmount: number;
    paidAmount?: number;
    currency?: string;
    customerName?: string | null;
    createdAt: string;
    payments?: Array<{ amount: number; method: string; reference?: string | null }>;
};

const formatMxn = (value: number, currency = 'MXN') =>
    new Intl.NumberFormat('es-MX', {
        style: 'currency',
        currency,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(Number.isFinite(value) ? value : 0);

const createIdempotencyKey = () => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return `mostrador-${crypto.randomUUID()}`;
    }
    return `mostrador-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

const isToday = (iso: string) => {
    const target = new Date(iso);
    if (Number.isNaN(target.getTime())) return false;
    const now = new Date();
    return (
        target.getFullYear() === now.getFullYear() &&
        target.getMonth() === now.getMonth() &&
        target.getDate() === now.getDate()
    );
};

export default function Mostrador() {
    const currentUser = useMemo(() => {
        try {
            return JSON.parse(localStorage.getItem('user') || '{}');
        } catch {
            return {};
        }
    }, []);

    const [catalog, setCatalog] = useState<CatalogProduct[]>([]);
    const [todaySales, setTodaySales] = useState<SettledSaleSummary[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCategory, setSelectedCategory] = useState('ALL');
    const [ticket, setTicket] = useState<TicketLine[]>([]);
    const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('EFECTIVO');
    const [cashReceivedInput, setCashReceivedInput] = useState('');
    const [paymentReference, setPaymentReference] = useState('');
    const [customerName, setCustomerName] = useState('');
    const [customerPhone, setCustomerPhone] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [checkoutError, setCheckoutError] = useState<string | null>(null);
    const [lastSale, setLastSale] = useState<SettledSaleSummary | null>(null);
    const [isCorteOpen, setIsCorteOpen] = useState(false);
    const [idempotencyKey, setIdempotencyKey] = useState(createIdempotencyKey);

    const loadData = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const [catalogRes, salesRes] = await Promise.all([
                api.get<CatalogProduct[]>('/commerce/catalog'),
                api.get<SettledSaleSummary[]>('/commerce/sales', {
                    params: { channel: 'JEWELRY_INTERNAL', status: 'PAID' },
                }),
            ]);
            setCatalog(Array.isArray(catalogRes.data) ? catalogRes.data : []);
            const paid = Array.isArray(salesRes.data) ? salesRes.data.filter((s) => isToday(s.createdAt)) : [];
            setTodaySales(paid);
        } catch (err: any) {
            setError(err?.response?.data?.message || 'No se pudo cargar el catálogo de mostrador.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    const categories = useMemo(() => {
        const set = new Set<string>();
        for (const item of catalog) {
            const cat = String(item.category || '').trim();
            if (cat) set.add(cat);
        }
        return ['ALL', ...Array.from(set)];
    }, [catalog]);

    const filteredCatalog = useMemo(() => {
        const needle = searchQuery.trim().toLowerCase();
        return catalog.filter((item) => {
            if (selectedCategory !== 'ALL' && String(item.category || '').trim() !== selectedCategory) {
                return false;
            }
            if (!needle) return true;
            return (
                item.name.toLowerCase().includes(needle) ||
                item.sku.toLowerCase().includes(needle) ||
                String(item.category || '').toLowerCase().includes(needle)
            );
        });
    }, [catalog, searchQuery, selectedCategory]);

    const ticketQtyById = useMemo(() => {
        const map = new Map<string, number>();
        for (const line of ticket) map.set(line.product.id, line.quantity);
        return map;
    }, [ticket]);

    const totalPieces = useMemo(() => ticket.reduce((sum, l) => sum + l.quantity, 0), [ticket]);
    const ticketTotal = useMemo(
        () => ticket.reduce((sum, l) => sum + Number(l.product.unitPrice || 0) * l.quantity, 0),
        [ticket],
    );
    const ticketCurrency = ticket[0]?.product.currency || 'MXN';

    const corteDiarioTotal = useMemo(
        () => todaySales.reduce((sum, s) => sum + Number(s.paidAmount ?? s.totalAmount ?? 0), 0),
        [todaySales],
    );

    const parsedCashReceived = useMemo(() => {
        if (!cashReceivedInput.trim()) return ticketTotal;
        const val = Number(cashReceivedInput);
        return Number.isFinite(val) ? val : 0;
    }, [cashReceivedInput, ticketTotal]);

    const changeDue = paymentMethod === 'EFECTIVO' ? Math.max(0, parsedCashReceived - ticketTotal) : 0;

    const addProduct = (product: CatalogProduct) => {
        if (product.availableQuantity <= 0) return;
        setCheckoutError(null);
        setLastSale(null);
        setIdempotencyKey(createIdempotencyKey());
        setTicket((prev) => {
            const existing = prev.find((l) => l.product.id === product.id);
            if (!existing) return [...prev, { product, quantity: 1 }];
            if (existing.quantity >= product.availableQuantity) return prev;
            return prev.map((l) => (l.product.id === product.id ? { ...l, quantity: l.quantity + 1 } : l));
        });
    };

    const updateQty = (productId: string, nextQty: number) => {
        setCheckoutError(null);
        setIdempotencyKey(createIdempotencyKey());
        setTicket((prev) =>
            prev.flatMap((line) => {
                if (line.product.id !== productId) return [line];
                if (nextQty <= 0) return [];
                return [{ ...line, quantity: Math.min(nextQty, line.product.availableQuantity) }];
            }),
        );
    };

    const clearTicket = () => {
        setTicket([]);
        setCashReceivedInput('');
        setPaymentReference('');
        setCustomerName('');
        setCustomerPhone('');
        setCheckoutError(null);
        setIdempotencyKey(createIdempotencyKey());
    };

    const handleCharge = async () => {
        if (ticket.length === 0 || submitting) return;
        if (paymentMethod === 'EFECTIVO' && parsedCashReceived < ticketTotal) {
            setCheckoutError('El efectivo recibido es menor al total del ticket.');
            return;
        }
        setSubmitting(true);
        setCheckoutError(null);
        try {
            const payload = {
                items: ticket.map((line) => ({
                    productId: line.product.id,
                    quantity: line.quantity,
                })),
                ...(customerName.trim() ? { customerName: customerName.trim() } : {}),
                ...(customerPhone.trim() ? { customerPhone: customerPhone.trim() } : {}),
                payments: [
                    {
                        amount: Number(ticketTotal.toFixed(2)),
                        method: paymentMethod,
                        ...(paymentReference.trim() ? { reference: paymentReference.trim() } : {}),
                    },
                ],
            };
            const { data } = await api.post<SettledSaleSummary>('/commerce/sales', payload, {
                headers: { 'Idempotency-Key': idempotencyKey },
            });
            setLastSale(data);
            clearTicket();
            await loadData();
        } catch (err: any) {
            setCheckoutError(err?.response?.data?.message || 'No se pudo completar el cobro en mostrador.');
        } finally {
            setSubmitting(false);
        }
    };

    const methodLabel =
        paymentMethod === 'EFECTIVO'
            ? 'Efectivo'
            : paymentMethod === 'TARJETA'
            ? 'Tarjeta'
            : 'Transferencia';

    return (
        <div className="max-w-[1600px] mx-auto w-full px-4 sm:px-6 py-5 space-y-5">
            {/* Barra superior de Kiosko Mostrador Cared */}
            <header className="rounded-2xl border border-border bg-card px-4 py-3.5 sm:px-6 flex flex-wrap items-center justify-between gap-3 shadow-xs">
                <div className="flex items-center gap-3">
                    <div className="size-10 rounded-xl bg-foreground text-background flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-[22px]">storefront</span>
                    </div>
                    <div>
                        <h1 className="text-base sm:text-lg font-black text-foreground tracking-tight">
                            Mostrador Touch Cared
                        </h1>
                        <p className="text-xs text-muted-foreground">
                            Operador: <strong className="text-foreground">{currentUser?.name || currentUser?.email || 'Mostrador'}</strong> · Venta directa en joyería
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setIsCorteOpen(true)}
                        className="inline-flex items-center gap-2 rounded-xl border border-border bg-muted/50 hover:bg-muted px-3.5 py-2 text-xs font-bold text-foreground transition-colors cursor-pointer"
                    >
                        <span className="material-symbols-outlined text-[16px]">receipt_long</span>
                        <span>Corte Diario ({formatMxn(corteDiarioTotal)})</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => void loadData()}
                        disabled={loading}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background hover:bg-muted px-3 py-2 text-xs font-bold text-foreground transition-colors cursor-pointer"
                    >
                        <span className={`material-symbols-outlined text-[16px] ${loading ? 'animate-spin' : ''}`}>refresh</span>
                        <span className="hidden sm:inline">Actualizar</span>
                    </button>
                </div>
            </header>

            {error && (
                <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-bold text-red-600 dark:text-red-400">
                    {error}
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Columna izquierda: buscador, categorías y cuadrícula de piezas */}
                <section className="lg:col-span-8 space-y-4">
                    <div className="rounded-2xl border border-border bg-card p-3.5 flex flex-wrap items-center gap-3 shadow-xs">
                        <div className="relative flex-1 min-w-[220px]">
                            <span className="material-symbols-outlined text-[18px] text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2">
                                search
                            </span>
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Buscar pieza, SKU o categoría..."
                                className="w-full rounded-xl border border-border bg-muted/40 pl-9 pr-3 py-2 text-sm text-foreground outline-none focus:border-indigo-500"
                            />
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                            {categories.map((cat) => (
                                <button
                                    key={cat}
                                    type="button"
                                    onClick={() => setSelectedCategory(cat)}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                                        selectedCategory === cat
                                            ? 'bg-foreground text-background'
                                            : 'bg-muted/60 text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    {cat === 'ALL' ? 'Todas' : cat}
                                </button>
                            ))}
                        </div>
                    </div>

                    {loading && catalog.length === 0 ? (
                        <div className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
                            Cargando catálogo de joyería…
                        </div>
                    ) : filteredCatalog.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
                            No se encontraron piezas con ese filtro.
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                            {filteredCatalog.map((item) => {
                                const inTicketQty = ticketQtyById.get(item.id) || 0;
                                const outOfStock = item.availableQuantity <= 0;
                                return (
                                    <article
                                        key={item.id}
                                        className="rounded-2xl border border-border bg-card overflow-hidden flex flex-col justify-between shadow-xs hover:border-foreground/30 transition-colors"
                                    >
                                        <div>
                                            <div className="aspect-[4/3] bg-muted/40 flex items-center justify-center overflow-hidden">
                                                {item.imageUrl ? (
                                                    <img
                                                        src={resolveMediaUrl(item.imageUrl)}
                                                        alt={item.name}
                                                        className="w-full h-full object-cover"
                                                    />
                                                ) : (
                                                    <span className="material-symbols-outlined text-[42px] text-muted-foreground/50">
                                                        diamond
                                                    </span>
                                                )}
                                            </div>
                                            <div className="p-3.5 space-y-1">
                                                <p className="text-[11px] font-bold text-muted-foreground">
                                                    {item.category || 'Joyería'} · Stock: {item.availableQuantity}
                                                </p>
                                                <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                                                    {item.sku}
                                                </p>
                                                <h2 className="text-sm font-black text-foreground leading-snug line-clamp-2">
                                                    {item.name}
                                                </h2>
                                            </div>
                                        </div>

                                        <div className="px-3.5 pb-3.5 pt-1 space-y-2.5">
                                            <div className="flex items-center justify-between gap-2">
                                                <strong className="text-base font-black text-foreground tabular-nums">
                                                    {formatMxn(item.unitPrice, item.currency)}
                                                </strong>
                                                <button
                                                    type="button"
                                                    disabled={outOfStock || inTicketQty >= item.availableQuantity}
                                                    onClick={() => addProduct(item)}
                                                    aria-label={`Agregar ${item.name}`}
                                                    className="size-9 rounded-xl bg-foreground text-background flex items-center justify-center hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity cursor-pointer"
                                                >
                                                    <span className="material-symbols-outlined text-[20px]">add</span>
                                                </button>
                                            </div>
                                            <div className="flex items-center justify-between border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
                                                <span>Ajuste rápido</span>
                                                <div className="inline-flex items-center gap-1">
                                                    <button
                                                        type="button"
                                                        disabled={inTicketQty <= 0}
                                                        onClick={() => updateQty(item.id, inTicketQty - 1)}
                                                        className="size-6 rounded-lg border border-border bg-background text-foreground font-bold disabled:opacity-35 cursor-pointer"
                                                    >
                                                        −
                                                    </button>
                                                    <span className="w-5 text-center font-bold text-foreground tabular-nums">
                                                        {inTicketQty}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        disabled={outOfStock || inTicketQty >= item.availableQuantity}
                                                        onClick={() => addProduct(item)}
                                                        className="size-6 rounded-lg border border-border bg-background text-foreground font-bold disabled:opacity-35 cursor-pointer"
                                                    >
                                                        +
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    </article>
                                );
                            })}
                        </div>
                    )}
                </section>

                {/* Columna derecha: Ticket actual y cobro */}
                <aside className="lg:col-span-4 rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4 shadow-sm lg:sticky lg:top-4">
                    <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
                        <div>
                            <h2 className="text-lg font-black text-foreground leading-tight">Ticket actual</h2>
                            <p className="text-xs text-muted-foreground">
                                {totalPieces} {totalPieces === 1 ? 'pieza en cobro' : 'piezas en cobro'}
                            </p>
                        </div>
                        {ticket.length > 0 && (
                            <button
                                type="button"
                                onClick={clearTicket}
                                className="text-xs font-bold text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                                Limpiar
                            </button>
                        )}
                    </div>

                    {lastSale && (
                        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 space-y-1">
                            <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 text-xs font-black">
                                <span className="material-symbols-outlined text-[16px]">check_circle</span>
                                <span>Cobro registrado · {lastSale.handoffCode}</span>
                            </div>
                            <p className="text-xs text-foreground font-bold">
                                Total cobrado: {formatMxn(lastSale.totalAmount, lastSale.currency)}
                            </p>
                        </div>
                    )}

                    {ticket.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                            Toca el botón <strong>+</strong> de cualquier pieza para iniciar el cobro en mostrador.
                        </div>
                    ) : (
                        <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
                            {ticket.map((line) => (
                                <div
                                    key={line.product.id}
                                    className="rounded-xl border border-border/70 bg-muted/30 p-2.5 space-y-2"
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="text-xs font-black text-foreground truncate">{line.product.name}</p>
                                            <p className="text-[10px] text-muted-foreground">
                                                {line.product.sku} · {formatMxn(line.product.unitPrice, line.product.currency)}
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => updateQty(line.product.id, 0)}
                                            aria-label={`Eliminar ${line.product.name}`}
                                            className="text-muted-foreground hover:text-red-500 cursor-pointer"
                                        >
                                            <span className="material-symbols-outlined text-[16px]">delete</span>
                                        </button>
                                    </div>
                                    <div className="flex items-center justify-between">
                                        <div className="inline-flex items-center border border-border rounded-lg bg-background">
                                            <button
                                                type="button"
                                                onClick={() => updateQty(line.product.id, line.quantity - 1)}
                                                className="px-2.5 py-1 text-xs font-bold cursor-pointer"
                                            >
                                                −
                                            </button>
                                            <span className="px-2 text-xs font-black tabular-nums">{line.quantity}</span>
                                            <button
                                                type="button"
                                                disabled={line.quantity >= line.product.availableQuantity}
                                                onClick={() => updateQty(line.product.id, line.quantity + 1)}
                                                className="px-2.5 py-1 text-xs font-bold disabled:opacity-40 cursor-pointer"
                                            >
                                                +
                                            </button>
                                        </div>
                                        <strong className="text-xs font-black text-foreground tabular-nums">
                                            {formatMxn(line.product.unitPrice * line.quantity, line.product.currency)}
                                        </strong>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Método de cobro */}
                    <div className="space-y-2 pt-1">
                        <span className="block text-xs font-bold text-foreground">Método de cobro</span>
                        <div className="grid grid-cols-3 gap-2">
                            {(
                                [
                                    { id: 'TARJETA', label: 'Tarjeta', icon: 'credit_card' },
                                    { id: 'EFECTIVO', label: 'Efectivo', icon: 'payments' },
                                    { id: 'TRANSFERENCIA', label: 'Transfer.', icon: 'account_balance' },
                                ] as const
                            ).map((m) => (
                                <button
                                    key={m.id}
                                    type="button"
                                    onClick={() => setPaymentMethod(m.id)}
                                    className={`rounded-xl border py-2.5 px-2 flex flex-col items-center gap-1 text-[11px] font-bold transition-colors cursor-pointer ${
                                        paymentMethod === m.id
                                            ? 'bg-foreground text-background border-foreground'
                                            : 'bg-background text-muted-foreground border-border hover:text-foreground'
                                    }`}
                                >
                                    <span className="material-symbols-outlined text-[18px]">{m.icon}</span>
                                    <span>{m.label}</span>
                                </button>
                            ))}
                        </div>
                    </div>

                    {paymentMethod === 'EFECTIVO' ? (
                        <div className="space-y-2">
                            <div className="flex items-center justify-between text-xs">
                                <label htmlFor="mostrador-cash" className="font-bold text-muted-foreground">
                                    Efectivo recibido (MXN)
                                </label>
                                {ticketTotal > 0 && (
                                    <span className="font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                                        Cambio: {formatMxn(changeDue)}
                                    </span>
                                )}
                            </div>
                            <input
                                id="mostrador-cash"
                                type="number"
                                min="0"
                                step="any"
                                value={cashReceivedInput}
                                onChange={(e) => setCashReceivedInput(e.target.value)}
                                placeholder={ticketTotal > 0 ? String(ticketTotal) : '0'}
                                className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm font-black text-foreground outline-none focus:border-indigo-500 tabular-nums"
                            />
                            <div className="grid grid-cols-4 gap-1.5">
                                {[
                                    { label: 'Exacto', val: ticketTotal > 0 ? String(ticketTotal) : '' },
                                    { label: '$500', val: '500' },
                                    { label: '$1000', val: '1000' },
                                    { label: '$2000', val: '2000' },
                                ].map((preset) => (
                                    <button
                                        key={preset.label}
                                        type="button"
                                        onClick={() => setCashReceivedInput(preset.val)}
                                        className="rounded-lg border border-border bg-background hover:bg-muted py-1.5 text-[11px] font-bold text-foreground cursor-pointer"
                                    >
                                        {preset.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-1">
                            <label htmlFor="mostrador-ref" className="text-xs font-bold text-muted-foreground">
                                Referencia / Autorización (opcional)
                            </label>
                            <input
                                id="mostrador-ref"
                                type="text"
                                maxLength={120}
                                value={paymentReference}
                                onChange={(e) => setPaymentReference(e.target.value)}
                                placeholder="Ej. Auth 4821 / Folio SPEI"
                                className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground outline-none focus:border-indigo-500"
                            />
                        </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                        <input
                            type="text"
                            maxLength={150}
                            value={customerName}
                            onChange={(e) => setCustomerName(e.target.value)}
                            placeholder="Cliente (opcional)"
                            className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground outline-none focus:border-indigo-500"
                        />
                        <input
                            type="text"
                            maxLength={40}
                            value={customerPhone}
                            onChange={(e) => setCustomerPhone(e.target.value)}
                            placeholder="Teléfono (opcional)"
                            className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground outline-none focus:border-indigo-500"
                        />
                    </div>

                    {checkoutError && (
                        <p className="text-xs font-bold text-red-500" role="alert">
                            {checkoutError}
                        </p>
                    )}

                    <div className="border-t border-border pt-3 space-y-2">
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span>Subtotal</span>
                            <span className="tabular-nums">{formatMxn(ticketTotal, ticketCurrency)}</span>
                        </div>
                        <div className="flex items-center justify-between text-base font-black text-foreground">
                            <span>Total</span>
                            <span className="tabular-nums">{formatMxn(ticketTotal, ticketCurrency)}</span>
                        </div>
                        <button
                            type="button"
                            disabled={ticket.length === 0 || submitting}
                            onClick={() => void handleCharge()}
                            className="w-full rounded-xl bg-foreground text-background py-3 px-4 text-sm font-black hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity cursor-pointer"
                        >
                            {submitting
                                ? 'Procesando cobro…'
                                : `Cobrar ${formatMxn(ticketTotal, ticketCurrency)} (${methodLabel})`}
                        </button>
                    </div>
                </aside>
            </div>

            {/* Modal Corte Diario */}
            {isCorteOpen && (
                <div
                    className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
                    onClick={() => setIsCorteOpen(false)}
                >
                    <div
                        className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 space-y-4 shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between">
                            <div>
                                <h3 className="text-base font-black text-foreground">Corte Diario · Mostrador Cared</h3>
                                <p className="text-xs text-muted-foreground">
                                    {todaySales.length} {todaySales.length === 1 ? 'venta cobrada hoy' : 'ventas cobradas hoy'}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsCorteOpen(false)}
                                className="size-8 rounded-lg hover:bg-muted flex items-center justify-center cursor-pointer"
                                aria-label="Cerrar corte diario"
                            >
                                <span className="material-symbols-outlined text-[18px]">close</span>
                            </button>
                        </div>
                        <div className="rounded-xl bg-muted/40 border border-border p-3.5 flex items-center justify-between">
                            <span className="text-xs font-bold uppercase text-muted-foreground">Total cobrado hoy</span>
                            <strong className="text-lg font-black text-foreground tabular-nums">
                                {formatMxn(corteDiarioTotal)}
                            </strong>
                        </div>
                        <div className="max-h-64 overflow-y-auto divide-y divide-border/60">
                            {todaySales.length === 0 ? (
                                <p className="py-6 text-center text-xs text-muted-foreground">
                                    Aún no hay ventas cobradas hoy en mostrador.
                                </p>
                            ) : (
                                todaySales.map((s) => (
                                    <div key={s.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                                        <div>
                                            <strong className="text-foreground">{s.handoffCode}</strong>
                                            <span className="block text-[11px] text-muted-foreground">
                                                {s.customerName || 'Venta de mostrador'} ·{' '}
                                                {new Date(s.createdAt).toLocaleTimeString('es-MX', {
                                                    hour: '2-digit',
                                                    minute: '2-digit',
                                                })}
                                            </span>
                                        </div>
                                        <strong className="font-black text-foreground tabular-nums">
                                            {formatMxn(Number(s.paidAmount ?? s.totalAmount ?? 0), s.currency)}
                                        </strong>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
