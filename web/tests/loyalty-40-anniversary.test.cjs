const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
const sidebar = fs.readFileSync(path.join(root, 'src/components/Sidebar.tsx'), 'utf8');
const pagePath = path.join(root, 'src/pages/Loyalty40Anniversary.tsx');
const servicePath = path.join(root, 'src/services/loyalty.service.ts');

test('40 Aniversario admin route is available to TENANT_ADMIN and SYSTEM_ADMIN', () => {
  assert.match(app, /path="\/pos\/loyalty"[\s\S]*allowedRoles=\{\['TENANT_ADMIN', 'SYSTEM_ADMIN'\]\}/);
  assert.match(sidebar, /40 Aniversario[\s\S]*\/pos\/loyalty/);
  assert.match(sidebar, /user\.role !== 'TENANT_ADMIN' && user\.role !== 'SYSTEM_ADMIN'[\s\S]*\/pos\/loyalty/);
});

test('40 Aniversario page supports configuration, tiers, members and adjustments', () => {
  const page = fs.readFileSync(pagePath, 'utf8');
  const service = fs.readFileSync(servicePath, 'utf8');
  for (const label of ['Economía de puntos', 'Niveles de lealtad', 'Simulador de recompensas', 'Cuentas de lealtad', 'Motivo del ajuste', 'Silver', 'Gold', 'Black Diamond']) {
    assert.match(page, new RegExp(label));
  }
  assert.match(service, /\/commerce\/loyalty/);
  assert.match(service, /Idempotency-Key/);
});

test('new loyalty UI contains no external project branding', () => {
  const forbidden = ['v', 'i', 'e', 's', 'k', 'a'].join('');
  const posSales = fs.readFileSync(path.join(root, 'src/pages/PosSales.tsx'), 'utf8');
  const content = [app, sidebar, fs.readFileSync(pagePath, 'utf8'), fs.readFileSync(servicePath, 'utf8'), posSales].join('\n').toLowerCase();
  assert.equal(content.includes(forbidden), false);
});

test('Caja POS queries loyalty eligibility and sends loyaltyPointsToRedeem atomically on settle', () => {
  const service = fs.readFileSync(servicePath, 'utf8');
  const posSales = fs.readFileSync(path.join(root, 'src/pages/PosSales.tsx'), 'utf8');
  assert.match(service, /\/commerce\/loyalty\/sales\/\$\{encodeURIComponent\(saleId\)\}\/eligibility/);
  assert.match(posSales, /LoyaltyService\.getSaleEligibility/);
  assert.match(posSales, /loyaltyPointsToRedeem/);
  assert.match(posSales, /40 Aniversario/);
  assert.match(posSales, /<Loyalty40Anniversary embedded \/>/);
});
