const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const webDir = path.resolve(__dirname, '..');
const appSrc = fs.readFileSync(path.join(webDir, 'src', 'App.tsx'), 'utf8');
const sidebarSrc = fs.readFileSync(path.join(webDir, 'src', 'components', 'Sidebar.tsx'), 'utf8');
const pageSrc = fs.readFileSync(path.join(webDir, 'src', 'pages', 'InventarioVivo.tsx'), 'utf8');

test('La ruta /pos/inventario-vivo está protegida para TENANT_ADMIN y SYSTEM_ADMIN', () => {
    assert.match(appSrc, /import InventarioVivo from '\.\/pages\/InventarioVivo';/);
    assert.match(
        appSrc,
        /<Route path="\/pos\/inventario-vivo" element=\{\s*<RoleRedirect allowedRoles=\{\['TENANT_ADMIN', 'SYSTEM_ADMIN'\]\} redirectTo="\/pos">\s*<InventarioVivo \/>\s*<\/RoleRedirect>\s*\} \/>/
    );
});

test('Sidebar incluye Inventario en Vivo en POS y lo oculta a roles no admin', () => {
    assert.match(sidebarSrc, /name:\s*'Inventario en Vivo'/);
    assert.match(sidebarSrc, /path:\s*'\/pos\/inventario-vivo'/);
    assert.match(sidebarSrc, /item\.path !== '\/pos\/inventario-vivo'/);
});

test('InventarioVivo incluye catálogo/costos, escáner SKU, CSV y marca Cared Joyería', () => {
    assert.match(pageSrc, /Inventario y Costos/);
    assert.match(pageSrc, /Catálogo y Costos/);
    assert.match(pageSrc, /Recibir por SKU \(Escáner\)/);
    assert.match(pageSrc, /Excel \/ CSV: Exportar \/ Importar/);
    assert.match(pageSrc, /\/commerce\/products\/\$\{product\.id\}\/movements/);
    assert.match(pageSrc, /Cared Joyería/);
    assert.doesNotMatch(pageSrc, /Vieska/i);
});
