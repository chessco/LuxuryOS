import { Component, FormEvent, ReactNode, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  api,
  cancelResellerSale,
  calculateResellerQuote,
  createResellerClient,
  createResellerSale,
  errorMessage,
  getResellerCatalog,
  getResellerClients,
  getResellerCredit,
  getResellerCommissions,
  getResellerInventory,
  getResellerLoyalty,
  getResellerProductKardex,
  getResellerProfile,
  getResellerRbac,
  getResellerSales,
  login,
  readQuoteConflict,
  resellerSession,
  resolveMediaUrl,
} from './services/api';
import { useTheme } from './context/ThemeContext';
import { ResellerMostradorView } from './components/ResellerMostradorView';
import { ResellerAdminView } from './components/ResellerAdminView';
import { ResellerQRScannerModal } from './components/ResellerQRScannerModal';
import type {
  ResellerCatalogItem,
  ResellerClient,
  ResellerCreditObligationStatus,
  ResellerCreditResponse,
  ResellerCommissions,
  ResellerCommissionStatus,
  ResellerInventoryAvailabilityStatus,
  ResellerInventoryItem,
  ResellerInventoryResponse,
  ResellerProductKardexResponse,
  ResellerLoyaltyResponse,
  ResellerProfile,
  ResellerSale,
  ResellerSaleStatus,
  ResellerQuote,
} from './types';

function normalizeSearchText(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const currency = (amount: number, code: string) => {
  const numericAmount = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  try {
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: code || 'MXN',
      maximumFractionDigits: 2,
    }).format(numericAmount);
  } catch {
    return `$${numericAmount.toFixed(2)} ${code || 'MXN'}`;
  }
};

const inventoryStatusLabel: Record<ResellerInventoryAvailabilityStatus, string> = {
  AVAILABLE: 'Disponible',
  LOW_STOCK: 'Stock bajo',
  RESERVED: 'Reservado',
  OUT_OF_STOCK: 'Agotado',
};

const saleStatusMeta: Record<ResellerSaleStatus, { label: string; tone: string }> = {
  DRAFT: { label: 'Borrador', tone: 'neutral' },
  PENDING_PAYMENT: { label: 'Pendiente de cobro', tone: 'pending' },
  PAID: { label: 'Pagada', tone: 'paid' },
  CANCELLED: { label: 'Cancelada', tone: 'cancelled' },
  EXPIRED: { label: 'Expirada', tone: 'expired' },
};

const obligationStatusMeta: Record<ResellerCreditObligationStatus, { label: string; tone: string }> = {
  OPEN: { label: 'Vigente', tone: 'pending' },
  PARTIAL: { label: 'Con abonos', tone: 'pending' },
  PAID: { label: 'Liquidada', tone: 'paid' },
  OVERDUE: { label: 'Vencida (>30d)', tone: 'attention' },
  CANCELLED: { label: 'Cancelada', tone: 'cancelled' },
};

