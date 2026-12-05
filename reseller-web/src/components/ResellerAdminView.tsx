import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../services/api';

type AdminTab = 'reports' | 'loyalty' | 'promos' | 'commissions' | 'mostrador' | 'inventory' | 'banners';
type CommissionSubTab = 'resellers' | 'employees' | 'byCode' | 'byOrder';

interface ProductRecord {
  id: string;
  sku: string;
  name: string;
  category?: string | null;
  unitCost?: number | string | null;
  unitPrice: number | string;
  resellerPrice?: number | string | null;
  stockOnHand: number;
  availableToResellers: boolean;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  createdAt?: string;
}

interface SaleRecord {
  id: string;
  folio?: string;
  channel: string;
  status: string;
  totalAmount?: number | string;
  total?: number | string;
  resellerName?: string;
  sellerName?: string;
  notes?: string | null;
  createdAt: string;
  items?: Array<{
    productId?: string;
    skuSnapshot?: string;
    nameSnapshot?: string;
    quantity: number;
    unitPrice?: number | string;
    lineTotal?: number | string;
  }>;
  payments?: Array<{ method?: string; amount?: number | string }>;
}

interface PromoItem {
  id: string;
  code: string;
  description: string;
  type: 'PERCENT' | 'FIXED';
  value: number;
  minPurchase: number;
  pointsMultiplier: number;
  extraPoints: number;
  category: string;
  minDaysInInventory: number;
  commissionRate: number;
  commissionRecipient: string;
  active: boolean;
}

interface MostradorAccount {
  id: string;
  name: string;
  username: string;
  pin: string;
  active: boolean;
  permissions: {
    applyDiscounts: boolean;
    editPrices: boolean;
    cancelSales: boolean;
    viewDailyCut: boolean;
    sendDailyCutWa: boolean;
    adjustStock: boolean;
    publishFlashOffers: boolean;
  };
}

interface StoreBanner {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  discountBadge: string;
  promoCode: string;
  visible: boolean;
}

interface LoyaltyTierState {
  id?: string;
  name: string;
  minimumSpend: number;
  pointsPerBlock: number;
  color: string;
  freeShipping: boolean;
  benefits: string;
}

interface LoyaltyProgramState {
  name: string;
  active: boolean;
  spendBlockAmount: number;
  pointValue: number;
  minimumRedemptionPoints: number;
  maximumRedemptionPercent: number;
  welcomeBonusPoints: number;
  anniversaryBonusPoints: number;
  referralBonusPoints: number;
  inactivityExpirationMonths: number;
  campaignMultiplier: number;
  campaignName: string;
}

const DEFAULT_LOYALTY_PROGRAM: LoyaltyProgramState = {
  name: '40 Aniversario',
  active: false,
  spendBlockAmount: 20,
  pointValue: 1,
  minimumRedemptionPoints: 25,
  maximumRedemptionPercent: 50,
  welcomeBonusPoints: 0,
  anniversaryBonusPoints: 0,
  referralBonusPoints: 0,
  inactivityExpirationMonths: 12,
  campaignMultiplier: 1,
  campaignName: '',
};

const DEFAULT_LOYALTY_TIERS: LoyaltyTierState[] = [
  { name: 'Bronce', minimumSpend: 0, pointsPerBlock: 1, color: 'Bronce', freeShipping: false, benefits: 'Acumulación base en cada compra liquidada.' },
  { name: 'Plata', minimumSpend: 501, pointsPerBlock: 2, color: 'Plata', freeShipping: false, benefits: 'Doble acumulación para revendedores frecuentes.' },
  { name: 'Oro', minimumSpend: 2501, pointsPerBlock: 3, color: 'Oro', freeShipping: true, benefits: 'Triple acumulación y beneficios preferentes.' },
  { name: 'Diamante', minimumSpend: 6001, pointsPerBlock: 5, color: 'Diamante', freeShipping: true, benefits: 'Máxima acumulación y atención prioritaria.' },
];

const PROMO_KEY = 'pos_promo_codes';
const WA_KEY = 'pos_mostrador_wa_config';
const ACCOUNTS_KEY = 'pos_mostrador_accounts';
const STORE_CONFIG_KEY = 'pos_storefront_config';
const BANNERS_KEY = 'pos_storefront_banners';
const PAID_COMM_KEY = 'pos_paid_commissions';

const formatMxn = (val: number): string =>
  new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits: 0,
  }).format(val);

