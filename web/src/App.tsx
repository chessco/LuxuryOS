import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import AppLayout from './components/AppLayout';
import Dashboard from './pages/Dashboard';
import Orders from './pages/Orders';
import Clients from './pages/Clients';
import Inventory from './pages/Inventory';
import Finance from './pages/Finance';
import AIAssistant from './pages/AIAssistant';
import Settings from './pages/Settings';
import AtelierSettings from './pages/AtelierSettings';
import Login from './pages/Login';
import QueueSettings from './pages/QueueSettings';
import OrderDetail from './pages/OrderDetail';
import Users from './pages/Users';
import Messages from './pages/Messages';
import Kiosk from './pages/Kiosk';
import PublicScreen from './pages/PublicScreen';
import StaffQueue from './pages/StaffQueue';
import Pickup from './pages/Pickup';
import Integrations from './pages/Integrations';
import Reports from './pages/Reports';
import DeletedOrdersReport from './pages/DeletedOrdersReport';
import CreatedOrdersReport from './pages/CreatedOrdersReport';
import ReadyWithoutMessageReport from './pages/ReadyWithoutMessageReport';
import Sidebar from './components/Sidebar';
import PublicOrderTrack from './pages/PublicOrderTrack';
import PublicQueueTrack from './pages/PublicQueueTrack';
import RBACSettings from './pages/RBACSettings';
import { ThemeProvider } from './context/ThemeContext';
import { TenantBrandingProvider } from './context/TenantBrandingContext';
import Quotes from './pages/Quotes';
import PublicQuote from './pages/PublicQuote';
import InventoryOperations from './pages/InventoryOperations';
import PosSales from './pages/PosSales';
import Mostrador from './pages/Mostrador';
import PosAdmin from './pages/PosAdmin';
import PromoCodes from './pages/PromoCodes';
import PosCommissions from './pages/PosCommissions';
import MostradorPermisos from './pages/MostradorPermisos';
import InventarioVivo from './pages/InventarioVivo';
import BannersOfertas from './pages/BannersOfertas';
import WidgetsSettings from './pages/WidgetsSettings';
import PrintersSettings from './pages/PrintersSettings';
import Loyalty40Anniversary from './pages/Loyalty40Anniversary';

const RoleRedirect = ({ children, allowedRoles, redirectTo }: { children: React.ReactNode, allowedRoles: string[], redirectTo: string }) => {
    const user = JSON.parse(localStorage.getItem('user') || '{}');
    const isJoyero = 
        user.role === 'JOYERO' || 
        String(user.role || '').toUpperCase() === 'JOYERO' ||
        String(user.email || '').toLowerCase().includes('joyero') ||
        String(user.name || '').toLowerCase().includes('joyero');
    const effectiveRole = isJoyero ? 'JOYERO' : user.role;
    if (effectiveRole && !allowedRoles.includes(effectiveRole)) {
        return <Navigate to={redirectTo} replace />;
    }
    return <>{children}</>;
};

const OrdersRoute = () => {
    const location = useLocation();
    return new URLSearchParams(location.search).get('type') === 'QUOTE'
        ? <Navigate to="/quotes" replace />
        : <Orders />;
};

