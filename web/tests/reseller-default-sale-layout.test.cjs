const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '..', '..');
const appSource = fs.readFileSync(path.join(rootDir, 'reseller-web/src/App.tsx'), 'utf8');
const cssSource = fs.readFileSync(path.join(rootDir, 'reseller-web/src/styles.css'), 'utf8');

test('Revendedores opens Orden para caja by default', () => {
  assert.match(appSource, /return match \? match\.id : 'cart'/);
  assert.match(appSource, /window\.history\.replaceState\(null, '', '#venta'\)/);
});

test('closed reseller menu does not reserve a sidebar column', () => {
  assert.match(cssSource, /\.reseller-layout\s*\{[^}]*padding-left:\s*0/s);
  assert.match(cssSource, /\.nav-rail\s*\{[^}]*width:\s*auto[^}]*border-right:\s*0/s);
  assert.match(cssSource, /\.nav-rail-brand[^}]*display:\s*none/s);
  assert.match(cssSource, /\.nav-rail-links[^}]*display:\s*none/s);
  assert.match(cssSource, /\.nav-rail-bottom[^}]*display:\s*none/s);
  assert.match(cssSource, /\.app-shell\s*\{[^}]*width:\s*calc\(100% - 48px\)[^}]*max-width:\s*none/s);
});
