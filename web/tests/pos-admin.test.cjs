const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '../..');
const posAdminSource = fs.readFileSync(path.join(rootDir, 'web/src/pages/PosAdmin.tsx'), 'utf8');
const appSource = fs.readFileSync(path.join(rootDir, 'web/src/App.tsx'), 'utf8');
const sidebarSource = fs.readFileSync(path.join(rootDir, 'web/src/components/Sidebar.tsx'), 'utf8');

test('Admin POS route and sidebar entry are restricted to TENANT_ADMIN and SYSTEM_ADMIN', () => {
  assert.match(
    appSource,
    /<Route path="\/pos\/admin" element=\{\s*<RoleRedirect allowedRoles=\{\['TENANT_ADMIN', 'SYSTEM_ADMIN'\]\} redirectTo="\/pos">\s*<PosAdmin \/>/,
  );
  assert.match(sidebarSource, /name:\s*'Admin POS'[\s\S]*path:\s*'\/pos\/admin'/);
  assert.match(sidebarSource, /item\.path !== '\/pos\/admin'/);
});

test('PosAdmin renders Cared sales/profit KPIs, 7-day chart, category profitability, and CSV export', () => {
  assert.match(posAdminSource, /Reportes de ventas y ganancias/);
  assert.match(posAdminSource, /\/commerce\/products/);
  assert.match(posAdminSource, /\/commerce\/sales/);
  assert.match(posAdminSource, /Ingresos vs\. Ganancia diaria/);
  assert.match(posAdminSource, /Rentabilidad por categoría/);
  assert.match(posAdminSource, /Productos más vendidos y margen unitario/);
  assert.match(posAdminSource, /Descargar CSV/);
  assert.match(posAdminSource, /pos_show_orders_grid/);
  assert.ok(!/Vieska/i.test(posAdminSource), 'PosAdmin must not reference Vieska');
});

test('PosSales hides orders grid by default and respects pos_show_orders_grid', () => {
  const posSalesSource = fs.readFileSync(path.join(rootDir, 'web/src/pages/PosSales.tsx'), 'utf8');
  assert.match(posSalesSource, /useState\(false\).*showPosOrdersGrid|showPosOrdersGrid, setShowPosOrdersGrid\] = useState\(false\)/);
  assert.match(posSalesSource, /pos_show_orders_grid === 'true'/);
});
