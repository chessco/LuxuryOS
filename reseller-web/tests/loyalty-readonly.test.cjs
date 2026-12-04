const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
const api = fs.readFileSync(path.join(root, 'src/services/api.ts'), 'utf8');
const types = fs.readFileSync(path.join(root, 'src/types.ts'), 'utf8');

test('40 Aniversario is a reseller read-only loyalty view', () => {
  assert.match(app, /id: 'loyalty'.*label: '40 Aniversario'.*hash: '#40-aniversario'/);
  assert.match(api, /api\.get<ResellerLoyaltyResponse>\('\/reseller\/loyalty'\)/);
  assert.match(app, /Nivel actual/);
  assert.match(app, /Puntos disponibles/);
  assert.match(app, /Progreso al siguiente nivel/);
  assert.match(app, /Historial de puntos/);
  assert.match(types, /interface ResellerLoyaltyResponse/);
  assert.doesNotMatch(app, /Guardar programa|Agregar categor[ií]a|Ajuste manual|Otorgar puntos/i);
});

test('reseller loyalty contains no prohibited reference brand', () => {
  const prohibitedBrand = new RegExp(['vie', 'ska'].join(''), 'i');
  assert.doesNotMatch(`${app}\n${api}\n${types}`, prohibitedBrand);
});
