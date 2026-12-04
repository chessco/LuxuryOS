import * as fs from 'fs';
import * as path from 'path';

describe('40 Aniversario loyalty migration', () => {
  const ddl = fs.readFileSync(path.resolve(__dirname, '../../prisma/migrations/20261203150000_add_40_anniversary_loyalty/migration.sql'), 'utf8');
  it('is additive and creates an immutable idempotent ledger', () => {
    expect(ddl).toContain('CREATE TABLE `LoyaltyProgram`');
    expect(ddl).toContain('CREATE TABLE `LoyaltyLedgerEntry`');
    expect(ddl).toContain('LoyaltyLedgerEntry_tenantId_programId_eventKey_key');
    expect(ddl).not.toMatch(/^\s*(?:DROP|DELETE|UPDATE)\s/im);
  });
  it('contains only Cared 40 Aniversario branding', () => {
    expect(ddl).toContain('40 Aniversario');
    expect(ddl).not.toMatch(new RegExp(['vie', 'ska'].join(''), 'i'));
  });
});
