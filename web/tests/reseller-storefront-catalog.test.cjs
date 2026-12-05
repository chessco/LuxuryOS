const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '..', '..');
const appSource = fs.readFileSync(path.join(rootDir, 'reseller-web/src/App.tsx'), 'utf8');
const cssSource = fs.readFileSync(path.join(rootDir, 'reseller-web/src/styles.css'), 'utf8');
const heroPath = path.join(rootDir, 'reseller-web/public/images/cared-jewelry-catalog-hero.png');
const apiSource = fs.readFileSync(path.join(rootDir, 'reseller-web/src/services/api.ts'), 'utf8');

test('reseller catalog resolves /uploads/ media URLs against API_URL', () => {
  assert.match(apiSource, /export function resolveMediaUrl/);
  assert.match(apiSource, /url\.startsWith\('\/uploads\/'\)\s*\?\s*`\$\{API_URL\}\$\{url\}`\s*:\s*url/);
  assert.match(appSource, /<img src=\{resolveMediaUrl\(item\.imageUrl\)\}/);
});

test('reseller header uses Pedido button that opens local add-products and Finalizar pedido drawer without shipping', () => {
  assert.match(appSource, /className="store-bag-button" onClick=\{\(\) => \{ setDrawerStep\('bag'\); setIsOrderDrawerOpen\(true\); \}\}/);
  assert.match(appSource, />\s*Pedido\s*<strong>\{cartItemCount\}<\/strong>/);
  assert.match(appSource, /Finalizar pedido/);
  assert.match(appSource, /Pedido registrado/);
  assert.match(appSource, /Agregar producto al pedido/);
  assert.ok(!/Envío nacional/i.test(appSource), 'drawer must not include shipping charges');
  assert.ok(!/Vieska/i.test(appSource), 'drawer must not reference Vieska');
});

test('reseller catalog exposes a functional ecommerce storefront', () => {
  assert.match(appSource, /className="store-quick-nav"/);
  assert.match(appSource, /selectSection\('catalog'\)/);
  assert.match(appSource, /selectSection\('inventory'\)/);
  assert.match(appSource, /selectSection\('sales'\)/);
  assert.match(appSource, /className="store-bag-button"/);
  assert.match(appSource, /Joyería que convierte cada recomendación en una venta/);
  assert.match(appSource, /document\.getElementById\('catalog-products'\)/);
  assert.match(appSource, /Reserva por 30 min/);
  assert.ok(fs.statSync(heroPath).size > 100_000, 'hero image should be a real local asset');
});

test('storefront adapts hero and benefits for mobile', () => {
  assert.match(cssSource, /\.storefront-hero\s*\{/);
  assert.match(cssSource, /\.storefront-benefits\s*\{/);
  assert.match(cssSource, /@media \(max-width: 660px\)[\s\S]*\.storefront-hero-copy/);
  assert.match(cssSource, /@media \(max-width: 660px\)[\s\S]*\.storefront-benefits \{ grid-template-columns: 1fr/);
});