function App() {
    const token = localStorage.getItem('token');
    const user = JSON.parse(localStorage.getItem('user') || '{}');
    const isJoyero = 
        user.role === 'JOYERO' || 
        String(user.role || '').toUpperCase() === 'JOYERO' ||
        String(user.email || '').toLowerCase().includes('joyero') ||
        String(user.name || '').toLowerCase().includes('joyero');
    const defaultRoute = "/orders?type=REPAIR";

    return (
        <TenantBrandingProvider>
            <ThemeProvider>
                <Router>
                <Routes>
                    {/* Public Routes */}
                    <Route path="/login" element={<Login />} />
                    <Route path="/track/:id" element={<PublicOrderTrack />} />
                    <Route path="/q/:token" element={<PublicQueueTrack />} />
                    <Route path="/quote/:token" element={<PublicQuote />} />
                    <Route path="/kiosk" element={<Kiosk />} />
                    <Route path="/screen" element={<PublicScreen />} />

                    {/* Authenticated Dashboard / Atelier App */}
                    <Route element={<AppLayout />}>
                        <Route path="/dashboard" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN', 'TENANT_USER']} redirectTo="/orders">
                                <Dashboard />
                            </RoleRedirect>
                        } />
                        <Route path="/orders" element={<OrdersRoute />} />
                        <Route path="/quotes" element={<Quotes />} />
                        <Route path="/orders/:id" element={<OrderDetail />} />
                        <Route path="/clients" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN', 'TENANT_USER', 'VENDEDOR', 'VENTAS']} redirectTo="/orders">
                                <Clients />
                            </RoleRedirect>
                        } />
                        <Route path="/reports" element={<Reports />} />
                        <Route path="/reports/deleted-orders" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/orders">
                                <DeletedOrdersReport />
                            </RoleRedirect>
                        } />
                        <Route path="/reports/created-orders" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/orders">
                                <CreatedOrdersReport />
                            </RoleRedirect>
                        } />
                        <Route path="/reports/ready-without-message" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/orders">
                                <ReadyWithoutMessageReport />
                            </RoleRedirect>
                        } />
                        <Route path="/inventory" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/orders">
                                <Inventory />
                            </RoleRedirect>
                        } />
                        <Route path="/inventory/operations" element={<RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/orders"><InventoryOperations /></RoleRedirect>} />
                        <Route path="/pos" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN', 'VENDEDOR']} redirectTo="/orders">
                                <PosSales />
                            </RoleRedirect>
                        } />
                        <Route path="/mostrador" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN', 'VENDEDOR']} redirectTo="/orders">
                                <Mostrador />
                            </RoleRedirect>
                        } />
                        <Route path="/pos/loyalty" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/pos">
                                <Loyalty40Anniversary />
                            </RoleRedirect>
                        } />
                        <Route path="/pos/admin" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/pos">
                                <PosAdmin />
                            </RoleRedirect>
                        } />
                        <Route path="/pos/promos" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/pos">
                                <PromoCodes />
                            </RoleRedirect>
                        } />
                        <Route path="/pos/commissions" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/pos">
                                <PosCommissions />
                            </RoleRedirect>
                        } />
                        <Route path="/pos/mostrador-permisos" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/pos">
                                <MostradorPermisos />
                            </RoleRedirect>
                        } />
                        <Route path="/pos/inventario-vivo" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/pos">
                                <InventarioVivo />
                            </RoleRedirect>
                        } />
                        <Route path="/pos/banners-ofertas" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/pos">
                                <BannersOfertas />
                            </RoleRedirect>
                        } />
                        <Route path="/finance" element={
                            <RoleRedirect allowedRoles={['SYSTEM_ADMIN']} redirectTo="/orders">
                                <Finance />
                            </RoleRedirect>
                        } />
                        <Route path="/ai-assistant" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN', 'TENANT_USER']} redirectTo="/orders">
                                <AIAssistant />
                            </RoleRedirect>
                        } />
                        <Route path="/settings" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/orders">
                                <Settings />
                            </RoleRedirect>
                        } />
                        <Route path="/settings/atelier" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/orders">
                                <AtelierSettings />
                            </RoleRedirect>
                        } />
                        <Route path="/settings/widgets" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/orders">
                                <WidgetsSettings />
                            </RoleRedirect>
                        } />
                        <Route path="/settings/printers" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/orders">
                                <PrintersSettings />
                            </RoleRedirect>
                        } />
                        <Route path="/settings/users" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/orders">
                                <Users />
                            </RoleRedirect>
                        } />
                        <Route path="/settings/rbac" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/orders">
                                <RBACSettings />
                            </RoleRedirect>
                        } />
                        <Route path="/settings/queue" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/orders">
                                <QueueSettings />
                            </RoleRedirect>
                        } />
                        <Route path="/settings/integrations" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/orders">
                                <Integrations />
                            </RoleRedirect>
                        } />
                        <Route path="/messages" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN', 'TENANT_USER', 'VENDEDOR', 'VENTAS', 'JOYERO', 'TALLER']} redirectTo="/orders">
                                <Messages />
                            </RoleRedirect>
                        } />
                        <Route path="/staff/queue" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/orders">
                                <StaffQueue />
                            </RoleRedirect>
                        } />
                        <Route path="/pickup" element={
                            <RoleRedirect allowedRoles={['TENANT_ADMIN', 'SYSTEM_ADMIN']} redirectTo="/orders">
                                <Pickup />
                            </RoleRedirect>
                        } />
                        <Route path="/" element={<Navigate to={token ? defaultRoute : "/login"} replace />} />
                    </Route>

                    {/* Catch all fallback */}
                    <Route path="*" element={<Navigate to={token ? defaultRoute : "/login"} replace />} />
                </Routes>
            </Router>
        </ThemeProvider>
        </TenantBrandingProvider>
    );
}

export default App;
