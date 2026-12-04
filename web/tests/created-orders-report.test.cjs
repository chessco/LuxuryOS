const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

test('admin created-orders report is routed and linked from Reports', () => {
  const app = read('src/App.tsx');
  const sidebar = read('src/components/Sidebar.tsx');

  assert.match(app, /CreatedOrdersReport/);
  assert.match(app, /path="\/reports\/created-orders"/);
  assert.match(app, /allowedRoles=\{\['TENANT_ADMIN', 'SYSTEM_ADMIN'\]\}/);
  assert.match(sidebar, /Órdenes Creadas/);
  assert.match(sidebar, /\/reports\/created-orders/);
});

test('CSV export neutralizes spreadsheet formulas after leading spaces or controls', () => {
  const page = read('src/pages/CreatedOrdersReport.tsx');

  assert.match(page, /DANGEROUS_CSV_PREFIX/);
  assert.match(page, /\\u0000-\\u0020/);
  assert.match(page, /\[=\+\\-@\]/);
  assert.match(page, /`'\$\{text\}`/);
});

test('created-orders report uses server filters and exposes audit data and CSV', () => {
  const page = read('src/pages/CreatedOrdersReport.tsx');
  const service = read('src/services/created-orders-report.service.ts');

  assert.match(service, /\/kanban\/reports\/created-orders/);
  assert.match(service, /params/);
  assert.match(page, /CreatedOrdersReportService\.getAll/);
  assert.match(page, /from/);
  assert.match(page, /to/);
  assert.match(page, /recordStatus/);
  assert.match(page, /createdBy/);
  assert.match(page, /pieces/);
  assert.match(page, /Exportar CSV/);
  assert.match(page, /URL\.createObjectURL/);
  assert.match(page, /Órdenes activas/);
  assert.match(page, /Órdenes borradas/);
});
