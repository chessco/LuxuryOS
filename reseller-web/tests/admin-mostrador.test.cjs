const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const resellerDir = path.resolve(__dirname, '..');
const appSrc = fs.readFileSync(path.join(resellerDir, 'src', 'App.tsx'), 'utf8');
const mostradorSrc = fs.readFileSync(path.join(resellerDir, 'src', 'components', 'ResellerMostradorView.tsx'), 'utf8');
const adminSrc = fs.readFileSync(path.join(resellerDir, 'src', 'components', 'ResellerAdminView.tsx'), 'utf8');

test('reseller-web expone Mostrador y Admin solo para TENANT_ADMIN y SYSTEM_ADMIN', () => {
  assert.match(appSrc, /id: 'mostrador'.*adminOnly: true/);
  assert.match(appSrc, /id: 'admin'.*adminOnly: true/);
  assert.match(appSrc, /onClick=\{\(\) => selectSection\('mostrador'\)\}>Mostrador<\/button>/);
  assert.match(appSrc, /onClick=\{\(\) => selectSection\('admin'\)\}>Admin<\/button>/);
  assert.match(appSrc, /profile\.role === 'TENANT_ADMIN' \|\| profile\.role === 'SYSTEM_ADMIN'/);
});

test('ResellerMostradorView y ResellerAdminView conservan marca Cared sin referencias a Vieska', () => {
  assert.match(mostradorSrc, /Mostrador Touch Cared Joyería/);
  assert.match(mostradorSrc, /Corte Diario/);
  assert.match(adminSrc, /ADMIN CARED/);
  assert.match(adminSrc, /id: 'reports', label: 'Reportes de Ventas'[\s\S]*?id: 'loyalty', label: '40 Aniversario'/);
  assert.match(adminSrc, /Para revendedores/);
  assert.match(adminSrc, /Inventario y Costos/);
  assert.match(adminSrc, /Portada, banners y promociones/);
  assert.doesNotMatch(mostradorSrc, /Vieska/i);
  assert.doesNotMatch(adminSrc, /Vieska/i);
});
