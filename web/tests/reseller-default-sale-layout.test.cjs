const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '..', '..');
const appSource = fs.readFileSync(path.join(rootDir, 'reseller-web/src/App.tsx'), 'utf8');
const cssSource = fs.readFileSync(path.join(rootDir, 'reseller-web/src/styles.css'), 'utf8');

test('Revendedores opens Catálogo by default and places Orden de venta between Mostrador and Admin', () => {
  assert.match(appSource, /return match \? match\.id : 'catalog'/);
  assert.match(appSource, /window\.history\.replaceState\(null, '', '#catalogo'\)/);
  assert.match(
    appSource,
    /id:\s*'mostrador'[\s\S]*id:\s*'cart',\s*label:\s*'Orden de venta'[\s\S]*id:\s*'admin'/,
  );
  assert.match(appSource, /id:\s*'catalog',\s*label:\s*'Catálogo',\s*icon:\s*'menu_book'/);
});

test('closed reseller menu does not reserve a sidebar column', () => {
  assert.match(cssSource, /\.reseller-layout\s*\{[^}]*padding-left:\s*0/s);
  assert.match(cssSource, /\.nav-rail\s*\{[^}]*width:\s*auto[^}]*border-right:\s*0/s);
  assert.match(cssSource, /\.nav-rail-brand[^}]*display:\s*none/s);
  assert.match(cssSource, /\.nav-rail-links[^}]*display:\s*none/s);
  assert.match(cssSource, /\.nav-rail-bottom[^}]*display:\s*none/s);
  assert.match(cssSource, /\.app-shell\s*\{[^}]*width:\s*calc\(100% - 48px\)[^}]*max-width:\s*none/s);
});
