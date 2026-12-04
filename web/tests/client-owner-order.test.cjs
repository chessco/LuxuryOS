const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ordersPagePath = path.resolve(__dirname, '../src/pages/Orders.tsx');
const orderDetailPath = path.resolve(__dirname, '../src/pages/OrderDetail.tsx');
const ordersServicePath = path.resolve(__dirname, '../../api/src/orders/orders.service.ts');

test('Orders.tsx adds mandatory Cliente de combo for VENDEDOR and TENANT_ADMIN before Piezas', () => {
    const source = fs.readFileSync(ordersPagePath, 'utf8');

    assert.match(source, /r === 'VENDEDOR' \|\| r === 'TENANT_ADMIN'/);
    assert.match(source, /id="client-owner"/);
    assert.match(source, /name="clientOwner"/);
    assert.match(source, /Cliente de <span className="text-red-500">\*<\/span>/);
    assert.match(source, /failValidation\('Selecciona de quién es el cliente \("Cliente de"\) antes de registrar la orden\.', 'client-owner'\)/);

    const clientOwnerIndex = source.indexOf('id="client-owner"');
    const piezasIndex = source.indexOf('{/* Section: Piezas */}');
    assert.ok(clientOwnerIndex > 0 && piezasIndex > clientOwnerIndex, 'Cliente de combo must appear before Piezas');

    const selectBlock = source.slice(clientOwnerIndex, piezasIndex);
    assert.ok(!selectBlock.includes('No Asignado'), 'No Asignado must not be a selectable option');
});

test('OrderDetail.tsx shows Cliente de with No Asignado fallback for previous orders', () => {
    const source = fs.readFileSync(orderDetailPath, 'utf8');
    assert.match(source, /const clientOwnerLabel = String\(order\.specifications\?\.clientOwner \|\| ''\)\.trim\(\) \|\| 'No Asignado';/);
    assert.match(source, /<MetaItem icon="support_agent" label="Cliente de" value=\{clientOwnerLabel\} tone="indigo" \/>/);
});

test('orders.service.ts rejects empty or No Asignado clientOwner when provided', () => {
    const source = fs.readFileSync(ordersServicePath, 'utf8');
    assert.match(source, /'clientOwner' in data\.specifications/);
    assert.match(source, /cleanClientOwner\.toUpperCase\(\) === 'NO ASIGNADO'/);
});
