const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const header = fs.readFileSync(path.join(root, 'src/components/Header.tsx'), 'utf8');
const ordersService = fs.readFileSync(path.join(root, 'src/services/orders.service.ts'), 'utf8');

test('header autocomplete uses a cached lightweight search index', () => {
  assert.match(header, /OrdersService\.getSearchIndex\(\)/);
  assert.match(header, /OrdersService\.getSearchIndex\(true\)/);
  assert.match(header, /isSearchIndexLoading && allOrders\.length === 0/);
  assert.match(ordersService, /\/kanban\/orders\/search-index/);
  assert.match(ordersService, /searchIndexRequest/);
  assert.match(ordersService, /if \(searchIndexCache\) return searchIndexCache/);
});