const createIdempotencyKey = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `rs-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const formatDateTime = (value?: string | null) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('es-MX', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const themeOptions = [
  { id: 'cared', name: 'Cared', description: 'Corporativo oscuro' },
  { id: 'pitaya', name: 'Pitaya', description: 'Premium' },
  { id: 'notion', name: 'Notion', description: 'Minimalista' },
  { id: 'fabiola', name: 'Fabiola', description: 'Estilo Fabiola' },
] as const;

function ThemeSelector({ compact = false }: { compact?: boolean }) {
  const { variant, mode, setVariant, toggleMode } = useTheme();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className={compact ? 'theme-selector compact-theme-selector' : 'theme-selector'}>
      <button
        type="button"
        className="theme-trigger"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
      >
        <span className="material-symbols-outlined" aria-hidden="true">palette</span>
        <span className="theme-trigger-label">Apariencia</span>
        <span className="material-symbols-outlined theme-trigger-chevron" aria-hidden="true">expand_more</span>
      </button>
      {isOpen && (
        <div className="theme-menu" role="menu" aria-label="Seleccionar apariencia">
          <p>Personalización visual</p>
          {themeOptions.map((option) => (
            <button
              type="button"
              role="menuitemradio"
              aria-checked={variant === option.id}
              className={variant === option.id ? 'theme-option selected' : 'theme-option'}
              key={option.id}
              onClick={() => {
                setVariant(option.id);
                setIsOpen(false);
              }}
            >
              <span className={`theme-preview ${option.id}`} aria-hidden="true" />
              <span>
                <strong>{option.name}</strong>
                <small>{option.description}</small>
              </span>
              {variant === option.id && <span className="material-symbols-outlined theme-check" aria-hidden="true">check_circle</span>}
            </button>
          ))}
          {variant !== 'cared' && (
            <button type="button" className="theme-mode-toggle" onClick={toggleMode}>
              <span className="material-symbols-outlined" aria-hidden="true">{mode === 'light' ? 'dark_mode' : 'light_mode'}</span>
              {mode === 'light' ? 'Modo oscuro' : 'Modo claro'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

type ResellerSection = 'home' | 'dashboard' | 'inventory' | 'catalog' | 'cart' | 'sales' | 'credit' | 'commissions' | 'loyalty' | 'mostrador' | 'admin';

const NAV_SECTIONS: ReadonlyArray<{
  id: ResellerSection;
  label: string;
  icon: string;
  hash: string;
  adminOnly?: boolean;
}> = [
  { id: 'home', label: 'Inicio', icon: 'home', hash: '#home' },
  { id: 'dashboard', label: 'Panel', icon: 'dashboard', hash: '#panel' },
  { id: 'inventory', label: 'Inventario', icon: 'inventory_2', hash: '#inventario' },
  { id: 'catalog', label: 'Catálogo', icon: 'menu_book', hash: '#catalogo' },
  { id: 'sales', label: 'Mis ventas', icon: 'receipt_long', hash: '#mis-ventas' },
  { id: 'credit', label: 'Mi crédito', icon: 'credit_score', hash: '#credito' },
  { id: 'commissions', label: 'Mis ganancias', icon: 'payments', hash: '#comisiones' },
  { id: 'loyalty', label: '40 Aniversario', icon: 'workspace_premium', hash: '#40-aniversario' },
  { id: 'mostrador', label: 'Mostrador', icon: 'storefront', hash: '#mostrador', adminOnly: true },
  { id: 'cart', label: 'Orden de venta', icon: 'shopping_bag', hash: '#venta' },
  { id: 'admin', label: 'Admin', icon: 'admin_panel_settings', hash: '#admin', adminOnly: true },
];

function sectionFromHash(hash: string): ResellerSection {
  const match = NAV_SECTIONS.find((section) => section.hash === hash.toLowerCase());
  return match ? match.id : 'home';
}

function ResellerNavigation({
  profile,
  activeSection,
  itemCount,
  onSelectSection,
  onSignOut,
}: {
  profile: ResellerProfile;
  activeSection: ResellerSection;
  itemCount: number;
  onSelectSection: (section: ResellerSection) => void;
  onSignOut: () => void;
}) {
  const isAdminOperator = profile.role === 'TENANT_ADMIN' || profile.role === 'SYSTEM_ADMIN';
  const isMostradorOperator = profile.role === 'VENDEDOR' || isAdminOperator;
  const visibleSections = NAV_SECTIONS.filter((section) => {
    if (section.id === 'mostrador') return isMostradorOperator;
    return !section.adminOnly || isAdminOperator;
  });
  const [isOpen, setIsOpen] = useState(false);
  const [isOperationsOpen, setIsOperationsOpen] = useState(false);
  const operationIds = new Set<ResellerSection>(['inventory', 'sales', 'credit']);
  const primaryBeforeSubmenu = visibleSections.filter((s) => s.id === 'dashboard' || s.id === 'catalog');
  const operationSubmenu = visibleSections.filter((s) => operationIds.has(s.id));
  const remainingSections = visibleSections.filter((s) => s.id !== 'dashboard' && s.id !== 'catalog' && !operationIds.has(s.id));
  const initials = (profile.name || profile.role || 'R')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  const navigateTo = (section: ResellerSection) => {
    onSelectSection(section);
    setIsOpen(false);
  };

  return (
    <aside className="reseller-navigation" aria-label="Navegación de Revendedores">
      <div className="nav-rail">
        <button
          type="button"
          className="nav-rail-button menu-toggle"
          aria-label="Abrir menú"
          aria-expanded={isOpen}
          aria-controls="reseller-menu"
          onClick={() => setIsOpen((open) => !open)}
        >
          <span className="material-symbols-outlined" aria-hidden="true">menu</span>
        </button>
        <button type="button" className="nav-rail-brand" onClick={() => navigateTo('catalog')} aria-label="Ir a Catálogo">
          C
        </button>
        <nav className="nav-rail-links" aria-label="Accesos rápidos">
          {visibleSections.map((section) => (
            <button
              key={section.id}
              type="button"
              className={activeSection === section.id ? 'nav-rail-button active' : 'nav-rail-button'}
              onClick={() => navigateTo(section.id)}
              aria-label={section.label}
              aria-current={activeSection === section.id ? 'page' : undefined}
              title={section.label}
            >
              <span className="material-symbols-outlined" aria-hidden="true">{section.icon}</span>
              {section.id === 'cart' && itemCount > 0 && <span className="nav-count">{itemCount}</span>}
            </button>
          ))}
        </nav>
        <div className="nav-rail-bottom">
          <ThemeSelector compact />
          <button type="button" className="nav-rail-button" onClick={onSignOut} aria-label="Cerrar sesión" title="Salir">
            <span className="material-symbols-outlined" aria-hidden="true">logout</span>
          </button>
        </div>
      </div>

      {isOpen && (
        <>
          <button type="button" className="nav-backdrop" aria-label="Cerrar menú" onClick={() => setIsOpen(false)} />
          <section id="reseller-menu" className="nav-drawer" aria-label="Menú de Revendedores">
            <header className="nav-drawer-header">
              <div>
                <p className="nav-logo">CARED</p>
                <p className="nav-drawer-subtitle">REVENDEDORES</p>
              </div>
              <button type="button" className="drawer-close" onClick={() => setIsOpen(false)} aria-label="Cerrar menú">
                <span className="material-symbols-outlined" aria-hidden="true">close</span>
              </button>
            </header>
            <nav className="nav-drawer-content">
              <p className="nav-section-label">Principal</p>
              {primaryBeforeSubmenu.map((section) => (
                <button
                  key={section.id}
                  type="button"
                  className={activeSection === section.id ? 'nav-menu-item active' : 'nav-menu-item'}
                  onClick={() => navigateTo(section.id)}
                  aria-current={activeSection === section.id ? 'page' : undefined}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">{section.icon}</span>
                  {section.label}
                </button>
              ))}

              <button
                type="button"
                className="nav-submenu-toggle"
                aria-expanded={isOperationsOpen}
                onClick={() => setIsOperationsOpen((open) => !open)}
              >
                <span className="nav-section-label" style={{ margin: 0 }}>Operación y Crédito</span>
                <span className="material-symbols-outlined" aria-hidden="true">
                  {isOperationsOpen ? 'expand_less' : 'expand_more'}
                </span>
              </button>
              {isOperationsOpen && (
                <div className="nav-submenu-group">
                  {operationSubmenu.map((section) => (
                    <button
                      key={section.id}
                      type="button"
                      className={activeSection === section.id ? 'nav-menu-item active' : 'nav-menu-item'}
                      onClick={() => navigateTo(section.id)}
                      aria-current={activeSection === section.id ? 'page' : undefined}
                    >
                      <span className="material-symbols-outlined" aria-hidden="true">{section.icon}</span>
                      {section.label}
                    </button>
                  ))}
                </div>
              )}

              {remainingSections.map((section) => (
                <button
                  key={section.id}
                  type="button"
                  className={activeSection === section.id ? 'nav-menu-item active' : 'nav-menu-item'}
                  onClick={() => navigateTo(section.id)}
                  aria-current={activeSection === section.id ? 'page' : undefined}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">{section.icon}</span>
                  {section.label}
                  {section.id === 'cart' && itemCount > 0 && <span className="drawer-count">{itemCount}</span>}
                </button>
              ))}
            </nav>
            <footer className="nav-drawer-footer">
              <ThemeSelector />
              <button type="button" className="reseller-profile" onClick={onSignOut}>
                <span className="profile-initials">{initials}</span>
                <span>
                  <strong>{profile.name || 'Revendedor'}</strong>
                  <small>Salir de la sesión</small>
                </span>
                <span className="material-symbols-outlined" aria-hidden="true">logout</span>
              </button>
            </footer>
          </section>
        </>
      )}
    </aside>
  );
}

function LoginForm({ onAuthenticated }: { onAuthenticated: (profile: ResellerProfile) => void }) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const response = await login(identifier, password);
      resellerSession.saveToken(response.access_token);
      const profile = await getResellerProfile();
      onAuthenticated(profile);
    } catch (requestError) {
      resellerSession.clear();
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="login-shell">
      <div className="login-theme-control"><ThemeSelector /></div>
      <section className="login-card" aria-labelledby="login-title">
        <div className="brand-lockup">
          <p className="eyebrow">FABIOLA</p>
          <span aria-hidden="true" />
          <p className="brand-subtitle">ACCESO PROFESIONAL</p>
        </div>
        <h1 id="login-title">Revendedores</h1>
        <p className="login-copy">Accede al catálogo y a las operaciones autorizadas para tu cuenta.</p>
        <form onSubmit={submit} className="login-form">
          <label>
            Correo o usuario
            <input
              autoComplete="username"
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
              required
            />
          </label>
          <label>
            Contraseña
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" disabled={loading}>
            {loading ? 'Validando…' : 'Ingresar'}
          </button>
        </form>
      </section>
    </main>
  );
}

type CartLine = {
  item: ResellerCatalogItem;
  quantity: number;
};

function CatalogCard({
  item,
  quantityInCart,
  clientView,
  onAdd,
}: {
  item: ResellerCatalogItem;
  quantityInCart: number;
  clientView: boolean;
  onAdd: (item: ResellerCatalogItem) => void;
}) {
  const availableForCart = Math.max(0, item.availableQuantity - quantityInCart);
  const isAvailable = availableForCart > 0;
  return (
    <article className="catalog-card">
      <div className="product-art" aria-hidden="true">
        {item.imageUrl ? <img src={resolveMediaUrl(item.imageUrl)} alt="" /> : <span className="material-symbols-outlined">diamond</span>}
      </div>
      <div className="catalog-card-content">
        <p className="sku">{item.sku}</p>
        <h2>{item.name}</h2>
        <p className="description">{item.description || item.category || 'Pieza disponible por catálogo.'}</p>
        <div className="catalog-pricing">
          <span>Precio público (P1)</span>
          <strong>{currency(item.publicUnitPrice, item.currency)}</strong>
          {!clientView && <>
            <span>Tu precio (P2)</span>
            <strong>{currency(item.unitPrice, item.currency)}</strong>
            <span>Margen sugerido</span>
            <strong>{currency(item.estimatedMargin, item.currency)}</strong>
          </>}
        </div>
        <div className="catalog-meta">
          <span className={isAvailable ? 'stock available' : 'stock'}>
            {isAvailable ? `${availableForCart} disponible${availableForCart === 1 ? '' : 's'}` : 'Sin disponibilidad'}
          </span>
        </div>
        <button
          type="button"
          className="add-to-cart"
          onClick={() => onAdd(item)}
          disabled={!isAvailable}
        >
          {isAvailable ? 'Agregar a la venta' : 'No disponible'}
        </button>
      </div>
    </article>
  );
}

function draftStorageKey(resellerId: string) {
  return `cared_reseller_order_draft_${resellerId}`;
}

function readSavedDraft(resellerId: string): {
  cart: CartLine[];
  customerName: string;
  customerPhone: string;
  orderNotes: string;
} {
  try {
    const raw = window.sessionStorage.getItem(draftStorageKey(resellerId));
    if (!raw) return { cart: [], customerName: '', customerPhone: '', orderNotes: '' };
    const parsed = JSON.parse(raw);
    return {
      cart: Array.isArray(parsed?.cart) ? parsed.cart : [],
      customerName: typeof parsed?.customerName === 'string' ? parsed.customerName : '',
      customerPhone: typeof parsed?.customerPhone === 'string' ? parsed.customerPhone : '',
      orderNotes: typeof parsed?.orderNotes === 'string' ? parsed.orderNotes : '',
    };
  } catch {
    return { cart: [], customerName: '', customerPhone: '', orderNotes: '' };
  }
}

function ResellerHome({ profile, onSignOut }: { profile: ResellerProfile; onSignOut: () => void }) {
  const initialDraft = useMemo(() => readSavedDraft(profile.id), [profile.id]);
  const [activeSection, setActiveSection] = useState<ResellerSection>(() =>
    sectionFromHash(window.location.hash),
  );
  const [items, setItems] = useState<ResellerCatalogItem[]>([]);
  const [inventory, setInventory] = useState<ResellerInventoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [cartPickerQuery, setCartPickerQuery] = useState('');
  const [inventoryQuery, setInventoryQuery] = useState('');
  const [inventoryStatus, setInventoryStatus] = useState<'ALL' | ResellerInventoryAvailabilityStatus>('ALL');
  const [inventoryCategory, setInventoryCategory] = useState('ALL');
  const [cart, setCart] = useState<CartLine[]>(initialDraft.cart);
  const [clients, setClients] = useState<ResellerClient[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);
  const [clientSearchMode, setClientSearchMode] = useState<'name' | 'phone'>('name');
  const [clientSearchQuery, setClientSearchQuery] = useState('');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [showNewClientBox, setShowNewClientBox] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [newClientPhone, setNewClientPhone] = useState('');
  const [savingClient, setSavingClient] = useState(false);
  const [clientCreateError, setClientCreateError] = useState<string | null>(null);
  const [isOrderDrawerOpen, setIsOrderDrawerOpen] = useState(false);
  const [isMostradorDrawerOpen, setIsMostradorDrawerOpen] = useState(false);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);
  const [mostradorQrCode, setMostradorQrCode] = useState<string | null>(null);
  const [qrOrderToShow, setQrOrderToShow] = useState<ResellerSale | null>(null);
  const [kardexProduct, setKardexProduct] = useState<ResellerInventoryItem | null>(null);
  const [kardexData, setKardexData] = useState<ResellerProductKardexResponse | null>(null);
  const [kardexLoading, setKardexLoading] = useState(false);
  const [kardexError, setKardexError] = useState<string | null>(null);
  const [kardexFilter, setKardexFilter] = useState<'ALL' | 'ENTRIES' | 'EXIT' | 'ADJUSTMENT'>('ALL');
  const [kardexSelectedSale, setKardexSelectedSale] = useState<ResellerSale | null>(null);
  const [kardexSaleLoading, setKardexSaleLoading] = useState(false);
  const [kardexSaleError, setKardexSaleError] = useState<string | null>(null);
  const [rbacPermissions, setRbacPermissions] = useState<{
    view_inventory_kardex: boolean;
    view_client_kardex: boolean;
  }>({
    view_inventory_kardex: false,
    view_client_kardex: false,
  });
  const [revendedorMenuOpen, setRevendedorMenuOpen] = useState(false);
  const [drawerStep, setDrawerStep] = useState<'bag' | 'confirmed'>('bag');
  const [drawerProductQuery, setDrawerProductQuery] = useState('');
  const [drawerProductCategory, setDrawerProductCategory] = useState<string>('ALL');
  const deferredDrawerProductQuery = useDeferredValue(drawerProductQuery);
  const [customerName, setCustomerName] = useState(initialDraft.customerName);
  const [customerPhone, setCustomerPhone] = useState(initialDraft.customerPhone);
  const [orderNotes, setOrderNotes] = useState(initialDraft.orderNotes);
  const [idempotencyKey, setIdempotencyKey] = useState(createIdempotencyKey);
  const [submittingSale, setSubmittingSale] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [lastCreatedSale, setLastCreatedSale] = useState<ResellerSale | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [sales, setSales] = useState<ResellerSale[]>([]);
  const [salesLoading, setSalesLoading] = useState(false);
  const [salesFilter, setSalesFilter] = useState<'ALL' | ResellerSaleStatus>('ALL');
  const [promoSlideIndex, setPromoSlideIndex] = useState(0);
  const [notionOrdersQuery, setNotionOrdersQuery] = useState('');
  const [notionOrdersStatus, setNotionOrdersStatus] = useState<'ALL' | ResellerSaleStatus>('ALL');
  const deferredNotionOrdersQuery = useDeferredValue(notionOrdersQuery);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [creditData, setCreditData] = useState<ResellerCreditResponse | null>(null);
  const [creditLoading, setCreditLoading] = useState(false);
  const [clientView, setClientView] = useState(false);
  const [liveQuote, setLiveQuote] = useState<ResellerQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteConflict, setQuoteConflict] = useState<string | null>(null);
  const [commissions, setCommissions] = useState<ResellerCommissions | null>(null);
  const [commissionsPage, setCommissionsPage] = useState(1);
  const [commissionsStatus, setCommissionsStatus] = useState<'' | ResellerCommissionStatus>('');
  const [commissionsCurrency, setCommissionsCurrency] = useState('');
  const [commissionsFrom, setCommissionsFrom] = useState('');
  const [commissionsTo, setCommissionsTo] = useState('');
  const [loyalty, setLoyalty] = useState<ResellerLoyaltyResponse | null>(null);
  const [loyaltyLoading, setLoyaltyLoading] = useState(false);
  const [loyaltyError, setLoyaltyError] = useState<string | null>(null);
  const [drawerLoyaltyEstimate, setDrawerLoyaltyEstimate] = useState<ResellerLoyaltyResponse | null>(null);
  const [tenants, setTenants] = useState<Array<{ id: string; name: string }>>([]);
  const [switchingTenant, setSwitchingTenant] = useState(false);

  useEffect(() => {
    if (profile.role !== 'SYSTEM_ADMIN') return;
    let active = true;
    api
      .get('/auth/tenants')
      .then((res) => {
        if (!active || !Array.isArray(res.data)) return;
        setTenants(res.data);
        const alreadyInitialized = window.sessionStorage.getItem('cared_revendedores_default_applied');
        if (!alreadyInitialized) {
          window.sessionStorage.setItem('cared_revendedores_default_applied', '1');
          const fabiolaTenant = res.data.find((t: { id: string; name: string }) =>
            t.name.trim().toUpperCase().includes('FABIOLA'),
          );
          if (fabiolaTenant && fabiolaTenant.id !== profile.tenantId) {
            void handleSwitchTenant(fabiolaTenant.id);
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [profile.role, profile.tenantId]);

  const activeTenantName = useMemo(
    () => tenants.find((t) => t.id === profile.tenantId)?.name || 'FABIOLA',
    [tenants, profile.tenantId]
  );
  const brandName = useMemo(
    () => (activeTenantName.trim().toUpperCase().includes('FABIOLA') ? 'Fabiola' : activeTenantName),
    [activeTenantName]
  );

  const handleSwitchTenant = async (targetTenantId: string) => {
    if (!targetTenantId || targetTenantId === profile.tenantId || switchingTenant) return;
    setSwitchingTenant(true);
    try {
      const res = await api.post('/auth/switch-tenant', { tenantId: targetTenantId });
      if (res.data?.access_token) {
        window.localStorage.setItem('cared_revendedores_token', res.data.access_token);
      }
      window.location.reload();
    } catch {
      setSwitchingTenant(false);
    }
  };

  const selectSection = useCallback((section: ResellerSection) => {
    if (section === 'mostrador') {
      setRevendedorMenuOpen(false);
      setIsMostradorDrawerOpen(true);
      return;
    }
    setActiveSection(section);
    setRevendedorMenuOpen(false);
    const targetHash = NAV_SECTIONS.find((item) => item.id === section)?.hash || '#panel';
    if (window.location.hash !== targetHash) {
      window.history.replaceState(null, '', targetHash);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    if (!NAV_SECTIONS.some((section) => section.hash === window.location.hash.toLowerCase())) {
      window.history.replaceState(null, '', '#home');
    }
    const onHashChange = () => setActiveSection(sectionFromHash(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (activeSection !== 'catalog' || loading) return;
    const timer = window.setTimeout(() => {
      document.getElementById('catalog-products')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [activeSection, loading]);

  const isMostradorOperator = ['VENDEDOR', 'TENANT_ADMIN', 'SYSTEM_ADMIN', 'SUPER_ADMIN'].includes(
    String(profile.role || '').toUpperCase().trim(),
  );

  const loadSales = useCallback(async () => {
    setSalesLoading(true);
    try {
      if (isMostradorOperator) {
        const res = await api.get<ResellerSale[]>('/commerce/sales', {
          params: { channel: 'RESELLER_POS' },
        });
        setSales(Array.isArray(res.data) ? res.data : []);
      } else {
        const list = await getResellerSales();
        setSales(Array.isArray(list) ? list : []);
      }
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSalesLoading(false);
    }
  }, [isMostradorOperator]);

  const loadCredit = useCallback(async () => {
    setCreditLoading(true);
    try {
      const data = await getResellerCredit();
      setCreditData(data);
    } catch {
      // Keep non-blocking on dashboard startup if credit endpoint is unreachable
    } finally {
      setCreditLoading(false);
    }
  }, []);

  const openProductKardex = useCallback(async (item: {
    id: string;
    sku: string;
    name: string;
    category?: string | null;
    imageUrl?: string | null;
    stockOnHand: number;
    reservedQuantity?: number;
    availableQuantity?: number;
  }) => {
    const isAdmin =
      profile.role === 'TENANT_ADMIN' ||
      profile.role === 'SYSTEM_ADMIN';
    if (!isAdmin && !rbacPermissions.view_inventory_kardex) return;
    const normalizedItem: ResellerInventoryItem = {
      id: item.id,
      sku: item.sku,
      name: item.name,
      category: item.category ?? null,
      imageUrl: item.imageUrl ?? null,
      unitPrice: 0,
      publicUnitPrice: 0,
      estimatedMargin: 0,
      currency: 'MXN',
      stockOnHand: Number(item.stockOnHand ?? 0),
      reservedQuantity: Number(item.reservedQuantity ?? 0),
      availableQuantity: Number(item.availableQuantity ?? Math.max(0, Number(item.stockOnHand ?? 0) - Number(item.reservedQuantity ?? 0))),
      availabilityStatus: 'AVAILABLE',
    };
    setKardexProduct(normalizedItem);
    setKardexData(null);
    setKardexError(null);
    setKardexSelectedSale(null);
    setKardexSaleError(null);
    setKardexFilter('ALL');
    setKardexLoading(true);
    try {
      const data = isAdmin
        ? (await api.get<ResellerProductKardexResponse>(`/commerce/products/${item.id}/kardex`)).data
        : await getResellerProductKardex(item.id);
      setKardexData(data);
    } catch (err) {
      setKardexError(errorMessage(err));
    } finally {
      setKardexLoading(false);
    }
  }, [profile.role, rbacPermissions.view_inventory_kardex]);

  const openKardexExitOrder = useCallback(async (saleId?: string | null, handoffCode?: string | null) => {
    if (!saleId && !handoffCode) return;
    setKardexSaleError(null);
    const localMatch = sales.find(
      (s) => (saleId && s.id === saleId) || (handoffCode && s.handoffCode === handoffCode),
    );
    if (localMatch) {
      setKardexSelectedSale(localMatch);
      return;
    }
    if (!saleId) return;
    setKardexSaleLoading(true);
    try {
      const res = await api.get<ResellerSale>(`/commerce/sales/${saleId}`);
      setKardexSelectedSale(res.data);
    } catch (err) {
      setKardexSaleError(errorMessage(err));
    } finally {
      setKardexSaleLoading(false);
    }
  }, [sales]);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [catalog, inventoryResponse] = await Promise.all([
        getResellerCatalog(),
        getResellerInventory(),
      ]);
      if (!Array.isArray(catalog?.items) || !inventoryResponse || !Array.isArray(inventoryResponse.items)) {
        throw new Error('Respuesta inesperada del servidor de revendedores.');
      }
      setItems(catalog.items);
      setCart(current => current.flatMap(line => {
        const fresh = catalog.items.find(item => item.id === line.item.id);
        return fresh ? [{ item: fresh, quantity: line.quantity }] : [];
      }));
      setInventory(inventoryResponse);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    try {
      if (cart.length === 0 && !customerName && !customerPhone && !orderNotes) {
        window.sessionStorage.removeItem(draftStorageKey(profile.id));
        return;
      }
      window.sessionStorage.setItem(
        draftStorageKey(profile.id),
        JSON.stringify({ cart, customerName, customerPhone, orderNotes }),
      );
    } catch {
      // ignore storage quota failures
    }
  }, [profile.id, cart, customerName, customerPhone, orderNotes]);

  const loadClients = useCallback(async () => {
    setClientsLoading(true);
    try {
      const list = await getResellerClients();
      setClients(list);
    } catch {
      setClients([]);
    } finally {
      setClientsLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.all([
      loadCatalog(),
      loadSales(),
      loadCredit(),
      loadClients(),
      getResellerRbac()
        .then((res) => {
          if (res?.permissions) setRbacPermissions(res.permissions);
        })
        .catch(() => {
          const isAdminOrSeller =
            profile.role === 'TENANT_ADMIN' ||
            profile.role === 'SYSTEM_ADMIN' ||
            profile.role === 'VENDEDOR';
          setRbacPermissions({
            view_inventory_kardex: isAdminOrSeller,
            view_client_kardex: isAdminOrSeller,
          });
        }),
    ]);
  }, [profile.role, loadCatalog, loadSales, loadCredit, loadClients]);

  useEffect(() => {
    if ((activeSection !== 'cart' && !isOrderDrawerOpen) || cart.length === 0) {
      setLiveQuote(null);
      return;
    }
    let cancelled = false;
    setLiveQuote(null);
    setQuoteLoading(true);
    setQuoteError(null);
    const timer = window.setTimeout(() => {
      void calculateResellerQuote(cart.map(line => ({ productId: line.item.id, quantity: line.quantity })))
        .then(quote => { if (!cancelled) setLiveQuote(quote); })
        .catch(requestError => { if (!cancelled) setQuoteError(errorMessage(requestError)); })
        .finally(() => { if (!cancelled) setQuoteLoading(false); });
    }, 150);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [activeSection, isOrderDrawerOpen, cart]);

  useEffect(() => {
    if (activeSection !== 'commissions') return;
    let cancelled = false;
    void getResellerCommissions({ page: commissionsPage, status: commissionsStatus || undefined, currency: commissionsCurrency || undefined, from: commissionsFrom || undefined, to: commissionsTo || undefined })
      .then(data => { if (!cancelled) setCommissions(data); })
      .catch(requestError => { if (!cancelled) setError(errorMessage(requestError)); });
    return () => { cancelled = true; };
  }, [activeSection, commissionsPage, commissionsStatus, commissionsCurrency, commissionsFrom, commissionsTo]);

  const loadLoyalty = useCallback(async () => {
    setLoyaltyLoading(true);
    setLoyaltyError(null);
    try {
      setLoyalty(await getResellerLoyalty());
    } catch (requestError) {
      setLoyaltyError(errorMessage(requestError));
    } finally {
      setLoyaltyLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeSection === 'loyalty') void loadLoyalty();
  }, [activeSection, loadLoyalty]);

  const cartQuantity = useCallback(
    (productId: string) => cart.find((line) => line.item.id === productId)?.quantity || 0,
    [cart],
  );

  const handleSelectOrderClient = useCallback((client: ResellerClient) => {
    setSelectedClientId(client.id);
    setCustomerName(client.name);
    setCustomerPhone(client.phone || '');
    setClientSearchQuery('');
    setShowNewClientBox(false);
    setClientCreateError(null);
    setCheckoutError(null);
  }, []);

  const handleQuickCreateOrderClient = async (e: FormEvent) => {
    e.preventDefault();
    setClientCreateError(null);
    setSavingClient(true);
    try {
      const created = await createResellerClient({
        name: newClientName.trim(),
        phone: newClientPhone.trim(),
      });
      setClients((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
      handleSelectOrderClient(created);
      setNewClientName('');
      setNewClientPhone('');
    } catch (err) {
      setClientCreateError(errorMessage(err));
    } finally {
      setSavingClient(false);
    }
  };

  const promoSlides = useMemo(
    () => [
      {
        id: 'season-gold',
        badge: 'PROMOCIÓN ACTIVA',
        title: `Colección Oro 14k · ${brandName}`,
        subtitle: 'Márgenes preferenciales para revendedores y disponibilidad inmediata en tienda.',
        imageUrl: '/images/cared-jewelry-catalog-hero.png',
        cta: '+ Nueva Venta',
      },
      {
        id: 'anniversary-points',
        badge: '40 ANIVERSARIO',
        title: 'Acumula puntos en cada pedido liquidado',
        subtitle: `Presenta tu folio en Caja ${brandName} y suma recompensas automáticas en tu cuenta.`,
        imageUrl: '/images/cared-jewelry-catalog-hero.png',
        cta: 'Crear pedido',
      },
      {
        id: 'local-reserve',
        badge: 'RESERVA INMEDIATA',
        title: 'Aparta tus piezas por 30 minutos sin costo',
        subtitle: 'Captura el cliente, agrega sus piezas y confirma al instante desde tu celular o iPad.',
        imageUrl: '/images/cared-jewelry-catalog-hero.png',
        cta: 'Comenzar venta',
      },
    ],
    [brandName],
  );

  useEffect(() => {
    if (promoSlides.length <= 1) return;
    const timer = window.setInterval(() => {
      setPromoSlideIndex((current) => (current + 1) % promoSlides.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [promoSlides.length]);

  const filteredNotionSales = useMemo(() => {
    const q = normalizeSearchText(deferredNotionOrdersQuery);
    return sales.filter((sale) => {
      if (notionOrdersStatus !== 'ALL' && sale.status !== notionOrdersStatus) return false;
      if (!q) return true;
      const itemsText = sale.items.map((item) => `${item.skuSnapshot} ${item.nameSnapshot}`).join(' ');
      const blob = normalizeSearchText(
        `${sale.handoffCode} ${sale.customerName ?? ''} ${sale.customerPhone ?? ''} ${itemsText}`,
      );
      return blob.includes(q);
    });
  }, [sales, notionOrdersStatus, deferredNotionOrdersQuery]);

  const availableProducts = useMemo(
    () => items.filter((candidate) => candidate.availableQuantity > 0),
    [items],
  );

  const drawerProductCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const product of availableProducts) {
      const cat = (product.category ?? '').trim();
      if (!cat) continue;
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [availableProducts]);

  const searchableAvailableProducts = useMemo(
    () =>
      availableProducts.map((product) => ({
        item: product,
        category: (product.category ?? '').trim(),
        searchBlob: normalizeSearchText(
          `${product.sku} ${product.name} ${product.description ?? ''} ${product.category ?? ''}`,
        ),
      })),
    [availableProducts],
  );

  const filteredDrawerProducts = useMemo(() => {
    const normalizedQuery = normalizeSearchText(deferredDrawerProductQuery);
    const tokens = normalizedQuery ? normalizedQuery.split(/\s+/).filter(Boolean) : [];
    const matches = searchableAvailableProducts.filter((entry) => {
      if (drawerProductCategory !== 'ALL' && entry.category !== drawerProductCategory) {
        return false;
      }
      if (tokens.length === 0) return true;
      return tokens.every((token) => entry.searchBlob.includes(token));
    });
    return {
      total: matches.length,
      visible: matches.slice(0, 40).map((entry) => entry.item),
    };
  }, [searchableAvailableProducts, drawerProductCategory, deferredDrawerProductQuery]);

  const cartQtyByProductId = useMemo(() => {
    const map = new Map<string, number>();
    for (const line of cart) {
      map.set(line.item.id, line.quantity);
    }
    return map;
  }, [cart]);

  const addToCart = useCallback((item: ResellerCatalogItem) => {
    if (cart.length > 0 && cart[0].item.currency !== item.currency) {
      setCheckoutError('Las piezas de una venta deben usar la misma moneda.');
      selectSection('cart');
      return;
    }
    setCheckoutError(null);
    setQuoteConflict(null);
    setLastCreatedSale(null);
    setIdempotencyKey(createIdempotencyKey());
    setCart((current) => {
      const existing = current.find((line) => line.item.id === item.id);
      if (!existing) return [...current, { item, quantity: 1 }];
      if (existing.quantity >= item.availableQuantity) return current;
      return current.map((line) =>
        line.item.id === item.id ? { ...line, quantity: line.quantity + 1 } : line,
      );
    });
    setDrawerStep('bag');
    setIsOrderDrawerOpen(true);
  }, [cart, selectSection]);

  const updateQuantity = useCallback((productId: string, nextQuantity: number) => {
    setCheckoutError(null);
    setIdempotencyKey(createIdempotencyKey());
    setCart((current) =>
      current.flatMap((line) => {
        if (line.item.id !== productId) return [line];
        if (nextQuantity <= 0) return [];
        return [{ ...line, quantity: Math.min(nextQuantity, line.item.availableQuantity) }];
      }),
    );
  }, []);

  const handlePrepareOrder = async () => {
    if (cart.length === 0 || submittingSale) return;
    const trimmedName = customerName.trim();
    const trimmedPhone = customerPhone.trim();
    if (!trimmedName || !trimmedPhone) {
      setCheckoutError(`Selecciona o crea un cliente (nombre y teléfono) para confirmar la orden en ${brandName}.`);
      const clientSection = document.getElementById('order-client-section');
      clientSection?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const clientInput = document.getElementById('order-client-search');
      if (clientInput instanceof HTMLInputElement) {
        clientInput.focus();
      }
      return;
    }
    setCheckoutError(null);
    setSubmittingSale(true);
    let activeQuote = liveQuote;
    if (!activeQuote) {
      try {
        activeQuote = await calculateResellerQuote(
          cart.map((line) => ({ productId: line.item.id, quantity: line.quantity })),
        );
        setLiveQuote(activeQuote);
      } catch (quoteErr) {
        setCheckoutError(errorMessage(quoteErr));
        setSubmittingSale(false);
        return;
      }
    }
    if (!activeQuote || !activeQuote.allItemsAvailable) {
      setCheckoutError('Revisa la cotización y la disponibilidad antes de preparar el cobro.');
      setSubmittingSale(false);
      return;
    }
    try {
      const sale = await createResellerSale(
        {
          items: cart.map((line) => ({ productId: line.item.id, quantity: line.quantity })),
          expectedQuoteFingerprint: activeQuote.quoteFingerprint,
          customerName: trimmedName,
          customerPhone: trimmedPhone,
          ...(orderNotes.trim() ? { notes: orderNotes.trim() } : {}),
        },
        idempotencyKey,
      );
      setLastCreatedSale(sale);
      setCart([]);
      setSelectedClientId(null);
      setCustomerName('');
      setCustomerPhone('');
      setOrderNotes('');
      window.sessionStorage.removeItem(draftStorageKey(profile.id));
      setIdempotencyKey(createIdempotencyKey());
      setDrawerStep('confirmed');
      await Promise.all([loadCatalog(), loadSales()]);
    } catch (requestError) {
      const conflict = readQuoteConflict(requestError);
      setCheckoutError(conflict?.message || errorMessage(requestError));
      setQuoteConflict(conflict ? 'El precio o la disponibilidad cambió. Revisa los importes actuales y confirma de nuevo.' : null);
      setLiveQuote(conflict?.currentQuote || null);
      if (!conflict?.currentQuote) void calculateResellerQuote(cart.map(line => ({ productId: line.item.id, quantity: line.quantity })))
        .then(setLiveQuote).catch(() => undefined);
    } finally {
      setSubmittingSale(false);
    }
  };

  const handleCancelSale = async (saleId: string) => {
    setCancellingId(saleId);
    setError(null);
    try {
      await cancelResellerSale(saleId, 'Cancelada por el revendedor');
      await Promise.all([loadCatalog(), loadSales()]);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setCancellingId(null);
    }
  };

  const copyHandoffCode = (code: string) => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(code).then(() => {
        setCopiedCode(code);
        window.setTimeout(() => setCopiedCode((current) => (current === code ? null : current)), 2200);
      });
    }
  };

  const filteredItems = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('es-MX');
    if (!normalized) return items;
    return items.filter((item) =>
      [item.name, item.sku, item.category, item.description]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase('es-MX').includes(normalized)),
    );
  }, [items, query]);

  const quickPickerItems = useMemo(() => {
    const normalized = cartPickerQuery.trim().toLocaleLowerCase('es-MX');
    return items
      .filter((item) => item.availableQuantity > 0)
      .filter((item) => {
        if (!normalized) return true;
        return [item.name, item.sku, item.category, item.description]
          .filter(Boolean)
          .some((value) => value!.toLocaleLowerCase('es-MX').includes(normalized));
      })
      .slice(0, 12);
  }, [items, cartPickerQuery]);

  const inventoryCategories = useMemo(
    () => ['ALL', ...Array.from(new Set((inventory?.items || []).map((item) => item.category).filter(Boolean) as string[])).sort((a, b) => a.localeCompare(b, 'es-MX'))],
    [inventory],
  );

  const filteredInventory = useMemo(() => {
    const normalized = inventoryQuery.trim().toLocaleLowerCase('es-MX');
    return (inventory?.items || []).filter((item) => {
      if (inventoryStatus !== 'ALL' && item.availabilityStatus !== inventoryStatus) return false;
      if (inventoryCategory !== 'ALL' && item.category !== inventoryCategory) return false;
      if (!normalized) return true;
      return [item.sku, item.name, item.category]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase('es-MX').includes(normalized));
    });
  }, [inventory, inventoryCategory, inventoryQuery, inventoryStatus]);

  const cartTotal = useMemo(
    () => liveQuote
      ? (clientView ? liveQuote.publicTotalAmount : liveQuote.totalAmount)
      : cart.reduce((total, line) => total + (clientView ? line.item.publicUnitPrice : line.item.unitPrice) * line.quantity, 0),
    [cart, clientView, liveQuote],
  );

  useEffect(() => {
    if (!isOrderDrawerOpen || drawerStep !== 'bag' || cartTotal <= 0) {
      setDrawerLoyaltyEstimate(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void getResellerLoyalty({
        clientId: selectedClientId || undefined,
        amount: cartTotal,
      })
        .then((res) => {
          if (!cancelled) setDrawerLoyaltyEstimate(res);
        })
        .catch(() => {
          if (!cancelled) setDrawerLoyaltyEstimate(null);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOrderDrawerOpen, drawerStep, cartTotal, selectedClientId]);

  const quoteLinesByProductId = useMemo(
    () => new Map(liveQuote?.lines.map((line) => [line.productId, line]) || []),
    [liveQuote],
  );

  const cartCurrency = cart[0]?.item.currency || 'MXN';
  const cartItemCount = useMemo(
    () => cart.reduce((count, line) => count + line.quantity, 0),
    [cart],
  );

  return (
    <div className="reseller-layout">
      <ResellerNavigation
        profile={profile}
        activeSection={activeSection}
        itemCount={cartItemCount}
        onSelectSection={selectSection}
        onSignOut={onSignOut}
      />
      <main className="app-shell">
        <header className="topbar">
          <div
            className="topbar-brand"
            style={{ cursor: 'pointer' }}
            onClick={() => selectSection('home')}
            title="Ir al inicio"
          >
            <p className="eyebrow">{activeTenantName.toUpperCase()}</p>
            <h1>Revendedores</h1>
          </div>
          <div className="account">
            {(profile.role === 'VENDEDOR' || profile.role === 'TENANT_ADMIN' || profile.role === 'SYSTEM_ADMIN') && (
              <button
                type="button"
                className="topbar-qr-btn"
                onClick={() => setIsQrScannerOpen(true)}
                aria-label="Abrir lector QR"
              >
                <span className="material-symbols-outlined" aria-hidden="true">qr_code_scanner</span>
                <span>LECTOR QR</span>
              </button>
            )}
            {profile.role === 'SYSTEM_ADMIN' && tenants.length > 0 && (
              <select
                aria-label="Cambiar tenant de trabajo"
                value={profile.tenantId}
                disabled={switchingTenant}
                onChange={(e) => void handleSwitchTenant(e.target.value)}
                className="cared-tenant-select"
              >
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              className="account-name cared-account-pill"
              onClick={() => selectSection(profile.role === 'TENANT_ADMIN' || profile.role === 'SYSTEM_ADMIN' ? 'admin' : 'dashboard')}
              title={profile.name || profile.role}
            >
              <span className="material-symbols-outlined" aria-hidden="true">person</span>
              {profile.role === 'TENANT_ADMIN' || profile.role === 'SYSTEM_ADMIN'
                ? (profile.name ? `${profile.name} (Admin)` : 'Cuenta (Admin)')
                : (profile.name || 'Mi cuenta')}
            </button>
          </div>
        </header>

        <div className="top-hero-row">
        <nav className="store-quick-nav left-button-menu" aria-label="Accesos rápidos de Revendedores">
          <button
            type="button"
            className="left-nav-btn primary-action"
            onClick={() => {
              setDrawerStep('bag');
              setIsOrderDrawerOpen(true);
            }}
          >
            + Nueva Venta
          </button>
          <button
            type="button"
            className={`left-nav-btn ${activeSection === 'inventory' ? 'active' : ''}`}
            onClick={() => selectSection('inventory')}
          >
            Stock
          </button>
          <div className="store-nav-dropdown left-nav-dropdown">
            <button
              type="button"
              className={`left-nav-btn ${['dashboard', 'sales', 'credit', 'commissions', 'loyalty'].includes(activeSection) ? 'active' : ''}`}
              aria-haspopup="menu"
              aria-expanded={revendedorMenuOpen}
              onClick={() => setRevendedorMenuOpen((open) => !open)}
            >
              Mi Perfil ▾
            </button>
            {revendedorMenuOpen && (
              <div className="store-nav-dropdown-menu" role="menu" aria-label="Mi Perfil de Revendedor">
                <button type="button" role="menuitem" className={activeSection === 'dashboard' ? 'active' : ''} onClick={() => selectSection('dashboard')}>
                  Panel
                </button>
                <button type="button" role="menuitem" className={activeSection === 'sales' ? 'active' : ''} onClick={() => selectSection('sales')}>
                  Mis ventas
                </button>
                <button type="button" role="menuitem" className={activeSection === 'credit' ? 'active' : ''} onClick={() => selectSection('credit')}>
                  Mi crédito
                </button>
                <button type="button" role="menuitem" className={activeSection === 'commissions' ? 'active' : ''} onClick={() => selectSection('commissions')}>
                  Mis ganancias
                </button>
                <button type="button" role="menuitem" className={activeSection === 'loyalty' ? 'active' : ''} onClick={() => selectSection('loyalty')}>
                  40 Aniversario
                </button>
              </div>
            )}
          </div>
        </nav>

        {(() => {
          const activePromo = promoSlides[promoSlideIndex % promoSlides.length] || promoSlides[0];
          return (
            <div className="promo-carousel" aria-label="Promociones vigentes">
              <div className="promo-slide">
                <img src={activePromo.imageUrl} alt={activePromo.title} className="promo-slide-img" />
                <div className="promo-slide-scrim" aria-hidden="true" />
                <div className="promo-slide-content">
                  <span className="promo-slide-badge">{activePromo.badge}</span>
                  <h2>{activePromo.title}</h2>
                  <p>{activePromo.subtitle}</p>
                  <div className="promo-slide-actions">
                    <button
                      type="button"
                      className="promo-slide-cta"
                      onClick={() => {
                        setDrawerStep('bag');
                        setIsOrderDrawerOpen(true);
                      }}
                    >
                      {activePromo.cta}
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  className="promo-nav-btn prev"
                  aria-label="Promoción anterior"
                  onClick={() => setPromoSlideIndex((current) => (current - 1 + promoSlides.length) % promoSlides.length)}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">chevron_left</span>
                </button>
                <button
                  type="button"
                  className="promo-nav-btn next"
                  aria-label="Siguiente promoción"
                  onClick={() => setPromoSlideIndex((current) => (current + 1) % promoSlides.length)}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">chevron_right</span>
                </button>
              </div>
              <div className="promo-dots" role="tablist" aria-label="Selector de promociones">
                {promoSlides.map((slide, index) => (
                  <button
                    key={slide.id}
                    type="button"
                    role="tab"
                    aria-selected={index === promoSlideIndex}
                    aria-label={`Ver promoción ${index + 1}: ${slide.title}`}
                    className={`promo-dot ${index === promoSlideIndex ? 'active' : ''}`}
                    onClick={() => setPromoSlideIndex(index)}
                  />
                ))}
              </div>
            </div>
          );
        })()}
        </div>

        {error && <p className="form-error catalog-error" role="alert">{error}</p>}

        {activeSection === 'dashboard' && (
          <section id="reseller-dashboard" className="section-view" aria-labelledby="dashboard-title">
            <div className="dashboard-overview">
              <div>
                <p className="eyebrow">PANEL</p>
                <h2 id="dashboard-title">Resumen de hoy</h2>
              </div>
              <div className="dashboard-metrics">
                <article>
                  <span className="material-symbols-outlined" aria-hidden="true">grid_view</span>
                  <div><strong>{inventory?.summary?.productCount ?? items.length}</strong><p>Piezas en catálogo</p></div>
                </article>
                <article>
                  <span className="material-symbols-outlined" aria-hidden="true">inventory_2</span>
                  <div><strong>{inventory?.summary?.availableQuantity ?? 0}</strong><p>Piezas disponibles</p></div>
                </article>
                <article>
                  <span className="material-symbols-outlined" aria-hidden="true">shopping_bag</span>
                  <div><strong>{cartItemCount}</strong><p>Piezas en preparación</p></div>
                </article>
              </div>
            </div>
            <div className="dashboard-shortcuts" aria-label="Accesos por sección">
              <button type="button" className="shortcut-card" onClick={() => selectSection('inventory')}>
                <span className="material-symbols-outlined" aria-hidden="true">inventory_2</span>
                <div>
                  <p className="eyebrow">INVENTARIO</p>
                  <h3>Consultar disponibilidad</h3>
                  <small>{inventory?.summary?.stockOnHandQuantity ?? 0} piezas físicas · {inventory?.summary?.lowStockCount ?? 0} en stock bajo</small>
                </div>
                <span className="material-symbols-outlined shortcut-arrow" aria-hidden="true">arrow_forward</span>
              </button>
              <button type="button" className="shortcut-card" onClick={() => selectSection('catalog')}>
                <span className="material-symbols-outlined" aria-hidden="true">grid_view</span>
                <div>
                  <p className="eyebrow">CATÁLOGO</p>
                  <h3>Explorar piezas para vender</h3>
                  <small>{items.length} piezas habilitadas para revendedor</small>
                </div>
                <span className="material-symbols-outlined shortcut-arrow" aria-hidden="true">arrow_forward</span>
              </button>
              <button type="button" className="shortcut-card" onClick={() => selectSection('cart')}>
                <span className="material-symbols-outlined" aria-hidden="true">shopping_bag</span>
                <div>
                  <p className="eyebrow">VENTA EN PREPARACIÓN</p>
                  <h3>Ver carrito</h3>
                  <small>{cartItemCount > 0 ? `${cartItemCount} piezas · ${currency(cartTotal, cartCurrency)}` : 'Sin piezas agregadas todavía'}</small>
                </div>
                <span className="material-symbols-outlined shortcut-arrow" aria-hidden="true">arrow_forward</span>
              </button>
              <button type="button" className="shortcut-card" onClick={() => selectSection('credit')}>
                <span className="material-symbols-outlined" aria-hidden="true">credit_score</span>
                <div>
                  <p className="eyebrow">CRÉDITO 30 DÍAS</p>
                  <h3>Revolvente y líneas por pieza</h3>
                  <small>
                    {creditData
                      ? `Disp. revolvente: ${currency(creditData.account.revolvingAvailable, creditData.account.currency)} · ${creditData.account.activeNonRevolvingCount} líneas no revolventes`
                      : 'Consulta tu cupo revolvente y líneas a 30 días'}
                  </small>
                </div>
                <span className="material-symbols-outlined shortcut-arrow" aria-hidden="true">arrow_forward</span>
              </button>
            </div>
          </section>
        )}

        {activeSection === 'inventory' && (
          <section id="reseller-inventory" className="inventory-workspace section-view" aria-labelledby="inventory-title">
            <div className="inventory-heading">
              <div>
                <p className="eyebrow">INVENTARIO</p>
                <h2 id="inventory-title">Disponibilidad para Revendedores</h2>
                <p>Consulta existencias compartidas. Cared administra las altas, ajustes y reservas.</p>
              </div>
              <div className="hero-actions">
                <span className="read-only-badge"><span className="material-symbols-outlined" aria-hidden="true">visibility</span> Solo lectura</span>
                <button type="button" className="secondary" onClick={() => void loadCatalog()} disabled={loading}>
                  <span className="material-symbols-outlined" aria-hidden="true">refresh</span>
                  Actualizar
                </button>
              </div>
            </div>
            <div className="inventory-summary" aria-label="Resumen de inventario">
              <article><span>Existencia física</span><strong>{inventory?.summary?.stockOnHandQuantity ?? 0}</strong></article>
              <article><span>Reservadas</span><strong>{inventory?.summary?.reservedQuantity ?? 0}</strong></article>
              <article><span>Disponibles</span><strong>{inventory?.summary?.availableQuantity ?? 0}</strong></article>
              <article className={(inventory?.summary?.lowStockCount || 0) > 0 ? 'attention' : ''}><span>Stock bajo</span><strong>{inventory?.summary?.lowStockCount ?? 0}</strong></article>
            </div>
            <div className="inventory-toolbar" aria-label="Filtros de inventario">
              <label className="search-field">
                <span>Buscar inventario</span>
                <input value={inventoryQuery} onChange={(event) => setInventoryQuery(event.target.value)} placeholder="Pieza, SKU o categoría" />
              </label>
              <label className="inventory-select">
                <span>Estado</span>
                <select value={inventoryStatus} onChange={(event) => setInventoryStatus(event.target.value as 'ALL' | ResellerInventoryAvailabilityStatus)}>
                  <option value="ALL">Todos los estados</option>
                  {Object.entries(inventoryStatusLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="inventory-select">
                <span>Categoría</span>
                <select value={inventoryCategory} onChange={(event) => setInventoryCategory(event.target.value)}>
                  <option value="ALL">Todas las categorías</option>
                  {inventoryCategories.filter((category) => category !== 'ALL').map((category) => <option key={category} value={category}>{category}</option>)}
                </select>
              </label>
            </div>
            <div className="inventory-table-wrap">
              {loading ? <p className="empty-state">Cargando inventario…</p> : filteredInventory.length === 0 ? <p className="empty-state">No hay piezas que coincidan con los filtros.</p> : (
                <table className="inventory-table">
                  <thead><tr><th>Pieza</th><th>Categoría</th><th>Física</th><th>Reservada</th><th>Disponible</th><th>Estado</th></tr></thead>
                  <tbody>{filteredInventory.map((item) => (
                    <tr
                      key={item.id}
                      className={rbacPermissions.view_inventory_kardex ? 'inventory-row-clickable' : undefined}
                      onClick={rbacPermissions.view_inventory_kardex ? () => void openProductKardex(item) : undefined}
                      title={rbacPermissions.view_inventory_kardex ? 'Ver kardex del producto' : undefined}
                    >
                      <td><strong>{item.name}</strong><small>{item.sku}</small></td>
                      <td>{item.category || 'Sin categoría'}</td>
                      <td>{item.stockOnHand}</td><td>{item.reservedQuantity}</td><td>{item.availableQuantity}</td>
                      <td>
                        <span className={`inventory-status ${(item.availabilityStatus || 'AVAILABLE').toLocaleLowerCase()}`}>
                          {inventoryStatusLabel[item.availabilityStatus] || 'Disponible'}
                        </span>
                      </td>
                    </tr>
                  ))}</tbody>
                </table>
              )}
            </div>
          </section>
        )}

        {activeSection === 'home' && (
            <section id="reseller-home" className="catalog-workspace section-view" aria-label="Inicio Revendedores">
              <section className="notion-orders-section" aria-label="Pedidos realizados">
                <div className="notion-orders-toolbar">
                  <div className="notion-orders-title-group">
                    <span className="material-symbols-outlined" aria-hidden="true">table_rows</span>
                    <h3>Pedidos realizados</h3>
                    <span className="notion-orders-count">{filteredNotionSales.length}</span>
                  </div>
                  <div className="notion-orders-controls">
                    <div className="notion-orders-search">
                      <span className="material-symbols-outlined" aria-hidden="true">search</span>
                      <input
                        type="search"
                        value={notionOrdersQuery}
                        onChange={(event) => setNotionOrdersQuery(event.target.value)}
                        placeholder="Buscar folio, cliente o pieza…"
                        aria-label="Buscar pedidos realizados"
                      />
                    </div>
                    <button
                      type="button"
                      className="notion-refresh-btn"
                      onClick={() => void loadSales()}
                      disabled={salesLoading}
                      aria-label="Actualizar pedidos"
                    >
                      <span className="material-symbols-outlined" aria-hidden="true">refresh</span>
                      <span>Actualizar</span>
                    </button>
                  </div>
                </div>

                <div className="notion-orders-filters" role="tablist" aria-label="Filtrar pedidos por estado">
                  {[
                    { id: 'ALL' as const, label: 'Todos' },
                    { id: 'PENDING_PAYMENT' as const, label: 'Pendiente de cobro' },
                    { id: 'PAID' as const, label: 'Pagados' },
                    { id: 'CANCELLED' as const, label: 'Cancelados' },
                    { id: 'EXPIRED' as const, label: 'Expirados' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={notionOrdersStatus === tab.id}
                      className={`notion-filter-chip ${notionOrdersStatus === tab.id ? 'active' : ''}`}
                      onClick={() => setNotionOrdersStatus(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {salesLoading && sales.length === 0 ? (
                  <p className="notion-empty">Cargando pedidos…</p>
                ) : filteredNotionSales.length === 0 ? (
                  <div className="notion-empty">
                    <span className="material-symbols-outlined" aria-hidden="true">receipt_long</span>
                    <p>No hay pedidos que coincidan con el filtro actual.</p>
                  </div>
                ) : (
                  <>
                    <div className="notion-table-wrap">
                      <table className="notion-orders-table">
                        <thead>
                          <tr>
                            <th>Folio</th>
                            <th>Cliente</th>
                            <th>Piezas</th>
                            <th>Estado</th>
                            <th>Fecha</th>
                            <th className="num">Total</th>
                            <th>Acción</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredNotionSales.map((sale) => {
                            const meta = saleStatusMeta[sale.status] || { label: sale.status, tone: 'neutral' };
                            const firstItem = sale.items[0];
                            const totalPieces = sale.items.reduce((sum, item) => sum + item.quantity, 0);
                            const canSendToMostrador = isMostradorOperator && sale.status === 'PENDING_PAYMENT';
                            return (
                              <tr
                                key={sale.id}
                                className={canSendToMostrador ? 'inventory-row-clickable' : undefined}
                                onClick={
                                  canSendToMostrador
                                    ? () => {
                                        setMostradorQrCode(sale.handoffCode || sale.id);
                                        setIsMostradorDrawerOpen(true);
                                      }
                                    : undefined
                                }
                                title={canSendToMostrador ? 'Clic para pasar a Mostrador y cobrar' : undefined}
                              >
                                <td>
                                  <code className="notion-folio">{sale.handoffCode}</code>
                                </td>
                                <td>
                                  <div className="notion-client-cell">
                                    <strong>{sale.customerName || 'Sin cliente'}</strong>
                                    {sale.customerPhone && <small>{sale.customerPhone}</small>}
                                  </div>
                                </td>
                                <td>
                                  <div className="notion-items-cell">
                                    <span>
                                      {firstItem
                                        ? `${firstItem.quantity}× ${firstItem.nameSnapshot}`
                                        : 'Sin artículos'}
                                    </span>
                                    {sale.items.length > 1 && (
                                      <small>+{sale.items.length - 1} más ({totalPieces} pzas)</small>
                                    )}
                                  </div>
                                </td>
                                <td>
                                  <span className={`notion-status-pill ${meta.tone}`}>
                                    {meta.label}
                                  </span>
                                </td>
                                <td className="notion-date-cell">{formatDateTime(sale.createdAt)}</td>
                                <td className="num notion-total-cell">
                                  {currency(sale.totalAmount, sale.currency)}
                                </td>
                                <td>
                                  <div className="notion-row-actions">
                                    {isMostradorOperator && sale.status === 'PENDING_PAYMENT' && (
                                      <button
                                        type="button"
                                        className="notion-action-btn pay"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setMostradorQrCode(sale.handoffCode || sale.id);
                                          setIsMostradorDrawerOpen(true);
                                        }}
                                      >
                                        Pasar a Mostrador
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="notion-action-btn"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setQrOrderToShow(sale);
                                      }}
                                      title="Ver código QR del pedido"
                                    >
                                      QR
                                    </button>
                                    <button
                                      type="button"
                                      className="notion-action-btn"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        copyHandoffCode(sale.handoffCode);
                                      }}
                                      title="Copiar folio"
                                    >
                                      {copiedCode === sale.handoffCode ? 'Copiado' : 'Copiar'}
                                    </button>
                                    {sale.status === 'PENDING_PAYMENT' && (
                                      <button
                                        type="button"
                                        className="notion-action-btn danger"
                                        disabled={cancellingId === sale.id}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void handleCancelSale(sale.id);
                                        }}
                                      >
                                        {cancellingId === sale.id ? '…' : 'Cancelar'}
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className="notion-mobile-cards" aria-label="Lista de pedidos móvil">
                      {filteredNotionSales.map((sale) => {
                        const meta = saleStatusMeta[sale.status] || { label: sale.status, tone: 'neutral' };
                        const totalPieces = sale.items.reduce((sum, item) => sum + item.quantity, 0);
                        return (
                          <article key={sale.id} className="notion-mobile-card">
                            <div className="notion-mobile-card-top">
                              <code className="notion-folio">{sale.handoffCode}</code>
                              <span className={`notion-status-pill ${meta.tone}`}>{meta.label}</span>
                            </div>
                            <div className="notion-mobile-card-client">
                              <strong>{sale.customerName || 'Sin cliente'}</strong>
                              {sale.customerPhone && <span>{sale.customerPhone}</span>}
                            </div>
                            <div className="notion-mobile-card-items">
                              {sale.items.slice(0, 2).map((item) => (
                                <span key={item.id}>{item.quantity}× {item.nameSnapshot}</span>
                              ))}
                              {sale.items.length > 2 && <small>+{sale.items.length - 2} más ({totalPieces} pzas)</small>}
                            </div>
                            <div className="notion-mobile-card-foot">
                              <div>
                                <small>{formatDateTime(sale.createdAt)}</small>
                                <strong>{currency(sale.totalAmount, sale.currency)}</strong>
                              </div>
                              <div className="notion-row-actions">
                                {isMostradorOperator && sale.status === 'PENDING_PAYMENT' && (
                                  <button
                                    type="button"
                                    className="notion-action-btn pay"
                                    onClick={() => {
                                      setMostradorQrCode(sale.handoffCode || sale.id);
                                      setIsMostradorDrawerOpen(true);
                                    }}
                                  >
                                    Pagar
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="notion-action-btn"
                                  onClick={() => copyHandoffCode(sale.handoffCode)}
                                >
                                  {copiedCode === sale.handoffCode ? 'Copiado' : 'Copiar'}
                                </button>
                                {sale.status === 'PENDING_PAYMENT' && (
                                  <button
                                    type="button"
                                    className="notion-action-btn danger"
                                    disabled={cancellingId === sale.id}
                                    onClick={() => void handleCancelSale(sale.id)}
                                  >
                                    {cancellingId === sale.id ? '…' : 'Cancelar'}
                                  </button>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </>
                )}
              </section>
            </section>
        )}

        {activeSection === 'catalog' && (
          <section id="reseller-catalog" className="catalog-workspace section-view" aria-label="Catálogo de productos">
            <div id="catalog-products" />
            <div className="inventory-heading" style={{ marginBottom: 14 }}>
              <div>
                <p className="eyebrow">CATÁLOGO DE PRODUCTOS</p>
                <h2>Piezas disponibles</h2>
                <p>Explora el catálogo completo de {brandName} por SKU, nombre o categoría y agrega piezas a tu pedido.</p>
              </div>
              <div className="hero-actions">
                <button type="button" className="secondary" onClick={() => void loadCatalog()} disabled={loading}>
                  <span className="material-symbols-outlined" aria-hidden="true">refresh</span>
                  Actualizar
                </button>
              </div>
            </div>

            <div className="inventory-toolbar" style={{ marginBottom: 16 }}>
              <label className="search-field" style={{ flex: 1 }}>
                <span>Buscar en catálogo</span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Ej. anillo, FAB-ANI-001, Cadenas…"
                />
              </label>
            </div>

            {loading ? (
              <p className="empty-state">Cargando catálogo…</p>
            ) : filteredItems.length === 0 ? (
              <p className="empty-state">No hay piezas que coincidan con tu búsqueda.</p>
            ) : (
              <div className="catalog-grid">
                {filteredItems.map((item) => (
                  <CatalogCard
                    key={item.id}
                    item={item}
                    quantityInCart={cartQtyByProductId.get(item.id) ?? 0}
                    clientView={clientView}
                    onAdd={addToCart}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {activeSection === 'cart' && (
          <section id="reseller-cart" className="cart-workspace section-view" aria-label="Venta en preparación">
            <div className="hero">
              <div>
                <p className="eyebrow">VENTA EN PREPARACIÓN</p>
                <h2>Orden para Caja {brandName}</h2>
                <p>Prepara las piezas y genera una orden reservada por 30 minutos para cobrarla en {brandName}.</p>
              </div>
              <div className="hero-actions">
                <button type="button" className="secondary" onClick={() => selectSection('catalog')}>
                  <span className="material-symbols-outlined" aria-hidden="true">grid_view</span>
                  Ir al catálogo
                </button>
              </div>
            </div>

            {lastCreatedSale && (
              <section className="handoff-card" aria-live="polite">
                <div className="handoff-head">
                  <div>
                    <p className="eyebrow">ORDEN LISTA PARA COBRO EN {brandName.toUpperCase()}</p>
                    <h3>Folio {lastCreatedSale.handoffCode}</h3>
                    <p>Presenta este folio en caja de {brandName} para liquidar y liberar la entrega.</p>
                  </div>
                  <span className={`sale-status ${saleStatusMeta[lastCreatedSale.status]?.tone || 'pending'}`}>
                    {saleStatusMeta[lastCreatedSale.status]?.label || lastCreatedSale.status}
                  </span>
                </div>
                <div className="handoff-meta">
                  <div>
                    <small>Cliente</small>
                    <strong>
                      {lastCreatedSale.customerName || 'Sin especificar'}
                      {lastCreatedSale.customerPhone ? ` · ${lastCreatedSale.customerPhone}` : ''}
                    </strong>
                  </div>
                  <div>
                    <small>Total a cobrar</small>
                    <strong>{currency(lastCreatedSale.totalAmount, lastCreatedSale.currency)}</strong>
                  </div>
                  <div>
                    <small>Reserva vigente hasta</small>
                    <strong>{formatDateTime(lastCreatedSale.expiresAt)}</strong>
                  </div>
                </div>
                <div className="handoff-actions">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => copyHandoffCode(lastCreatedSale.handoffCode)}
                  >
                    <span className="material-symbols-outlined" aria-hidden="true">content_copy</span>
                    {copiedCode === lastCreatedSale.handoffCode ? 'Folio copiado' : `Copiar ${lastCreatedSale.handoffCode}`}
                  </button>
                  <button type="button" className="secondary" onClick={() => selectSection('sales')}>
                    <span className="material-symbols-outlined" aria-hidden="true">receipt_long</span>
                    Ver en Mis ventas
                  </button>
                </div>
              </section>
            )}

            <aside className="cart-panel cart-panel-standalone">
              <div className="cart-heading">
                <div>
                  <p className="eyebrow">RESUMEN DE VENTA</p>
                  <h2>{cartItemCount} {cartItemCount === 1 ? 'pieza' : 'piezas'}</h2>
                </div>
                <span>{currency(cartTotal, cartCurrency)}</span>
              </div>
              <label className="client-view-toggle">
                <input type="checkbox" checked={clientView} onChange={event => setClientView(event.target.checked)} />
                Vista para cliente · mostrar precio público
              </label>
              {!clientView && (
                <p className="cart-disclaimer" aria-live="polite">
                  {quoteLoading ? 'Actualizando cotización…' : quoteError || (liveQuote ? `Cotización vigente · Margen sugerido ${currency(liveQuote.estimatedMargin, liveQuote.currency)} · Sin reserva de inventario` : 'Preparando cotización…')}
                </p>
              )}
              {liveQuote && !liveQuote.allItemsAvailable && <p className="form-error" role="alert">Una o más piezas ya no tienen disponibilidad suficiente.</p>}
              {quoteConflict && <p className="form-error" role="alert">{quoteConflict}</p>}
              <div className="cart-customer-fields">
                <p className="eyebrow full-span">1. Maestro · Datos del cliente</p>
                <label>
                  <span>Cliente / Referencia *</span>
                  <input
                    maxLength={150}
                    required
                    value={customerName}
                    onChange={(event) => {
                      setCheckoutError(null);
                      setCustomerName(event.target.value);
                      setIdempotencyKey(createIdempotencyKey());
                    }}
                    placeholder="Ej. Sofía Villalobos"
                  />
                </label>
                <label>
                  <span>Teléfono *</span>
                  <input
                    maxLength={40}
                    required
                    value={customerPhone}
                    onChange={(event) => {
                      setCheckoutError(null);
                      setCustomerPhone(event.target.value);
                      setIdempotencyKey(createIdempotencyKey());
                    }}
                    placeholder="Ej. 644 123 4567"
                  />
                </label>
                <label className="full-span">
                  <span>Notas para caja (opcional)</span>
                  <input
                    maxLength={500}
                    value={orderNotes}
                    onChange={(event) => {
                      setOrderNotes(event.target.value);
                      setIdempotencyKey(createIdempotencyKey());
                    }}
                    placeholder="Ej. Pasa a pagar en sucursal Centro / entrega en estuche"
                  />
                </label>
              </div>
              <div className="cart-quick-picker">
                <p className="eyebrow">2. Detalle · Agregar artículos a la orden</p>
                <label className="search-field cart-picker-search">
                  <span>Buscar pieza para agregar</span>
                  <input
                    type="search"
                    value={cartPickerQuery}
                    onChange={(event) => setCartPickerQuery(event.target.value)}
                    placeholder="Buscar por nombre, SKU o categoría para agregar..."
                  />
                </label>
                {loading && items.length === 0 ? (
                  <p className="cart-picker-empty">Cargando piezas disponibles…</p>
                ) : quickPickerItems.length === 0 ? (
                  <p className="cart-picker-empty">No hay piezas disponibles que coincidan con la búsqueda.</p>
                ) : (
                  <div className="cart-picker-list" role="list" aria-label="Piezas disponibles para agregar">
                    {quickPickerItems.map((item) => {
                      const inCart = cartQuantity(item.id);
                      const remaining = Math.max(0, item.availableQuantity - inCart);
                      return (
                        <div className="cart-picker-row" role="listitem" key={item.id}>
                          <div className="cart-picker-info">
                            <span className="sku">{item.sku}</span>
                            <strong>{item.name}</strong>
                            <small>
                              {currency(clientView ? item.publicUnitPrice : item.unitPrice, item.currency)} · {remaining} {remaining === 1 ? 'disponible' : 'disponibles'}
                              {inCart > 0 ? ` (${inCart} en orden)` : ''}
                            </small>
                          </div>
                          <button
                            type="button"
                            className="secondary cart-picker-add"
                            disabled={remaining === 0}
                            onClick={() => addToCart(item)}
                          >
                            <span className="material-symbols-outlined" aria-hidden="true">add</span>
                            {inCart > 0 ? 'Agregar otra' : 'Agregar'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              {cart.length === 0 ? (
                <p className="cart-empty">Selecciona piezas arriba o desde el catálogo. La disponibilidad se reserva por 30 minutos al generar la orden.</p>
              ) : (
                <div className="cart-lines">
                  {cart.map((line) => {
                      const quoted = quoteLinesByProductId.get(line.item.id);
                      const displayedLineTotal = clientView ? quoted?.publicLineTotal : quoted?.lineTotal;
                      const fallbackLineTotal = (clientView ? line.item.publicUnitPrice : line.item.unitPrice) * line.quantity;
                      return (
                        <article className="cart-line" key={line.item.id}>
                          <div>
                            <p className="sku">{line.item.sku}</p>
                            <h3>{line.item.name}</h3>
                            <strong>{currency(displayedLineTotal ?? fallbackLineTotal, line.item.currency)}</strong>
                            {!clientView && <small>Precio público {currency(quoted?.publicUnitPrice ?? line.item.publicUnitPrice, line.item.currency)} · Margen {currency(quoted?.commissionAmount ?? line.item.estimatedMargin * line.quantity, line.item.currency)}</small>}
                          </div>
                          <div className="quantity-stepper" aria-label={`Cantidad de ${line.item.name}`}>
                            <button type="button" onClick={() => updateQuantity(line.item.id, line.quantity - 1)} aria-label={`Quitar una ${line.item.name}`}>−</button>
                            <span>{line.quantity}</span>
                            <button
                              type="button"
                              onClick={() => updateQuantity(line.item.id, line.quantity + 1)}
                              disabled={line.quantity >= line.item.availableQuantity}
                              aria-label={`Agregar una ${line.item.name}`}
                            >+
                            </button>
                          </div>
                        </article>
                      );
                    })}
                </div>
              )}
              <div className="cart-total">
                <span>Total de la orden</span>
                <strong>{currency(cartTotal, cartCurrency)}</strong>
              </div>
              {checkoutError && <p className="form-error checkout-error" role="alert">{checkoutError}</p>}
              {!clientView && <button
                type="button"
                className="checkout-button"
                disabled={cart.length === 0 || submittingSale || quoteLoading || !liveQuote || !liveQuote.allItemsAvailable}
                onClick={() => void handlePrepareOrder()}
              >
                <span className="material-symbols-outlined" aria-hidden="true">payments</span>
                {submittingSale ? 'Reservando inventario…' : `Preparar cobro con ${brandName}`}
              </button>}
              <p className="cart-disclaimer">Al confirmar, el inventario queda reservado 30 minutos para que {brandName} realice el cobro en POS.</p>
            </aside>
          </section>
        )}

        {activeSection === 'sales' && (
          <section id="reseller-sales" className="inventory-workspace section-view" aria-labelledby="sales-title">
            <div className="inventory-heading">
              <div>
                <p className="eyebrow">OPERACIÓN</p>
                <h2 id="sales-title">Mis órdenes de venta</h2>
                <p>Seguimiento en vivo de órdenes enviadas a caja de {brandName}, reservas activas y ventas liquidadas.</p>
              </div>
              <div className="hero-actions">
                <button type="button" className="secondary" onClick={() => selectSection('catalog')}>
                  <span className="material-symbols-outlined" aria-hidden="true">add</span>
                  Nueva venta
                </button>
                <button type="button" className="secondary" onClick={() => void Promise.all([loadSales(), loadCatalog()])} disabled={salesLoading}>
                  <span className="material-symbols-outlined" aria-hidden="true">refresh</span>
                  Actualizar
                </button>
              </div>
            </div>

            <div className="sales-filter-bar" role="tablist" aria-label="Filtrar mis ventas">
              {([
                { id: 'ALL', label: 'Todas' },
                { id: 'PENDING_PAYMENT', label: 'Pendientes de cobro' },
                { id: 'PAID', label: 'Pagadas' },
                { id: 'CANCELLED', label: 'Canceladas' },
                { id: 'EXPIRED', label: 'Expiradas' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={salesFilter === tab.id}
                  className={salesFilter === tab.id ? 'sales-filter-pill active' : 'sales-filter-pill'}
                  onClick={() => setSalesFilter(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {salesLoading ? (
              <p className="empty-state">Cargando órdenes…</p>
            ) : (
              (() => {
                const visibleSales = salesFilter === 'ALL'
                  ? sales
                  : sales.filter((sale) => sale.status === salesFilter);
                if (visibleSales.length === 0) {
                  return <p className="empty-state">No hay órdenes registradas con ese filtro.</p>;
                }
                return (
                  <>
                    <div className="notion-table-wrap" style={{ marginTop: 16 }}>
                      <table className="notion-orders-table">
                        <thead>
                          <tr>
                            <th>Folio</th>
                            <th>Cliente</th>
                            <th>Piezas</th>
                            <th>Estado</th>
                            <th>Fecha / Vence</th>
                            <th className="num">Total</th>
                            <th>Acciones</th>
                          </tr>
                        </thead>
                        <tbody>
                          {visibleSales.map((sale) => {
                            const meta = saleStatusMeta[sale.status] || { label: sale.status, tone: 'neutral' };
                            const firstItem = sale.items[0];
                            const totalPieces = sale.items.reduce((sum, item) => sum + item.quantity, 0);
                            const canSendToMostrador = isMostradorOperator && sale.status === 'PENDING_PAYMENT';
                            return (
                              <tr
                                key={sale.id}
                                className={canSendToMostrador ? 'inventory-row-clickable' : undefined}
                                onClick={
                                  canSendToMostrador
                                    ? () => {
                                        setMostradorQrCode(sale.handoffCode || sale.id);
                                        setIsMostradorDrawerOpen(true);
                                      }
                                    : undefined
                                }
                                title={canSendToMostrador ? 'Clic para pasar a Mostrador y cobrar' : undefined}
                              >
                                <td>
                                  <code className="notion-folio">{sale.handoffCode}</code>
                                </td>
                                <td>
                                  <div className="notion-client-cell">
                                    <strong>{sale.customerName || 'Cliente mostrador revendedor'}</strong>
                                    {sale.customerPhone && <small>{sale.customerPhone}</small>}
                                  </div>
                                </td>
                                <td>
                                  <div className="notion-items-cell">
                                    <span>
                                      {firstItem
                                        ? `${firstItem.quantity} × ${firstItem.nameSnapshot} (${firstItem.skuSnapshot})`
                                        : 'Sin artículos'}
                                    </span>
                                    {sale.items.length > 1 && (
                                      <small>+{sale.items.length - 1} más ({totalPieces} pzas)</small>
                                    )}
                                  </div>
                                </td>
                                <td>
                                  <span className={`notion-status-pill ${meta.tone}`}>{meta.label}</span>
                                </td>
                                <td className="notion-date-cell">
                                  <div>{formatDateTime(sale.createdAt)}</div>
                                  {sale.status === 'PENDING_PAYMENT' && sale.expiresAt && (
                                    <small className="sale-expiry">Vence: {formatDateTime(sale.expiresAt)}</small>
                                  )}
                                </td>
                                <td className="num notion-total-cell">
                                  <div>{currency(sale.totalAmount, sale.currency)}</div>
                                  {sale.paidAmount > 0 && (
                                    <small className="notion-date-cell">Pagado: {currency(sale.paidAmount, sale.currency)}</small>
                                  )}
                                </td>
                                <td>
                                  <div className="notion-row-actions">
                                    {isMostradorOperator && sale.status === 'PENDING_PAYMENT' && (
                                      <button
                                        type="button"
                                        className="notion-action-btn pay"
                                        onClick={() => {
                                          setMostradorQrCode(sale.handoffCode || sale.id);
                                          setIsMostradorDrawerOpen(true);
                                        }}
                                      >
                                        Pagar
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="notion-action-btn"
                                      onClick={() => copyHandoffCode(sale.handoffCode)}
                                    >
                                      {copiedCode === sale.handoffCode ? 'Copiado' : 'Copiar folio'}
                                    </button>
                                    {sale.status === 'PENDING_PAYMENT' && sale.paidAmount === 0 && (
                                      <button
                                        type="button"
                                        className="notion-action-btn danger"
                                        disabled={cancellingId === sale.id}
                                        onClick={() => void handleCancelSale(sale.id)}
                                      >
                                        {cancellingId === sale.id ? 'Cancelando…' : 'Cancelar'}
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className="notion-mobile-cards" style={{ marginTop: 14 }} aria-label="Órdenes de venta móvil">
                      {visibleSales.map((sale) => {
                        const meta = saleStatusMeta[sale.status] || { label: sale.status, tone: 'neutral' };
                        return (
                          <article key={sale.id} className="notion-mobile-card">
                            <div className="notion-mobile-card-top">
                              <code className="notion-folio">{sale.handoffCode}</code>
                              <span className={`notion-status-pill ${meta.tone}`}>{meta.label}</span>
                            </div>
                            <div className="notion-mobile-card-client">
                              <strong>{sale.customerName || 'Cliente mostrador revendedor'}</strong>
                              {sale.customerPhone && <span>{sale.customerPhone}</span>}
                            </div>
                            <div className="notion-mobile-card-items">
                              {sale.items.map((item) => (
                                <span key={item.id}>{item.quantity} × {item.nameSnapshot} ({item.skuSnapshot})</span>
                              ))}
                            </div>
                            <div className="notion-mobile-card-foot">
                              <div>
                                <small>{formatDateTime(sale.createdAt)}</small>
                                <strong>{currency(sale.totalAmount, sale.currency)}</strong>
                              </div>
                              <div className="notion-row-actions">
                                {isMostradorOperator && sale.status === 'PENDING_PAYMENT' && (
                                  <button
                                    type="button"
                                    className="notion-action-btn pay"
                                    onClick={() => {
                                      setMostradorQrCode(sale.handoffCode || sale.id);
                                      setIsMostradorDrawerOpen(true);
                                    }}
                                  >
                                    Pagar
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="notion-action-btn"
                                  onClick={() => copyHandoffCode(sale.handoffCode)}
                                >
                                  {copiedCode === sale.handoffCode ? 'Copiado' : 'Copiar'}
                                </button>
                                {sale.status === 'PENDING_PAYMENT' && sale.paidAmount === 0 && (
                                  <button
                                    type="button"
                                    className="notion-action-btn danger"
                                    disabled={cancellingId === sale.id}
                                    onClick={() => void handleCancelSale(sale.id)}
                                  >
                                    {cancellingId === sale.id ? '…' : 'Cancelar'}
                                  </button>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </>
                );
              })()
            )}
          </section>
        )}

        {activeSection === 'commissions' && (
          <section id="reseller-commissions" className="inventory-workspace section-view" aria-labelledby="commissions-title">
            <div className="inventory-heading">
              <div>
                <p className="eyebrow">REVENDEDORES</p>
                <h2 id="commissions-title">Mis ganancias</h2>
                <p>El margen se gana cuando Cared cobra la venta y se liquida todo el crédito.</p>
              </div>
            </div>
            <div className="commission-filters">
              <label>Desde <input type="date" value={commissionsFrom} onChange={event => { setCommissionsPage(1); setCommissionsFrom(event.target.value); }} /></label>
              <label>Hasta <input type="date" value={commissionsTo} onChange={event => { setCommissionsPage(1); setCommissionsTo(event.target.value); }} /></label>
              <label>Estado <select value={commissionsStatus} onChange={event => { setCommissionsPage(1); setCommissionsStatus(event.target.value as '' | ResellerCommissionStatus); }}>
                <option value="">Todos</option><option value="PENDING">Pendiente</option><option value="PENDING_CREDIT">Pendiente de crédito</option><option value="EARNED">Ganado</option><option value="VOIDED">Anulado</option>
              </select></label>
              <label>Moneda <input maxLength={3} value={commissionsCurrency} onChange={event => { setCommissionsPage(1); setCommissionsCurrency(event.target.value.toUpperCase()); }} placeholder="Todas" /></label>
            </div>
            <div className="commission-summary">
              {Object.entries(commissions?.totalsByCurrency || {}).map(([code, totals]) => (
                <article key={code}>
                  <h3>{code}</h3>
                  <p>Ganado <strong>{currency(totals.EARNED || 0, code)}</strong></p>
                  <p>Pendiente de crédito <strong>{currency(totals.PENDING_CREDIT || 0, code)}</strong></p>
                  <p>Pendiente <strong>{currency(totals.PENDING || 0, code)}</strong></p>
                </article>
              ))}
            </div>
            {commissions?.items.length ? (
              <div className="commission-list">
                {commissions.items.map(item => (
                  <article key={item.id}>
                    <strong>Venta ORD-{item.id.slice(0, 8).toUpperCase()}</strong>
                    <span>{new Date(item.createdAt).toLocaleDateString('es-MX')}</span>
                    <span>{item.commissionStatus === 'EARNED' ? 'Ganado' : item.commissionStatus === 'PENDING_CREDIT' ? 'Pendiente de crédito' : item.commissionStatus === 'VOIDED' ? 'Anulado' : 'Pendiente'}</span>
                    <strong>{currency(item.commissionAmount, item.currency)}</strong>
                  </article>
                ))}
              </div>
            ) : <p className="empty-state">No hay márgenes para este periodo.</p>}
            <div className="commission-pagination">
              <button type="button" className="secondary" disabled={commissionsPage <= 1} onClick={() => setCommissionsPage(page => page - 1)}>Anterior</button>
              <span>Página {commissionsPage}</span>
              <button type="button" className="secondary" disabled={!commissions || commissionsPage * commissions.limit >= commissions.total} onClick={() => setCommissionsPage(page => page + 1)}>Siguiente</button>
            </div>
          </section>
        )}

        {activeSection === 'loyalty' && (
          <section id="reseller-loyalty" className="loyalty-workspace section-view" aria-labelledby="loyalty-title">
            <header className="loyalty-hero">
              <div>
                <p className="eyebrow">PROGRAMA CARED PARA REVENDEDORES</p>
                <h2 id="loyalty-title">40 Aniversario</h2>
                <p>Tu constancia se convierte en puntos, beneficios y un nuevo nivel dentro de Cared.</p>
              </div>
              <button type="button" className="secondary" onClick={() => void loadLoyalty()} disabled={loyaltyLoading}>
                <span className="material-symbols-outlined" aria-hidden="true">refresh</span>
                Actualizar
              </button>
            </header>

            {loyaltyError && <p className="form-error" role="alert">{loyaltyError}</p>}
            {loyaltyLoading && !loyalty ? <p className="empty-state">Consultando tus beneficios…</p> : loyalty && (
              <>
                {!loyalty.program.isActive && <p className="loyalty-notice">{loyalty.program.name} está en preparación. Tu saldo se mostrará cuando {brandName} active el programa.</p>}
                <div className="loyalty-overview">
                  <article className="loyalty-level-card">
                    <span className="material-symbols-outlined" aria-hidden="true">{loyalty.account.currentTier?.icon || 'diamond'}</span>
                    <div>
                      <small>Membresía actual</small>
                      <strong>
                        {loyalty.account.currentTier?.name || 'Silver'}
                        {loyalty.account.currentTier?.rewardRatePercent != null ? ` · ${loyalty.account.currentTier.rewardRatePercent}%` : ''}
                      </strong>
                    </div>
                  </article>
                  <article><small>Puntos disponibles</small><strong>{loyalty.account.pointsBalance.toLocaleString('es-MX')}</strong></article>
                  <article><small>Valor disponible</small><strong>{currency(loyalty.account.pointsBalance * loyalty.program.pointValue, 'MXN')}</strong></article>
                  <article><small>Compras acumuladas</small><strong>{currency(loyalty.account.lifetimeSpend, 'MXN')}</strong></article>
                </div>

                {loyalty.account.currentTier?.benefits && (
                  <section className="loyalty-progress-card" style={{ marginBottom: 14 }}>
                    <small style={{ fontWeight: 700, color: 'var(--muted-foreground)' }}>BENEFICIOS DE TU MEMBRESÍA</small>
                    <p style={{ margin: '6px 0 0' }}>{loyalty.account.currentTier.benefits}</p>
                    <small style={{ display: 'block', marginTop: 6, color: 'var(--muted-foreground)' }}>
                      Mínimo de canje: {loyalty.program.minRedemptionPoints} pts · Tope por compra: {loyalty.program.maxRedemptionPercent ?? 50}%
                    </small>
                  </section>
                )}

                {cartTotal > 0 && loyalty.account.currentTier && (
                  <section className="loyalty-progress-card" style={{ marginBottom: 14 }}>
                    <small style={{ fontWeight: 700, color: 'var(--muted-foreground)' }}>RECOMPENSA ESTIMADA DE TU PEDIDO ACTUAL</small>
                    <p style={{ margin: '6px 0 0' }}>
                      Pedido de {currency(cartTotal, cartCurrency)} ({loyalty.account.currentTier.rewardRatePercent ?? 0}%):{' '}
                      <strong>
                        {Math.floor(((cartTotal * Number(loyalty.account.currentTier.rewardRatePercent ?? 0)) / 100) / Math.max(0.01, loyalty.program.pointValue)).toLocaleString('es-MX')} pts
                      </strong>{' '}
                      (estimado antes del cobro; no constituye saldo disponible hasta liquidar la venta).
                    </p>
                  </section>
                )}

                <section className="loyalty-progress-card" aria-labelledby="loyalty-progress-title">
                  <div className="loyalty-progress-head"><div><small id="loyalty-progress-title">Progreso al siguiente nivel</small><strong>{loyalty.account.nextTier?.name || 'Nivel máximo alcanzado'}</strong></div><span>{Math.max(0, Math.min(100, loyalty.account.progressPercent))}%</span></div>
                  <div className="loyalty-progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0, Math.min(100, loyalty.account.progressPercent))}><span style={{ width: `${Math.max(0, Math.min(100, loyalty.account.progressPercent))}%` }} /></div>
                  {loyalty.account.nextTier && <p>Meta de compras acumuladas: {currency(loyalty.account.nextTier.minSpend, 'MXN')}</p>}
                </section>

                <section className="loyalty-history" aria-labelledby="loyalty-history-title">
                  <div><p className="eyebrow">MOVIMIENTOS</p><h3 id="loyalty-history-title">Historial de puntos</h3></div>
                  {loyalty.movements.length === 0 ? <p className="empty-state">Aún no tienes movimientos de puntos.</p> : <div className="loyalty-movement-list">{loyalty.movements.map((movement) => (
                    <article key={movement.id}><div><strong>{movement.description}</strong><small>{formatDateTime(movement.createdAt)} · Saldo {movement.balanceAfter.toLocaleString('es-MX')}</small></div><span className={movement.points >= 0 ? 'positive' : 'negative'}>{movement.points >= 0 ? '+' : ''}{movement.points.toLocaleString('es-MX')} pts</span></article>
                  ))}</div>}
                </section>
              </>
            )}
          </section>
        )}

        {activeSection === 'credit' && (
          <section id="reseller-credit" className="inventory-workspace section-view" aria-labelledby="credit-title">
            <div className="inventory-heading">
              <div>
                <p className="eyebrow">CRÉDITO COMERCIAL · 30 DÍAS</p>
                <h2 id="credit-title">Línea Revolvente y Líneas por Pieza</h2>
                <p>Coexistencia de cupo revolvente reutilizable y créditos no revolventes específicos a 30 días autorizados en Caja Cared.</p>
              </div>
              <div className="hero-actions">
                <span className="channel-badge">
                  {creditData?.account?.canDrawCredit ? 'Cuenta al corriente' : 'Con restricción de crédito'}
                </span>
                <button type="button" className="secondary" onClick={() => void loadCredit()} disabled={creditLoading}>
                  <span className="material-symbols-outlined" aria-hidden="true">refresh</span>
                  Actualizar
                </button>
              </div>
            </div>

            {creditData?.account?.blockReason && (
              <p className="form-error catalog-error" role="alert">
                {creditData.account.blockReason} Liquidar en Caja Cared para reactivar nuevas disposiciones.
              </p>
            )}

            <div className="inventory-summary" aria-label="Resumen de crédito dual">
              <article>
                <span>Límite revolvente</span>
                <strong>{currency(creditData?.account?.revolvingLimit ?? 0, creditData?.account?.currency ?? 'MXN')}</strong>
              </article>
              <article>
                <span>Revolvente utilizado</span>
                <strong>{currency(creditData?.account?.revolvingUsed ?? 0, creditData?.account?.currency ?? 'MXN')}</strong>
              </article>
              <article>
                <span>Revolvente disponible</span>
                <strong>{currency(creditData?.account?.revolvingAvailable ?? 0, creditData?.account?.currency ?? 'MXN')}</strong>
              </article>
              <article className={(creditData?.account?.overdueCount || 0) > 0 ? 'attention' : ''}>
                <span>No revolvente activo ({creditData?.account?.activeNonRevolvingCount ?? 0})</span>
                <strong>{currency(creditData?.account?.activeNonRevolvingTotal ?? 0, creditData?.account?.currency ?? 'MXN')}</strong>
              </article>
            </div>

            {creditLoading && !creditData ? (
              <p className="empty-state">Cargando estado crediticio…</p>
            ) : (
              <div className="credit-sections-grid">
                <section className="credit-block">
                  <div className="credit-block-head">
                    <div>
                      <p className="eyebrow">MODALIDAD 1 · CUPOS REUSABLES</p>
                      <h3>Disposiciones Revolventes (30 días)</h3>
                    </div>
                    <span className="read-only-badge">Se libera al abonar</span>
                  </div>
                  {(creditData?.revolvingObligations || []).length === 0 ? (
                    <p className="cart-picker-empty">No tienes disposiciones registradas en tu línea revolvente.</p>
                  ) : (
                    <div className="sales-list">
                      {(creditData?.revolvingObligations || []).map((obligation) => {
                        const meta = obligationStatusMeta[obligation.status];
                        return (
                          <article key={obligation.id} className="sale-card">
                            <div className="sale-card-head">
                              <div>
                                <p className="sku">
                                  {obligation.code}
                                  {obligation.saleHandoffCode ? ` · ${obligation.saleHandoffCode}` : ''}
                                </p>
                                <h3>{obligation.title}</h3>
                                <small className="sale-sub">
                                  Emitida: {formatDateTime(obligation.issuedAt)} · Vence: {formatDateTime(obligation.dueAt)}
                                </small>
                              </div>
                              <span className={`sale-status ${meta.tone}`}>{meta.label}</span>
                            </div>
                            <div className="sale-card-foot">
                              <div className="sale-amounts">
                                <span>Principal: <strong>{currency(obligation.principalAmount, obligation.currency)}</strong></span>
                                <span>Abonado: <strong>{currency(obligation.paidAmount, obligation.currency)}</strong></span>
                                <span>Saldo: <strong>{currency(obligation.balanceDue, obligation.currency)}</strong></span>
                              </div>
                              {obligation.balanceDue > 0 && (
                                <span className={obligation.isOverdue ? 'credit-due overdue' : 'credit-due'}>
                                  {obligation.isOverdue ? 'Vencida' : `${obligation.daysRemaining} días restantes`}
                                </span>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="credit-block">
                  <div className="credit-block-head">
                    <div>
                      <p className="eyebrow">MODALIDAD 2 · LÍNEAS ESPECÍFICAS</p>
                      <h3>Líneas No Revolventes por Pieza (30 días)</h3>
                    </div>
                    <span className="read-only-badge">No consume tu cupo revolvente</span>
                  </div>
                  {(creditData?.nonRevolvingObligations || []).length === 0 ? (
                    <p className="cart-picker-empty">No tienes líneas no revolventes activas o históricas.</p>
                  ) : (
                    <div className="sales-list">
                      {(creditData?.nonRevolvingObligations || []).map((obligation) => {
                        const meta = obligationStatusMeta[obligation.status];
                        return (
                          <article key={obligation.id} className="sale-card">
                            <div className="sale-card-head">
                              <div>
                                <p className="sku">
                                  {obligation.code}
                                  {obligation.saleHandoffCode ? ` · ${obligation.saleHandoffCode}` : ''}
                                </p>
                                <h3>{obligation.title}</h3>
                                <small className="sale-sub">
                                  Emitida: {formatDateTime(obligation.issuedAt)} · Vence: {formatDateTime(obligation.dueAt)}
                                </small>
                              </div>
                              <span className={`sale-status ${meta.tone}`}>{meta.label}</span>
                            </div>
                            <div className="sale-card-foot">
                              <div className="sale-amounts">
                                <span>Monto línea: <strong>{currency(obligation.principalAmount, obligation.currency)}</strong></span>
                                <span>Abonado: <strong>{currency(obligation.paidAmount, obligation.currency)}</strong></span>
                                <span>Saldo: <strong>{currency(obligation.balanceDue, obligation.currency)}</strong></span>
                              </div>
                              {obligation.balanceDue > 0 && (
                                <span className={obligation.isOverdue ? 'credit-due overdue' : 'credit-due'}>
                                  {obligation.isOverdue ? 'Vencida' : `${obligation.daysRemaining} días restantes`}
                                </span>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}
          </section>
        )}
      </main>

      {isMostradorDrawerOpen && (profile.role === 'VENDEDOR' || profile.role === 'TENANT_ADMIN' || profile.role === 'SYSTEM_ADMIN') && (
        <div
          className="order-drawer-backdrop"
          onClick={() => {
            setIsMostradorDrawerOpen(false);
            setMostradorQrCode(null);
          }}
          role="presentation"
        >
          <aside
            className="order-drawer-panel mostrador-drawer-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mostrador-drawer-title"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="order-drawer-head">
              <div>
                <h2 id="mostrador-drawer-title">Mostrador</h2>
                <p>Recupera órdenes de revendedores para completar la venta y recibir el pago</p>
              </div>
              <button
                type="button"
                className="order-drawer-close"
                onClick={() => {
                  setIsMostradorDrawerOpen(false);
                  setMostradorQrCode(null);
                }}
                aria-label="Cerrar mostrador"
              >
                <span className="material-symbols-outlined" aria-hidden="true">close</span>
              </button>
            </header>
            <div className="order-drawer-body">
              <ResellerMostradorView
                operatorName={profile.name || profile.role}
                initialOrderCode={mostradorQrCode}
                onOpenQrScanner={() => setIsQrScannerOpen(true)}
                onSaleSettled={() => {
                  void loadSales();
                  void loadCatalog();
                }}
              />
            </div>
          </aside>
        </div>
      )}

      {kardexProduct && (
        <div className="order-drawer-backdrop" onClick={() => setKardexProduct(null)} role="presentation">
          <aside
            className="order-drawer-panel kardex-drawer-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="kardex-drawer-title"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="order-drawer-head">
              <div>
                <h2 id="kardex-drawer-title">Kardex del producto</h2>
                <p>
                  {kardexProduct.name} · {kardexProduct.sku}
                  {kardexProduct.category ? ` · ${kardexProduct.category}` : ''}
                </p>
              </div>
              <button
                type="button"
                className="order-drawer-close"
                onClick={() => setKardexProduct(null)}
                aria-label="Cerrar kardex"
              >
                <span className="material-symbols-outlined" aria-hidden="true">close</span>
              </button>
            </header>
            <div className="order-drawer-body">
              <div className="kardex-summary-grid">
                <article>
                  <span>Física</span>
                  <strong>{kardexData?.product.stockOnHand ?? kardexProduct.stockOnHand}</strong>
                </article>
                <article>
                  <span>Reservada</span>
                  <strong>{kardexData?.product.reservedQuantity ?? kardexProduct.reservedQuantity}</strong>
                </article>
                <article>
                  <span>Disponible</span>
                  <strong>{kardexData?.product.availableQuantity ?? kardexProduct.availableQuantity}</strong>
                </article>
                <article>
                  <span>Entradas</span>
                  <strong>+{kardexData?.summary.totalIn ?? 0}</strong>
                </article>
                <article>
                  <span>Salidas</span>
                  <strong>-{kardexData?.summary.totalOut ?? 0}</strong>
                </article>
                <article>
                  <span>Ajustes</span>
                  <strong>{kardexData?.summary.netAdjustments ?? 0}</strong>
                </article>
              </div>

              <div className="notion-orders-filters" role="tablist" aria-label="Filtrar movimientos de kardex">
                {([
                  { id: 'ALL', label: 'Todos' },
                  { id: 'ENTRIES', label: 'Entradas' },
                  { id: 'EXIT', label: 'Salidas' },
                  { id: 'ADJUSTMENT', label: 'Ajustes' },
                ] as const).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={kardexFilter === tab.id}
                    className={`notion-filter-chip ${kardexFilter === tab.id ? 'active' : ''}`}
                    onClick={() => setKardexFilter(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {kardexSaleLoading && <p className="empty-state">Cargando orden de salida…</p>}
              {kardexSaleError && <p className="form-error" role="alert">{kardexSaleError}</p>}

              {kardexSelectedSale ? (
                <div className="order-drawer-card">
                  <div className="order-drawer-card-row">
                    <div>
                      <strong style={{ fontSize: '1rem' }}>
                        Orden de salida · {kardexSelectedSale.handoffCode || kardexSelectedSale.id.slice(0, 8)}
                      </strong>
                      <small style={{ display: 'block', color: 'var(--muted-foreground)' }}>
                        {formatDateTime(kardexSelectedSale.createdAt)}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="notion-action-btn"
                      onClick={() => {
                        setKardexSelectedSale(null);
                        setKardexSaleError(null);
                      }}
                    >
                      ← Volver al Kardex
                    </button>
                  </div>

                  <div className="handoff-meta" style={{ marginTop: 10 }}>
                    <div>
                      <small>Cliente</small>
                      <strong>
                        {kardexSelectedSale.customerName || 'Sin especificar'}
                        {kardexSelectedSale.customerPhone ? ` · ${kardexSelectedSale.customerPhone}` : ''}
                      </strong>
                    </div>
                    <div>
                      <small>Revendedor</small>
                      <strong>{kardexSelectedSale.resellerName || 'Directo'}</strong>
                    </div>
                    <div>
                      <small>Estado</small>
                      <strong>{saleStatusMeta[kardexSelectedSale.status]?.label || kardexSelectedSale.status}</strong>
                    </div>
                    <div>
                      <small>Total</small>
                      <strong>{currency(kardexSelectedSale.totalAmount, kardexSelectedSale.currency)}</strong>
                    </div>
                  </div>

                  <div className="notion-table-wrap" style={{ marginTop: 10 }}>
                    <table className="notion-orders-table">
                      <thead>
                        <tr>
                          <th>Pieza</th>
                          <th className="num">Cant.</th>
                          <th className="num">Importe</th>
                        </tr>
                      </thead>
                      <tbody>
                        {kardexSelectedSale.items.map((item) => (
                          <tr key={item.id}>
                            <td>
                              <strong>{item.nameSnapshot}</strong>
                              <small style={{ display: 'block', color: 'var(--muted-foreground)' }}>{item.skuSnapshot}</small>
                            </td>
                            <td className="num">{item.quantity}</td>
                            <td className="num">{currency(item.lineTotal, kardexSelectedSale.currency)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {kardexSelectedSale.payments?.length > 0 && (
                    <div style={{ marginTop: 10 }}>
                      <strong style={{ fontSize: '.78rem' }}>Pagos registrados</strong>
                      <ul className="sale-items-list" style={{ marginTop: 6 }}>
                        {kardexSelectedSale.payments.map((p) => (
                          <li key={p.id}>
                            <span>{p.method}{p.reference ? ` (${p.reference})` : ''} · {formatDateTime(p.recordedAt)}</span>
                            <strong>{currency(p.amount, kardexSelectedSale.currency)}</strong>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : kardexLoading ? (
                <p className="empty-state">Cargando movimientos del kardex…</p>
              ) : kardexError ? (
                <p className="form-error" role="alert">{kardexError}</p>
              ) : (() => {
                const movements = (kardexData?.movements || []).filter((m) => {
                  if (kardexFilter === 'ALL') return true;
                  if (kardexFilter === 'ENTRIES') return m.type === 'INITIAL_STOCK' || m.type === 'ENTRY';
                  return m.type === kardexFilter;
                });
                if (movements.length === 0) {
                  return (
                    <div className="order-drawer-empty">
                      <span className="material-symbols-outlined" aria-hidden="true">history</span>
                      <p>No hay movimientos registrados para este producto.</p>
                    </div>
                  );
                }
                const movementTypeLabel: Record<string, string> = {
                  INITIAL_STOCK: 'Stock inicial',
                  ENTRY: 'Entrada',
                  EXIT: 'Salida',
                  ADJUSTMENT: 'Ajuste',
                };
                return (
                  <div className="notion-table-wrap">
                    <table className="notion-orders-table">
                      <thead>
                        <tr>
                          <th>Fecha</th>
                          <th>Tipo</th>
                          <th className="num">Cant.</th>
                          <th className="num">Saldo</th>
                          <th>Detalle</th>
                        </tr>
                      </thead>
                      <tbody>
                        {movements.map((m) => (
                          <tr key={m.id}>
                            <td className="notion-date-cell">{formatDateTime(m.createdAt)}</td>
                            <td>
                              <span
                                className={`notion-status-pill ${
                                  m.type === 'EXIT'
                                    ? 'cancelled'
                                    : m.type === 'ADJUSTMENT'
                                      ? 'pending'
                                      : 'paid'
                                }`}
                              >
                                {movementTypeLabel[m.type] || m.type}
                              </span>
                            </td>
                            <td className="num notion-total-cell">
                              {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                            </td>
                            <td className="num">{m.balanceAfter ?? '—'}</td>
                            <td>
                              <div className="notion-client-cell">
                                <span>{m.comments || m.supplierName || m.customerName || '—'}</span>
                                {(m.handoffCode || m.createdByName || m.saleId) && (
                                  <small style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                                    {(m.saleId || m.handoffCode) && (
                                      <button
                                        type="button"
                                        className="notion-action-btn"
                                        onClick={() => void openKardexExitOrder(m.saleId, m.handoffCode)}
                                      >
                                        Ver orden {m.handoffCode || ''}
                                      </button>
                                    )}
                                    {m.createdByName && <span>{m.createdByName}</span>}
                                  </small>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>
          </aside>
        </div>
      )}

      {activeSection === 'admin' && (profile.role === 'TENANT_ADMIN' || profile.role === 'SYSTEM_ADMIN') && (
        <ResellerAdminView
          tenantName={activeTenantName}
          onOpenMostrador={() => selectSection('mostrador')}
          onExitAdmin={() => selectSection('catalog')}
          onOpenProductKardex={(product) => void openProductKardex(product)}
        />
      )}

      {isOrderDrawerOpen && (
        <div className="order-drawer-backdrop" onClick={() => setIsOrderDrawerOpen(false)} role="presentation">
          <aside
            className="order-drawer-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-drawer-title"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="order-drawer-head">
              <div>
                <h2 id="order-drawer-title">
                  {drawerStep === 'bag' ? 'Tu pedido' : 'Pedido registrado'}
                </h2>
                <p>
                  {drawerStep === 'bag'
                    ? `${cartItemCount} ${cartItemCount === 1 ? 'artículo seleccionado' : 'artículos seleccionados'}`
                    : `Orden reservada por 30 minutos para cobro en ${brandName}`}
                </p>
              </div>
              <button
                type="button"
                className="order-drawer-close"
                onClick={() => setIsOrderDrawerOpen(false)}
                aria-label="Cerrar pedido"
              >
                <span className="material-symbols-outlined" aria-hidden="true">close</span>
              </button>
            </header>

            <div className="order-drawer-body">
              {drawerStep === 'bag' && (
                <>
                  <div
                    id="order-client-section"
                    className="order-client-box"
                    style={
                      checkoutError && (!customerName.trim() || !customerPhone.trim())
                        ? { borderColor: '#dc2626', boxShadow: '0 0 0 2px rgba(220, 38, 38, 0.16)' }
                        : undefined
                    }
                  >
                    <div className="order-client-head">
                      <span className="order-client-title">
                        <span className="order-client-dot" aria-hidden="true" />
                        INFORMACIÓN DEL CLIENTE
                      </span>
                      <button
                        type="button"
                        className="order-client-new-btn"
                        onClick={() => {
                          setShowNewClientBox((v) => !v);
                          setClientCreateError(null);
                        }}
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">person_add</span>
                        {showNewClientBox ? 'Cerrar' : 'Nuevo cliente'}
                      </button>
                    </div>

                    {selectedClientId && customerName.trim() ? (
                      <div className="order-client-selected">
                        <div>
                          <strong>{customerName}</strong>
                          <span>{customerPhone || 'Sin teléfono'}</span>
                        </div>
                        <button
                          type="button"
                          className="order-client-change-btn"
                          onClick={() => {
                            setSelectedClientId(null);
                            setCustomerName('');
                            setCustomerPhone('');
                          }}
                        >
                          Cambiar
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="order-client-tabs" role="tablist" aria-label="Modo de búsqueda de cliente">
                          <button
                            type="button"
                            role="tab"
                            aria-selected={clientSearchMode === 'name'}
                            className={clientSearchMode === 'name' ? 'active' : ''}
                            onClick={() => setClientSearchMode('name')}
                          >
                            <span className="material-symbols-outlined" aria-hidden="true">person</span>
                            Nombre
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={clientSearchMode === 'phone'}
                            className={clientSearchMode === 'phone' ? 'active' : ''}
                            onClick={() => setClientSearchMode('phone')}
                          >
                            <span className="material-symbols-outlined" aria-hidden="true">call</span>
                            Teléfono
                          </button>
                        </div>

                        <div className="order-client-search-wrap">
                          <span className="material-symbols-outlined" aria-hidden="true">
                            {clientSearchMode === 'name' ? 'person' : 'call'}
                          </span>
                          <input
                            value={clientSearchQuery}
                            onChange={(e) => setClientSearchQuery(e.target.value)}
                            placeholder={
                              clientSearchMode === 'name'
                                ? 'Buscar o crear cliente por nombre...'
                                : 'Buscar cliente por teléfono...'
                            }
                          />
                        </div>

                        {clientSearchQuery.trim() && (
                          <div className="order-client-results">
                            {clientsLoading ? (
                              <p className="order-drawer-hint">Buscando clientes…</p>
                            ) : (
                              (() => {
                                const needle = clientSearchQuery.trim().toLowerCase();
                                const digitsNeedle = clientSearchQuery.replace(/\D/g, '');
                                const matches = clients.filter((c) => {
                                  if (clientSearchMode === 'phone') {
                                    const phoneDigits = String(c.phone || '').replace(/\D/g, '');
                                    return digitsNeedle
                                      ? phoneDigits.includes(digitsNeedle)
                                      : String(c.phone || '').toLowerCase().includes(needle);
                                  }
                                  return c.name.toLowerCase().includes(needle);
                                });
                                if (matches.length === 0) {
                                  return (
                                    <button
                                      type="button"
                                      className="order-client-create-inline"
                                      onClick={() => {
                                        setShowNewClientBox(true);
                                        if (clientSearchMode === 'name') {
                                          setNewClientName(clientSearchQuery.trim());
                                        } else {
                                          setNewClientPhone(clientSearchQuery.trim());
                                        }
                                      }}
                                    >
                                      + Crear "{clientSearchQuery.trim()}" como nuevo cliente
                                    </button>
                                  );
                                }
                                return matches.slice(0, 8).map((client) => (
                                  <button
                                    key={client.id}
                                    type="button"
                                    className="order-client-result-row"
                                    onClick={() => handleSelectOrderClient(client)}
                                  >
                                    <strong>{client.name}</strong>
                                    <span>{client.phone || 'Sin teléfono'}</span>
                                  </button>
                                ));
                              })()
                            )}
                          </div>
                        )}
                      </>
                    )}

                    {showNewClientBox && (
                      <form onSubmit={(e) => void handleQuickCreateOrderClient(e)} className="order-client-new-form">
                        <input
                          required
                          value={newClientName}
                          onChange={(e) => setNewClientName(e.target.value)}
                          placeholder="Nombre del cliente *"
                        />
                        <input
                          required
                          value={newClientPhone}
                          onChange={(e) => setNewClientPhone(e.target.value)}
                          placeholder="Teléfono WhatsApp (10 dígitos) *"
                        />
                        {clientCreateError && <p className="form-error">{clientCreateError}</p>}
                        <button type="submit" className="order-drawer-add-btn" disabled={savingClient}>
                          {savingClient ? 'Guardando…' : 'Guardar y seleccionar'}
                        </button>
                      </form>
                    )}
                  </div>

                  <div className="order-drawer-add-box">
                    <div className="order-product-head">
                      <label htmlFor="drawer-product-search">Agregar producto al pedido</label>
                      <span className="order-product-count">
                        {filteredDrawerProducts.total} {filteredDrawerProducts.total === 1 ? 'disponible' : 'disponibles'}
                      </span>
                    </div>

                    <div className="order-client-search-wrap">
                      <span className="material-symbols-outlined" aria-hidden="true">search</span>
                      <input
                        id="drawer-product-search"
                        type="search"
                        value={drawerProductQuery}
                        onChange={(event) => setDrawerProductQuery(event.target.value)}
                        placeholder="Buscar por SKU, descripción o categoría…"
                        autoComplete="off"
                      />
                      {drawerProductQuery && (
                        <button
                          type="button"
                          className="order-product-clear-btn"
                          onClick={() => setDrawerProductQuery('')}
                          aria-label="Limpiar búsqueda de producto"
                        >
                          <span className="material-symbols-outlined" aria-hidden="true">close</span>
                        </button>
                      )}
                    </div>

                    {drawerProductCategories.length > 0 && (
                      <div className="order-product-categories" role="tablist" aria-label="Categorías de productos">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={drawerProductCategory === 'ALL'}
                          className={`order-product-cat-pill ${drawerProductCategory === 'ALL' ? 'active' : ''}`}
                          onClick={() => setDrawerProductCategory('ALL')}
                        >
                          Todas ({availableProducts.length})
                        </button>
                        {drawerProductCategories.map((cat) => (
                          <button
                            key={cat.name}
                            type="button"
                            role="tab"
                            aria-selected={drawerProductCategory === cat.name}
                            className={`order-product-cat-pill ${drawerProductCategory === cat.name ? 'active' : ''}`}
                            onClick={() => setDrawerProductCategory(cat.name)}
                          >
                            {cat.name} ({cat.count})
                          </button>
                        ))}
                      </div>
                    )}

                    {filteredDrawerProducts.visible.length === 0 ? (
                      <div className="order-product-empty">
                        No se encontraron piezas disponibles con ese criterio.
                      </div>
                    ) : (
                      <div className="order-product-results">
                        {filteredDrawerProducts.visible.map((candidate) => {
                          const inCartQty = cartQtyByProductId.get(candidate.id) ?? 0;
                          const atLimit = inCartQty >= candidate.availableQuantity;
                          return (
                            <div key={candidate.id} className="order-product-row">
                              <div className="order-product-thumb" aria-hidden="true">
                                {candidate.imageUrl ? (
                                  <img src={resolveMediaUrl(candidate.imageUrl)} alt="" />
                                ) : (
                                  <span className="material-symbols-outlined">diamond</span>
                                )}
                              </div>
                              <div className="order-product-info">
                                <strong>{candidate.name}</strong>
                                <small>
                                  {candidate.sku}
                                  {candidate.category ? ` · ${candidate.category}` : ''}
                                  {` · Disp: ${candidate.availableQuantity}`}
                                </small>
                                {candidate.description && candidate.description.trim() !== candidate.name.trim() && (
                                  <p className="order-product-desc">{candidate.description}</p>
                                )}
                              </div>
                              <div className="order-product-actions">
                                <span className="order-product-price">
                                  {currency(candidate.unitPrice, candidate.currency)}
                                </span>
                                <button
                                  type="button"
                                  className="order-drawer-add-btn order-product-add-btn"
                                  disabled={atLimit}
                                  onClick={() => addToCart(candidate)}
                                >
                                  {atLimit
                                    ? `Máx (${inCartQty})`
                                    : inCartQty > 0
                                      ? `+ (${inCartQty})`
                                      : '+ Agregar'}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                        {filteredDrawerProducts.total > filteredDrawerProducts.visible.length && (
                          <div className="order-product-more-hint">
                            Mostrando {filteredDrawerProducts.visible.length} de {filteredDrawerProducts.total} piezas. Refina tu búsqueda para ver más.
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {cart.length === 0 ? (
                    <div className="order-drawer-empty">
                      <span className="material-symbols-outlined" aria-hidden="true">shopping_bag</span>
                      <p>Tu pedido está vacío. Agrega piezas desde el selector de arriba o desde el catálogo.</p>
                    </div>
                  ) : (
                    <>
                      <div className="order-drawer-items">
                        {cart.map((line) => {
                          const unitPrice = Number(line.item.unitPrice ?? 0);
                          return (
                            <article key={line.item.id} className="order-drawer-item">
                              <div className="order-drawer-thumb" aria-hidden="true">
                                {line.item.imageUrl ? (
                                  <img src={resolveMediaUrl(line.item.imageUrl)} alt="" />
                                ) : (
                                  <span className="material-symbols-outlined">diamond</span>
                                )}
                              </div>
                              <div className="order-drawer-item-info">
                                <div className="order-drawer-item-top">
                                  <div>
                                    <strong>{line.item.name}</strong>
                                    <small>{line.item.sku} · {currency(unitPrice, line.item.currency)} c/u</small>
                                  </div>
                                  <button
                                    type="button"
                                    className="order-drawer-remove"
                                    onClick={() => updateQuantity(line.item.id, 0)}
                                    aria-label={`Quitar ${line.item.name}`}
                                  >
                                    <span className="material-symbols-outlined" aria-hidden="true">delete</span>
                                  </button>
                                </div>
                                <div className="order-drawer-item-bottom">
                                  <div className="order-drawer-stepper">
                                    <button
                                      type="button"
                                      onClick={() => updateQuantity(line.item.id, line.quantity - 1)}
                                      aria-label="Disminuir cantidad"
                                    >
                                      −
                                    </button>
                                    <span>{line.quantity}</span>
                                    <button
                                      type="button"
                                      onClick={() => updateQuantity(line.item.id, line.quantity + 1)}
                                      disabled={line.quantity >= line.item.availableQuantity}
                                      aria-label="Aumentar cantidad"
                                    >
                                      +
                                    </button>
                                  </div>
                                  <strong className="order-drawer-line-total">
                                    {currency(unitPrice * line.quantity, line.item.currency)}
                                  </strong>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </div>

                      <div className="order-drawer-card">
                        <label className="order-drawer-field">
                          <span>Notas del pedido (opcional)</span>
                          <textarea
                            rows={2}
                            maxLength={250}
                            value={orderNotes}
                            onChange={(event) => {
                              setOrderNotes(event.target.value);
                              setIdempotencyKey(createIdempotencyKey());
                            }}
                            placeholder="Ej. Medida, grabado o referencia"
                          />
                        </label>
                        {quoteLoading && <p className="order-drawer-hint">Validando disponibilidad y cotización…</p>}
                        {quoteError && <p className="form-error" role="alert">{quoteError}</p>}
                        {quoteConflict && <p className="form-error" role="alert">{quoteConflict}</p>}
                        {checkoutError && <p className="form-error" role="alert">{checkoutError}</p>}
                      </div>
                    </>
                  )}
                </>
              )}

              {drawerStep === 'confirmed' && lastCreatedSale && (
                <>
                  <div className="order-drawer-card order-drawer-confirmed">
                    <div className="order-drawer-card-head">
                      <span className="material-symbols-outlined" aria-hidden="true">check_circle</span>
                      <strong>Pedido {lastCreatedSale.handoffCode} registrado</strong>
                    </div>
                    <p>Presenta este folio en Caja {brandName} para liquidar y entregar las piezas.</p>
                    <div className="order-drawer-confirm-grid">
                      <div>
                        <small>Folio</small>
                        <strong>{lastCreatedSale.handoffCode}</strong>
                      </div>
                      <div>
                        <small>Total a pagar</small>
                        <strong>{currency(lastCreatedSale.totalAmount, lastCreatedSale.currency)}</strong>
                      </div>
                      <div>
                        <small>Cliente</small>
                        <strong>{lastCreatedSale.customerName || 'Sin especificar'}</strong>
                      </div>
                      <div>
                        <small>Modalidad</small>
                        <strong>Entrega local en ciudad</strong>
                      </div>
                      <div>
                        <small>Reserva vigente hasta</small>
                        <strong>{formatDateTime(lastCreatedSale.expiresAt)}</strong>
                      </div>
                    </div>
                    <div className="order-drawer-confirm-actions">
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => copyHandoffCode(lastCreatedSale.handoffCode)}
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">content_copy</span>
                        {copiedCode === lastCreatedSale.handoffCode ? 'Folio copiado' : `Copiar ${lastCreatedSale.handoffCode}`}
                      </button>
                    </div>
                  </div>

                  <div
                    className="order-drawer-card"
                    style={{ alignItems: 'center', textAlign: 'center', gap: 10 }}
                  >
                    <strong style={{ fontSize: '.88rem' }}>Código QR del pedido</strong>
                    <div
                      style={{
                        padding: 14,
                        background: '#ffffff',
                        borderRadius: 12,
                        border: '1px solid var(--border)',
                        display: 'inline-flex',
                      }}
                    >
                      <QRCodeSVG
                        value={lastCreatedSale.handoffCode}
                        size={176}
                        level="M"
                      />
                    </div>
                    <small style={{ color: 'var(--muted-foreground)', fontSize: '.76rem' }}>
                      Escanea este QR en <strong>Mostrador</strong> para cargar la orden <strong>{lastCreatedSale.handoffCode}</strong>
                    </small>
                  </div>
                </>
              )}
            </div>

            <footer className="order-drawer-foot">
              {drawerStep !== 'confirmed' && (
                <>
                  {quoteError && <p className="form-error" role="alert" style={{ margin: '0 0 4px' }}>{quoteError}</p>}
                  {quoteConflict && <p className="form-error" role="alert" style={{ margin: '0 0 4px' }}>{quoteConflict}</p>}
                  {checkoutError && <p className="form-error" role="alert" style={{ margin: '0 0 4px' }}>{checkoutError}</p>}
                  {drawerLoyaltyEstimate?.program?.isActive &&
                    drawerLoyaltyEstimate.estimate &&
                    drawerLoyaltyEstimate.estimate.estimatedPoints > 0 && (
                      <div
                        style={{
                          marginBottom: 8,
                          padding: '8px 10px',
                          borderRadius: 10,
                          border: '1px solid rgba(254, 181, 5, 0.55)',
                          background: 'rgba(254, 181, 5, 0.14)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                          fontSize: '.76rem',
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 800 }}>
                            {drawerLoyaltyEstimate.program.name} · {drawerLoyaltyEstimate.estimate.tierName} (
                            {drawerLoyaltyEstimate.estimate.rewardRatePercent}%)
                          </div>
                          <div style={{ opacity: 0.8, fontSize: '.7rem' }}>
                            Cashback estimado al liquidar en caja (no disponible hasta cobro).
                          </div>
                        </div>
                        <strong style={{ whiteSpace: 'nowrap' }}>
                          +{drawerLoyaltyEstimate.estimate.estimatedPoints.toLocaleString('es-MX')} pts (
                          {currency(drawerLoyaltyEstimate.estimate.estimatedRewardMxn, cartCurrency)})
                        </strong>
                      </div>
                    )}
                  <div className="order-drawer-summary-row">
                    <span>Subtotal</span>
                    <span>{currency(cartTotal, cartCurrency)}</span>
                  </div>
                  <div className="order-drawer-total-row">
                    <strong>Total {cartCurrency}</strong>
                    <strong>{currency(cartTotal, cartCurrency)}</strong>
                  </div>
                </>
              )}
              {drawerStep === 'bag' && (
                cart.length > 0 ? (
                  <button
                    type="button"
                    className="order-drawer-submit"
                    disabled={submittingSale}
                    onClick={() => void handlePrepareOrder()}
                  >
                    {submittingSale ? 'Registrando…' : `Confirmar pedido (${currency(cartTotal, cartCurrency)})`}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="order-drawer-submit"
                    onClick={() => {
                      setIsOrderDrawerOpen(false);
                      selectSection('catalog');
                    }}
                  >
                    Explorar catálogo
                  </button>
                )
              )}
              {drawerStep === 'confirmed' && (
                <div className="order-drawer-foot-actions">
                  <button
                    type="button"
                    className="order-drawer-back"
                    onClick={() => {
                      setIsOrderDrawerOpen(false);
                      selectSection('sales');
                    }}
                  >
                    Mis ventas
                  </button>
                  <button
                    type="button"
                    className="order-drawer-submit"
                    onClick={() => setIsOrderDrawerOpen(false)}
                  >
                    Listo
                  </button>
                </div>
              )}
            </footer>
          </aside>
        </div>
      )}
      {qrOrderToShow && (
        <div className="cared-modal-backdrop" onClick={() => setQrOrderToShow(null)} role="presentation">
          <div
            className="cared-modal"
            style={{ width: 'min(360px, 92vw)', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-qr-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="cared-modal-head" style={{ width: '100%' }}>
              <h3 id="order-qr-modal-title">QR · {qrOrderToShow.handoffCode}</h3>
              <button type="button" onClick={() => setQrOrderToShow(null)} aria-label="Cerrar QR">✕</button>
            </div>
            <div
              style={{
                padding: 14,
                background: '#ffffff',
                borderRadius: 12,
                border: '1px solid var(--border)',
                display: 'inline-flex',
              }}
            >
              <QRCodeSVG value={qrOrderToShow.handoffCode} size={190} level="M" />
            </div>
            <p style={{ margin: 0, fontSize: '.82rem' }}>
              <strong>{qrOrderToShow.customerName || 'Cliente'}</strong> · {currency(qrOrderToShow.totalAmount, qrOrderToShow.currency)}
            </p>
            <small className="cared-sub">
              Escanea este código en Mostrador para cobrar el pedido.
            </small>
          </div>
        </div>
      )}

      <ResellerQRScannerModal
        isOpen={isQrScannerOpen}
        onClose={() => setIsQrScannerOpen(false)}
        onDetected={(code) => {
          setMostradorQrCode(code);
          setIsMostradorDrawerOpen(true);
        }}
      />
    </div>
  );
}

class ResellerErrorBoundary extends Component<
  { children: ReactNode; onSignOut: () => void },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <main className="login-shell">
          <section className="login-card" role="alert">
            <div className="brand-lockup">
              <p className="eyebrow">CARED</p>
              <span aria-hidden="true" />
              <p className="brand-subtitle">REVENDEDORES</p>
            </div>
            <h1>No fue posible mostrar el panel</h1>
            <p className="form-error">{this.state.error.message || 'Ocurrió un error al renderizar el portal.'}</p>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => this.setState({ error: null })}>
                Reintentar
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  this.setState({ error: null });
                  this.props.onSignOut();
                }}
              >
                Cerrar sesión
              </button>
            </div>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}

export default function App() {
  const [profile, setProfile] = useState<ResellerProfile | null>(null);
  const [checkingSession, setCheckingSession] = useState(Boolean(resellerSession.getToken()));

  useEffect(() => {
    if (!resellerSession.getToken()) return;
    void getResellerProfile()
      .then((loaded) => {
        if (loaded && typeof loaded === 'object' && 'id' in loaded) {
          setProfile(loaded);
        } else {
          resellerSession.clear();
        }
      })
      .catch(() => resellerSession.clear())
      .finally(() => setCheckingSession(false));
  }, []);

  const signOut = () => {
    resellerSession.clear();
    window.history.replaceState(null, '', '#home');
    setProfile(null);
  };

  if (checkingSession) {
    return <main className="login-shell"><p className="empty-state">Cargando sesión…</p></main>;
  }

  return profile ? (
    <ResellerErrorBoundary onSignOut={signOut}>
      <ResellerHome profile={profile} onSignOut={signOut} />
    </ResellerErrorBoundary>
  ) : (
    <LoginForm
      onAuthenticated={(nextProfile) => {
        window.history.replaceState(null, '', '#home');
        setProfile(nextProfile);
      }}
    />
  );
}
