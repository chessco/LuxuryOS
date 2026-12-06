import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTheme } from '../context/ThemeContext';
import { useTenantBranding } from '../context/TenantBrandingContext';
import api from '../services/api';

interface SidebarProps {
    onLogout: () => void;
    isOpen: boolean;
    onClose: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({ onLogout, isOpen, onClose }) => {
    const location = useLocation();
    const pathname = location.pathname;
    const user = JSON.parse(localStorage.getItem('user') || '{}');
    const userName = user.name || user.email || 'Usuario';
    const atelierSettings = JSON.parse(localStorage.getItem('atelier_settings') || '{}');
    const { branding } = useTenantBranding();
    const atelierName = atelierSettings.name || branding.name || 'LuxuryOS';
    const { variant, mode, toggleMode } = useTheme();
    const [isCreditMenuOpen, setIsCreditMenuOpen] = useState(false);
    const [isInventoryMenuOpen, setIsInventoryMenuOpen] = useState(false);
    const [isQueueMenuOpen, setIsQueueMenuOpen] = useState(false);
    const [isPosMenuOpen, setIsPosMenuOpen] = useState(false);
    const [isReportsMenuOpen, setIsReportsMenuOpen] = useState(false);
    const [tenants, setTenants] = useState<Array<{ id: string; name: string }>>([]);
    const [switchingTenant, setSwitchingTenant] = useState(false);

    useEffect(() => {
        if (user.role !== 'SYSTEM_ADMIN') return;
        let active = true;
        api.get('/auth/tenants')
            .then((res) => {
                if (active && Array.isArray(res.data)) setTenants(res.data);
            })
            .catch(() => {});
        return () => { active = false; };
    }, [user.role]);

    const handleSwitchTenant = async (targetTenantId: string) => {
        if (!targetTenantId || targetTenantId === user.tenantId || switchingTenant) return;
        setSwitchingTenant(true);
        try {
            const res = await api.post('/auth/switch-tenant', { tenantId: targetTenantId });
            if (res.data?.access_token) {
                localStorage.setItem('token', res.data.access_token);
            }
            if (res.data?.user) {
                localStorage.setItem('user', JSON.stringify(res.data.user));
            }
            try {
                sessionStorage.setItem('tenant_manual_override', targetTenantId);
            } catch {}
            window.location.reload();
        } catch {
            setSwitchingTenant(false);
        }
    };
    const userRole = user.role === 'TENANT_ADMIN' 
        ? 'Atelier Manager' 
        : (user.role === 'JOYERO'
            ? 'Joyero (Taller)'
            : (user.role === 'VENDEDOR' 
                ? 'Vendedor' 
                : (user.role === 'TENANT_USER' ? 'Equipo de Ventas' : 'Sistema')));

    const navigation = [
        {
            title: 'Principal',
            items: [
                { name: 'Panel de Control', icon: 'grid_view', path: '/dashboard' },
                { name: 'Asistente Aura', icon: 'auto_awesome', path: '/ai-assistant', highlight: true },
                { name: 'Mensajes', icon: 'forum', path: '/messages' },
            ]
        },
        {
            title: 'Operaciones',
            items: [
                { name: 'Reparaciones', icon: 'handyman', path: '/orders?type=REPAIR' },
                { name: 'Fabricación', icon: 'diamond', path: '/orders?type=MANUFACTURE' },
                { name: 'Diseño', icon: 'draw', path: '/orders?type=DESIGN' },
                { name: 'Laser', icon: 'flare', path: '/orders?type=LASER' },
                { name: 'Cotizaciones', icon: 'request_quote', path: '/quotes' },
                { name: 'Apartados', icon: 'loyalty', path: '/orders?type=LAYAWAY' },
                { name: 'Pedidos', icon: 'receipt_long', path: '/orders' },
                { name: 'Finanzas', icon: 'account_balance_wallet', path: '/finance' },
            ]
        },
        {
            title: 'Crédito',
            items: [
                { name: 'Cartera', icon: 'account_balance_wallet', path: '/pos?workspace=credit' },
                { name: 'Clientes', icon: 'person_search', path: '/clients' },
            ],
        },
        { title: 'POS', items: [
            { name: 'Caja POS', icon: 'point_of_sale', path: '/pos' },
            { name: 'Mostrador', icon: 'storefront', path: '/mostrador' },
            { name: '40 Aniversario', icon: 'workspace_premium', path: '/pos/loyalty' },
            { name: 'Códigos Promo', icon: 'sell', path: '/pos/promos' },
            { name: 'Comisiones', icon: 'payments', path: '/pos/commissions' },
            { name: 'Mostrador y Permisos', icon: 'manage_accounts', path: '/pos/mostrador-permisos' },
            { name: 'Inventario en Vivo', icon: 'inventory_2', path: '/pos/inventario-vivo' },
            { name: 'Banners y Ofertas', icon: 'auto_awesome', path: '/pos/banners-ofertas' },
            { name: 'Admin POS', icon: 'analytics', path: '/pos/admin' },
        ] },
        { title: 'Inventario', items: [
            { name: 'Inventario', icon: 'precision_manufacturing', path: '/inventory' },
            { name: 'Operaciones', icon: 'move_to_inbox', path: '/inventory/operations' },
        ] },
        { title: 'Reportes', items: [
            { name: 'Reporte de Entregas', icon: 'local_shipping', path: '/reports' },
            { name: 'Órdenes Creadas', icon: 'fact_check', path: '/reports/created-orders' },
            { name: 'Terminadas sin Mensaje', icon: 'mark_chat_unread', path: '/reports/ready-without-message' },
            { name: 'Órdenes Borradas', icon: 'delete_sweep', path: '/reports/deleted-orders' },
        ] },
        {
            title: 'Fila y Turnos',
            items: [
                { name: 'Gestión de Turnos', icon: 'reorder', path: '/staff/queue' },
                { name: 'Entregas / Pickup', icon: 'local_shipping', path: '/pickup' },
                { name: 'Pantalla Pública', icon: 'monitor', path: '/screen' },
                { name: 'Kiosko de Turnos', icon: 'sensor_window', path: '/kiosk' },
            ]
        }
    ];

    const isJoyero = 
        user.role === 'JOYERO' || 
        String(user.role || '').toUpperCase() === 'JOYERO' ||
        String(user.email || '').toLowerCase().includes('joyero') ||
        String(user.name || '').toLowerCase().includes('joyero');
    const isAdminOrSystem = !isJoyero && (user.role === 'TENANT_ADMIN' || user.role === 'SYSTEM_ADMIN');
    const isVentaOrJoyero = isJoyero || ['VENDEDOR', 'VENTAS', 'JOYERO', 'TALLER', 'TENANT_USER'].includes(user.role);

    const filteredNavigation = navigation
        .filter(section => {
            // La sección Fila y Turnos solo debe de aparecer para rol ADMIN y SYSTEM
            if (section.title === 'Fila y Turnos' && !isAdminOrSystem) {
                return false;
            }
            return true;
        })
        .map(section => {
        let items = section.items;

        if (isVentaOrJoyero) {
            // En Principal, mantener Mensajes para ventas/taller y ocultar Panel/AI
            if (section.title === 'Principal') {
                items = items.filter(item => item.path === '/messages');
            }
            items = items.filter(item => !item.path.includes('type=LAYAWAY') && item.name !== 'Apartados');
        }

        if (user.role !== 'SYSTEM_ADMIN') {
            items = items.filter(item => item.path !== '/finance');
        }

        if (!isAdminOrSystem) {
            items = items.filter(item => item.path !== '/reports/deleted-orders' && item.path !== '/reports/created-orders' && item.path !== '/reports/ready-without-message');
        }

        // Ocultar Clientes para el Joyero
        if (isJoyero) {
            items = items.filter(item => item.path !== '/clients' && item.name !== 'Clientes');
        }

        // Ocultar Pedidos para usuarios que no sean Admin o System
        if (!isAdminOrSystem) {
            items = items.filter(item => item.path !== '/orders');
            items = items.filter(item => item.path !== '/inventory' && item.path !== '/inventory/operations');
        }

        // Caja POS y Mostrador solo para Admin, System y Vendedor (no Taller/Joyero)
        if (!isAdminOrSystem && user.role !== 'VENDEDOR') {
            items = items.filter(item => item.path !== '/pos' && item.path !== '/mostrador');
        }

        // La administración de 40 Aniversario, Códigos Promo, Comisiones, Mostrador y Permisos, Inventario en Vivo, Banners y Ofertas y Admin POS pertenece a los administradores del tenant y sistema.
        if (user.role !== 'TENANT_ADMIN' && user.role !== 'SYSTEM_ADMIN') {
            items = items.filter(item => item.path !== '/pos/loyalty' && item.path !== '/pos/promos' && item.path !== '/pos/commissions' && item.path !== '/pos/mostrador-permisos' && item.path !== '/pos/inventario-vivo' && item.path !== '/pos/banners-ofertas' && item.path !== '/pos/admin');
        }

        return {
            ...section,
            items
        };
    }).filter(section => section.items.length > 0);

    return (
        <>
            {/* Mobile / Tablet Backdrop Overlay */}
            {isOpen && (
                <div
                    className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 lg:hidden animate-in fade-in duration-300"
                    onClick={onClose}
                />
            )}

            <aside className={`luxury-mobile-drawer
                fixed inset-y-0 left-0 z-50 flex-col border-r border-border bg-sidebar p-4 shadow-2xl transition-all duration-300 ease-in-out shrink-0
                lg:static lg:z-auto lg:shadow-none
                ${isOpen
                    ? 'translate-x-0 flex w-72'
                    : '-translate-x-full hidden w-0 p-0 border-none overflow-hidden pointer-events-none'
                }
            `}>
                <div className={`flex items-center mb-8 px-2 py-4 ${branding.slug === 'fabiola' ? 'relative justify-center' : 'justify-between'}`}>
                    {/* Logo corporativo (blanco): en temas claros se invierte a negro */}
                    <h1 className={`flex items-center ${branding.slug === 'fabiola' ? 'justify-center' : ''}`}>
                        {branding.slug === 'fabiola' ? (
                            <img
                                src="/fabiola-icon.png"
                                alt={atelierName}
                                width={655}
                                height={310}
                                className="h-11 w-auto select-none dark:invert"
                                draggable={false}
                            />
                        ) : branding.logoUrl ? (
                            <img
                                src={branding.logoUrl}
                                alt={atelierName}
                                width={655}
                                height={310}
                                className={
                                    branding.logoUrl === '/fabiola-wordmark.png'
                                        ? 'h-8 w-auto select-none dark:invert'
                                        : 'h-14 w-auto select-none invert dark:invert-0'
                                }
                                draggable={false}
                            />
                        ) : (
                            <span className="text-lg font-black tracking-[0.18em] uppercase text-foreground select-none">
                                {atelierName}
                            </span>
                        )}
                    </h1>
                    {/* Close button for drawer */}
                    <button
                        onClick={onClose}
                        className={`text-muted-foreground hover:text-foreground transition-colors p-1.5 rounded-lg hover:bg-muted ${
                            branding.slug === 'fabiola' ? 'absolute right-2 top-1/2 -translate-y-1/2' : ''
                        }`}
                    >
                        <span className="material-symbols-outlined text-[20px]">close</span>
                    </button>
                </div>

                <nav className="flex flex-col gap-6 flex-1 overflow-y-auto no-scrollbar pb-6">
                    {filteredNavigation.map((section) => (
                        <div key={section.title} className="flex flex-col gap-1">
                            {section.title === 'Crédito' || section.title === 'POS' || section.title === 'Inventario' || section.title === 'Reportes' || section.title === 'Fila y Turnos' ? (
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (section.title === 'Crédito') setIsCreditMenuOpen((open) => !open);
                                        if (section.title === 'POS') setIsPosMenuOpen((open) => !open);
                                        if (section.title === 'Inventario') setIsInventoryMenuOpen((open) => !open);
                                        if (section.title === 'Reportes') setIsReportsMenuOpen((open) => !open);
                                        if (section.title === 'Fila y Turnos') setIsQueueMenuOpen((open) => !open);
                                    }}
                                    aria-expanded={
                                        section.title === 'Crédito'
                                            ? isCreditMenuOpen
                                            : section.title === 'POS'
                                                ? isPosMenuOpen
                                            : section.title === 'Inventario'
                                                ? isInventoryMenuOpen
                                                : section.title === 'Reportes'
                                                    ? isReportsMenuOpen
                                                : isQueueMenuOpen
                                    }
                                    aria-controls={`${section.title.toLowerCase().replaceAll(' ', '-')}-submenu`}
                                    className="mb-2 flex w-full items-center justify-between px-4 text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground/50 hover:text-muted-foreground"
                                >
                                    <span>{section.title}</span>
                                    <span className="material-symbols-outlined text-base" aria-hidden="true">
                                        {(section.title === 'Crédito' && isCreditMenuOpen) ||
                                        (section.title === 'POS' && isPosMenuOpen) ||
                                        (section.title === 'Inventario' && isInventoryMenuOpen) ||
                                        (section.title === 'Reportes' && isReportsMenuOpen) ||
                                        (section.title === 'Fila y Turnos' && isQueueMenuOpen)
                                            ? 'expand_less'
                                            : 'expand_more'}
                                    </span>
                                </button>
                            ) : (
                                <h3 className="px-4 text-[10px] font-black uppercase tracking-widest text-muted-foreground/50 mb-2">
                                    {section.title}
                                </h3>
                            )}
                            <div
                                id={`${section.title.toLowerCase().replaceAll(' ', '-')}-submenu`}
                                className={`flex flex-col gap-1 ${
                                    (section.title === 'Crédito' && !isCreditMenuOpen) ||
                                    (section.title === 'POS' && !isPosMenuOpen) ||
                                    (section.title === 'Inventario' && !isInventoryMenuOpen) ||
                                    (section.title === 'Reportes' && !isReportsMenuOpen) ||
                                    (section.title === 'Fila y Turnos' && !isQueueMenuOpen)
                                        ? 'hidden'
                                        : ''
                                }`}
                            >
                                {section.items.map((item) => {
                                    const isActive = item.path.includes('?')
                                        ? location.search.includes(item.path.split('?')[1])
                                        : pathname === item.path && !location.search;

                                    const activeClass = variant === 'fabiola'
                                        ? 'bg-[#FEB505] text-black font-bold shadow-md'
                                        : variant === 'pitaya'
                                            ? 'bg-foreground text-background shadow-xl scale-[1.02]'
                                            : 'bg-black/5 dark:bg-white/5 text-foreground font-semibold'; // Notion style: clean, flat, subtle

                                    const inactiveClass = 'text-sidebar-foreground hover:bg-black/5 dark:hover:bg-white/5 hover:text-foreground';

                                    const isBoardItem = item.path.includes('type=REPAIR') || item.path.includes('type=MANUFACTURE') || item.path.includes('type=DESIGN') || item.path.includes('type=LASER');

                                    return (
                                        <div key={item.path} className="flex items-center gap-1 group/item">
                                            <Link
                                                to={item.path}
                                                onClick={() => onClose()} // Close on navigate
                                                className={`
                                                    flex-1 flex items-center gap-3 px-3 py-2 rounded-[6px] transition-colors duration-150 relative
                                                    ${isActive ? activeClass : inactiveClass}
                                                    ${item.highlight && !isActive ? 'text-indigo-600 dark:text-indigo-400' : ''}
                                                `}
                                            >
                                                <span className={`material-symbols-outlined text-[20px] transition-transform duration-300 group-hover/item:scale-110 ${item.highlight ? 'icon-fill' : ''}`}>
                                                    {item.icon}
                                                </span>
                                                <p className="text-sm">{item.name}</p>
                                                {item.highlight && !isActive && (
                                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 flex h-2 w-2">
                                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-500 opacity-75"></span>
                                                        <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500"></span>
                                                    </span>
                                                )}
                                            </Link>
                                            {isBoardItem && !isJoyero && (
                                                <Link
                                                    to={`${item.path}&newOrder=true`}
                                                    onClick={() => onClose()}
                                                    title={
                                                        item.path.includes('type=REPAIR') ? "Alta de Reparación" :
                                                        item.path.includes('type=MANUFACTURE') ? "Alta de Fabricación" :
                                                        item.path.includes('type=DESIGN') ? "Alta de Diseño" :
                                                        item.path.includes('type=LASER') ? "Alta de Láser" : "Crear Pedido"
                                                    }
                                                    className="size-8 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10 transition-all shrink-0 active:scale-95"
                                                >
                                                    <span className="material-symbols-outlined text-[18px]">add</span>
                                                </Link>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </nav>

                <div className="mt-auto border-t border-border pt-4 flex flex-col gap-2">
                    {user.role === 'SYSTEM_ADMIN' && tenants.length > 0 && (
                        <div className="px-2 pb-2">
                            <label className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-1">
                                Tenant activo
                            </label>
                            <select
                                aria-label="Cambiar tenant de trabajo"
                                value={user.tenantId || ''}
                                disabled={switchingTenant}
                                onChange={(e) => void handleSwitchTenant(e.target.value)}
                                className="w-full rounded-xl border border-border bg-muted px-3 py-2 text-xs font-semibold text-foreground"
                            >
                                {tenants.map((t) => (
                                    <option key={t.id} value={t.id}>
                                        {t.name}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}
                    <div className="flex items-center gap-2 mb-2 px-2">
                        <button
                            onClick={toggleMode}
                            className="flex-1 flex items-center justify-center gap-2 py-2 rounded-xl bg-muted text-sidebar-foreground hover:text-foreground transition-all text-[10px] font-black uppercase tracking-widest border border-border/50"
                        >
                            <span className="material-symbols-outlined text-sm">
                                {mode === 'light' ? 'dark_mode' : 'light_mode'}
                            </span>
                            {mode === 'light' ? 'Modo Oscuro' : 'Modo Claro'}
                        </button>
                    </div>

                    {user.role !== 'VENDEDOR' && (
                        <Link
                            to="/settings"
                            onClick={() => onClose()}
                            className={`
                                flex items-center gap-3 px-3 py-2 rounded-[6px] transition-colors duration-150
                                ${pathname === '/settings'
                                    ? (variant === 'pitaya' ? 'bg-foreground text-background shadow-xl scale-[1.02]' : 'bg-black/5 dark:bg-white/5 text-foreground font-semibold')
                                    : 'text-sidebar-foreground hover:bg-black/5 dark:hover:bg-white/5 hover:text-foreground'}
                            `}
                        >
                            <span className="material-symbols-outlined text-[20px]">settings</span>
                            <p className="text-sm">Configuración</p>
                        </Link>
                    )}

                    <div
                        className="mt-2 flex items-center gap-3 px-4 py-3 rounded-xl bg-muted/30 group cursor-pointer hover:bg-muted/60 transition-all duration-300 border border-border/20"
                        onClick={onLogout}
                    >
                        <div
                            className="size-10 rounded-full bg-indigo-500/10 text-indigo-500 flex items-center justify-center font-black text-xs ring-2 ring-border shrink-0 uppercase"
                        >
                            {userName.substring(0, 2)}
                        </div>
                        <div className="overflow-hidden flex-1">
                            <p className="truncate text-xs font-bold text-foreground">{userName}</p>
                        </div>
                        <span className="material-symbols-outlined text-muted-foreground text-sm group-hover:text-red-500 transition-colors">logout</span>
                    </div>
                </div>
            </aside>
        </>
    );
};

export default Sidebar;