const parseJson = <T,>(raw: unknown, fallback: T): T => {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

export const ResellerAdminView: React.FC<{ onOpenMostrador: () => void; onExitAdmin: () => void }> = ({
  onOpenMostrador,
  onExitAdmin,
}) => {
  const [tab, setTab] = useState<AdminTab>('reports');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [promos, setPromos] = useState<PromoItem[]>([]);
  const [paidCommissions, setPaidCommissions] = useState<Record<string, boolean>>({});
  const [waConfig, setWaConfig] = useState({ phone: '+526444602572', recipientName: 'Dirección Cared', autoSendOnClose: true, cutTime: '21:00' });
  const [accounts, setAccounts] = useState<MostradorAccount[]>([]);
  const [storeConfig, setStoreConfig] = useState({
    showTopBar: true,
    topBarText: 'Venta directa en ciudad · Piezas certificadas Cared Joyería · Código',
    featuredCode: 'CARED15',
    bestSellersTitle: 'Más vendidos del mes',
    featuredTitle: 'Selección Cared Joyería',
  });
  const [banners, setBanners] = useState<StoreBanner[]>([]);
  const [loyaltyProgram, setLoyaltyProgram] = useState<LoyaltyProgramState>(DEFAULT_LOYALTY_PROGRAM);
  const [loyaltyTiers, setLoyaltyTiers] = useState<LoyaltyTierState[]>(DEFAULT_LOYALTY_TIERS);
  const [loyaltyMembers, setLoyaltyMembers] = useState<any[]>([]);
  const [loyaltySearch, setLoyaltySearch] = useState('');
  const [adjustingMember, setAdjustingMember] = useState<any | null>(null);
  const [adjDelta, setAdjDelta] = useState('');
  const [adjReason, setAdjReason] = useState('');

  // Sub-states
  const [commTab, setCommTab] = useState<CommissionSubTab>('resellers');
  const [invSearch, setInvSearch] = useState('');
  const [scanSku, setScanSku] = useState('');
  const [scanQty, setScanQty] = useState('1');
  const [showNewProd, setShowNewProd] = useState(false);
  const [newProd, setNewProd] = useState({ sku: '', name: '', category: 'Joyería', unitPrice: '', unitCost: '', resellerPrice: '', stockOnHand: '1' });

  // Promo form
  const [promoForm, setPromoForm] = useState({
    code: '',
    description: '',
    type: 'PERCENT' as 'PERCENT' | 'FIXED',
    value: '15',
    minPurchase: '0',
    pointsMultiplier: 1,
    extraPoints: '0',
    category: 'Todas',
    minDaysInInventory: 0,
    commissionRate: '0',
    commissionRecipient: '',
  });

  // Mostrador account form
  const [opForm, setOpForm] = useState({
    name: '',
    username: '',
    pin: '',
    permissions: {
      applyDiscounts: true,
      editPrices: false,
      cancelSales: false,
      viewDailyCut: true,
      sendDailyCutWa: true,
      adjustStock: true,
      publishFlashOffers: false,
    },
  });

  // Banner form
  const [bannerForm, setBannerForm] = useState({
    eyebrow: 'Promoción Flash',
    title: '',
    description: '',
    discountBadge: '15% OFF',
    promoCode: 'CARED15',
  });
  const [offerCat, setOfferCat] = useState('');
  const [offerPct, setOfferPct] = useState('15');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [prodRes, salesRes, setRes, loyRes, memRes] = await Promise.all([
        api.get('/commerce/products'),
        api.get('/commerce/sales'),
        api.get('/settings'),
        api.get('/commerce/loyalty').catch(() => ({ data: null })),
        api.get('/commerce/loyalty/members').catch(() => ({ data: [] })),
      ]);
      const prodList: ProductRecord[] = Array.isArray(prodRes.data) ? prodRes.data : [];
      setProducts(prodList.filter((p) => p.status !== 'ARCHIVED'));
      setSales(Array.isArray(salesRes.data) ? salesRes.data : []);
      const s = setRes.data || {};
      setPromos(parseJson<PromoItem[]>(s[PROMO_KEY], []));
      setPaidCommissions(parseJson<Record<string, boolean>>(s[PAID_COMM_KEY], {}));
      setWaConfig((prev) => ({ ...prev, ...parseJson(s[WA_KEY], {}) }));
      setAccounts(parseJson<MostradorAccount[]>(s[ACCOUNTS_KEY], []));
      setStoreConfig((prev) => ({ ...prev, ...parseJson(s[STORE_CONFIG_KEY], {}) }));
      setBanners(parseJson<StoreBanner[]>(s[BANNERS_KEY], []));
      const rawProg = loyRes?.data?.program ?? loyRes?.data;
      if (rawProg) {
        setLoyaltyProgram({
          name: rawProg?.name || '40 Aniversario',
          active: Boolean(rawProg?.isActive ?? rawProg?.active ?? false),
          spendBlockAmount: Number(rawProg?.spendBlock ?? rawProg?.spendBlockMxn ?? rawProg?.spendBlockAmount ?? 20),
          pointValue: Number(rawProg?.pointValue ?? rawProg?.pointValueMxn ?? 1),
          minimumRedemptionPoints: Number(rawProg?.minRedemptionPoints ?? rawProg?.minimumRedemptionPoints ?? 25),
          maximumRedemptionPercent: Number(rawProg?.maxRedemptionPercent ?? rawProg?.maximumRedemptionPercent ?? 50),
          welcomeBonusPoints: Number(rawProg?.welcomeBonusPoints ?? 0),
          anniversaryBonusPoints: Number(rawProg?.anniversaryBonusPoints ?? 0),
          referralBonusPoints: Number(rawProg?.referralBonusPoints ?? 0),
          inactivityExpirationMonths: Number(rawProg?.inactivityMonths ?? rawProg?.inactivityExpirationMonths ?? 12),
          campaignMultiplier: Number(rawProg?.campaignMultiplier ?? 1),
          campaignName: String(rawProg?.campaignName || ''),
        });
      }
      const rawTiers = Array.isArray(loyRes?.data?.tiers) && loyRes.data.tiers.length > 0 ? loyRes.data.tiers : null;
      if (rawTiers) {
        setLoyaltyTiers(
          rawTiers.map((t: any) => ({
            id: t?.id,
            name: String(t?.name || ''),
            minimumSpend: Number(t?.minLifetimeSpend ?? t?.minimumSpend ?? 0),
            pointsPerBlock: Number(t?.pointsPerBlock ?? 1),
            color: String(t?.color || 'Bronce'),
            freeShipping: Boolean(t?.freeShipping),
            benefits: String(t?.benefits || ''),
          }))
        );
      }
      const memList = Array.isArray(memRes?.data?.items)
        ? memRes.data.items
        : Array.isArray(memRes?.data)
        ? memRes.data
        : [];
      setLoyaltyMembers(memList);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.response?.data?.message || 'Error al cargar datos de Admin POS.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      const c = (p.category || '').trim();
      if (c) set.add(c);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [products]);

  useEffect(() => {
    if (!offerCat && categories.length > 0) setOfferCat(categories[0]);
  }, [categories, offerCat]);

  const paidSales = useMemo(
    () => sales.filter((s) => String(s.status || '').toUpperCase() === 'PAID'),
    [sales]
  );

  // Report KPIs (8 tarjetas en 2 filas de 4 + últimos 7 días + rentabilidad por categoría)
  const reportStats = useMemo(() => {
    const productById = new Map(products.map((p) => [p.id, p]));
    const now = new Date();
    const monthPrefix = now.toISOString().slice(0, 7);
    const todayKey = now.toISOString().slice(0, 10);

    let historicalRevenue = 0;
    let monthRevenue = 0;
    let monthOrders = 0;
    let totalCogs = 0;
    let todayCost = 0;
    let todaySales = 0;
    let todayProfit = 0;
    let todayCount = 0;
    let totalUnitsSold = 0;
    const clientSet = new Set<string>();
    const catMap = new Map<string, { units: number; revenue: number; cost: number }>();

    // Mapa de últimos 7 días
    const dayBuckets: Array<{ key: string; label: string; revenue: number; profit: number }> = [];
    const dayMap = new Map<string, { key: string; label: string; revenue: number; profit: number }>();
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' }).replace('.', '');
      const bucket = { key, label, revenue: 0, profit: 0 };
      dayBuckets.push(bucket);
      dayMap.set(key, bucket);
    }

    for (const s of paidSales) {
      const amt = Number(s.totalAmount ?? s.total ?? 0);
      historicalRevenue += amt;
      const dateKey = String(s.createdAt || '').slice(0, 10);
      const isThisMonth = dateKey.startsWith(monthPrefix);
      const isToday = dateKey === todayKey;

      if (isThisMonth) {
        monthRevenue += amt;
        monthOrders += 1;
      }
      if (isToday) {
        todaySales += amt;
        todayCount += 1;
      }
      if (s.resellerName || s.sellerName) {
        clientSet.add(String(s.resellerName || s.sellerName));
      }

      let saleCost = 0;
      for (const item of s.items || []) {
        const prod = item.productId ? productById.get(item.productId) : undefined;
        const qty = Number(item.quantity || 0);
        totalUnitsSold += qty;
        const unitCost = Number(prod?.unitCost || 0);
        const lineCost = unitCost * qty;
        const lineRev = Number(item.lineTotal ?? Number(item.unitPrice || 0) * qty);
        saleCost += lineCost;
        totalCogs += lineCost;
        if (isToday) todayCost += lineCost;

        const cat = (prod?.category || 'Joyería').trim() || 'Joyería';
        const cur = catMap.get(cat) || { units: 0, revenue: 0, cost: 0 };
        cur.units += qty;
        cur.revenue += lineRev;
        cur.cost += lineCost;
        catMap.set(cat, cur);
      }

      const saleProfit = amt - saleCost;
      if (isToday) todayProfit += saleProfit;
      const dayBucket = dayMap.get(dateKey);
      if (dayBucket) {
        dayBucket.revenue += amt;
        dayBucket.profit += saleProfit;
      }
    }

    const totalCommissions = paidSales.reduce((acc, s) => {
      if (s.channel !== 'RESELLER_POS') return acc;
      const amt = Number(s.totalAmount ?? s.total ?? 0);
      return acc + Math.round(amt * 0.1);
    }, 0);

    const grossProfit = historicalRevenue - totalCogs;
    const netProfit = grossProfit - totalCommissions;
    const marginPct = historicalRevenue > 0 ? (grossProfit / historicalRevenue) * 100 : 0;
    const invCost = products.reduce((a, p) => a + Number(p.stockOnHand || 0) * Number(p.unitCost || 0), 0);
    const invSale = products.reduce((a, p) => a + Number(p.stockOnHand || 0) * Number(p.unitPrice || 0), 0);
    const lowStock = products.filter((p) => Number(p.stockOnHand || 0) <= 2).length;

    const catList = Array.from(catMap.entries())
      .map(([name, v]) => ({
        name,
        ...v,
        profit: v.revenue - v.cost,
        margin: v.revenue > 0 ? ((v.revenue - v.cost) / v.revenue) * 100 : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    const maxDaily = Math.max(1, ...dayBuckets.map((d) => Math.max(d.revenue, d.profit)));
    const maxCatRev = Math.max(1, ...catList.map((c) => c.revenue));

    return {
      monthRevenue,
      monthOrders,
      historicalRevenue,
      totalCogs,
      todayCost,
      grossProfit,
      netProfit,
      totalCommissions,
      marginPct,
      todaySales,
      todayProfit,
      todayCount,
      avgTicket: paidSales.length > 0 ? historicalRevenue / paidSales.length : 0,
      totalUnitsSold,
      clientCount: clientSet.size,
      invCost,
      invPotential: invSale - invCost,
      lowStock,
      catList,
      dayBuckets,
      maxDaily,
      maxCatRev,
    };
  }, [paidSales, products]);

  const exportReportsCsv = () => {
    const headers = ['Fecha', 'Folio', 'Canal', 'Estado', 'Total'];
    const rows = paidSales.map((s) => [
      String(s.createdAt || '').slice(0, 10),
      s.folio || s.id,
      s.channel,
      s.status,
      Number(s.totalAmount ?? s.total ?? 0),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reporte-ventas-cared-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Reseller commissions summary (Para revendedores)
  const resellerCommissions = useMemo(() => {
    const prodById = new Map(products.map((p) => [p.id, p]));
    const byReseller = new Map<string, { name: string; sales: number; netBase: number; commission: number }>();
    for (const s of paidSales) {
      if (s.channel !== 'RESELLER_POS') continue;
      const name = s.resellerName || s.sellerName || 'Revendedor Cared';
      const amt = Number(s.totalAmount ?? s.total ?? 0);
      let estMargin = 0;
      for (const it of s.items || []) {
        const p = it.productId ? prodById.get(it.productId) : undefined;
        const pub = Number(p?.unitPrice || it.unitPrice || 0);
        const resP = Number(p?.resellerPrice ?? it.unitPrice ?? 0);
        estMargin += Math.max(0, pub - resP) * Number(it.quantity || 0);
      }
      const cur = byReseller.get(name) || { name, sales: 0, netBase: 0, commission: 0 };
      cur.sales += 1;
      cur.netBase += amt;
      cur.commission += estMargin > 0 ? estMargin : Math.round(amt * 0.1);
      byReseller.set(name, cur);
    }
    return Array.from(byReseller.values());
  }, [paidSales, products]);

  // Handlers
  const savePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoForm.code.trim()) return;
    const next: PromoItem[] = [
      {
        id: `pr-${Date.now()}`,
        code: promoForm.code.trim().toUpperCase(),
        description: promoForm.description.trim() || 'Promoción Cared Joyería',
        type: promoForm.type,
        value: Number(promoForm.value || 0),
        minPurchase: Number(promoForm.minPurchase || 0),
        pointsMultiplier: promoForm.pointsMultiplier,
        extraPoints: Number(promoForm.extraPoints || 0),
        category: promoForm.category,
        minDaysInInventory: promoForm.minDaysInInventory,
        commissionRate: Number(promoForm.commissionRate || 0),
        commissionRecipient: promoForm.commissionRecipient.trim(),
        active: true,
      },
      ...promos,
    ];
    setSaving(true);
    try {
      await api.post('/settings', { [PROMO_KEY]: JSON.stringify(next) });
      setPromos(next);
      setPromoForm({ ...promoForm, code: '', description: '', commissionRecipient: '' });
      setFeedback({ type: 'ok', text: 'Código promocional guardado.' });
    } finally {
      setSaving(false);
    }
  };

  const toggleCommissionPaid = async (key: string) => {
    const next = { ...paidCommissions, [key]: !paidCommissions[key] };
    await api.post('/settings', { [PAID_COMM_KEY]: JSON.stringify(next) });
    setPaidCommissions(next);
  };

  const saveWaConfig = async () => {
    setSaving(true);
    try {
      await api.post('/settings', { [WA_KEY]: JSON.stringify(waConfig) });
      setFeedback({ type: 'ok', text: 'WhatsApp de corte diario guardado.' });
    } finally {
      setSaving(false);
    }
  };

  const createMostradorAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opForm.name.trim() || !opForm.username.trim() || opForm.pin.trim().length < 4) {
      setFeedback({ type: 'err', text: 'Captura nombre, usuario y PIN de al menos 4 dígitos.' });
      return;
    }
    const next: MostradorAccount[] = [
      {
        id: `op-${Date.now()}`,
        name: opForm.name.trim(),
        username: opForm.username.trim().toLowerCase(),
        pin: opForm.pin.trim(),
        active: true,
        permissions: { ...opForm.permissions },
      },
      ...accounts,
    ];
    await api.post('/settings', { [ACCOUNTS_KEY]: JSON.stringify(next) });
    setAccounts(next);
    setOpForm({ ...opForm, name: '', username: '', pin: '' });
    setFeedback({ type: 'ok', text: 'Cuenta de mostrador creada.' });
  };

  const adjustProductStock = async (p: ProductRecord, delta: number) => {
    const res = await api.post(`/commerce/products/${p.id}/movements`, {
      type: delta > 0 ? 'ENTRY' : 'EXIT',
      quantityDelta: delta,
      comments: 'Ajuste desde Admin POS',
    });
    const stockAfter = res.data?.product?.stockOnHand ?? p.stockOnHand + delta;
    setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, stockOnHand: stockAfter } : x)));
  };

  const handleScanEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const found = products.find((p) => p.sku.toLowerCase() === scanSku.trim().toLowerCase());
    if (!found) {
      setFeedback({ type: 'err', text: `SKU "${scanSku.trim()}" no encontrado.` });
      return;
    }
    const qty = Math.max(1, parseInt(scanQty || '1', 10) || 1);
    await adjustProductStock(found, qty);
    setScanSku('');
    setFeedback({ type: 'ok', text: `+${qty} unidades agregadas a ${found.sku}.` });
  };

  const createProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.post('/commerce/products', {
      sku: newProd.sku.trim().toUpperCase(),
      name: newProd.name.trim(),
      category: newProd.category.trim() || 'Joyería',
      unitPrice: Number(newProd.unitPrice || 0),
      ...(newProd.unitCost ? { unitCost: Number(newProd.unitCost) } : {}),
      ...(newProd.resellerPrice ? { resellerPrice: Number(newProd.resellerPrice) } : {}),
      stockOnHand: Math.max(0, parseInt(newProd.stockOnHand || '0', 10) || 0),
      availableToResellers: true,
      status: 'ACTIVE',
    });
    setProducts((prev) => [res.data, ...prev]);
    setShowNewProd(false);
    setNewProd({ sku: '', name: '', category: 'Joyería', unitPrice: '', unitCost: '', resellerPrice: '', stockOnHand: '1' });
    setFeedback({ type: 'ok', text: 'Producto creado.' });
  };

  const saveStoreConfig = async () => {
    await api.post('/settings', { [STORE_CONFIG_KEY]: JSON.stringify(storeConfig) });
    setFeedback({ type: 'ok', text: 'Configuración de portada guardada.' });
  };

  const publishBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bannerForm.title.trim()) return;
    const next: StoreBanner[] = [
      { id: `bn-${Date.now()}`, ...bannerForm, visible: true },
      ...banners,
    ];
    await api.post('/settings', { [BANNERS_KEY]: JSON.stringify(next) });
    setBanners(next);
    setBannerForm({ ...bannerForm, title: '', description: '' });
    setFeedback({ type: 'ok', text: 'Banner publicado.' });
  };

  const launchCategoryOffer = async () => {
    const pct = Number(offerPct);
    if (!offerCat || !Number.isFinite(pct) || pct <= 0 || pct >= 95) return;
    const targets = products.filter((p) => (p.category || '').toLowerCase() === offerCat.toLowerCase());
    for (const p of targets) {
      const nextPrice = Math.max(1, Math.round(Number(p.unitPrice || 0) * (1 - pct / 100) * 100) / 100);
      await api.patch(`/commerce/products/${p.id}`, { unitPrice: nextPrice });
    }
    await loadAll();
    setFeedback({ type: 'ok', text: `Descuento de ${pct}% aplicado a ${targets.length} pieza(s) en ${offerCat}.` });
  };

  const filteredProducts = products.filter(
    (p) =>
      !invSearch.trim() ||
      p.name.toLowerCase().includes(invSearch.toLowerCase()) ||
      p.sku.toLowerCase().includes(invSearch.toLowerCase()) ||
      (p.category || '').toLowerCase().includes(invSearch.toLowerCase())
  );

  return (
    <section className="cared-admin-shell" aria-label="Panel Admin Cared">
      <aside className="cared-admin-sidebar">
        <div className="cared-admin-brand">
          <strong>ADMIN CARED</strong>
          <small>Sincronización en vivo</small>
        </div>
        <nav className="cared-admin-nav">
          {([
            { id: 'reports', label: 'Reportes de Ventas', icon: 'analytics' },
            { id: 'loyalty', label: '40 Aniversario', icon: 'workspace_premium' },
            { id: 'promos', label: 'Códigos Promo', icon: 'sell' },
            { id: 'commissions', label: 'Comisiones', icon: 'payments' },
            { id: 'mostrador', label: 'Mostrador y Permisos', icon: 'manage_accounts' },
            { id: 'inventory', label: 'Inventario en Vivo', icon: 'inventory_2' },
            { id: 'banners', label: 'Banners y Ofertas', icon: 'auto_awesome' },
          ] as const).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`cared-admin-nav-btn ${tab === item.id ? 'active' : ''}`}
            >
              <span className="material-symbols-outlined">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </nav>
        <div className="cared-admin-footer-actions">
          <button type="button" onClick={loadAll}>Refrescar datos</button>
          <button type="button" onClick={onExitAdmin}>Salir de Admin</button>
        </div>
      </aside>

      <div className="cared-admin-main">
        {feedback && (
          <div className={`cared-feedback ${feedback.type === 'ok' ? 'ok' : 'err'}`}>{feedback.text}</div>
        )}
        {loading && <p className="empty-state">Sincronizando datos…</p>}

        {!loading && tab === 'reports' && (
          <div className="cared-admin-panel">
            <div className="cared-row-between">
              <div>
                <h2>Reportes de ventas y ganancias</h2>
                <p className="cared-muted">Ingresos, costo de mercancía (COGS), margen bruto y utilidad neta sincronizados en vivo para Cared Joyería.</p>
              </div>
              <button type="button" className="cared-btn-outline" onClick={exportReportsCsv}>
                Descargar CSV
              </button>
            </div>

            <div className="cared-kpi-grid-4">
              <div className="cared-kpi-card">
                <small>Ingresos del mes</small>
                <strong>{formatMxn(reportStats.monthRevenue)}</strong>
                <span>{reportStats.monthOrders} pedidos · Total histórico {formatMxn(reportStats.historicalRevenue)}</span>
              </div>
              <div className="cared-kpi-card">
                <small>Ganancia bruta</small>
                <strong>{formatMxn(reportStats.grossProfit)}</strong>
                <span>Margen bruto {reportStats.marginPct.toFixed(1)}%</span>
              </div>
              <div className="cared-kpi-card">
                <small>Costo de mercancía (COGS)</small>
                <strong>{formatMxn(reportStats.totalCogs)}</strong>
                <span>Costo de hoy: {formatMxn(reportStats.todayCost)}</span>
              </div>
              <div className="cared-kpi-card">
                <small>Ganancia neta (post-comisiones)</small>
                <strong>{formatMxn(reportStats.netProfit)}</strong>
                <span>Comisiones: {formatMxn(reportStats.totalCommissions)}</span>
              </div>
              <div className="cared-kpi-card">
                <small>Ventas de hoy</small>
                <strong>{formatMxn(reportStats.todaySales)}</strong>
                <span>Ganancia hoy: {formatMxn(reportStats.todayProfit)} ({reportStats.todayCount} ped.)</span>
              </div>
              <div className="cared-kpi-card">
                <small>Ticket promedio</small>
                <strong>{formatMxn(reportStats.avgTicket)}</strong>
                <span>{reportStats.totalUnitsSold} uds. · {reportStats.clientCount} clientes</span>
              </div>
              <div className="cared-kpi-card">
                <small>Inventario valuado al costo</small>
                <strong>{formatMxn(reportStats.invCost)}</strong>
                <span>Ganancia potencial: {formatMxn(reportStats.invPotential)}</span>
              </div>
              <div className="cared-kpi-card">
                <small>Inventario en alerta</small>
                <strong style={{ color: reportStats.lowStock > 0 ? '#b45309' : undefined }}>{reportStats.lowStock}</strong>
                <span>Piezas en o debajo del mínimo</span>
              </div>
            </div>

            <div className="cared-reports-bottom">
              <div className="cared-card">
                <div className="cared-row-between">
                  <div>
                    <h3>Ingresos vs. Ganancia diaria (últimos 7 días)</h3>
                    <small className="cared-muted">Comparativa en MXN de ventas cobradas y margen bruto diario</small>
                  </div>
                  <div className="cared-chart-legend">
                    <span><i className="dot-black" /> Ingresos</span>
                    <span><i className="dot-gray" /> Ganancia bruta</span>
                  </div>
                </div>
                <div className="cared-bar-chart">
                  {reportStats.dayBuckets.map((d) => {
                    const revH = d.revenue > 0 ? Math.max(8, Math.round((d.revenue / reportStats.maxDaily) * 140)) : 2;
                    const profH = d.profit > 0 ? Math.max(6, Math.round((d.profit / reportStats.maxDaily) * 140)) : 2;
                    return (
                      <div key={d.key} className="cared-bar-col">
                        <div className="cared-bar-pair">
                          <div className="cared-bar-wrap">
                            {d.revenue > 0 && <span className="cared-bar-val">{formatMxn(d.revenue)}</span>}
                            <div className="cared-bar-rev" style={{ height: `${revH}px` }} />
                          </div>
                          <div className="cared-bar-wrap">
                            <div className="cared-bar-prof" style={{ height: `${profH}px` }} />
                          </div>
                        </div>
                        <small className="cared-bar-label">{d.label}</small>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="cared-card">
                <div>
                  <h3>Rentabilidad por categoría</h3>
                  <small className="cared-muted">Ingresos, ganancia bruta y margen porcentual</small>
                </div>
                {reportStats.catList.length === 0 ? (
                  <p className="cared-muted">Aún no hay ventas cobradas para calcular categorías.</p>
                ) : (
                  <div className="cared-cat-progress-list">
                    {reportStats.catList.map((c) => {
                      const pctWidth = Math.max(6, Math.round((c.revenue / reportStats.maxCatRev) * 100));
                      return (
                        <div key={c.name} className="cared-cat-progress-item">
                          <div className="cared-row-between">
                            <span><strong>{c.name}</strong> · <small>{c.units} uds.</small></span>
                            <strong>{formatMxn(c.revenue)}</strong>
                          </div>
                          <div className="cared-progress-track">
                            <div className="cared-progress-fill" style={{ width: `${pctWidth}%` }} />
                          </div>
                          <div className="cared-row-between cared-cat-sub">
                            <span>Costo: {formatMxn(c.cost)}</span>
                            <span><strong>Ganancia: {formatMxn(c.profit)} ({c.margin.toFixed(1)}%)</strong></span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {!loading && tab === 'loyalty' && (
          <div className="cared-admin-panel">
            <div className="cared-row-between cared-loyalty-head">
              <div>
                <p className="cared-eyebrow-red">PROGRAMA DE LEALTAD CARED · JOYERÍA</p>
                <h2>40 Aniversario</h2>
                <p className="cared-muted">Configura niveles por gasto acumulado en joyería, valor del punto en MXN y reglas de acumulación y canje para revendedores en Cared.</p>
              </div>
              <label className="cared-active-pill">
                <input
                  type="checkbox"
                  checked={loyaltyProgram.active}
                  onChange={(e) => setLoyaltyProgram({ ...loyaltyProgram, active: e.target.checked })}
                />
                Programa activo
              </label>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSaving(true);
                setFeedback(null);
                try {
                  await api.put(
                    '/commerce/loyalty',
                    {
                      isActive: Boolean(loyaltyProgram.active),
                      spendBlockMxn: Number(loyaltyProgram.spendBlockAmount),
                      pointValueMxn: Number(loyaltyProgram.pointValue),
                      minRedemptionPoints: Math.round(Number(loyaltyProgram.minimumRedemptionPoints)),
                      maxRedemptionPercent: Number(loyaltyProgram.maximumRedemptionPercent),
                      inactivityMonths: Math.round(Number(loyaltyProgram.inactivityExpirationMonths)),
                      tiers: loyaltyTiers.map((t) => ({
                        name: String(t.name || '').trim(),
                        minLifetimeSpend: Number(t.minimumSpend || 0),
                        pointsPerBlock: Math.round(Number(t.pointsPerBlock || 1)),
                        color: t.color ? String(t.color).trim() : undefined,
                        benefits: t.benefits ? String(t.benefits).trim() : undefined,
                        freeShipping: Boolean(t.freeShipping),
                      })),
                    },
                    { headers: { 'Idempotency-Key': `loy-save-${Date.now()}` } }
                  );
                  setFeedback({ type: 'ok', text: 'Programa 40 Aniversario guardado correctamente.' });
                  await loadAll();
                } catch (err: any) {
                  setFeedback({ type: 'err', text: err?.response?.data?.message || 'No fue posible guardar el programa.' });
                } finally {
                  setSaving(false);
                }
              }}
              className="cared-admin-panel"
            >
              <div className="cared-card">
                <div className="cared-row-between">
                  <div>
                    <h3>Economía de puntos</h3>
                    <small className="cared-muted">Reglas base de acumulación y canje para ventas RESELLER_POS.</small>
                  </div>
                  <span className="cared-mono-badge">1 pt = {formatMxn(loyaltyProgram.pointValue)}</span>
                </div>
                <div className="cared-loyalty-grid-5">
                  <label className="cared-field">
                    <span>Nombre del programa</span>
                    <input value={loyaltyProgram.name} disabled className="cared-input" />
                  </label>
                  <label className="cared-field">
                    <span>Bloque de gasto (MXN)</span>
                    <input type="number" min="1" value={loyaltyProgram.spendBlockAmount} onChange={(e) => setLoyaltyProgram({ ...loyaltyProgram, spendBlockAmount: Number(e.target.value) })} className="cared-input" />
                  </label>
                  <label className="cared-field">
                    <span>Valor de 1 punto (MXN)</span>
                    <input type="number" min="0" step="0.01" value={loyaltyProgram.pointValue} onChange={(e) => setLoyaltyProgram({ ...loyaltyProgram, pointValue: Number(e.target.value) })} className="cared-input" />
                  </label>
                  <label className="cared-field">
                    <span>Mínimo para canjear</span>
                    <input type="number" min="0" value={loyaltyProgram.minimumRedemptionPoints} onChange={(e) => setLoyaltyProgram({ ...loyaltyProgram, minimumRedemptionPoints: Number(e.target.value) })} className="cared-input" />
                  </label>
                  <label className="cared-field">
                    <span>Tope por compra (%)</span>
                    <input type="number" min="0" max="100" value={loyaltyProgram.maximumRedemptionPercent} onChange={(e) => setLoyaltyProgram({ ...loyaltyProgram, maximumRedemptionPercent: Number(e.target.value) })} className="cared-input" />
                  </label>
                </div>
              </div>

              <div className="cared-card">
                <div className="cared-row-between">
                  <div>
                    <h3>Niveles de lealtad ({loyaltyTiers.length})</h3>
                    <small className="cared-muted">Personaliza nombres, umbrales de gasto acumulado en joyería y puntos por cada ${loyaltyProgram.spendBlockAmount || 20} MXN.</small>
                  </div>
                  <button
                    type="button"
                    className="cared-btn-outline"
                    onClick={() => {
                      const maxMin = loyaltyTiers.reduce((acc, t) => Math.max(acc, Number(t.minimumSpend || 0)), 0);
                      setLoyaltyTiers((prev) => [
                        ...prev,
                        {
                          name: `Nivel ${prev.length + 1}`,
                          minimumSpend: maxMin + 1000,
                          pointsPerBlock: Math.max(1, (prev[prev.length - 1]?.pointsPerBlock || 1) + 1),
                          color: 'Rojo Cared',
                          freeShipping: true,
                          benefits: 'Beneficios preferentes en pedidos de joyería Cared.',
                        },
                      ]);
                    }}
                  >
                    + Agregar nivel
                  </button>
                </div>

                <div className="cared-tier-list">
                  {loyaltyTiers.map((tier, idx) => {
                    const sorted = [...loyaltyTiers].sort((a, b) => Number(a.minimumSpend) - Number(b.minimumSpend));
                    const pos = sorted.indexOf(tier);
                    const nextTier = pos >= 0 ? sorted[pos + 1] : undefined;
                    const rangeLabel = nextTier
                      ? `${formatMxn(tier.minimumSpend)} a ${formatMxn(Math.max(tier.minimumSpend, nextTier.minimumSpend - 1))}`
                      : `${formatMxn(tier.minimumSpend)} en adelante`;
                    const block = Math.max(0.01, Number(loyaltyProgram.spendBlockAmount || 20));
                    const returnPct = ((Number(tier.pointsPerBlock || 0) * Number(loyaltyProgram.pointValue || 1)) / block) * 100;

                    return (
                      <div key={tier.id || `${tier.name}-${idx}`} className="cared-tier-box">
                        <div className="cared-tier-grid">
                          <label className="cared-field">
                            <span>Nombre del nivel</span>
                            <input value={tier.name} onChange={(e) => setLoyaltyTiers((cur) => cur.map((t, i) => (i === idx ? { ...t, name: e.target.value } : t)))} className="cared-input" />
                          </label>
                          <label className="cared-field">
                            <span>Gasto mínimo (MXN)</span>
                            <input type="number" min="0" value={tier.minimumSpend} onChange={(e) => setLoyaltyTiers((cur) => cur.map((t, i) => (i === idx ? { ...t, minimumSpend: Number(e.target.value) } : t)))} className="cared-input" />
                          </label>
                          <label className="cared-field">
                            <span>Pts c/ ${loyaltyProgram.spendBlockAmount || 20} MXN</span>
                            <input type="number" min="1" value={tier.pointsPerBlock} onChange={(e) => setLoyaltyTiers((cur) => cur.map((t, i) => (i === idx ? { ...t, pointsPerBlock: Number(e.target.value) } : t)))} className="cared-input" />
                          </label>
                          <label className="cared-field">
                            <span>Color distintivo</span>
                            <select value={tier.color} onChange={(e) => setLoyaltyTiers((cur) => cur.map((t, i) => (i === idx ? { ...t, color: e.target.value } : t)))} className="cared-input">
                              <option>Bronce</option>
                              <option>Plata</option>
                              <option>Oro</option>
                              <option>Diamante</option>
                              <option>Rojo Cared</option>
                            </select>
                          </label>
                          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              disabled={loyaltyTiers.length <= 1}
                              onClick={() => setLoyaltyTiers((cur) => cur.filter((_, i) => i !== idx))}
                              className="cared-btn-outline"
                            >
                              Eliminar
                            </button>
                          </div>
                        </div>
                        <div className="cared-tier-sub">
                          <small className="cared-muted">Rango: <strong>{rangeLabel}</strong> · {tier.pointsPerBlock} pt(s) / ${block} ({returnPct.toFixed(1).replace(/\.0$/, '')}% retorno)</small>
                          <input value={tier.benefits} onChange={(e) => setLoyaltyTiers((cur) => cur.map((t, i) => (i === idx ? { ...t, benefits: e.target.value } : t)))} placeholder="Beneficios del nivel" className="cared-input" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="cared-card">
                <div>
                  <h3>Reglas avanzadas</h3>
                  <small className="cared-muted">Bonos manuales configurables, caducidad y campañas multiplicadoras auditables.</small>
                </div>
                <div className="cared-loyalty-grid-4">
                  <label className="cared-field"><span>Bono de bienvenida</span><input type="number" min="0" value={loyaltyProgram.welcomeBonusPoints} onChange={(e) => setLoyaltyProgram({ ...loyaltyProgram, welcomeBonusPoints: Number(e.target.value) })} className="cared-input" /></label>
                  <label className="cared-field"><span>Bono aniversario</span><input type="number" min="0" value={loyaltyProgram.anniversaryBonusPoints} onChange={(e) => setLoyaltyProgram({ ...loyaltyProgram, anniversaryBonusPoints: Number(e.target.value) })} className="cared-input" /></label>
                  <label className="cared-field"><span>Bono por referido</span><input type="number" min="0" value={loyaltyProgram.referralBonusPoints} onChange={(e) => setLoyaltyProgram({ ...loyaltyProgram, referralBonusPoints: Number(e.target.value) })} className="cared-input" /></label>
                  <label className="cared-field"><span>Caducidad (meses)</span><input type="number" min="1" value={loyaltyProgram.inactivityExpirationMonths} onChange={(e) => setLoyaltyProgram({ ...loyaltyProgram, inactivityExpirationMonths: Number(e.target.value) })} className="cared-input" /></label>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" disabled={saving} className="cared-btn-dark">
                    {saving ? 'Guardando…' : 'Guardar 40 Aniversario'}
                  </button>
                </div>
              </div>
            </form>

            <div className="cared-card">
              <div className="cared-row-between">
                <div>
                  <h3>Miembros revendedores</h3>
                  <small className="cared-muted">Saldos, niveles y ajustes administrativos registrados en el ledger.</small>
                </div>
                <input
                  value={loyaltySearch}
                  onChange={(e) => setLoyaltySearch(e.target.value)}
                  placeholder="Buscar revendedor..."
                  style={{ maxWidth: 260 }}
                  className="cared-input"
                />
              </div>
              {loyaltyMembers.length === 0 ? (
                <p className="cared-muted">Aún no hay revendedores con movimientos de puntos.</p>
              ) : (
                <table className="cared-table">
                  <thead>
                    <tr>
                      <th>Revendedor</th>
                      <th>Nivel</th>
                      <th>Gasto acumulado</th>
                      <th>Saldo</th>
                      <th>Puntos históricos</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {loyaltyMembers
                      .filter((m: any) => !loyaltySearch.trim() || String(m.resellerName || m.name || '').toLowerCase().includes(loyaltySearch.toLowerCase()))
                      .map((m: any) => (
                        <tr key={m.resellerId || m.id}>
                          <td>
                            <strong>{m.resellerName || m.name || 'Revendedor'}</strong>
                            <br />
                            <small>{m.resellerEmail || m.email || ''}</small>
                          </td>
                          <td>{m.tierName || 'Bronce'}</td>
                          <td>{formatMxn(Number(m.lifetimeSpend || 0))}</td>
                          <td><strong>{m.pointsBalance ?? 0} pts</strong></td>
                          <td>{m.lifetimePoints ?? 0} pts</td>
                          <td style={{ textAlign: 'right' }}>
                            <button type="button" className="cared-btn-outline" onClick={() => setAdjustingMember(m)}>
                              Ajustar puntos
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              )}
            </div>

            {adjustingMember && (
              <div className="cared-modal-backdrop" onClick={() => setAdjustingMember(null)}>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!adjDelta || !adjReason.trim()) return;
                    setSaving(true);
                    try {
                      await api.post(
                        `/commerce/loyalty/members/${adjustingMember.resellerId || adjustingMember.id}/adjustments`,
                        { pointsDelta: Number(adjDelta), reason: adjReason.trim() },
                        { headers: { 'Idempotency-Key': `loy-adj-${Date.now()}` } }
                      );
                      setAdjustingMember(null);
                      setAdjDelta('');
                      setAdjReason('');
                      await loadAll();
                      setFeedback({ type: 'ok', text: 'Ajuste registrado en el historial del revendedor.' });
                    } catch (err: any) {
                      setFeedback({ type: 'err', text: err?.response?.data?.message || 'No se pudo aplicar el ajuste.' });
                    } finally {
                      setSaving(false);
                    }
                  }}
                  className="cared-modal"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="cared-modal-head">
                    <h3>Ajustar puntos</h3>
                    <button type="button" onClick={() => setAdjustingMember(null)}>✕</button>
                  </div>
                  <p className="cared-muted">{adjustingMember.resellerName} · saldo {adjustingMember.pointsBalance} pts</p>
                  <input type="number" step="1" value={adjDelta} onChange={(e) => setAdjDelta(e.target.value)} placeholder="Puntos (+ otorgar / − retirar)" className="cared-input" required />
                  <textarea value={adjReason} onChange={(e) => setAdjReason(e.target.value)} placeholder="Motivo del ajuste (mín. 5 caracteres)" minLength={5} className="cared-input" required />
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                    <button type="button" className="cared-btn-outline" onClick={() => setAdjustingMember(null)}>Cancelar</button>
                    <button type="submit" disabled={saving} className="cared-btn-dark">Registrar ajuste</button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {!loading && tab === 'promos' && (
          <div className="cared-admin-panel">
            <h2>Creador de códigos promocionales</h2>
            <p className="cared-muted">Descuentos por categoría, rotación en inventario, puntos 40 Aniversario y comisiones (solo venta en ciudad).</p>
            <form onSubmit={savePromo} className="cared-card cared-form-grid">
              <input value={promoForm.code} onChange={(e) => setPromoForm({ ...promoForm, code: e.target.value })} placeholder="Código (Ej. CARED15)" className="cared-input" required />
              <input value={promoForm.description} onChange={(e) => setPromoForm({ ...promoForm, description: e.target.value })} placeholder="Descripción visible" className="cared-input" />
              <select value={promoForm.type} onChange={(e) => setPromoForm({ ...promoForm, type: e.target.value as 'PERCENT' | 'FIXED' })} className="cared-input">
                <option value="PERCENT">Porcentaje (%)</option>
                <option value="FIXED">Monto fijo (MXN)</option>
              </select>
              <input type="number" value={promoForm.value} onChange={(e) => setPromoForm({ ...promoForm, value: e.target.value })} placeholder="Valor" className="cared-input" />
              <input value={promoForm.commissionRecipient} onChange={(e) => setPromoForm({ ...promoForm, commissionRecipient: e.target.value })} placeholder="Beneficiario comisión (opcional)" className="cared-input" />
              <input type="number" value={promoForm.commissionRate} onChange={(e) => setPromoForm({ ...promoForm, commissionRate: e.target.value })} placeholder="% Comisión" className="cared-input" />
              <button type="submit" disabled={saving} className="cared-btn-dark">+ Guardar código promo</button>
            </form>
            <div className="cared-card">
              <h3>Códigos activos ({promos.length})</h3>
              <div className="cared-list">
                {promos.map((p) => (
                  <div key={p.id} className="cared-list-row">
                    <div><strong>{p.code}</strong> <small>{p.description}</small></div>
                    <span>{p.type === 'FIXED' ? formatMxn(p.value) : `${p.value}%`}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {!loading && tab === 'commissions' && (
          <div className="cared-admin-panel">
            <h2>Comisiones por revendedor, empleado y código</h2>
            <div className="cared-tab-pills">
              {([
                { id: 'resellers', label: `Para revendedores (${resellerCommissions.length})` },
                { id: 'employees', label: 'Por empleado / beneficiario' },
                { id: 'byCode', label: `Por código (${promos.filter((p) => p.commissionRate > 0).length})` },
                { id: 'byOrder', label: `Detalle por pedido (${paidSales.length})` },
              ] as const).map((t) => (
                <button key={t.id} type="button" className={commTab === t.id ? 'active' : ''} onClick={() => setCommTab(t.id)}>
                  {t.label}
                </button>
              ))}
            </div>
            <div className="cared-card">
              {commTab === 'resellers' && (
                resellerCommissions.length === 0 ? (
                  <p className="cared-muted">Sin ventas liquidadas de revendedores aún.</p>
                ) : (
                  <table className="cared-table">
                    <thead><tr><th>Revendedor</th><th>Ventas</th><th>Base neta</th><th>Margen / Comisión</th><th>Estado</th></tr></thead>
                    <tbody>
                      {resellerCommissions.map((r) => {
                        const key = `res:${r.name}`;
                        const isPaid = !!paidCommissions[key];
                        return (
                          <tr key={r.name}>
                            <td>{r.name}</td><td>{r.sales}</td><td>{formatMxn(r.netBase)}</td><td>{formatMxn(r.commission)}</td>
                            <td>
                              <button type="button" className="cared-btn-outline" onClick={() => toggleCommissionPaid(key)}>
                                {isPaid ? 'Pagada ✓' : 'Marcar pagada'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )
              )}
              {commTab !== 'resellers' && (
                <p className="cared-muted">Consulta aquí las comisiones por código y detalle de {paidSales.length} ventas liquidadas.</p>
              )}
            </div>
          </div>
        )}

        {!loading && tab === 'mostrador' && (
          <div className="cared-admin-panel">
            <div className="cared-row-between">
              <div>
                <h2>Mostrador POS, permisos y corte diario WhatsApp</h2>
                <p className="cared-muted">Abre el kiosko touch o administra cuentas de operadores y WhatsApp de dirección.</p>
              </div>
              <button type="button" className="cared-btn-dark" onClick={onOpenMostrador}>Abrir Kiosko Mostrador</button>
            </div>

            <div className="cared-two-col">
              <div className="cared-card">
                <h3>WhatsApp para resumen diario</h3>
                <input value={waConfig.phone} onChange={(e) => setWaConfig({ ...waConfig, phone: e.target.value })} placeholder="WhatsApp destino" className="cared-input" />
                <input value={waConfig.recipientName} onChange={(e) => setWaConfig({ ...waConfig, recipientName: e.target.value })} placeholder="Destinatario" className="cared-input" />
                <button type="button" className="cared-btn-dark" onClick={saveWaConfig}>Guardar número WhatsApp</button>
              </div>
              <form onSubmit={createMostradorAccount} className="cared-card">
                <h3>Crear cuenta de mostrador</h3>
                <input value={opForm.name} onChange={(e) => setOpForm({ ...opForm, name: e.target.value })} placeholder="Nombre operador / caja" className="cared-input" />
                <input value={opForm.username} onChange={(e) => setOpForm({ ...opForm, username: e.target.value })} placeholder="Usuario" className="cared-input" />
                <input value={opForm.pin} onChange={(e) => setOpForm({ ...opForm, pin: e.target.value })} placeholder="PIN (mín. 4 dígitos)" className="cared-input" />
                <button type="submit" className="cared-btn-dark">+ Crear cuenta de mostrador</button>
              </form>
            </div>
            <div className="cared-card">
              <h3>Cuentas configuradas ({accounts.length})</h3>
              {accounts.map((a) => (
                <div key={a.id} className="cared-list-row">
                  <span><strong>{a.name}</strong> ({a.username})</span>
                  <span>{a.active ? 'Activa' : 'Pausada'}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {!loading && tab === 'inventory' && (
          <div className="cared-admin-panel">
            <div className="cared-row-between">
              <div>
                <h2>Inventario y Costos</h2>
                <p className="cared-muted">Control en vivo de precios, costos unitarios, existencias y entradas por SKU.</p>
              </div>
              <button type="button" className="cared-btn-dark" onClick={() => setShowNewProd(true)}>+ Nuevo producto</button>
            </div>

            <div className="cared-two-col">
              <input value={invSearch} onChange={(e) => setInvSearch(e.target.value)} placeholder="Buscar por nombre, SKU o categoría..." className="cared-input" />
              <form onSubmit={handleScanEntry} style={{ display: 'flex', gap: 8 }}>
                <input value={scanSku} onChange={(e) => setScanSku(e.target.value)} placeholder="Escanear SKU entrada..." className="cared-input" />
                <input type="number" min="1" value={scanQty} onChange={(e) => setScanQty(e.target.value)} style={{ width: 70 }} className="cared-input" />
                <button type="submit" className="cared-btn-dark">+ Sumar</button>
              </form>
            </div>

            <div className="cared-card">
              <table className="cared-table">
                <thead><tr><th>Producto</th><th>Categoría</th><th>Precio</th><th>Costo</th><th>Revendedor</th><th>Existencias</th></tr></thead>
                <tbody>
                  {filteredProducts.map((p) => (
                    <tr key={p.id}>
                      <td><strong>{p.name}</strong><br /><small>{p.sku}</small></td>
                      <td>{p.category || 'Joyería'}</td>
                      <td>{formatMxn(Number(p.unitPrice || 0))}</td>
                      <td>{p.unitCost != null ? formatMxn(Number(p.unitCost)) : '—'}</td>
                      <td>{p.resellerPrice != null ? formatMxn(Number(p.resellerPrice)) : '—'}</td>
                      <td>
                        <div className="cared-qty-controls">
                          <button type="button" onClick={() => adjustProductStock(p, -1)}>−</button>
                          <span>{p.stockOnHand}</span>
                          <button type="button" onClick={() => adjustProductStock(p, 1)}>+</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {showNewProd && (
              <div className="cared-modal-backdrop" onClick={() => setShowNewProd(false)}>
                <form onSubmit={createProduct} className="cared-modal" onClick={(e) => e.stopPropagation()}>
                  <div className="cared-modal-head"><h3>Nuevo producto Cared</h3><button type="button" onClick={() => setShowNewProd(false)}>✕</button></div>
                  <input required value={newProd.sku} onChange={(e) => setNewProd({ ...newProd, sku: e.target.value })} placeholder="SKU" className="cared-input" />
                  <input required value={newProd.name} onChange={(e) => setNewProd({ ...newProd, name: e.target.value })} placeholder="Nombre de pieza" className="cared-input" />
                  <input value={newProd.category} onChange={(e) => setNewProd({ ...newProd, category: e.target.value })} placeholder="Categoría" className="cared-input" />
                  <input required type="number" value={newProd.unitPrice} onChange={(e) => setNewProd({ ...newProd, unitPrice: e.target.value })} placeholder="Precio público" className="cared-input" />
                  <input type="number" value={newProd.unitCost} onChange={(e) => setNewProd({ ...newProd, unitCost: e.target.value })} placeholder="Costo unitario" className="cared-input" />
                  <input type="number" value={newProd.resellerPrice} onChange={(e) => setNewProd({ ...newProd, resellerPrice: e.target.value })} placeholder="Precio revendedor" className="cared-input" />
                  <input type="number" value={newProd.stockOnHand} onChange={(e) => setNewProd({ ...newProd, stockOnHand: e.target.value })} placeholder="Stock inicial" className="cared-input" />
                  <button type="submit" className="cared-btn-dark">Crear producto</button>
                </form>
              </div>
            )}
          </div>
        )}

        {!loading && tab === 'banners' && (
          <div className="cared-admin-panel">
            <h2>Portada, banners y promociones</h2>
            <div className="cared-card">
              <h3>Oferta rápida por categoría (1 clic)</h3>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <select value={offerCat} onChange={(e) => setOfferCat(e.target.value)} className="cared-input">
                  {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input type="number" value={offerPct} onChange={(e) => setOfferPct(e.target.value)} style={{ width: 90 }} className="cared-input" />
                <button type="button" className="cared-btn-dark" onClick={launchCategoryOffer}>Lanzar oferta</button>
              </div>
            </div>
            <div className="cared-two-col">
              <div className="cared-card">
                <h3>Cintilla superior</h3>
                <input value={storeConfig.topBarText} onChange={(e) => setStoreConfig({ ...storeConfig, topBarText: e.target.value })} className="cared-input" />
                <input value={storeConfig.featuredCode} onChange={(e) => setStoreConfig({ ...storeConfig, featuredCode: e.target.value })} className="cared-input" />
                <button type="button" className="cared-btn-dark" onClick={saveStoreConfig}>Guardar configuración</button>
              </div>
              <form onSubmit={publishBanner} className="cared-card">
                <h3>Publicar banner</h3>
                <input value={bannerForm.title} onChange={(e) => setBannerForm({ ...bannerForm, title: e.target.value })} placeholder="Titular principal" className="cared-input" required />
                <input value={bannerForm.description} onChange={(e) => setBannerForm({ ...bannerForm, description: e.target.value })} placeholder="Descripción" className="cared-input" />
                <button type="submit" className="cared-btn-dark">+ Publicar banner</button>
              </form>
            </div>
            <div className="cared-card">
              <h3>Banners ({banners.length})</h3>
              {banners.map((b) => (
                <div key={b.id} className="cared-list-row">
                  <span><strong>{b.title}</strong> — <small>{b.description}</small></span>
                  <span>{b.visible ? 'Visible' : 'Oculto'}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
