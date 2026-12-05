const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const webDir = path.resolve(__dirname, '..');
const appSrc = fs.readFileSync(path.join(webDir, 'src', 'App.tsx'), 'utf8');
const sidebarSrc = fs.readFileSync(path.join(webDir, 'src', 'components', 'Sidebar.tsx'), 'utf8');
const pageSrc = fs.readFileSync(path.join(webDir, 'src', 'pages', 'MostradorPermisos.tsx'), 'utf8');

test('La ruta /pos/mostrador-permisos está protegida para TENANT_ADMIN y SYSTEM_ADMIN', () => {
    assert.match(appSrc, /import MostradorPermisos from '\.\/pages\/MostradorPermisos';/);
    assert.match(
        appSrc,
        /<Route path="\/pos\/mostrador-permisos" element=\{\s*<RoleRedirect allowedRoles=\{\['TENANT_ADMIN', 'SYSTEM_ADMIN'\]\} redirectTo="\/pos">\s*<MostradorPermisos \/>\s*<\/RoleRedirect>\s*\} \/>/
    );
});

test('Sidebar incluye Mostrador y Permisos en POS y lo oculta a roles no admin', () => {
    assert.match(sidebarSrc, /name:\s*'Mostrador y Permisos'/);
    assert.match(sidebarSrc, /path:\s*'\/pos\/mostrador-permisos'/);
    assert.match(sidebarSrc, /item\.path !== '\/pos\/mostrador-permisos'/);
});

test('MostradorPermisos incluye corte diario WhatsApp, cuentas de mostrador y marca Cared Joyería', () => {
    assert.match(pageSrc, /Abrir Kiosko Mostrador/);
    assert.match(pageSrc, /pos_mostrador_wa_config/);
    assert.match(pageSrc, /pos_mostrador_accounts/);
    assert.match(pageSrc, /Enviar corte de hoy ahora/);
    assert.match(pageSrc, /Crear cuenta de mostrador/);
    assert.match(pageSrc, /Dirección Cared/);
    assert.match(pageSrc, /Resumen Diario de Ventas Cared/);
    assert.doesNotMatch(pageSrc, /Vieska/i);
});
