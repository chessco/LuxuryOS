const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '../..');
const mostradorSource = fs.readFileSync(path.join(rootDir, 'web/src/pages/Mostrador.tsx'), 'utf8');
const appSource = fs.readFileSync(path.join(rootDir, 'web/src/App.tsx'), 'utf8');
const sidebarSource = fs.readFileSync(path.join(rootDir, 'web/src/components/Sidebar.tsx'), 'utf8');

test('Mostrador kiosk is routed and exposed in POS sidebar for counter operators', () => {
  assert.match(appSource, /path="\/mostrador"/);
  assert.match(appSource, /<Mostrador \/>/);
  assert.match(sidebarSource, /name:\s*'Mostrador'[\s\S]*path:\s*'\/mostrador'/);
  assert.match(sidebarSource, /item\.path !== '\/pos' && item\.path !== '\/mostrador'/);
});

test('Mostrador kiosk renders Cared jewelry catalog, ticket, payment methods, and Corte Diario', () => {
  assert.match(mostradorSource, /Mostrador Touch Cared/);
  assert.match(mostradorSource, /\/commerce\/catalog/);
  assert.match(mostradorSource, /\/commerce\/sales/);
  assert.match(mostradorSource, /Idempotency-Key/);
  assert.match(mostradorSource, /Ticket actual/);
  assert.match(mostradorSource, /Corte Diario/);
  assert.match(mostradorSource, /Efectivo/);
  assert.match(mostradorSource, /Tarjeta/);
  assert.match(mostradorSource, /Transfer\./);
  assert.ok(!/Vieska/i.test(mostradorSource), 'Mostrador must not reference Vieska');
});
