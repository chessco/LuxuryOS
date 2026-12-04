import * as fs from 'fs';
import * as path from 'path';

describe('order creation idempotency migration', () => {
  const migration = path.resolve(
    __dirname,
    '../../prisma/migrations/20261203120000_add_order_creation_idempotency/migration.sql',
  );

  it('is additive and enforces one key per tenant without changing existing orders', () => {
    const ddl = fs.readFileSync(migration, 'utf8');
    expect(ddl).toContain('`idempotencyKey` VARCHAR(191) NULL');
    expect(ddl).toContain('`idempotencyHash` CHAR(64) NULL');
    expect(ddl).toContain('UNIQUE INDEX `Order_tenantId_idempotencyKey_key`');
    expect(ddl).not.toMatch(/\b(?:DELETE|UPDATE|DROP)\b/i);
  });
});
