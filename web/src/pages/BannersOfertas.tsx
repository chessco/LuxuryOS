import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';

interface CommerceProduct {
    id: string;
    sku: string;
    name: string;
    category?: string | null;
    unitPrice: number | string;
    status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
}

interface StorefrontConfig {
    showTopBar: boolean;
    topBarText: string;
    featuredCode: string;
    bestSellersTitle: string;
    featuredTitle: string;
}

interface StoreBanner {
    id: string;
    eyebrow: string;
    title: string;
    description: string;
    discountBadge: string;
    promoCode: string;
    ctaLabel: string;
    category: string;
    campaignTheme: string;
    visible: boolean;
}

interface PromoCodeSummary {
    id: string;
    code: string;
    description?: string;
    type?: 'PERCENT' | 'FIXED';
    value?: number;
    commissionRate?: number;
    commissionRecipient?: string;
    active?: boolean;
}

interface CategoryBackupEntry {
    category: string;
    discountPct: number;
    appliedAt: string;
    originalPrices: Record<string, number>;
}

const CONFIG_KEY = 'pos_storefront_config';
const BANNERS_KEY = 'pos_storefront_banners';
const BACKUPS_KEY = 'pos_category_offer_backups';
const PROMO_CODES_KEY = 'pos_promo_codes';

const DEFAULT_CONFIG: StorefrontConfig = {
    showTopBar: true,
    topBarText: 'Venta directa en ciudad · Piezas certificadas Cared Joyería · Código',
    featuredCode: 'CARED15',
    bestSellersTitle: 'Más vendidos del mes',
    featuredTitle: 'Selección Cared Joyería',
};

const CAMPAIGN_THEMES = [
    'Campaña Principal Cared Joyería',
    'Colección Oro 14K y 18K',
    '40 Aniversario Cared',
    'Oferta Flash de Temporada',
];

const parseJsonSafe = <T,>(raw: unknown, fallback: T): T => {
    if (typeof raw !== 'string' || !raw.trim()) return fallback;
    try {
        return JSON.parse(raw) as T;
    } catch {
        return fallback;
    }
};

