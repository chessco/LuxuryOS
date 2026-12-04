const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const ordersPage = fs.readFileSync(path.join(__dirname, '../src/pages/Orders.tsx'), 'utf8');
const ordersService = fs.readFileSync(path.join(__dirname, '../src/services/orders.service.ts'), 'utf8');
const guardSource = fs.readFileSync(path.join(__dirname, '../src/utils/order-submit-guard.ts'), 'utf8');

const compiledGuard = ts.transpileModule(guardSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const guardModule = { exports: {} };
new Function('exports', 'module', compiledGuard)(guardModule.exports, guardModule);
const { createOrderSubmitGuard } = guardModule.exports;

test('order submit guard admits only one synchronous submission', async () => {
    const guard = createOrderSubmitGuard(() => 'fixed-order-key');
    let release;
    const pending = new Promise((resolve) => { release = resolve; });
    let calls = 0;

    const first = guard.run(async () => {
        calls += 1;
        await pending;
        return 'created';
    });
    const second = guard.run(async () => {
        calls += 1;
        return 'duplicate';
    });

    assert.equal(await second, undefined);
    assert.equal(calls, 1);
    release();
    assert.equal(await first, 'created');
});

test('order submit guard retries a rejection with the same idempotency key', async () => {
    const guard = createOrderSubmitGuard(() => 'stable-retry-key');
    const keys = [];

    await assert.rejects(
        guard.run(async (key) => {
            keys.push(key);
            throw new Error('uncertain network result');
        }),
    );

    const result = await guard.run(async (key) => {
        keys.push(key);
        return 'replayed';
    });

    assert.equal(result, 'replayed');
    assert.deepEqual(keys, ['stable-retry-key', 'stable-retry-key']);
});

test('order drawer delegates submissions to the synchronous guard', () => {
    assert.match(ordersPage, /submitGuardRef\.current\.run\(\(idempotencyKey\) => onSave\(submissionData, idempotencyKey\)\)/);
});

test('order creation sends the idempotency key as an HTTP header', () => {
    assert.match(ordersService, /create: async \(orderData: any, idempotencyKey: string\)/);
    assert.match(ordersService, /api\.post\('\/kanban\/orders', orderData, \{[\s\S]*'Idempotency-Key': idempotencyKey/);
});
