const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '../..');
const promoSource = fs.readFileSync(path.join(rootDir, 'web/src/pages/PromoCodes.tsx'), 'utf8');
const appSource = fs.readFileSync(path.join(rootDir, 'web/src/App.tsx'), 'utf8');
const sidebarSource = fs.readFileSync(path.join(rootDir, 'web/src/components/Sidebar.tsx'), 'utf8');

test('PromoCodes route and sidebar entry are restricted to TENANT_ADMIN and SYSTEM_ADMIN', () => {
  assert.match(
    appSource,
    /<Route path="\/pos\/promos" element=\{\s*<RoleRedirect allowedRoles=\{\['TENANT_ADMIN', 'SYSTEM_ADMIN'\]\} redirectTo="\/pos">\s*<PromoCodes \/>/,
  );
  assert.match(sidebarSource, /name:\s*'Códigos Promo'[\s\S]*path:\s*'\/pos\/promos'/);
  assert.match(sidebarSource, /item\.path !== '\/pos\/promos'/);
});

test('PromoCodes renders Cared promo creator, inventory rotation filter, 40 Aniversario points, and commissions without Vieska or shipping', () => {
  assert.match(promoSource, /Creador de códigos promocionales/);
  assert.match(promoSource, /pos_promo_codes/);
  assert.match(promoSource, /Tiempo mínimo en inventario \(rotación\)/);
  assert.match(promoSource, /Beneficios de puntos 40 Aniversario/);
  assert.match(promoSource, /Asignación de comisiones por venta/);
  assert.match(promoSource, /Códigos promocionales registrados/);
  assert.ok(!/Vieska/i.test(promoSource), 'PromoCodes must not reference Vieska');
  assert.ok(!/Envío nacional/i.test(promoSource), 'PromoCodes must not include national shipping');
});
