const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '../..');
const commSource = fs.readFileSync(path.join(rootDir, 'web/src/pages/PosCommissions.tsx'), 'utf8');
const appSource = fs.readFileSync(path.join(rootDir, 'web/src/App.tsx'), 'utf8');
const sidebarSource = fs.readFileSync(path.join(rootDir, 'web/src/components/Sidebar.tsx'), 'utf8');

test('PosCommissions route and sidebar entry are restricted to TENANT_ADMIN and SYSTEM_ADMIN', () => {
  assert.match(
    appSource,
    /<Route path="\/pos\/commissions" element=\{\s*<RoleRedirect allowedRoles=\{\['TENANT_ADMIN', 'SYSTEM_ADMIN'\]\} redirectTo="\/pos">\s*<PosCommissions \/>/,
  );
  assert.match(sidebarSource, /name:\s*'Comisiones'[\s\S]*path:\s*'\/pos\/commissions'/);
  assert.match(sidebarSource, /item\.path !== '\/pos\/commissions'/);
});

test('PosCommissions opens with Para revendedores tab first, followed by Empleados, Por código, and Detalle por pedido', () => {
  assert.match(commSource, /useState<CommissionTab>\('RESELLERS'\)/);
  const idxResellers = commSource.indexOf("id: 'RESELLERS'");
  const idxEmployees = commSource.indexOf("id: 'EMPLOYEES'");
  const idxCodes = commSource.indexOf("id: 'CODES'");
  const idxDetails = commSource.indexOf("id: 'DETAILS'");
  assert.ok(
    idxResellers > 0 && idxEmployees > idxResellers && idxCodes > idxEmployees && idxDetails > idxCodes,
    'Para revendedores must be the first tab',
  );
  assert.match(commSource, /Exportar nómina CSV/);
  assert.ok(!/Vieska/i.test(commSource), 'PosCommissions must not reference Vieska');
});
