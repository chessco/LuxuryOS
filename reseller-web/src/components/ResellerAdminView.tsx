import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, resolveMediaUrl } from '../services/api';

type AdminTab = 'reports' | 'loyalty' | 'cashback' | 'promos' | 'commissions' | 'mostrador' | 'inventory' | 'banners' | 'rbac';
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
  discountType?: 'PERCENT' | 'FIXED';
  discountValue?: number;
  type?: 'PERCENT' | 'FIXED';
  value?: number;
  minPurchaseMxn?: number;
  pointsMultiplier: number;
  bonusPoints?: number;
  categoryFilter?: string;
  productIdFilter?: string;
  minInventoryDays?: number;
  startsAt?: string;
  endsAt?: string;
  commissionMode?: 'NONE' | 'USER' | 'EXTERNAL';
  commissionExternalName?: string;
  commissionUserName?: string;
  commissionPercent?: number;
  commissionRate?: number;
  commissionRecipient?: string;
  active: boolean;
  createdAt?: string;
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
  ctaLabel?: string;
  category?: string;
  campaignTheme?: string;
  visible: boolean;
}

const BACKUPS_KEY = 'pos_category_offer_backups';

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

export const ResellerAdminView: React.FC<{
  tenantName?: string;
  onOpenMostrador: () => void;
  onExitAdmin: () => void;
  onOpenProductKardex?: (product: ProductRecord) => void;
}> = ({
  tenantName,
  onOpenMostrador,
  onExitAdmin,
  onOpenProductKardex,
}) => {
  const brandTitle = String(tenantName || 'Fabiola').trim().toUpperCase().includes('FABIOLA')
    ? 'Fabiola'
    : String(tenantName || 'Cared').trim();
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
  const [cashbackSearch, setCashbackSearch] = useState('');
  const [rbacMatrix, setRbacMatrix] = useState<Record<string, Record<string, boolean>>>({
    REVENDEDOR: { view_inventory_kardex: false, view_client_kardex: false },
    VENDEDOR: { view_inventory_kardex: true, view_client_kardex: true },
    JOYERO: { view_inventory_kardex: false, view_client_kardex: false },
    TENANT_ADMIN: { view_inventory_kardex: true, view_client_kardex: true },
  });
  const [rbacSelectedRole, setRbacSelectedRole] = useState<'REVENDEDOR' | 'VENDEDOR' | 'JOYERO' | 'TENANT_ADMIN'>('REVENDEDOR');
  const [adjustingMember, setAdjustingMember] = useState<any | null>(null);
  const [adjDelta, setAdjDelta] = useState('');
  const [adjReason, setAdjReason] = useState('');

  // Sub-states
  const [commTab, setCommTab] = useState<CommissionSubTab>('resellers');
  // Inventory full sub-states
  const [invTab, setInvTab] = useState<'catalog' | 'scanner' | 'csv'>('catalog');
  const [invSearch, setInvSearch] = useState('');
  const [editingCell, setEditingCell] = useState<{ id: string; field: 'unitPrice' | 'unitCost' | 'resellerPrice' | 'category'; value: string } | null>(null);
  const [scanSku, setScanSku] = useState('');
  const [scanQty, setScanQty] = useState('1');
  const [scanCost, setScanCost] = useState('');
  const [scanNotes, setScanNotes] = useState('');
  const [scanLog, setScanLog] = useState<Array<{ sku: string; name: string; qty: number; stockAfter: number; at: string }>>([]);
  const [csvRows, setCsvRows] = useState<Array<Record<string, string>>>([]);
  const [importingCsv, setImportingCsv] = useState(false);
  const [showNewProd, setShowNewProd] = useState(false);
  const newProdFileRef = useRef<HTMLInputElement | null>(null);
  const [newProd, setNewProd] = useState({
    sku: '',
    name: '',
    description: '',
    category: 'Joyería',
    unitPrice: '',
    unitCost: '',
    resellerPrice: '',
    wholesalePrice: '',
    currency: 'MXN',
    stockOnHand: '1',
    status: 'ACTIVE',
    availableToResellers: true,
    imageUrl: '',
  });

  // Promo form
  const [editingPromoId, setEditingPromoId] = useState<string | null>(null);
  const [promoForm, setPromoForm] = useState({
    code: '',
    description: '',
    discountType: 'PERCENT' as 'PERCENT' | 'FIXED',
    discountValue: '15',
    minPurchaseMxn: '0',
    pointsMultiplier: 1,
    bonusPoints: '0',
    categoryFilter: 'ALL',
    productIdFilter: 'ALL',
    minInventoryDays: 0,
    startsAt: '',
    endsAt: '',
    commissionMode: 'NONE' as 'NONE' | 'USER' | 'EXTERNAL',
    commissionRecipient: '',
    commissionPercent: '0',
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
  const [offerBackups, setOfferBackups] = useState<Record<string, { category: string; discountPct: number; originalPrices: Record<string, number> }>>({});
  const [autoPublishOfferBanner, setAutoPublishOfferBanner] = useState(true);
  const [bannerForm, setBannerForm] = useState({
    eyebrow: 'Promoción Flash',
    title: '',
    description: '',
    discountBadge: '15% OFF',
    promoCode: 'CARED15',
    ctaLabel: 'Ver colección',
    category: 'Todas',
    campaignTheme: 'Campaña Principal Cared Joyería',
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
      setOfferBackups(parseJson<Record<string, any>>(s[BACKUPS_KEY], {}));
      if (s.rbac_permissions) {
        const parsedRbac = parseJson<Record<string, Record<string, boolean>>>(s.rbac_permissions, {});
        setRbacMatrix((prev) => ({
          ...prev,
          ...parsedRbac,
          REVENDEDOR: { view_inventory_kardex: false, view_client_kardex: false, ...(parsedRbac.REVENDEDOR || {}) },
          VENDEDOR: { view_inventory_kardex: true, view_client_kardex: true, ...(parsedRbac.VENDEDOR || {}) },
          JOYERO: { view_inventory_kardex: false, view_client_kardex: false, ...(parsedRbac.JOYERO || {}) },
          TENANT_ADMIN: { view_inventory_kardex: true, view_client_kardex: true, ...(parsedRbac.TENANT_ADMIN || {}) },
        }));
      }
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

  // Commissions full summary (Para revendedores, Por empleado/beneficiario, Por código, Detalle por pedido)
  const commissionData = useMemo(() => {
    const prodById = new Map(products.map((p) => [p.id, p]));
    const promoByCode = new Map(promos.map((p) => [p.code.toUpperCase(), p]));

    const resMap = new Map<string, { id: string; name: string; orders: number; netBase: number; total: number }>();
    const empMap = new Map<string, { id: string; name: string; role: string; codes: Set<string>; sales: number; netBase: number; total: number }>();
    const codeMap = new Map<string, { code: string; recipient: string; rate: number; sales: number; netBase: number; total: number }>();
    const orderRows: Array<{ id: string; date: string; folio: string; channel: string; actor: string; code: string; netBase: number; commission: number }> = [];

    for (const s of paidSales) {
      const amt = Number(s.totalAmount ?? s.total ?? 0);
      const notes = String(s.notes || '');
      const promoMatch = notes.match(/Promo:\s*([A-Z0-9_-]+)/i);
      const promoCode = promoMatch ? promoMatch[1].toUpperCase() : '';
      const matchedPromo = promoCode ? promoByCode.get(promoCode) : undefined;

      if (s.channel === 'RESELLER_POS') {
        const name = s.resellerName || s.sellerName || 'Revendedor Cared';
        let estMargin = 0;
        for (const it of s.items || []) {
          const p = it.productId ? prodById.get(it.productId) : undefined;
          const pub = Number(p?.unitPrice || it.unitPrice || 0);
          const resP = Number(p?.resellerPrice ?? it.unitPrice ?? 0);
          estMargin += Math.max(0, pub - resP) * Number(it.quantity || 0);
        }
        const comm = estMargin > 0 ? estMargin : Math.round(amt * 0.1);
        const cur = resMap.get(name) || { id: `res:${name}`, name, orders: 0, netBase: 0, total: 0 };
        cur.orders += 1;
        cur.netBase += amt;
        cur.total += comm;
        resMap.set(name, cur);

        orderRows.push({
          id: s.id,
          date: String(s.createdAt || '').slice(0, 10),
          folio: s.folio || s.id.slice(0, 8),
          channel: 'Revendedores',
          actor: name,
          code: promoCode || '—',
          netBase: amt,
          commission: comm,
        });
      }

      if (matchedPromo) {
        const rate = Number(matchedPromo.commissionPercent ?? matchedPromo.commissionRate ?? 0);
        const recipient = matchedPromo.commissionExternalName || matchedPromo.commissionUserName || matchedPromo.commissionRecipient || '';
        if (rate > 0 && recipient) {
          const comm = Math.round(amt * (rate / 100) * 100) / 100;
          const empCur = empMap.get(recipient) || {
            id: `emp:${recipient}`,
            name: recipient,
            role: matchedPromo.commissionMode === 'EXTERNAL' ? 'Beneficiario / Embajador' : 'Empleado / Vendedor',
            codes: new Set<string>(),
            sales: 0,
            netBase: 0,
            total: 0,
          };
          empCur.codes.add(matchedPromo.code);
          empCur.sales += 1;
          empCur.netBase += amt;
          empCur.total += comm;
          empMap.set(recipient, empCur);

          const cCur = codeMap.get(matchedPromo.code) || {
            code: matchedPromo.code,
            recipient,
            rate,
            sales: 0,
            netBase: 0,
            total: 0,
          };
          cCur.sales += 1;
          cCur.netBase += amt;
          cCur.total += comm;
          codeMap.set(matchedPromo.code, cCur);

          orderRows.push({
            id: `${s.id}-code`,
            date: String(s.createdAt || '').slice(0, 10),
            folio: s.folio || s.id.slice(0, 8),
            channel: 'Código Promo',
            actor: recipient,
            code: matchedPromo.code,
            netBase: amt,
            commission: comm,
          });
        }
      }
    }

    const resellers = Array.from(resMap.values());
    const employees = Array.from(empMap.values()).map((e) => ({ ...e, codesText: Array.from(e.codes).join(', ') }));
    const byCode = Array.from(codeMap.values());

    let totalGenerated = 0;
    let totalPaid = 0;
    let totalNetBase = 0;
    for (const r of resellers) {
      totalGenerated += r.total;
      totalNetBase += r.netBase;
      if (paidCommissions[r.id]) totalPaid += r.total;
    }
    for (const e of employees) {
      totalGenerated += e.total;
      totalNetBase += e.netBase;
      if (paidCommissions[e.id]) totalPaid += e.total;
    }

    return {
      resellers,
      employees,
      byCode,
      orderRows,
      totalGenerated,
      totalPaid,
      pending: Math.max(0, totalGenerated - totalPaid),
      totalNetBase,
      commissionableCount: orderRows.length,
    };
  }, [paidSales, products, promos, paidCommissions]);

  const exportCommissionsCsv = () => {
    const headers = ['Fecha', 'Folio', 'Canal', 'Beneficiario / Revendedor', 'Código', 'Base Neta', 'Comisión'];
    const rows = commissionData.orderRows.map((r) => [r.date, r.folio, r.channel, r.actor, r.code, r.netBase, r.commission]);
    const csv = [headers.join(','), ...rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nomina-comisiones-cared-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Handlers
  const qualifyingProducts = useMemo(() => {
    const nowMs = Date.now();
    return products.filter((p) => {
      if (promoForm.categoryFilter !== 'ALL' && (p.category || '').trim() !== promoForm.categoryFilter) return false;
      if (promoForm.productIdFilter !== 'ALL' && p.id !== promoForm.productIdFilter) return false;
      if (promoForm.minInventoryDays > 0) {
        const days = p.createdAt ? Math.max(0, Math.floor((nowMs - new Date(p.createdAt).getTime()) / 86_400_000)) : 0;
        if (days < promoForm.minInventoryDays) return false;
      }
      return true;
    });
  }, [products, promoForm.categoryFilter, promoForm.productIdFilter, promoForm.minInventoryDays]);

  const applyPromoPresetDays = (hours: number | null) => {
    if (hours === null) {
      setPromoForm((f) => ({ ...f, startsAt: '', endsAt: '' }));
      return;
    }
    const pad = (n: number) => String(n).padStart(2, '0');
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const start = new Date();
    const end = new Date(start.getTime() + hours * 3600_000);
    setPromoForm((f) => ({ ...f, startsAt: fmt(start), endsAt: fmt(end) }));
  };

  const resetPromoForm = () => {
    setEditingPromoId(null);
    setPromoForm({
      code: '',
      description: '',
      discountType: 'PERCENT',
      discountValue: '15',
      minPurchaseMxn: '0',
      pointsMultiplier: 1,
      bonusPoints: '0',
      categoryFilter: 'ALL',
      productIdFilter: 'ALL',
      minInventoryDays: 0,
      startsAt: '',
      endsAt: '',
      commissionMode: 'NONE',
      commissionRecipient: '',
      commissionPercent: '0',
    });
  };

  const savePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoForm.code.trim()) return;
    const record: PromoItem = {
      id: editingPromoId || `pr-${Date.now()}`,
      code: promoForm.code.trim().toUpperCase(),
      description: promoForm.description.trim() || 'Promoción Cared Joyería',
      discountType: promoForm.discountType,
      discountValue: Number(promoForm.discountValue || 0),
      type: promoForm.discountType,
      value: Number(promoForm.discountValue || 0),
      minPurchaseMxn: Number(promoForm.minPurchaseMxn || 0),
      pointsMultiplier: promoForm.pointsMultiplier,
      bonusPoints: Number(promoForm.bonusPoints || 0),
      categoryFilter: promoForm.categoryFilter,
      productIdFilter: promoForm.productIdFilter,
      minInventoryDays: promoForm.minInventoryDays,
      startsAt: promoForm.startsAt,
      endsAt: promoForm.endsAt,
      commissionMode: promoForm.commissionMode,
      commissionExternalName: promoForm.commissionMode === 'EXTERNAL' ? promoForm.commissionRecipient.trim() : '',
      commissionUserName: promoForm.commissionMode === 'USER' ? promoForm.commissionRecipient.trim() : '',
      commissionRecipient: promoForm.commissionMode !== 'NONE' ? promoForm.commissionRecipient.trim() : '',
      commissionPercent: promoForm.commissionMode !== 'NONE' ? Number(promoForm.commissionPercent || 0) : 0,
      commissionRate: promoForm.commissionMode !== 'NONE' ? Number(promoForm.commissionPercent || 0) : 0,
      active: true,
      createdAt: new Date().toISOString(),
    };
    const next = editingPromoId
      ? promos.map((p) => (p.id === editingPromoId ? record : p))
      : [record, ...promos];
    setSaving(true);
    try {
      await api.post('/settings', { [PROMO_KEY]: JSON.stringify(next) });
      setPromos(next);
      resetPromoForm();
      setFeedback({ type: 'ok', text: editingPromoId ? 'Código promocional actualizado.' : 'Código promocional guardado.' });
    } finally {
      setSaving(false);
    }
  };

  const toggleCommissionPaid = async (key: string) => {
    const next = { ...paidCommissions, [key]: !paidCommissions[key] };
    await api.post('/settings', { [PAID_COMM_KEY]: JSON.stringify(next) });
    setPaidCommissions(next);
  };

  const dailyCutSummary = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayPaid = paidSales.filter((s) => String(s.createdAt || '').slice(0, 10) === todayStr);
    let mostradorTotal = 0;
    let mostradorCount = 0;
    let resellerTotal = 0;
    let resellerCount = 0;
    const methods = {
      TARJETA: { amount: 0, count: 0 },
      EFECTIVO: { amount: 0, count: 0 },
      TRANSFERENCIA: { amount: 0, count: 0 },
      OTRO: { amount: 0, count: 0 },
    };
    for (const s of todayPaid) {
      const amt = Number(s.totalAmount ?? s.total ?? 0);
      if (s.channel === 'RESELLER_POS') {
        resellerTotal += amt;
        resellerCount += 1;
      } else {
        mostradorTotal += amt;
        mostradorCount += 1;
      }
      const payList = Array.isArray(s.payments) && s.payments.length > 0 ? s.payments : null;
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
    const text = [
      `Resumen Diario de Ventas Cared (${todayStr})`,
      `Total del día: ${formatMxn(totalDay)} (${todayPaid.length} ventas)`,
      `Mostrador POS: ${formatMxn(mostradorTotal)} (${mostradorCount}) · Revendedores: ${formatMxn(resellerTotal)} (${resellerCount})`,
      '',
      'Desglose por método de pago:',
      `- Tarjeta: ${formatMxn(methods.TARJETA.amount)} (${methods.TARJETA.count} ops.)`,
      `- Efectivo: ${formatMxn(methods.EFECTIVO.amount)} (${methods.EFECTIVO.count} ops.)`,
      `- Transferencia: ${formatMxn(methods.TRANSFERENCIA.amount)} (${methods.TRANSFERENCIA.count} ops.)`,
      ...(methods.OTRO.count > 0 ? [`- Otros: ${formatMxn(methods.OTRO.amount)} (${methods.OTRO.count} ops.)`] : []),
    ].join('\n');
    return { todayStr, totalDay, methods, text };
  }, [paidSales]);

  const sendDailyCutWaNow = () => {
    const digits = waConfig.phone.replace(/\D/g, '');
    if (digits.length < 10) {
      setFeedback({ type: 'err', text: 'Captura un número de WhatsApp válido antes de enviar el corte.' });
      return;
    }
    const normalized = digits.length === 10 ? `521${digits}` : digits;
    window.open(`https://wa.me/${normalized}?text=${encodeURIComponent(dailyCutSummary.text)}`, '_blank', 'noopener,noreferrer');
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

  const invKpis = useMemo(() => {
    let costValue = 0;
    let saleValue = 0;
    let totalUnits = 0;
    for (const p of products) {
      const qty = Math.max(0, Number(p.stockOnHand || 0));
      totalUnits += qty;
      costValue += qty * Number(p.unitCost || 0);
      saleValue += qty * Number(p.unitPrice || 0);
    }
    const potentialProfit = saleValue - costValue;
    const avgMargin = saleValue > 0 ? (potentialProfit / saleValue) * 100 : 0;
    return { costValue, saleValue, potentialProfit, avgMargin, totalUnits, skuCount: products.length };
  }, [products]);

  const saveInlineInvEdit = async () => {
    if (!editingCell) return;
    const { id, field, value } = editingCell;
    setEditingCell(null);
    const payload: Record<string, unknown> = {};
    if (field === 'category') {
      payload.category = value.trim() || null;
    } else {
      const parsed = value.trim() === '' ? null : Number(value);
      if (field === 'unitPrice' && (parsed === null || !Number.isFinite(parsed) || parsed < 0)) return;
      payload[field] = parsed;
    }
    const res = await api.patch(`/commerce/products/${id}`, payload);
    setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, ...res.data } : p)));
    setFeedback({ type: 'ok', text: 'Producto actualizado en vivo.' });
  };

  const toggleProductReseller = async (p: ProductRecord) => {
    const res = await api.patch(`/commerce/products/${p.id}`, { availableToResellers: !p.availableToResellers });
    setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, ...res.data } : x)));
  };

  const toggleProductStatus = async (p: ProductRecord) => {
    const nextStatus = p.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const res = await api.patch(`/commerce/products/${p.id}`, { status: nextStatus });
    setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, ...res.data } : x)));
  };

  const duplicateProductItem = async (p: ProductRecord) => {
    const res = await api.post('/commerce/products', {
      sku: `${p.sku}-${Math.floor(100 + Math.random() * 900)}`,
      name: `${p.name} (Copia)`,
      category: p.category || 'Joyería',
      unitPrice: Number(p.unitPrice || 0),
      ...(p.unitCost != null ? { unitCost: Number(p.unitCost) } : {}),
      ...(p.resellerPrice != null ? { resellerPrice: Number(p.resellerPrice) } : {}),
      stockOnHand: 0,
      availableToResellers: p.availableToResellers,
      status: 'ACTIVE',
    });
    setProducts((prev) => [res.data, ...prev]);
    setFeedback({ type: 'ok', text: `Producto duplicado como ${res.data.sku}.` });
  };

  const deleteProductItem = async (p: ProductRecord) => {
    await api.delete(`/commerce/products/${p.id}`);
    setProducts((prev) => prev.filter((x) => x.id !== p.id));
    setFeedback({ type: 'ok', text: `Producto ${p.sku} eliminado.` });
  };

  const exportInventoryCsv = (templateOnly = false) => {
    const headers = ['sku', 'name', 'category', 'unitPrice', 'unitCost', 'resellerPrice', 'stockOnHand', 'availableToResellers', 'status'];
    const rows = templateOnly
      ? [['CARED-ANI-01', 'Anillo Oro 14K Solitario', 'Anillos', '8500', '4200', '7200', '5', 'true', 'ACTIVE']]
      : products.map((p) => [
          p.sku,
          p.name,
          p.category || 'Joyería',
          Number(p.unitPrice || 0),
          p.unitCost ?? '',
          p.resellerPrice ?? '',
          p.stockOnHand,
          p.availableToResellers ? 'true' : 'false',
          p.status,
        ]);
    const csv = [headers.join(','), ...rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = templateOnly ? 'plantilla-inventario-cared.csv' : `inventario-cared-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleInvCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return;
    const headers = lines[0].split(',').map((h) => h.replace(/^"|"$/g, '').replace(/^\uFEFF/, '').trim());
    const parsed: Array<Record<string, string>> = [];
    for (let i = 1; i < lines.length; i += 1) {
      const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim());
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => { row[h] = cols[idx] ?? ''; });
      if (row.sku) parsed.push(row);
    }
    setCsvRows(parsed);
    setFeedback({ type: 'ok', text: `${parsed.length} fila(s) listas para importar.` });
  };

  const applyInvCsvImport = async () => {
    setImportingCsv(true);
    let created = 0;
    let updated = 0;
    for (const row of csvRows) {
      const sku = (row.sku || '').trim();
      if (!sku) continue;
      const existing = products.find((p) => p.sku.toLowerCase() === sku.toLowerCase());
      const payload = {
        name: row.name || existing?.name || sku,
        category: row.category || existing?.category || 'Joyería',
        unitPrice: row.unitPrice !== '' ? Number(row.unitPrice) : Number(existing?.unitPrice || 0),
        ...(row.unitCost !== '' ? { unitCost: Number(row.unitCost) } : {}),
        ...(row.resellerPrice !== '' ? { resellerPrice: Number(row.resellerPrice) } : {}),
        availableToResellers: row.availableToResellers ? row.availableToResellers.toLowerCase() === 'true' : true,
        status: row.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
      };
      if (existing) {
        await api.patch(`/commerce/products/${existing.id}`, payload);
        updated += 1;
      } else {
        await api.post('/commerce/products', { sku, ...payload, stockOnHand: Number(row.stockOnHand || 0) });
        created += 1;
      }
    }
    await loadAll();
    setCsvRows([]);
    setImportingCsv(false);
    setFeedback({ type: 'ok', text: `Importación completada: ${created} creado(s), ${updated} actualizado(s).` });
  };

  const adjustProductStock = async (p: ProductRecord, delta: number, comments?: string, unitCost?: number) => {
    const res = await api.post(`/commerce/products/${p.id}/movements`, {
      type: delta > 0 ? 'ENTRY' : 'EXIT',
      quantityDelta: delta,
      ...(unitCost !== undefined ? { unitCost } : {}),
      comments: comments || 'Ajuste desde Inventario en Vivo',
    });
    const stockAfter = res.data?.product?.stockOnHand ?? p.stockOnHand + delta;
    setProducts((prev) =>
      prev.map((x) =>
        x.id === p.id ? { ...x, stockOnHand: stockAfter, ...(unitCost !== undefined ? { unitCost } : {}) } : x
      )
    );
    return stockAfter;
  };

  const handleScanEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const found = products.find((p) => p.sku.toLowerCase() === scanSku.trim().toLowerCase());
    if (!found) {
      setFeedback({ type: 'err', text: `SKU "${scanSku.trim()}" no encontrado.` });
      return;
    }
    const qty = Math.max(1, parseInt(scanQty || '1', 10) || 1);
    const costVal = scanCost.trim() !== '' ? Number(scanCost) : undefined;
    const stockAfter = await adjustProductStock(found, qty, scanNotes.trim() || 'Entrada por escáner SKU', costVal);
    setScanLog((prev) => [
      { sku: found.sku, name: found.name, qty, stockAfter, at: new Date().toLocaleTimeString('es-MX') },
      ...prev.slice(0, 14),
    ]);
    setScanSku('');
    setScanQty('1');
    setScanCost('');
    setScanNotes('');
    setFeedback({ type: 'ok', text: `+${qty} unidades agregadas a ${found.sku}.` });
  };

  const handleNewProdImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setNewProd((c) => ({ ...c, imageUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const createProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.post('/commerce/products', {
      sku: newProd.sku.trim().toUpperCase(),
      name: newProd.name.trim(),
      ...(newProd.description.trim() ? { description: newProd.description.trim() } : {}),
      category: newProd.category.trim() || 'Joyería',
      unitPrice: Number(newProd.unitPrice || 0),
      ...(newProd.unitCost ? { unitCost: Number(newProd.unitCost) } : {}),
      ...(newProd.resellerPrice ? { resellerPrice: Number(newProd.resellerPrice) } : {}),
      ...(newProd.wholesalePrice ? { wholesalePrice: Number(newProd.wholesalePrice) } : {}),
      currency: newProd.currency || 'MXN',
      stockOnHand: Math.max(0, parseInt(newProd.stockOnHand || '0', 10) || 0),
      availableToResellers: newProd.availableToResellers,
      status: newProd.status || 'ACTIVE',
      ...(newProd.imageUrl.trim() ? { imageUrl: newProd.imageUrl.trim() } : {}),
    });
    setProducts((prev) => [res.data, ...prev]);
    setShowNewProd(false);
    setNewProd({
      sku: '',
      name: '',
      description: '',
      category: 'Joyería',
      unitPrice: '',
      unitCost: '',
      resellerPrice: '',
      wholesalePrice: '',
      currency: 'MXN',
      stockOnHand: '1',
      status: 'ACTIVE',
      availableToResellers: true,
      imageUrl: '',
    });
    setFeedback({ type: 'ok', text: 'Producto creado.' });
  };

  const saveStoreConfig = async () => {
    await api.post('/settings', { [STORE_CONFIG_KEY]: JSON.stringify(storeConfig) });
    setFeedback({ type: 'ok', text: 'Configuración de portada guardada.' });
  };

  const toggleBannerVisibility = async (id: string) => {
    const next = banners.map((b) => (b.id === id ? { ...b, visible: !b.visible } : b));
    await api.post('/settings', { [BANNERS_KEY]: JSON.stringify(next) });
    setBanners(next);
  };

  const deleteBannerItem = async (id: string) => {
    const next = banners.filter((b) => b.id !== id);
    await api.post('/settings', { [BANNERS_KEY]: JSON.stringify(next) });
    setBanners(next);
    setFeedback({ type: 'ok', text: 'Banner eliminado.' });
  };

  const publishBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bannerForm.title.trim()) return;
    const next: StoreBanner[] = [
      { id: `bn-${Date.now()}`, ...bannerForm, promoCode: bannerForm.promoCode.trim().toUpperCase(), visible: true },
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
    if (targets.length === 0) return;

    const existingBackup = offerBackups[offerCat];
    const originalPrices: Record<string, number> = existingBackup?.originalPrices ? { ...existingBackup.originalPrices } : {};

    for (const p of targets) {
      const base = originalPrices[p.id] ?? Number(p.unitPrice || 0);
      if (originalPrices[p.id] === undefined) originalPrices[p.id] = base;
      const nextPrice = Math.max(1, Math.round(base * (1 - pct / 100) * 100) / 100);
      await api.patch(`/commerce/products/${p.id}`, { unitPrice: nextPrice });
    }

    const nextBackups = {
      ...offerBackups,
      [offerCat]: { category: offerCat, discountPct: pct, originalPrices },
    };
    await api.post('/settings', { [BACKUPS_KEY]: JSON.stringify(nextBackups) });
    setOfferBackups(nextBackups);

    if (autoPublishOfferBanner) {
      const autoBanner: StoreBanner = {
        id: `bn-cat-${Date.now()}`,
        eyebrow: `Especial ${offerCat}`,
        title: `${pct}% OFF directo en ${offerCat}`,
        description: 'Precios rebajados automáticamente en mostrador y catálogo Cared Joyería.',
        discountBadge: `${pct}% OFF`,
        promoCode: storeConfig.featuredCode || '',
        ctaLabel: 'Ver piezas',
        category: offerCat,
        campaignTheme: 'Campaña Principal Cared Joyería',
        visible: true,
      };
      const nextBanners = [autoBanner, ...banners];
      await api.post('/settings', { [BANNERS_KEY]: JSON.stringify(nextBanners) });
      setBanners(nextBanners);
    }

    await loadAll();
    setFeedback({ type: 'ok', text: `Descuento de ${pct}% aplicado a ${targets.length} pieza(s) en ${offerCat}.` });
  };

  const restoreCategoryOffer = async () => {
    const backup = offerBackups[offerCat];
    if (!backup) return;
    for (const [prodId, origPrice] of Object.entries(backup.originalPrices)) {
      await api.patch(`/commerce/products/${prodId}`, { unitPrice: origPrice });
    }
    const nextBackups = { ...offerBackups };
    delete nextBackups[offerCat];
    await api.post('/settings', { [BACKUPS_KEY]: JSON.stringify(nextBackups) });
    setOfferBackups(nextBackups);
    await loadAll();
    setFeedback({ type: 'ok', text: `Precios originales restaurados para ${offerCat}.` });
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
          <strong>ADMIN {brandTitle.toUpperCase()}</strong>
          <small>Sincronización en vivo</small>
        </div>
        <nav className="cared-admin-nav">
          {([
            { id: 'reports', label: 'Reportes de Ventas', icon: 'analytics' },
            { id: 'loyalty', label: '40 Aniversario', icon: 'workspace_premium' },
            { id: 'cashback', label: 'Cashback', icon: 'savings' },
            { id: 'promos', label: 'Códigos Promo', icon: 'sell' },
            { id: 'commissions', label: 'Comisiones', icon: 'payments' },
            { id: 'mostrador', label: 'Mostrador y Permisos', icon: 'manage_accounts' },
            { id: 'inventory', label: 'Inventario en Vivo', icon: 'inventory_2' },
            { id: 'banners', label: 'Banners y Ofertas', icon: 'auto_awesome' },
            { id: 'rbac', label: 'Configuración RBAC', icon: 'admin_panel_settings' },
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
                <p className="cared-muted">Ingresos, costo de mercancía (COGS), margen bruto y utilidad neta sincronizados en vivo para {brandTitle}.</p>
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
            <div>
              <h2>Creador de códigos promocionales</h2>
              <p className="cared-muted">Configura descuentos por categorías, productos específicos, días en inventario para acelerar rotación, vigencia exacta y comisiones por empleado o beneficiario (venta en ciudad).</p>
            </div>

            <form onSubmit={savePromo} className="cared-card">
              <div className="cared-row-between">
                <h3>{editingPromoId ? 'Editar código promocional' : 'Configurar nuevo código o editar existente'}</h3>
                {editingPromoId && (
                  <button type="button" className="cared-link-btn" onClick={resetPromoForm}>Cancelar edición</button>
                )}
              </div>

              <div className="cared-loyalty-grid-5">
                <label className="cared-field">
                  <span>Código promocional *</span>
                  <input value={promoForm.code} onChange={(e) => setPromoForm({ ...promoForm, code: e.target.value.toUpperCase() })} placeholder="EJ. ROTACION25" className="cared-input" required />
                </label>
                <label className="cared-field">
                  <span>Descripción visible</span>
                  <input value={promoForm.description} onChange={(e) => setPromoForm({ ...promoForm, description: e.target.value })} placeholder="Ej. 25% OFF en piezas seleccionadas" className="cared-input" />
                </label>
                <label className="cared-field">
                  <span>Tipo</span>
                  <select value={promoForm.discountType} onChange={(e) => setPromoForm({ ...promoForm, discountType: e.target.value as 'PERCENT' | 'FIXED' })} className="cared-input">
                    <option value="PERCENT">Porcentaje (%)</option>
                    <option value="FIXED">Monto fijo (MXN)</option>
                  </select>
                </label>
                <label className="cared-field">
                  <span>{promoForm.discountType === 'PERCENT' ? '%' : 'MXN'}</span>
                  <input type="number" min="0" value={promoForm.discountValue} onChange={(e) => setPromoForm({ ...promoForm, discountValue: e.target.value })} className="cared-input" />
                </label>
                <label className="cared-field">
                  <span>Compra min. MXN</span>
                  <input type="number" min="0" value={promoForm.minPurchaseMxn} onChange={(e) => setPromoForm({ ...promoForm, minPurchaseMxn: e.target.value })} className="cared-input" />
                </label>
              </div>

              <div className="cared-promo-subcard">
                <div className="cared-two-col">
                  <div>
                    <span className="cared-section-label">Beneficios de puntos 40 Aniversario (combinables)</span>
                    <div className="cared-promo-inline">
                      {[1, 2, 3, 4, 5].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setPromoForm({ ...promoForm, pointsMultiplier: m })}
                          className={`cared-toggle-btn ${promoForm.pointsMultiplier === m ? 'active' : ''}`}
                        >
                          {m}x
                        </button>
                      ))}
                      <input
                        type="number"
                        min="0"
                        value={promoForm.bonusPoints}
                        onChange={(e) => setPromoForm({ ...promoForm, bonusPoints: e.target.value })}
                        placeholder="Puntos extra (+)"
                        style={{ maxWidth: 140 }}
                        className="cared-input"
                      />
                    </div>
                  </div>
                  <div>
                    <span className="cared-section-label">Comisión por venta</span>
                    <div className="cared-promo-inline">
                      <select
                        value={promoForm.commissionMode}
                        onChange={(e) => setPromoForm({ ...promoForm, commissionMode: e.target.value as 'NONE' | 'USER' | 'EXTERNAL' })}
                        className="cared-input"
                      >
                        <option value="NONE">Sin comisión</option>
                        <option value="USER">Empleado / Vendedor</option>
                        <option value="EXTERNAL">Beneficiario / Embajador</option>
                      </select>
                      {promoForm.commissionMode !== 'NONE' && (
                        <>
                          <input
                            value={promoForm.commissionRecipient}
                            onChange={(e) => setPromoForm({ ...promoForm, commissionRecipient: e.target.value })}
                            placeholder="Nombre completo"
                            className="cared-input"
                          />
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={promoForm.commissionPercent}
                            onChange={(e) => setPromoForm({ ...promoForm, commissionPercent: e.target.value })}
                            placeholder="%"
                            style={{ width: 80 }}
                            className="cared-input"
                          />
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="cared-promo-subcard">
                <div className="cared-row-between">
                  <div>
                    <strong>Alcance basado en el inventario y filtro de rotación</strong>
                    <p className="cared-muted">Si el pedido mezcla artículos elegibles y no elegibles, el descuento se aplicará únicamente a los elegibles.</p>
                  </div>
                  <strong>{qualifyingProducts.length} de {products.length} piezas califican hoy</strong>
                </div>

                <div className="cared-tier-grid" style={{ gridTemplateColumns: '1fr 1fr 1.4fr' }}>
                  <label className="cared-field">
                    <span>Categorías del inventario</span>
                    <select value={promoForm.categoryFilter} onChange={(e) => setPromoForm({ ...promoForm, categoryFilter: e.target.value })} className="cared-input">
                      <option value="ALL">Todas las categorías del inventario</option>
                      {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </label>
                  <label className="cared-field">
                    <span>Productos específicos del inventario</span>
                    <select value={promoForm.productIdFilter} onChange={(e) => setPromoForm({ ...promoForm, productIdFilter: e.target.value })} className="cared-input">
                      <option value="ALL">Sin restricción de producto específico</option>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
                    </select>
                  </label>
                  <div className="cared-field">
                    <span>Tiempo mínimo en inventario (rotación)</span>
                    <div className="cared-promo-inline">
                      {[0, 30, 45, 60, 90].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setPromoForm({ ...promoForm, minInventoryDays: d })}
                          className={`cared-toggle-btn ${promoForm.minInventoryDays === d ? 'active' : ''}`}
                        >
                          {d === 0 ? 'Sin filtro' : `${d}+ d`}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="cared-promo-preview">
                  <small>Vista previa de productos que recibirán el descuento:</small>
                  <p>
                    {qualifyingProducts.length === 0
                      ? 'Ninguna pieza cumple los filtros actuales.'
                      : qualifyingProducts.slice(0, 14).map((p) => `${p.name} (${p.sku})`).join(' · ')}
                    {qualifyingProducts.length > 14 ? ` · +${qualifyingProducts.length - 14} más` : ''}
                  </p>
                </div>
              </div>

              <div className="cared-promo-subcard">
                <div className="cared-row-between">
                  <strong>Vigencia (fecha y hora de inicio y fin)</strong>
                  <div className="cared-promo-inline">
                    <button type="button" className="cared-toggle-btn" onClick={() => applyPromoPresetDays(24)}>Flash 24 h</button>
                    <button type="button" className="cared-toggle-btn" onClick={() => applyPromoPresetDays(24 * 7)}>7 días</button>
                    <button type="button" className="cared-toggle-btn" onClick={() => applyPromoPresetDays(24 * 30)}>30 días</button>
                    <button type="button" className="cared-toggle-btn" onClick={() => applyPromoPresetDays(null)}>Sin límite</button>
                  </div>
                </div>
                <div className="cared-two-col">
                  <label className="cared-field">
                    <span>Fecha y hora de inicio (opcional)</span>
                    <input type="datetime-local" value={promoForm.startsAt} onChange={(e) => setPromoForm({ ...promoForm, startsAt: e.target.value })} className="cared-input" />
                  </label>
                  <label className="cared-field">
                    <span>Fecha y hora de fin (opcional)</span>
                    <input type="datetime-local" value={promoForm.endsAt} onChange={(e) => setPromoForm({ ...promoForm, endsAt: e.target.value })} className="cared-input" />
                  </label>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" disabled={saving} className="cared-btn-dark">
                  {saving ? 'Guardando…' : editingPromoId ? 'Actualizar código promocional' : '+ Guardar código promocional'}
                </button>
              </div>
            </form>

            <div className="cared-card">
              <h3>Códigos registrados ({promos.length})</h3>
              {promos.length === 0 ? (
                <p className="cared-muted">Aún no hay códigos promocionales registrados.</p>
              ) : (
                <div className="cared-list">
                  {promos.map((p) => {
                    const dType = p.discountType ?? p.type ?? 'PERCENT';
                    const dVal = p.discountValue ?? p.value ?? 0;
                    const commName = p.commissionExternalName || p.commissionUserName || p.commissionRecipient || '';
                    const commPct = p.commissionPercent ?? p.commissionRate ?? 0;
                    return (
                      <div key={p.id} className="cared-list-row">
                        <div>
                          <strong>{p.code}</strong> · <small>{p.description}</small>
                          <div className="cared-muted">
                            {dType === 'FIXED' ? formatMxn(dVal) : `${dVal}%`}
                            {p.pointsMultiplier > 1 ? ` · ${p.pointsMultiplier}x puntos` : ''}
                            {commName ? ` · Comisión ${commPct}% (${commName})` : ''}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="cared-btn-outline"
                            onClick={() => {
                              setEditingPromoId(p.id);
                              setPromoForm({
                                code: p.code,
                                description: p.description || '',
                                discountType: dType,
                                discountValue: String(dVal),
                                minPurchaseMxn: String(p.minPurchaseMxn ?? 0),
                                pointsMultiplier: p.pointsMultiplier || 1,
                                bonusPoints: String(p.bonusPoints ?? 0),
                                categoryFilter: p.categoryFilter || 'ALL',
                                productIdFilter: p.productIdFilter || 'ALL',
                                minInventoryDays: p.minInventoryDays || 0,
                                startsAt: p.startsAt || '',
                                endsAt: p.endsAt || '',
                                commissionMode: p.commissionMode || 'NONE',
                                commissionRecipient: commName,
                                commissionPercent: String(commPct),
                              });
                            }}
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            className="cared-btn-outline"
                            onClick={async () => {
                              const next = promos.filter((x) => x.id !== p.id);
                              await api.post('/settings', { [PROMO_KEY]: JSON.stringify(next) });
                              setPromos(next);
                            }}
                          >
                            Eliminar
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {!loading && tab === 'cashback' && (() => {
          const pointValue = Number(loyaltyProgram.pointValue || 1);
          const rows = (loyaltyMembers || []).map((m: any) => {
            const lifetimePts = Number(m.lifetimePoints ?? 0);
            const balancePts = Number(m.pointsBalance ?? 0);
            const redeemedPts = Math.max(0, lifetimePts - balancePts);
            return {
              id: m.resellerId || m.id,
              name: m.resellerName || m.name || 'Cliente',
              email: m.email || '',
              tier: m.currentTier || m.tierName || 'Socio',
              lifetimeSpend: Number(m.lifetimeSpend ?? 0),
              lifetimePts,
              balancePts,
              earnedMxn: Math.round(lifetimePts * pointValue * 100) / 100,
              availableMxn: Math.round(balancePts * pointValue * 100) / 100,
              redeemedMxn: Math.round(redeemedPts * pointValue * 100) / 100,
              updatedAt: m.updatedAt,
            };
          });
          const q = cashbackSearch.trim().toLowerCase();
          const filteredRows = rows.filter(
            (r) =>
              !q ||
              r.name.toLowerCase().includes(q) ||
              r.email.toLowerCase().includes(q) ||
              r.tier.toLowerCase().includes(q),
          );
          const totalEarnedMxn = rows.reduce((s, r) => s + r.earnedMxn, 0);
          const totalAvailableMxn = rows.reduce((s, r) => s + r.availableMxn, 0);
          const totalRedeemedMxn = rows.reduce((s, r) => s + r.redeemedMxn, 0);
          const totalAvailablePts = rows.reduce((s, r) => s + r.balancePts, 0);

          const cashbackOrders = paidSales.filter(
            (s: any) => Number(s.loyalty?.discountAmount || 0) > 0 || Number(s.loyalty?.pointsRedeemed || 0) > 0,
          );

          const exportCashbackCsv = () => {
            const header = ['Cliente/Revendedor', 'Correo', 'Nivel', 'Compras MXN', 'Puntos ganados', 'Cashback ganado MXN', 'Saldo disponible MXN', 'Canjeado MXN'];
            const csvRows = [
              header,
              ...filteredRows.map((r) => [
                r.name,
                r.email,
                r.tier,
                r.lifetimeSpend.toFixed(2),
                String(r.lifetimePts),
                r.earnedMxn.toFixed(2),
                r.availableMxn.toFixed(2),
                r.redeemedMxn.toFixed(2),
              ]),
            ];
            const content = csvRows
              .map((line) => line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
              .join('\n');
            const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `cashback-${new Date().toISOString().slice(0, 10)}.csv`;
            a.click();
            URL.revokeObjectURL(url);
          };

          return (
            <div className="cared-admin-panel">
              <div className="cared-row-between">
                <div>
                  <h2>Cashback ganado por clientes</h2>
                  <p className="cared-muted">
                    Control de cashback acumulado, saldo disponible y canjes aplicados ({formatMxn(pointValue)} por punto).
                  </p>
                </div>
                <button type="button" className="cared-btn-outline" onClick={exportCashbackCsv}>
                  Exportar CSV
                </button>
              </div>

              <div className="cared-kpi-grid-4">
                <div className="cared-kpi-card">
                  <small>Cashback total ganado</small>
                  <strong style={{ color: '#059669' }}>{formatMxn(totalEarnedMxn)}</strong>
                  <span>Acumulado histórico</span>
                </div>
                <div className="cared-kpi-card">
                  <small>Disponible por canjear</small>
                  <strong>{formatMxn(totalAvailableMxn)}</strong>
                  <span>{totalAvailablePts} pts vigentes</span>
                </div>
                <div className="cared-kpi-card">
                  <small>Cashback canjeado</small>
                  <strong>{formatMxn(totalRedeemedMxn)}</strong>
                  <span>Aplicado en ventas</span>
                </div>
                <div className="cared-kpi-card">
                  <small>Cuentas con cashback</small>
                  <strong>{rows.filter((r) => r.earnedMxn > 0).length}</strong>
                  <span>de {rows.length} registradas</span>
                </div>
              </div>

              <div className="cared-card">
                <div className="cared-row-between" style={{ marginBottom: 12 }}>
                  <h3>Detalle por cliente / cuenta</h3>
                  <input
                    type="search"
                    value={cashbackSearch}
                    onChange={(e) => setCashbackSearch(e.target.value)}
                    placeholder="Buscar cliente, correo o nivel…"
                    className="cared-input"
                    style={{ maxWidth: 280 }}
                  />
                </div>
                {filteredRows.length === 0 ? (
                  <p className="cared-muted">No hay registros de cashback con ese criterio.</p>
                ) : (
                  <table className="cared-table">
                    <thead>
                      <tr>
                        <th>Cliente / Cuenta</th>
                        <th>Nivel</th>
                        <th>Compras acum.</th>
                        <th>Pts ganados</th>
                        <th>Cashback ganado</th>
                        <th>Disponible</th>
                        <th>Canjeado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRows.map((r) => (
                        <tr key={r.id}>
                          <td>
                            <strong>{r.name}</strong>
                            {r.email && <small className="cared-sub">{r.email}</small>}
                          </td>
                          <td>{r.tier}</td>
                          <td>{formatMxn(r.lifetimeSpend)}</td>
                          <td>{r.lifetimePts} pts</td>
                          <td><strong style={{ color: '#059669' }}>{formatMxn(r.earnedMxn)}</strong></td>
                          <td><strong>{formatMxn(r.availableMxn)}</strong> ({r.balancePts} pts)</td>
                          <td>{formatMxn(r.redeemedMxn)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="cared-card">
                <h3>Canjes de cashback aplicados en pedidos ({cashbackOrders.length})</h3>
                {cashbackOrders.length === 0 ? (
                  <p className="cared-muted">Aún no se han aplicado canjes de cashback en pedidos pagados.</p>
                ) : (
                  <table className="cared-table">
                    <thead>
                      <tr>
                        <th>Folio</th>
                        <th>Cliente / Revendedor</th>
                        <th>Fecha</th>
                        <th>Total venta</th>
                        <th>Puntos canjeados</th>
                        <th>Descuento cashback</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cashbackOrders.map((s: any) => (
                        <tr key={s.id}>
                          <td><code>{s.handoffCode || s.id.slice(0, 8)}</code></td>
                          <td>{s.customerName || s.resellerName || 'Cliente'}</td>
                          <td>{new Date(s.createdAt).toLocaleDateString('es-MX')}</td>
                          <td>{formatMxn(Number(s.totalAmount || 0))}</td>
                          <td>{Number(s.loyalty?.pointsRedeemed || 0)} pts</td>
                          <td><strong style={{ color: '#059669' }}>{formatMxn(Number(s.loyalty?.discountAmount || 0))}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          );
        })()}

        {!loading && tab === 'rbac' && (
          <div className="cared-admin-panel">
            <div className="cared-row-between">
              <div>
                <h2>Configuración · Permisos por Rol (RBAC)</h2>
                <p className="cared-muted">
                  Define qué roles pueden consultar el Kardex de clientes y el Kardex de inventario. Por defecto, Revendedor tiene ambos desactivados.
                </p>
              </div>
              <button
                type="button"
                className="cared-btn-dark-lg"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    await api.post('/settings', { rbac_permissions: JSON.stringify(rbacMatrix) });
                    setFeedback({ type: 'ok', text: 'Permisos RBAC guardados correctamente.' });
                  } catch (err: any) {
                    setFeedback({ type: 'err', text: err?.response?.data?.message || 'No se pudieron guardar los permisos RBAC.' });
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                {saving ? 'Guardando…' : 'Guardar RBAC'}
              </button>
            </div>

            <div className="cared-btn-group-4" style={{ maxWidth: 640 }}>
              {([
                { id: 'REVENDEDOR', label: 'Revendedor' },
                { id: 'VENDEDOR', label: 'Vendedor' },
                { id: 'JOYERO', label: 'Joyero' },
                { id: 'TENANT_ADMIN', label: 'Admin' },
              ] as const).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={`cared-toggle-btn ${rbacSelectedRole === r.id ? 'active' : ''}`}
                  onClick={() => setRbacSelectedRole(r.id)}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <div className="cared-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h3>Permisos para {rbacSelectedRole}</h3>
              {[
                {
                  key: 'view_inventory_kardex',
                  label: 'Ver Kardex de Inventario',
                  desc: 'Permite abrir el historial de entradas, salidas y ajustes al dar clic en un producto.',
                },
                {
                  key: 'view_client_kardex',
                  label: 'Ver Kardex de Clientes',
                  desc: 'Permite consultar el historial de compras, órdenes y movimientos por cliente.',
                },
              ].map((perm) => {
                const checked = Boolean(rbacMatrix[rbacSelectedRole]?.[perm.key]);
                return (
                  <label
                    key={perm.key}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '10px 12px',
                      border: '1px solid rgba(17,17,17,0.12)',
                      borderRadius: 10,
                      cursor: 'pointer',
                    }}
                  >
                    <div>
                      <strong>{perm.label}</strong>
                      <small className="cared-sub" style={{ display: 'block' }}>{perm.desc}</small>
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const nextVal = e.target.checked;
                        setRbacMatrix((prev) => ({
                          ...prev,
                          [rbacSelectedRole]: {
                            ...(prev[rbacSelectedRole] || {}),
                            [perm.key]: nextVal,
                          },
                        }));
                      }}
                    />
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {!loading && tab === 'commissions' && (
          <div className="cared-admin-panel">
            <div className="cared-row-between">
              <div>
                <h2>Comisiones por revendedor, empleado y código</h2>
                <p className="cared-muted">Calculadas automáticamente sobre la venta neta de productos elegibles y descontando pedidos cancelados.</p>
              </div>
              <button type="button" className="cared-btn-outline" onClick={exportCommissionsCsv}>
                Exportar nómina CSV
              </button>
            </div>

            <div className="cared-kpi-grid-4">
              <div className="cared-kpi-card">
                <small>Pendiente por pagar</small>
                <strong style={{ color: '#b45309' }}>{formatMxn(commissionData.pending)}</strong>
                <span>Saldo listo para liquidación</span>
              </div>
              <div className="cared-kpi-card">
                <small>Comisiones pagadas</small>
                <strong>{formatMxn(commissionData.totalPaid)}</strong>
                <span>Liquidaciones confirmadas</span>
              </div>
              <div className="cared-kpi-card">
                <small>Total generado</small>
                <strong>{formatMxn(commissionData.totalGenerated)}</strong>
                <span>{commissionData.commissionableCount} venta(s) comisionable(s)</span>
              </div>
              <div className="cared-kpi-card">
                <small>Venta neta atribuida</small>
                <strong>{formatMxn(commissionData.totalNetBase)}</strong>
                <span>Base comisionable</span>
              </div>
            </div>

            <div className="cared-tab-pills">
              {([
                { id: 'resellers', label: `Para revendedores (${commissionData.resellers.length})` },
                { id: 'employees', label: `Por empleado / beneficiario (${commissionData.employees.length})` },
                { id: 'byCode', label: `Por código (${commissionData.byCode.length})` },
                { id: 'byOrder', label: `Detalle por pedido (${commissionData.orderRows.length})` },
              ] as const).map((t) => (
                <button key={t.id} type="button" className={commTab === t.id ? 'active' : ''} onClick={() => setCommTab(t.id)}>
                  {t.label}
                </button>
              ))}
            </div>

            <div className="cared-card">
              {commTab === 'resellers' && (
                <>
                  <h3>Pago acumulado para revendedores</h3>
                  {commissionData.resellers.length === 0 ? (
                    <p className="cared-muted">Sin ventas liquidadas de revendedores aún.</p>
                  ) : (
                    <table className="cared-table">
                      <thead><tr><th>Revendedor</th><th>Ventas</th><th>Base neta</th><th>Pagado</th><th>Por pagar</th><th>Liquidación</th></tr></thead>
                      <tbody>
                        {commissionData.resellers.map((r) => {
                          const isPaid = !!paidCommissions[r.id];
                          return (
                            <tr key={r.id}>
                              <td><strong>{r.name}</strong><br /><small>Canal Revendedores</small></td>
                              <td>{r.orders}</td>
                              <td>{formatMxn(r.netBase)}</td>
                              <td>{isPaid ? formatMxn(r.total) : '$0'}</td>
                              <td style={{ color: '#b45309', fontWeight: 700 }}>{isPaid ? '$0' : formatMxn(r.total)}</td>
                              <td>
                                <button type="button" className={isPaid ? 'cared-btn-outline' : 'cared-btn-dark'} onClick={() => toggleCommissionPaid(r.id)}>
                                  {isPaid ? 'Pagada ✓' : 'Marcar pagada'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </>
              )}

              {commTab === 'employees' && (
                <>
                  <h3>Pago acumulado por empleado o beneficiario</h3>
                  {commissionData.employees.length === 0 ? (
                    <p className="cared-muted">Sin ventas con código de empleado o embajador aún.</p>
                  ) : (
                    <table className="cared-table">
                      <thead><tr><th>Empleado / Beneficiario</th><th>Códigos</th><th>Ventas</th><th>Base neta</th><th>Pagado</th><th>Por pagar</th><th>Liquidación</th></tr></thead>
                      <tbody>
                        {commissionData.employees.map((e) => {
                          const isPaid = !!paidCommissions[e.id];
                          return (
                            <tr key={e.id}>
                              <td><strong>{e.name}</strong><br /><small>{e.role}</small></td>
                              <td>{e.codesText}</td>
                              <td>{e.sales}</td>
                              <td>{formatMxn(e.netBase)}</td>
                              <td>{isPaid ? formatMxn(e.total) : '$0'}</td>
                              <td style={{ color: '#b45309', fontWeight: 700 }}>{isPaid ? '$0' : formatMxn(e.total)}</td>
                              <td>
                                <button type="button" className={isPaid ? 'cared-btn-outline' : 'cared-btn-dark'} onClick={() => toggleCommissionPaid(e.id)}>
                                  {isPaid ? 'Pagada ✓' : 'Marcar pagada'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </>
              )}

              {commTab === 'byCode' && (
                <>
                  <h3>Desglose por código promocional</h3>
                  {commissionData.byCode.length === 0 ? (
                    <p className="cared-muted">Sin códigos con comisión aplicada aún.</p>
                  ) : (
                    <table className="cared-table">
                      <thead><tr><th>Código</th><th>Beneficiario</th><th>% Comisión</th><th>Ventas</th><th>Base neta</th><th>Generado</th></tr></thead>
                      <tbody>
                        {commissionData.byCode.map((c) => (
                          <tr key={c.code}>
                            <td><strong>{c.code}</strong></td>
                            <td>{c.recipient}</td>
                            <td>{c.rate}%</td>
                            <td>{c.sales}</td>
                            <td>{formatMxn(c.netBase)}</td>
                            <td><strong>{formatMxn(c.total)}</strong></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </>
              )}

              {commTab === 'byOrder' && (
                <>
                  <h3>Detalle de comisiones por pedido</h3>
                  {commissionData.orderRows.length === 0 ? (
                    <p className="cared-muted">Sin pedidos comisionables registrados aún.</p>
                  ) : (
                    <table className="cared-table">
                      <thead><tr><th>Fecha</th><th>Folio</th><th>Canal</th><th>Beneficiario / Revendedor</th><th>Código</th><th>Base neta</th><th>Comisión</th></tr></thead>
                      <tbody>
                        {commissionData.orderRows.map((o) => (
                          <tr key={o.id}>
                            <td>{o.date}</td>
                            <td>{o.folio}</td>
                            <td>{o.channel}</td>
                            <td>{o.actor}</td>
                            <td>{o.code}</td>
                            <td>{formatMxn(o.netBase)}</td>
                            <td><strong>{formatMxn(o.commission)}</strong></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {!loading && tab === 'mostrador' && (
          <div className="cared-admin-panel">
            <div>
              <h2>Mostrador POS, permisos y corte diario WhatsApp</h2>
              <p className="cared-muted">Administra cuentas especiales de empleados para la pantalla touch. Cada empleado inicia sesión con su usuario y PIN para ver exclusivamente la interfaz de Mostrador.</p>
              <div style={{ marginTop: 10 }}>
                <button type="button" className="cared-btn-dark" onClick={onOpenMostrador}>
                  Abrir Kiosko Mostrador
                </button>
              </div>
            </div>

            <div className="cared-two-col">
              <div className="cared-card">
                <div>
                  <h3>WhatsApp asignado para resumen diario por método de pago</h3>
                  <small className="cared-muted">Envía el desglose diario (Tarjeta, Efectivo y Transferencia) directamente al WhatsApp de dirección.</small>
                </div>
                <div className="cared-two-col">
                  <label className="cared-field">
                    <span>Número WhatsApp destino</span>
                    <input value={waConfig.phone} onChange={(e) => setWaConfig({ ...waConfig, phone: e.target.value })} placeholder="+526444602572" className="cared-input" />
                  </label>
                  <label className="cared-field">
                    <span>Nombre destinatario</span>
                    <input value={waConfig.recipientName} onChange={(e) => setWaConfig({ ...waConfig, recipientName: e.target.value })} placeholder="Dirección Cared" className="cared-input" />
                  </label>
                </div>
                <div className="cared-row-between">
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '0.82rem' }}>
                    <input type="checkbox" checked={waConfig.autoSendOnClose} onChange={(e) => setWaConfig({ ...waConfig, autoSendOnClose: e.target.checked })} />
                    Envío automático al cierre
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '0.82rem' }}>
                    <span>Hora corte:</span>
                    <input type="time" value={waConfig.cutTime} onChange={(e) => setWaConfig({ ...waConfig, cutTime: e.target.value })} style={{ width: 110 }} className="cared-input" />
                  </label>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button type="button" disabled={saving} className="cared-btn-dark" onClick={saveWaConfig}>Guardar número WhatsApp</button>
                  <button type="button" className="cared-btn-outline" onClick={sendDailyCutWaNow}>Enviar corte de hoy ahora</button>
                </div>
              </div>

              <div className="cared-card">
                <div className="cared-row-between">
                  <h3>Vista previa del corte de hoy ({dailyCutSummary.todayStr})</h3>
                  <strong>{formatMxn(dailyCutSummary.totalDay)}</strong>
                </div>
                <div className="cared-two-col">
                  <div className="cared-cut-pill"><span>Tarjeta / Pinpad</span><strong>{formatMxn(dailyCutSummary.methods.TARJETA.amount)} ({dailyCutSummary.methods.TARJETA.count})</strong></div>
                  <div className="cared-cut-pill"><span>Efectivo</span><strong>{formatMxn(dailyCutSummary.methods.EFECTIVO.amount)} ({dailyCutSummary.methods.EFECTIVO.count})</strong></div>
                  <div className="cared-cut-pill"><span>Transferencia SPEI</span><strong>{formatMxn(dailyCutSummary.methods.TRANSFERENCIA.amount)} ({dailyCutSummary.methods.TRANSFERENCIA.count})</strong></div>
                  <div className="cared-cut-pill"><span>Otros</span><strong>{formatMxn(dailyCutSummary.methods.OTRO.amount)} ({dailyCutSummary.methods.OTRO.count})</strong></div>
                </div>
                <pre className="cared-wa-preview">{dailyCutSummary.text}</pre>
              </div>
            </div>

            <div className="cared-two-col">
              <div className="cared-card">
                <h3>Cuentas de mostrador configuradas ({accounts.length})</h3>
                {accounts.length === 0 ? (
                  <p className="cared-muted">Aún no has creado cuentas de mostrador. Crea tu primera cuenta a la derecha y elige exactamente qué permisos tendrá en el kiosko touch.</p>
                ) : (
                  <div className="cared-list">
                    {accounts.map((a) => {
                      const permLabels: Record<keyof MostradorAccount['permissions'], string> = {
                        applyDiscounts: 'Descuentos',
                        editPrices: 'Editar precios',
                        cancelSales: 'Cancelar',
                        viewDailyCut: 'Corte diario',
                        sendDailyCutWa: 'Enviar WA',
                        adjustStock: 'Stock',
                        publishFlashOffers: 'Ofertas',
                      };
                      const enabledPerms = (Object.keys(permLabels) as Array<keyof MostradorAccount['permissions']>).filter((k) => a.permissions?.[k]);
                      return (
                        <div key={a.id} className="cared-account-box">
                          <div className="cared-row-between">
                            <div>
                              <strong>{a.name}</strong> <small className="cared-muted">@{a.username}</small>
                            </div>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button type="button" className="cared-btn-outline" onClick={() => toggleAccountActive(a.id)}>
                                {a.active ? 'Activa' : 'Pausada'}
                              </button>
                              <button type="button" className="cared-btn-outline" onClick={() => deleteAccount(a.id)}>
                                Eliminar
                              </button>
                            </div>
                          </div>
                          <div className="cared-perm-tags">
                            {enabledPerms.map((k) => (
                              <span key={k}>{permLabels[k]}</span>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <form onSubmit={createMostradorAccount} className="cared-card">
                <h3>Crear nueva cuenta de mostrador</h3>
                <label className="cared-field">
                  <span>Nombre del operador o caja</span>
                  <input value={opForm.name} onChange={(e) => setOpForm({ ...opForm, name: e.target.value })} placeholder="Ej. Caja Principal · Sofía" className="cared-input" required />
                </label>
                <div className="cared-two-col">
                  <label className="cared-field">
                    <span>Usuario</span>
                    <input value={opForm.username} onChange={(e) => setOpForm({ ...opForm, username: e.target.value })} placeholder="caja1" className="cared-input" required />
                  </label>
                  <label className="cared-field">
                    <span>PIN / Contraseña</span>
                    <input value={opForm.pin} onChange={(e) => setOpForm({ ...opForm, pin: e.target.value })} placeholder="Mín. 4 dígitos" className="cared-input" required />
                  </label>
                </div>
                <div className="cared-perm-checklist">
                  <strong>Permisos habilitados para esta cuenta</strong>
                  {([
                    { key: 'applyDiscounts', label: 'Aplicar descuentos en caja' },
                    { key: 'editPrices', label: 'Modificar precios en mostrador' },
                    { key: 'cancelSales', label: 'Cancelar ventas / reembolsos' },
                    { key: 'viewDailyCut', label: 'Ver corte diario de ventas' },
                    { key: 'sendDailyCutWa', label: 'Enviar corte diario por WhatsApp' },
                    { key: 'adjustStock', label: 'Ajustar stock desde kiosko' },
                    { key: 'publishFlashOffers', label: 'Publicar ofertas relámpago' },
                  ] as const).map((perm) => (
                    <label key={perm.key} className="cared-perm-check-item">
                      <input
                        type="checkbox"
                        checked={opForm.permissions[perm.key]}
                        onChange={(e) =>
                          setOpForm({
                            ...opForm,
                            permissions: { ...opForm.permissions, [perm.key]: e.target.checked },
                          })
                        }
                      />
                      {perm.label}
                    </label>
                  ))}
                </div>
                <button type="submit" disabled={saving} className="cared-btn-dark">+ Crear cuenta de mostrador</button>
              </form>
            </div>
          </div>
        )}

        {!loading && tab === 'inventory' && (
          <div className="cared-admin-panel">
            <div className="cared-row-between">
              <div>
                <h2>Inventario y Costos</h2>
                <p className="cared-muted">Gestiona precios, costos unitarios, entradas por escáner SKU y carga o descarga en CSV para Excel — {brandTitle}.</p>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="cared-btn-outline" onClick={() => exportInventoryCsv(false)}>Descargar Excel / CSV</button>
                <button type="button" className="cared-btn-dark" onClick={() => setShowNewProd(true)}>+ Nuevo producto</button>
              </div>
            </div>

            <div className="cared-inv-tabs-3">
              <button type="button" className={invTab === 'catalog' ? 'active' : ''} onClick={() => setInvTab('catalog')}>
                <strong>Catálogo y Costos</strong>
                <small>Precios, costos, márgenes y existencias</small>
              </button>
              <button type="button" className={invTab === 'scanner' ? 'active' : ''} onClick={() => setInvTab('scanner')}>
                <strong>Recibir por SKU (Escáner)</strong>
                <small>Escanear entradas y sumar unidades</small>
              </button>
              <button type="button" className={invTab === 'csv' ? 'active' : ''} onClick={() => setInvTab('csv')}>
                <strong>Excel / CSV: Exportar / Importar</strong>
                <small>Descargar plantilla y carga masiva</small>
              </button>
            </div>

            <div className="cared-kpi-grid-4">
              <div className="cared-kpi-card"><small>Valor del inventario al costo</small><strong>{formatMxn(invKpis.costValue)}</strong><span>{invKpis.totalUnits} unidades en stock</span></div>
              <div className="cared-kpi-card"><small>Valor a precio de venta</small><strong>{formatMxn(invKpis.saleValue)}</strong><span>{invKpis.skuCount} SKUs en catálogo</span></div>
              <div className="cared-kpi-card"><small>Ganancia potencial en stock</small><strong style={{ color: '#059669' }}>{formatMxn(invKpis.potentialProfit)}</strong><span>Margen bruto proyectado al liquidar stock</span></div>
              <div className="cared-kpi-card"><small>Margen bruto promedio</small><strong>{invKpis.avgMargin.toFixed(1)}%</strong><span>Ponderado sobre existencias actuales</span></div>
            </div>

            {invTab === 'catalog' && (
              <>
                <div className="cared-row-between">
                  <input value={invSearch} onChange={(e) => setInvSearch(e.target.value)} placeholder="Buscar por nombre, SKU o categoría..." style={{ maxWidth: 360 }} className="cared-input" />
                  <small className="cared-muted">Haz clic en cualquier categoría, precio, costo o precio revendedor para editarlo al instante.</small>
                </div>

                <div className="cared-card">
                  <table className="cared-table">
                    <thead>
                      <tr>
                        <th>Producto</th>
                        <th>Categoría</th>
                        <th>Precio</th>
                        <th>Costo</th>
                        <th>Revendedor</th>
                        <th>Margen</th>
                        <th>Existencias</th>
                        <th>Canal Rev.</th>
                        <th>Estado</th>
                        <th>Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredProducts.map((p) => {
                        const price = Number(p.unitPrice || 0);
                        const cost = Number(p.unitCost || 0);
                        const profit = price - cost;
                        const margin = price > 0 ? (profit / price) * 100 : 0;
                        return (
                          <tr key={p.id}>
                            <td>
                              <button
                                type="button"
                                className="cared-link-btn"
                                style={{ textAlign: 'left', cursor: 'pointer' }}
                                onClick={() => onOpenProductKardex?.(p)}
                                title="Ver kardex del producto"
                              >
                                <strong>{p.name}</strong><br /><small>{p.sku}</small>
                              </button>
                            </td>
                            <td>
                              {editingCell?.id === p.id && editingCell.field === 'category' ? (
                                <input autoFocus value={editingCell.value} onChange={(e) => setEditingCell({ ...editingCell, value: e.target.value })} onBlur={saveInlineInvEdit} onKeyDown={(e) => e.key === 'Enter' && saveInlineInvEdit()} className="cared-input" style={{ width: 100 }} />
                              ) : (
                                <button type="button" className="cared-link-btn" onClick={() => setEditingCell({ id: p.id, field: 'category', value: p.category || '' })}>{p.category || 'Joyería'}</button>
                              )}
                            </td>
                            <td>
                              {editingCell?.id === p.id && editingCell.field === 'unitPrice' ? (
                                <input autoFocus type="number" value={editingCell.value} onChange={(e) => setEditingCell({ ...editingCell, value: e.target.value })} onBlur={saveInlineInvEdit} onKeyDown={(e) => e.key === 'Enter' && saveInlineInvEdit()} className="cared-input" style={{ width: 85 }} />
                              ) : (
                                <button type="button" className="cared-link-btn" onClick={() => setEditingCell({ id: p.id, field: 'unitPrice', value: String(price) })}><strong>{formatMxn(price)}</strong></button>
                              )}
                            </td>
                            <td>
                              {editingCell?.id === p.id && editingCell.field === 'unitCost' ? (
                                <input autoFocus type="number" value={editingCell.value} onChange={(e) => setEditingCell({ ...editingCell, value: e.target.value })} onBlur={saveInlineInvEdit} onKeyDown={(e) => e.key === 'Enter' && saveInlineInvEdit()} className="cared-input" style={{ width: 85 }} />
                              ) : (
                                <button type="button" className="cared-link-btn" onClick={() => setEditingCell({ id: p.id, field: 'unitCost', value: p.unitCost != null ? String(cost) : '' })}>{p.unitCost != null ? formatMxn(cost) : '—'}</button>
                              )}
                            </td>
                            <td>
                              {editingCell?.id === p.id && editingCell.field === 'resellerPrice' ? (
                                <input autoFocus type="number" value={editingCell.value} onChange={(e) => setEditingCell({ ...editingCell, value: e.target.value })} onBlur={saveInlineInvEdit} onKeyDown={(e) => e.key === 'Enter' && saveInlineInvEdit()} className="cared-input" style={{ width: 85 }} />
                              ) : (
                                <button type="button" className="cared-link-btn" onClick={() => setEditingCell({ id: p.id, field: 'resellerPrice', value: p.resellerPrice != null ? String(p.resellerPrice) : '' })}>{p.resellerPrice != null ? formatMxn(Number(p.resellerPrice)) : '—'}</button>
                              )}
                            </td>
                            <td><strong>{margin.toFixed(1)}%</strong><br /><small style={{ color: '#059669' }}>+{formatMxn(profit)}</small></td>
                            <td>
                              <div className="cared-qty-controls">
                                <button type="button" onClick={() => adjustProductStock(p, -1)}>−</button>
                                <span>{p.stockOnHand}</span>
                                <button type="button" onClick={() => adjustProductStock(p, 1)}>+</button>
                              </div>
                            </td>
                            <td>
                              <button type="button" className="cared-btn-outline" onClick={() => toggleProductReseller(p)}>
                                {p.availableToResellers ? 'Sí' : 'No'}
                              </button>
                            </td>
                            <td>
                              <button type="button" className="cared-link-btn" onClick={() => toggleProductStatus(p)}>
                                {p.status === 'ACTIVE' ? 'Activo' : 'Inactivo'}
                              </button>
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: 4 }}>
                                {onOpenProductKardex && (
                                  <button type="button" className="cared-btn-outline" onClick={() => onOpenProductKardex(p)}>Kardex</button>
                                )}
                                <button type="button" className="cared-btn-outline" onClick={() => duplicateProductItem(p)}>Copiar</button>
                                <button type="button" className="cared-btn-outline" onClick={() => deleteProductItem(p)}>Eliminar</button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {invTab === 'scanner' && (
              <div className="cared-two-col">
                <form onSubmit={handleScanEntry} className="cared-card">
                  <h3>Recibir mercancía por escáner SKU</h3>
                  <input value={scanSku} onChange={(e) => setScanSku(e.target.value)} placeholder="SKU / Código de barras" className="cared-input" required />
                  <div className="cared-two-col">
                    <input type="number" min="1" value={scanQty} onChange={(e) => setScanQty(e.target.value)} placeholder="Unidades" className="cared-input" />
                    <input type="number" min="0" step="0.01" value={scanCost} onChange={(e) => setScanCost(e.target.value)} placeholder="Costo unitario (opcional)" className="cared-input" />
                  </div>
                  <input value={scanNotes} onChange={(e) => setScanNotes(e.target.value)} placeholder="Nota de entrada (opcional)" className="cared-input" />
                  <button type="submit" className="cared-btn-dark">Registrar entrada al inventario</button>
                </form>
                <div className="cared-card">
                  <h3>Entradas escaneadas en esta sesión</h3>
                  {scanLog.length === 0 ? (
                    <p className="cared-muted">Aún no has registrado entradas en esta sesión.</p>
                  ) : (
                    scanLog.map((item, i) => (
                      <div key={i} className="cared-list-row">
                        <span><strong>{item.name}</strong> ({item.sku}) · {item.at}</span>
                        <strong>+{item.qty} uds. (Stock: {item.stockAfter})</strong>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {invTab === 'csv' && (
              <div className="cared-two-col">
                <div className="cared-card">
                  <h3>Exportar catálogo para Excel</h3>
                  <p className="cared-muted">Descarga el inventario completo en formato CSV UTF-8 compatible con Excel o una plantilla vacía.</p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="cared-btn-dark" onClick={() => exportInventoryCsv(false)}>Descargar catálogo actual</button>
                    <button type="button" className="cared-btn-outline" onClick={() => exportInventoryCsv(true)}>Descargar plantilla vacía</button>
                  </div>
                </div>
                <div className="cared-card">
                  <h3>Importar cambios masivos (CSV)</h3>
                  <input type="file" accept=".csv,text/csv" onChange={handleInvCsvFile} />
                  {csvRows.length > 0 && (
                    <button type="button" disabled={importingCsv} className="cared-btn-dark" onClick={applyInvCsvImport}>
                      {importingCsv ? 'Importando...' : `Aplicar ${csvRows.length} fila(s)`}
                    </button>
                  )}
                </div>
              </div>
            )}

            {showNewProd && (
              <div className="cared-modal-backdrop" onClick={() => setShowNewProd(false)}>
                <form onSubmit={createProduct} className="cared-modal cared-modal-wide" onClick={(e) => e.stopPropagation()}>
                  <div className="cared-modal-head">
                    <div>
                      <p className="cared-eyebrow-red">NUEVO CATÁLOGO</p>
                      <h3>Nuevo producto {brandTitle}</h3>
                    </div>
                    <button type="button" onClick={() => setShowNewProd(false)}>✕</button>
                  </div>

                  <div className="cared-form-grid-2">
                    <label className="cared-field">
                      <span>SKU *</span>
                      <input required value={newProd.sku} onChange={(e) => setNewProd({ ...newProd, sku: e.target.value })} placeholder="Ej. CADE14" className="cared-input" />
                    </label>
                    <label className="cared-field">
                      <span>CATEGORÍA</span>
                      <input value={newProd.category} onChange={(e) => setNewProd({ ...newProd, category: e.target.value })} placeholder="Ej. Joyería, Cadena" className="cared-input" />
                    </label>
                  </div>

                  <label className="cared-field">
                    <span>NOMBRE DEL ARTÍCULO *</span>
                    <input required value={newProd.name} onChange={(e) => setNewProd({ ...newProd, name: e.target.value })} placeholder="Ej. Cadena de 14K" className="cared-input" />
                  </label>

                  <label className="cared-field">
                    <span>DESCRIPCIÓN</span>
                    <textarea rows={2} value={newProd.description} onChange={(e) => setNewProd({ ...newProd, description: e.target.value })} placeholder="Especificaciones, kilates, peso, medidas..." className="cared-input" />
                  </label>

                  <div className="cared-price-box">
                    <div className="cared-row-between">
                      <strong>COSTOS Y LISTA DE PRECIOS</strong>
                      {newProd.unitCost.trim() !== '' && Number(newProd.unitCost) > 0 && Number(newProd.unitPrice) > 0 && (
                        <span className="cared-margin-pill">
                          Margen Precio 1: {(((Number(newProd.unitPrice) - Number(newProd.unitCost)) / Number(newProd.unitPrice)) * 100).toFixed(1)}%
                        </span>
                      )}
                    </div>
                    <div className="cared-form-grid-4">
                      <label className="cared-field">
                        <span>COSTO UNITARIO</span>
                        <input type="number" min="0" step="0.01" value={newProd.unitCost} onChange={(e) => setNewProd({ ...newProd, unitCost: e.target.value })} placeholder="Opcional" className="cared-input" />
                      </label>
                      <label className="cared-field">
                        <span>PRECIO 1 (VENTAS) *</span>
                        <input required type="number" min="0" step="0.01" value={newProd.unitPrice} onChange={(e) => setNewProd({ ...newProd, unitPrice: e.target.value })} placeholder="0.00" className="cared-input" />
                      </label>
                      <label className="cared-field">
                        <span>PRECIO 2 (REVENDEDOR)</span>
                        <input type="number" min="0" step="0.01" value={newProd.resellerPrice} onChange={(e) => setNewProd({ ...newProd, resellerPrice: e.target.value })} placeholder="Opcional" className="cared-input" />
                      </label>
                      <label className="cared-field">
                        <span>PRECIO 3 (MAYORISTA)</span>
                        <input type="number" min="0" step="0.01" value={newProd.wholesalePrice} onChange={(e) => setNewProd({ ...newProd, wholesalePrice: e.target.value })} placeholder="Opcional" className="cared-input" />
                      </label>
                    </div>
                  </div>

                  <div className="cared-form-grid-2">
                    <label className="cared-field">
                      <span>MONEDA</span>
                      <select value={newProd.currency} onChange={(e) => setNewProd({ ...newProd, currency: e.target.value })} className="cared-input">
                        <option value="MXN">MXN</option>
                        <option value="USD">USD</option>
                      </select>
                    </label>
                    <label className="cared-field">
                      <span>STOCK INICIAL</span>
                      <input type="number" min="0" value={newProd.stockOnHand} onChange={(e) => setNewProd({ ...newProd, stockOnHand: e.target.value })} placeholder="1" className="cared-input" />
                    </label>
                  </div>

                  <div className="cared-form-grid-2">
                    <label className="cared-field">
                      <span>ESTADO</span>
                      <select value={newProd.status} onChange={(e) => setNewProd({ ...newProd, status: e.target.value })} className="cared-input">
                        <option value="ACTIVE">Activo</option>
                        <option value="INACTIVE">Inactivo</option>
                      </select>
                    </label>
                    <label className="cared-perm-check-item cared-reseller-check">
                      <input type="checkbox" checked={newProd.availableToResellers} onChange={(e) => setNewProd({ ...newProd, availableToResellers: e.target.checked })} />
                      <span>Visible en POS de revendedores</span>
                    </label>
                  </div>

                  <div className="cared-field">
                    <span>FOTOGRAFÍA DEL ARTÍCULO</span>
                    <div className="cared-photo-row">
                      <div className="cared-photo-thumb">
                        {newProd.imageUrl ? (
                          <img src={resolveMediaUrl(newProd.imageUrl)} alt="Vista previa" />
                        ) : (
                          <span className="material-symbols-outlined">image</span>
                        )}
                      </div>
                      <div className="cared-photo-controls">
                        <div className="cared-photo-actions">
                          <input ref={newProdFileRef} type="file" accept="image/*" onChange={handleNewProdImage} style={{ display: 'none' }} />
                          <button type="button" className="cared-btn-outline" onClick={() => newProdFileRef.current?.click()}>Subir imagen</button>
                          {newProd.imageUrl && (
                            <button type="button" className="cared-btn-outline" onClick={() => setNewProd({ ...newProd, imageUrl: '' })}>Quitar imagen</button>
                          )}
                        </div>
                        <input
                          value={newProd.imageUrl.startsWith('data:') ? '' : newProd.imageUrl}
                          onChange={(e) => setNewProd({ ...newProd, imageUrl: e.target.value })}
                          placeholder={newProd.imageUrl.startsWith('data:') ? 'Imagen local lista para guardar' : 'O pega una URL de imagen (https://... o /uploads/...)'}
                          className="cared-input"
                        />
                      </div>
                    </div>
                  </div>

                  <button type="submit" className="cared-btn-dark">Crear producto</button>
                </form>
              </div>
            )}
          </div>
        )}

        {!loading && tab === 'banners' && (
          <div className="cared-admin-panel">
            <div>
              <h2>Portada, banners y promociones</h2>
              <p className="cared-muted">Personaliza la cintilla superior, lanza ofertas masivas por categoría en 1 clic, administra banners y consulta cupones para {brandTitle}.</p>
            </div>

            <div className="cared-card">
              <div>
                <h3>Actualización rápida de ofertas por categoría (1 clic)</h3>
                <small className="cared-muted">Rebaja precios en lote para mostrador y catálogo simultáneamente, y publica automáticamente su banner en portada.</small>
              </div>
              <div className="cared-promo-inline">
                <select value={offerCat} onChange={(e) => setOfferCat(e.target.value)} style={{ maxWidth: 220 }} className="cared-input">
                  {categories.length === 0 ? <option value="">Sin categorías</option> : categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input type="number" min="1" max="94" value={offerPct} onChange={(e) => setOfferPct(e.target.value)} style={{ width: 90 }} className="cared-input" />
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.82rem' }}>
                  <input type="checkbox" checked={autoPublishOfferBanner} onChange={(e) => setAutoPublishOfferBanner(e.target.checked)} />
                  Publicar banner automático
                </label>
                <button type="button" className="cared-btn-dark" onClick={launchCategoryOffer}>Lanzar oferta</button>
                <button type="button" disabled={!offerBackups[offerCat]} className="cared-btn-outline" onClick={restoreCategoryOffer}>Restaurar</button>
              </div>
            </div>

            <div className="cared-card">
              <h3>Cintilla promocional y títulos de secciones</h3>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '0.82rem' }}>
                <input type="checkbox" checked={storeConfig.showTopBar} onChange={(e) => setStoreConfig({ ...storeConfig, showTopBar: e.target.checked })} />
                Mostrar barra promocional superior en la tienda
              </label>
              <div className="cared-two-col">
                <label className="cared-field"><span>Texto de la cintilla</span><input value={storeConfig.topBarText} onChange={(e) => setStoreConfig({ ...storeConfig, topBarText: e.target.value })} className="cared-input" /></label>
                <label className="cared-field"><span>Código destacado</span><input value={storeConfig.featuredCode} onChange={(e) => setStoreConfig({ ...storeConfig, featuredCode: e.target.value.toUpperCase() })} className="cared-input" /></label>
                <label className="cared-field"><span>Título sección Más Vendidos</span><input value={storeConfig.bestSellersTitle} onChange={(e) => setStoreConfig({ ...storeConfig, bestSellersTitle: e.target.value })} className="cared-input" /></label>
                <label className="cared-field"><span>Título sección Colección Destacada</span><input value={storeConfig.featuredTitle} onChange={(e) => setStoreConfig({ ...storeConfig, featuredTitle: e.target.value })} className="cared-input" /></label>
              </div>
              <div>
                <button type="button" className="cared-btn-dark" onClick={saveStoreConfig}>Guardar configuración de portada</button>
              </div>
            </div>

            <div className="cared-reports-bottom">
              <div className="cared-card">
                <h3>Banners publicitarios ({banners.length})</h3>
                {banners.length === 0 ? (
                  <p className="cared-muted">Aún no hay banners publicados. Crea el primero desde el formulario lateral.</p>
                ) : (
                  banners.map((b) => (
                    <div key={b.id} className="cared-list-row">
                      <div>
                        <small className="cared-muted">{b.eyebrow} · {b.discountBadge} {b.promoCode ? `· Código ${b.promoCode}` : ''}</small>
                        <div><strong>{b.title}</strong></div>
                        {b.description && <small className="cared-muted">{b.description}</small>}
                      </div>
                      <div style={{ display: 'flex', gap: 6, shrink: 0 } as any}>
                        <button type="button" className="cared-link-btn" onClick={() => toggleBannerVisibility(b.id)}>
                          {b.visible ? 'Visible' : 'Oculto'}
                        </button>
                        <button type="button" className="cared-btn-outline" onClick={() => deleteBannerItem(b.id)}>
                          Eliminar
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={publishBanner} className="cared-card">
                <h3>Agregar nuevo banner de oferta</h3>
                <label className="cared-field"><span>Antetítulo</span><input value={bannerForm.eyebrow} onChange={(e) => setBannerForm({ ...bannerForm, eyebrow: e.target.value })} className="cared-input" /></label>
                <label className="cared-field"><span>Titular principal *</span><input value={bannerForm.title} onChange={(e) => setBannerForm({ ...bannerForm, title: e.target.value })} placeholder="Ej. Colección Cared Oro 14K" className="cared-input" required /></label>
                <label className="cared-field"><span>Descripción de la oferta</span><textarea rows={2} value={bannerForm.description} onChange={(e) => setBannerForm({ ...bannerForm, description: e.target.value })} placeholder="Detalles de vigencia y entrega en ciudad..." className="cared-input" /></label>
                <div className="cared-two-col">
                  <label className="cared-field"><span>Etiqueta descuento</span><input value={bannerForm.discountBadge} onChange={(e) => setBannerForm({ ...bannerForm, discountBadge: e.target.value })} className="cared-input" /></label>
                  <label className="cared-field"><span>Código promocional</span><input value={bannerForm.promoCode} onChange={(e) => setBannerForm({ ...bannerForm, promoCode: e.target.value.toUpperCase() })} className="cared-input" /></label>
                  <label className="cared-field"><span>Botón CTA</span><input value={bannerForm.ctaLabel} onChange={(e) => setBannerForm({ ...bannerForm, ctaLabel: e.target.value })} className="cared-input" /></label>
                  <label className="cared-field">
                    <span>Categoría destino</span>
                    <select value={bannerForm.category} onChange={(e) => setBannerForm({ ...bannerForm, category: e.target.value })} className="cared-input">
                      <option value="Todas">Todas</option>
                      {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </label>
                </div>
                <label className="cared-field">
                  <span>Imagen / estilo de campaña</span>
                  <select value={bannerForm.campaignTheme} onChange={(e) => setBannerForm({ ...bannerForm, campaignTheme: e.target.value })} className="cared-input">
                    <option>Campaña Principal Cared Joyería</option>
                    <option>Colección Oro 14K y 18K</option>
                    <option>40 Aniversario Cared</option>
                    <option>Oferta Flash de Temporada</option>
                  </select>
                </label>
                <button type="submit" className="cared-btn-dark">+ Publicar banner</button>
              </form>
            </div>

            <div className="cared-card">
              <div className="cared-row-between">
                <div>
                  <h3>Códigos promocionales registrados ({promos.length})</h3>
                  <small className="cared-muted">Crea códigos con filtros por categoría, piezas específicas, días en inventario, vigencia y comisiones.</small>
                </div>
                <button type="button" className="cared-btn-dark" onClick={() => setTab('promos')}>
                  Abrir Creador de Códigos Promo
                </button>
              </div>
              {promos.length > 0 && (
                <div className="cared-two-col">
                  {promos.map((p) => (
                    <div key={p.id} className="cared-cut-pill">
                      <div><strong>{p.code}</strong><br /><small className="cared-muted">{p.description}</small></div>
                      <strong>{(p.discountType ?? p.type) === 'FIXED' ? formatMxn(p.discountValue ?? p.value ?? 0) : `${p.discountValue ?? p.value ?? 0}%`}</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
