import { ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { LoyaltyService } from './loyalty.service';

describe('LoyaltyService 40 Aniversario', () => {
  const prisma: any = {
    loyaltyProgram: { findUnique: jest.fn() },
    loyaltyAccount: { findUnique: jest.fn(), findMany: jest.fn() },
    loyaltyLedgerEntry: { findMany: jest.fn() },
  };
  const service = new LoyaltyService(prisma);

  beforeEach(() => jest.clearAllMocks());

  it('returns disabled Cared defaults before tenant configuration exists', async () => {
    prisma.loyaltyProgram.findUnique.mockResolvedValue(null);
    const result = await service.getAdminProgram({ id: 'admin', tenantId: 'tenant-a', role: Role.TENANT_ADMIN });
    expect(result.program).toEqual(expect.objectContaining({ name: '40 Aniversario', isActive: false, spendBlock: 20, pointValue: 1 }));
    expect(result.tiers.map((tier: any) => tier.name)).toEqual(['Bronce', 'Plata', 'Oro', 'Diamante']);
  });

  it.each([Role.VENDEDOR, Role.REVENDEDOR])('rejects %s from administration', async role => {
    await expect(service.getAdminProgram({ id: 'actor', tenantId: 'tenant-a', role })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it.each([Role.TENANT_ADMIN, Role.SYSTEM_ADMIN])('allows %s to access administration and reseller loyalty view', async role => {
    prisma.loyaltyProgram.findUnique.mockResolvedValue(null);
    const adminRes = await service.getAdminProgram({ id: 'actor', tenantId: 'tenant-a', role });
    const selfRes = await service.getSelf({ id: 'actor', tenantId: 'tenant-a', role });
    expect(adminRes.program.name).toBe('40 Aniversario');
    expect(selfRes.program.name).toBe('40 Aniversario');
  });

  it('allows a reseller to read only their own empty account', async () => {
    prisma.loyaltyProgram.findUnique.mockResolvedValue(null);
    const result = await service.getSelf({ id: 'reseller-a', tenantId: 'tenant-a', role: Role.REVENDEDOR });
    expect(result.program.name).toBe('40 Aniversario');
    expect(result.account.pointsBalance).toBe(0);
    expect(result.movements).toEqual([]);
  });

  it('accrues a paid reseller sale once using the attained tier snapshot', async () => {
    const tx: any = {
      loyaltyProgram: { findUnique: jest.fn().mockResolvedValue({ id: 'program', isActive: true, spendBlockMxn: 20, pointValueMxn: 1, rulesVersion: 2, tiers: [{ name: 'Bronce', minLifetimeSpend: 0, pointsPerBlock: 1 }, { name: 'Plata', minLifetimeSpend: 501, pointsPerBlock: 2 }] }) },
      loyaltyLedgerEntry: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn() },
      loyaltyAccount: { upsert: jest.fn().mockResolvedValue({ id: 'account', pointsBalance: 10, lifetimePoints: 10, lifetimeSpend: 480 }), update: jest.fn() },
    };
    await service.accrueSaleInTx(tx, { id: 'sale-1', tenantId: 'tenant-a', resellerId: 'reseller-a', salesChannel: 'RESELLER_POS', creditedAmount: 0, totalAmount: 40 }, 'cashier');
    expect(tx.loyaltyAccount.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ pointsBalance: 14, currentTierName: 'Plata' }) }));
    expect(tx.loyaltyLedgerEntry.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ eventKey: 'sale:sale-1:settled', points: 4, tierNameSnapshot: 'Plata' }) }));
  });

  it('does not accrue credit-backed sales before final debt repayment', async () => {
    const tx: any = { loyaltyProgram: { findUnique: jest.fn() } };
    await service.accrueSaleInTx(tx, { salesChannel: 'RESELLER_POS', creditedAmount: 100 }, 'cashier');
    expect(tx.loyaltyProgram.findUnique).not.toHaveBeenCalled();
  });
});