const BannersOfertas: React.FC = () => {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    const [products, setProducts] = useState<CommerceProduct[]>([]);
    const [config, setConfig] = useState<StorefrontConfig>(DEFAULT_CONFIG);
    const [banners, setBanners] = useState<StoreBanner[]>([]);
    const [promoCodes, setPromoCodes] = useState<PromoCodeSummary[]>([]);
    const [backups, setBackups] = useState<Record<string, CategoryBackupEntry>>({});

    // Quick category offer state
    const [offerCategory, setOfferCategory] = useState('');
    const [offerDiscountPct, setOfferDiscountPct] = useState('15');
    const [autoPublishBanner, setAutoPublishBanner] = useState(true);

    // New banner form state
    const [eyebrow, setEyebrow] = useState('Promoción Flash');
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [discountBadge, setDiscountBadge] = useState('15% OFF');
    const [promoCode, setPromoCode] = useState('CARED15');
    const [ctaLabel, setCtaLabel] = useState('Ver colección');
    const [bannerCategory, setBannerCategory] = useState('Todas');
    const [campaignTheme, setCampaignTheme] = useState(CAMPAIGN_THEMES[0]);

    const loadAll = useCallback(async () => {
        setLoading(true);
        try {
            const [settingsRes, productsRes] = await Promise.all([
                api.get('/settings'),
                api.get('/commerce/products'),
            ]);
            const settingsMap = settingsRes.data || {};
            const prods: CommerceProduct[] = Array.isArray(productsRes.data) ? productsRes.data : [];
            setProducts(prods.filter((p) => p.status !== 'ARCHIVED'));

            const savedConfig = parseJsonSafe<Partial<StorefrontConfig>>(settingsMap[CONFIG_KEY], {});
            setConfig({ ...DEFAULT_CONFIG, ...savedConfig });

            const savedBanners = parseJsonSafe<StoreBanner[]>(settingsMap[BANNERS_KEY], []);
            setBanners(Array.isArray(savedBanners) ? savedBanners : []);

            const savedPromos = parseJsonSafe<PromoCodeSummary[]>(settingsMap[PROMO_CODES_KEY], []);
            setPromoCodes(Array.isArray(savedPromos) ? savedPromos : []);

            const savedBackups = parseJsonSafe<Record<string, CategoryBackupEntry>>(settingsMap[BACKUPS_KEY], {});
            setBackups(savedBackups && typeof savedBackups === 'object' ? savedBackups : {});
        } catch (err: any) {
            setFeedback({ type: 'err', text: err?.response?.data?.message || 'No se pudo cargar la configuración de banners y ofertas.' });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadAll();
    }, [loadAll]);

    const categories = useMemo(() => {
        const set = new Set<string>();
        for (const p of products) {
            const cat = (p.category || '').trim();
            if (cat) set.add(cat);
        }
        return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
    }, [products]);

    useEffect(() => {
        if (!offerCategory && categories.length > 0) {
            setOfferCategory(categories[0]);
        }
    }, [categories, offerCategory]);

    const handleSaveConfig = async () => {
        setSaving(true);
        setFeedback(null);
        try {
            await api.post('/settings', { [CONFIG_KEY]: JSON.stringify(config) });
            setFeedback({ type: 'ok', text: 'Configuración de cintilla y portada guardada.' });
        } catch (err: any) {
            setFeedback({ type: 'err', text: err?.response?.data?.message || 'No se pudo guardar la configuración de portada.' });
        } finally {
            setSaving(false);
        }
    };

    const persistBanners = async (nextBanners: StoreBanner[], msg?: string) => {
        setSaving(true);
        setFeedback(null);
        try {
            await api.post('/settings', { [BANNERS_KEY]: JSON.stringify(nextBanners) });
            setBanners(nextBanners);
            if (msg) setFeedback({ type: 'ok', text: msg });
        } catch (err: any) {
            setFeedback({ type: 'err', text: err?.response?.data?.message || 'No se pudieron actualizar los banners.' });
        } finally {
            setSaving(false);
        }
    };

    const handleCreateBanner = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim()) {
            setFeedback({ type: 'err', text: 'Captura el titular principal del banner.' });
            return;
        }
        const newBanner: StoreBanner = {
            id: `bn-${Date.now()}`,
            eyebrow: eyebrow.trim() || 'Promoción Cared',
            title: title.trim(),
            description: description.trim(),
            discountBadge: discountBadge.trim(),
            promoCode: promoCode.trim().toUpperCase(),
            ctaLabel: ctaLabel.trim() || 'Ver colección',
            category: bannerCategory || 'Todas',
            campaignTheme,
            visible: true,
        };
        await persistBanners([newBanner, ...banners], 'Banner publicado correctamente.');
        setTitle('');
        setDescription('');
    };

    const toggleBannerVisibility = async (id: string) => {
        const next = banners.map((b) => (b.id === id ? { ...b, visible: !b.visible } : b));
        await persistBanners(next);
    };

    const deleteBanner = async (id: string) => {
        const next = banners.filter((b) => b.id !== id);
        await persistBanners(next, 'Banner eliminado.');
    };

    const handleLaunchCategoryOffer = async () => {
        const targetCategory = offerCategory.trim();
        const pct = Number(offerDiscountPct);
        if (!targetCategory) {
            setFeedback({ type: 'err', text: 'Selecciona una categoría con productos.' });
            return;
        }
        if (!Number.isFinite(pct) || pct <= 0 || pct >= 95) {
            setFeedback({ type: 'err', text: 'Indica un descuento válido entre 1% y 94%.' });
            return;
        }

        const targets = products.filter(
            (p) => (p.category || '').trim().toLowerCase() === targetCategory.toLowerCase()
        );
        if (targets.length === 0) {
            setFeedback({ type: 'err', text: `No hay productos activos en la categoría "${targetCategory}".` });
            return;
        }

        setSaving(true);
        setFeedback(null);
        try {
            const existingBackup = backups[targetCategory];
            const originalPrices: Record<string, number> = existingBackup?.originalPrices
                ? { ...existingBackup.originalPrices }
                : {};

            for (const p of targets) {
                const basePrice = originalPrices[p.id] ?? Number(p.unitPrice || 0);
                if (originalPrices[p.id] === undefined) {
                    originalPrices[p.id] = basePrice;
                }
                const discounted = Math.max(1, Math.round(basePrice * (1 - pct / 100) * 100) / 100);
                await api.patch(`/commerce/products/${p.id}`, { unitPrice: discounted });
            }

            const nextBackups: Record<string, CategoryBackupEntry> = {
                ...backups,
                [targetCategory]: {
                    category: targetCategory,
                    discountPct: pct,
                    appliedAt: new Date().toISOString(),
                    originalPrices,
                },
            };
            await api.post('/settings', { [BACKUPS_KEY]: JSON.stringify(nextBackups) });
            setBackups(nextBackups);

            if (autoPublishBanner) {
                const autoBanner: StoreBanner = {
                    id: `bn-cat-${Date.now()}`,
                    eyebrow: `Especial ${targetCategory}`,
                    title: `${pct}% OFF directo en ${targetCategory}`,
                    description: `Precios rebajados automáticamente en mostrador y catálogo Cared Joyería.`,
                    discountBadge: `${pct}% OFF`,
                    promoCode: config.featuredCode || '',
                    ctaLabel: 'Ver piezas',
                    category: targetCategory,
                    campaignTheme: CAMPAIGN_THEMES[0],
                    visible: true,
                };
                const nextBanners = [autoBanner, ...banners];
                await api.post('/settings', { [BANNERS_KEY]: JSON.stringify(nextBanners) });
                setBanners(nextBanners);
            }

            await loadAll();
            setFeedback({
                type: 'ok',
                text: `Oferta del ${pct}% aplicada a ${targets.length} pieza(s) de "${targetCategory}".`,
            });
        } catch (err: any) {
            setFeedback({ type: 'err', text: err?.response?.data?.message || 'Error al aplicar oferta por categoría.' });
        } finally {
            setSaving(false);
        }
    };

    const handleRestoreCategoryOffer = async () => {
        const targetCategory = offerCategory.trim();
        const backup = backups[targetCategory];
        if (!backup) {
            setFeedback({ type: 'err', text: `No hay precios previos guardados para "${targetCategory}".` });
            return;
        }
        setSaving(true);
        setFeedback(null);
        try {
            const entries = Object.entries(backup.originalPrices);
            for (const [productId, originalPrice] of entries) {
                await api.patch(`/commerce/products/${productId}`, { unitPrice: originalPrice });
            }
            const nextBackups = { ...backups };
            delete nextBackups[targetCategory];
            await api.post('/settings', { [BACKUPS_KEY]: JSON.stringify(nextBackups) });
            setBackups(nextBackups);
            await loadAll();
            setFeedback({ type: 'ok', text: `Precios originales restaurados para "${targetCategory}".` });
        } catch (err: any) {
            setFeedback({ type: 'err', text: err?.response?.data?.message || 'No se pudieron restaurar los precios.' });
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="max-w-7xl mx-auto p-4 md:p-6 space-y-6">
            {/* Header */}
            <div>
                <h1 className="text-3xl font-serif font-semibold text-neutral-900 dark:text-white tracking-tight">
                    Portada, banners y promociones
                </h1>
                <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
                    Personaliza la cintilla superior, lanza ofertas masivas por categoría en 1 clic, administra banners y consulta cupones para Cared Joyería.
                </p>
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

            {/* Quick category offer */}
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-4">
                <div>
                    <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                        Actualización rápida de ofertas por categoría (1 clic)
                    </h2>
                    <p className="text-xs text-neutral-500 mt-0.5">
                        Rebaja precios en lote para mostrador y catálogo simultáneamente, y publica automáticamente su banner en portada.
                    </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                    <div className="md:col-span-4">
                        <label className="block text-xs text-neutral-500 mb-1">Categoría</label>
                        <select
                            value={offerCategory}
                            onChange={(e) => setOfferCategory(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                        >
                            {categories.length === 0 ? (
                                <option value="">Sin categorías registradas</option>
                            ) : (
                                categories.map((cat) => (
                                    <option key={cat} value={cat}>
                                        {cat}
                                    </option>
                                ))
                            )}
                        </select>
                    </div>
                    <div className="md:col-span-3">
                        <label className="block text-xs text-neutral-500 mb-1">Descuento directo (%)</label>
                        <input
                            type="number"
                            min="1"
                            max="94"
                            value={offerDiscountPct}
                            onChange={(e) => setOfferDiscountPct(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                        />
                    </div>
                    <label className="md:col-span-3 flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300 pb-2.5">
                        <input
                            type="checkbox"
                            checked={autoPublishBanner}
                            onChange={(e) => setAutoPublishBanner(e.target.checked)}
                        />
                        Publicar banner automático
                    </label>
                    <div className="md:col-span-2 flex gap-2">
                        <button
                            type="button"
                            disabled={saving || loading}
                            onClick={handleLaunchCategoryOffer}
                            className="flex-1 px-3 py-2 rounded-lg bg-neutral-900 dark:bg-amber-500 text-white dark:text-neutral-950 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                        >
                            Lanzar oferta
                        </button>
                        <button
                            type="button"
                            disabled={saving || !backups[offerCategory]}
                            onClick={handleRestoreCategoryOffer}
                            className="px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium disabled:opacity-40"
                        >
                            Restaurar
                        </button>
                    </div>
                </div>
            </div>

            {/* Cintilla y titulos */}
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-4">
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                    Cintilla promocional y títulos de secciones
                </h2>
                <label className="flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300">
                    <input
                        type="checkbox"
                        checked={config.showTopBar}
                        onChange={(e) => setConfig({ ...config, showTopBar: e.target.checked })}
                    />
                    Mostrar barra promocional superior en la tienda
                </label>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="md:col-span-2">
                        <label className="block text-xs text-neutral-500 mb-1">Texto de la cintilla</label>
                        <input
                            value={config.topBarText}
                            onChange={(e) => setConfig({ ...config, topBarText: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                        />
                    </div>
                    <div>
                        <label className="block text-xs text-neutral-500 mb-1">Código destacado</label>
                        <input
                            value={config.featuredCode}
                            onChange={(e) => setConfig({ ...config, featuredCode: e.target.value.toUpperCase() })}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm uppercase"
                        />
                    </div>
                    <div>
                        <label className="block text-xs text-neutral-500 mb-1">Título sección Más Vendidos</label>
                        <input
                            value={config.bestSellersTitle}
                            onChange={(e) => setConfig({ ...config, bestSellersTitle: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                        />
                    </div>
                    <div className="md:col-span-2">
                        <label className="block text-xs text-neutral-500 mb-1">Título sección Colección Destacada</label>
                        <input
                            value={config.featuredTitle}
                            onChange={(e) => setConfig({ ...config, featuredTitle: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                        />
                    </div>
                </div>

                <div>
                    <button
                        type="button"
                        disabled={saving}
                        onClick={handleSaveConfig}
                        className="px-4 py-2 rounded-lg bg-neutral-900 dark:bg-amber-500 text-white dark:text-neutral-950 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                    >
                        Guardar configuración de portada
                    </button>
                </div>
            </div>

            {/* Active banners + Create banner */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-4">
                    <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                        Banners publicitarios ({banners.length})
                    </h2>

                    {loading ? (
                        <p className="text-xs text-neutral-500 py-6 text-center">Cargando banners...</p>
                    ) : banners.length === 0 ? (
                        <p className="text-xs text-neutral-500 py-6 text-center">
                            Aún no hay banners publicados. Crea el primero desde el formulario lateral.
                        </p>
                    ) : (
                        <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                            {banners.map((b) => (
                                <div key={b.id} className="py-3.5 flex items-start justify-between gap-4">
                                    <div className="space-y-1">
                                        <div className="text-xs text-neutral-500 flex flex-wrap items-center gap-2">
                                            <span>{b.eyebrow}</span>
                                            {b.discountBadge && (
                                                <span className="font-semibold text-neutral-800 dark:text-neutral-200">{b.discountBadge}</span>
                                            )}
                                            {b.promoCode && <span>· Código {b.promoCode}</span>}
                                        </div>
                                        <div className="font-semibold text-sm text-neutral-900 dark:text-white">{b.title}</div>
                                        {b.description && <p className="text-xs text-neutral-500">{b.description}</p>}
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => toggleBannerVisibility(b.id)}
                                            className={`text-xs font-medium underline decoration-dotted underline-offset-4 ${
                                                b.visible ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-400'
                                            }`}
                                        >
                                            {b.visible ? 'Visible' : 'Oculto'}
                                        </button>
                                        <button
                                            type="button"
                                            title="Eliminar banner"
                                            onClick={() => deleteBanner(b.id)}
                                            className="p-1 rounded hover:bg-red-50 dark:hover:bg-red-950/40 text-neutral-400 hover:text-red-600"
                                        >
                                            <span className="material-symbols-outlined text-[18px]">delete</span>
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <form
                    onSubmit={handleCreateBanner}
                    className="lg:col-span-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-3"
                >
                    <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                        Agregar nuevo banner de oferta
                    </h2>

                    <div>
                        <label className="block text-xs text-neutral-500 mb-1">Antetítulo</label>
                        <input
                            value={eyebrow}
                            onChange={(e) => setEyebrow(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                        />
                    </div>
                    <div>
                        <label className="block text-xs text-neutral-500 mb-1">Titular principal *</label>
                        <input
                            required
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            placeholder="Ej. Colección Cared Oro 14K"
                            className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                        />
                    </div>
                    <div>
                        <label className="block text-xs text-neutral-500 mb-1">Descripción de la oferta</label>
                        <textarea
                            rows={2}
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            placeholder="Detalles de vigencia y entrega en ciudad..."
                            className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                        />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-xs text-neutral-500 mb-1">Etiqueta descuento</label>
                            <input
                                value={discountBadge}
                                onChange={(e) => setDiscountBadge(e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                            />
                        </div>
                        <div>
                            <label className="block text-xs text-neutral-500 mb-1">Código promocional</label>
                            <input
                                value={promoCode}
                                onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                                className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm uppercase"
                            />
                        </div>
                        <div>
                            <label className="block text-xs text-neutral-500 mb-1">Botón CTA</label>
                            <input
                                value={ctaLabel}
                                onChange={(e) => setCtaLabel(e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                            />
                        </div>
                        <div>
                            <label className="block text-xs text-neutral-500 mb-1">Categoría destino</label>
                            <select
                                value={bannerCategory}
                                onChange={(e) => setBannerCategory(e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                            >
                                <option value="Todas">Todas</option>
                                {categories.map((cat) => (
                                    <option key={cat} value={cat}>
                                        {cat}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>
                    <div>
                        <label className="block text-xs text-neutral-500 mb-1">Imagen / estilo de campaña</label>
                        <select
                            value={campaignTheme}
                            onChange={(e) => setCampaignTheme(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
                        >
                            {CAMPAIGN_THEMES.map((t) => (
                                <option key={t} value={t}>
                                    {t}
                                </option>
                            ))}
                        </select>
                    </div>

                    <button
                        type="submit"
                        disabled={saving}
                        className="w-full py-2.5 rounded-lg bg-neutral-900 dark:bg-amber-500 text-white dark:text-neutral-950 text-sm font-semibold hover:opacity-90 disabled:opacity-50"
                    >
                        + Publicar banner
                    </button>
                </form>
            </div>

            {/* Registered promo codes summary */}
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                            Códigos promocionales registrados ({promoCodes.length})
                        </h2>
                        <p className="text-xs text-neutral-500">
                            Crea códigos con filtros por categoría, piezas específicas, días en inventario, vigencia y comisiones.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => navigate('/pos/promos')}
                        className="px-4 py-2 rounded-lg bg-neutral-900 dark:bg-amber-500 text-white dark:text-neutral-950 text-xs font-semibold hover:opacity-90 shrink-0"
                    >
                        Abrir Creador de Códigos Promo
                    </button>
                </div>

                {promoCodes.length === 0 ? (
                    <p className="text-xs text-neutral-500 py-4">
                        No hay códigos promocionales registrados aún.
                    </p>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {promoCodes.map((p) => (
                            <div
                                key={p.id}
                                className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-3 flex items-center justify-between gap-3"
                            >
                                <div>
                                    <div className="font-semibold text-sm text-neutral-900 dark:text-white">{p.code}</div>
                                    <div className="text-xs text-neutral-500">{p.description || 'Promoción Cared'}</div>
                                </div>
                                <div className="text-right text-xs text-neutral-700 dark:text-neutral-300 shrink-0">
                                    <div className="font-semibold">
                                        {p.type === 'FIXED' ? `$${p.value || 0}` : `${p.value || 0}%`}
                                    </div>
                                    {p.commissionRecipient && (
                                        <div className="text-[11px] text-neutral-500">
                                            {p.commissionRate || 0}% · {p.commissionRecipient}
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

export default BannersOfertas;
