const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const webDir = path.resolve(__dirname, '..');
const qrSrc = fs.readFileSync(path.join(webDir, 'src', 'components', 'orders', 'QRScannerModal.tsx'), 'utf8');
const ordersSvcSrc = fs.readFileSync(path.join(webDir, '..', 'api', 'src', 'orders', 'orders.service.ts'), 'utf8');

test('QRScannerModal muestra control de workflow para TENANT_ADMIN y SYSTEM_ADMIN', () => {
    assert.match(qrSrc, /isTenantAdmin = user\?\.role === 'TENANT_ADMIN' \|\| user\?\.role === 'SYSTEM_ADMIN'/);
    assert.match(qrSrc, /Control de Workflow \(Admin\)/);
    assert.match(qrSrc, /Status actual:/);
    assert.match(qrSrc, /Avanzar al siguiente paso:/);
    assert.match(qrSrc, /Mover a paso anterior o posterior/);
    assert.match(qrSrc, /OrdersService\.moveOrder\(foundOrder\.id, targetStepId\)/);
});

test('orders.service.ts limpia deliveredAt al retroceder desde DELIVERED', () => {
    assert.match(ordersSvcSrc, /deliveredAt:\s*isDeliveredTarget \? \(order\.deliveredAt \|\| new Date\(\)\) : null/);
});
