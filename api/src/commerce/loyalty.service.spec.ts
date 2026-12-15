import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { LoyaltyAccrualMethod, LoyaltyLedgerType, Role } from '@prisma/client';
import { computePercentageReward, LoyaltyService } from './loyalty.service';

const JEWELRY_PROGRAM = {
  id: 'program-jewelry',
  name: '40 Aniversario',
  isActive: true,
  accrualMethod: LoyaltyAccrualMethod.PERCENTAGE,
  spendBlockMxn: 20,
  pointValueMxn: 1,
  minRedemptionPoints: 100,
  maxRedemptionPercent: 50,
  inactivityMonths: 12,
  evaluationMonths: 12,
  rulesVersion: 1,
  tiers: [
    { id: 't-silver', name: 'Silver', minLifetimeSpend: 0, rewardRatePercent: 5, pointsPerBlock: 1, isActive: true, sortOrder: 0 },
    { id: 't-gold', name: 'Gold', minLifetimeSpend: 30000, rewardRatePercent: 10, pointsPerBlock: 2, isActive: true, sortOrder: 1 },
    { id: 't-black', name: 'Black Diamond', minLifetimeSpend: 75000, rewardRatePercent: 15, pointsPerBlock: 3, isActive: true, sortOrder: 2 },
  ],
};

describe('LoyaltyService 40 Aniversario (CARED-LTY-001)', () => {
  const prisma: any = {
    loyaltyProgram: { findUnique: jest.fn(), findMany: jest.fn() },
    loyaltyAccount: { findUnique: jest.fn(), findMany: jest.fn() },
    loyaltyLedgerEntry: { findMany: jest.fn() },
    $transaction: jest.fn(),
  };
  const service = new LoyaltyService(prisma);

  beforeEach(() => jest.clearAllMocks());

  it('returns disabled jewelry defaults (Silver, Gold, Black Diamond) before tenant configuration exists', async () => {
    prisma.loyaltyProgram.findUnique.mockResolvedValue(null);
    const result = await service.getAdminProgram({ id: 'admin', tenantId: 'tenant-a', role: Role.TENANT_ADMIN });
    expect(result.program).toEqual(
      expect.objectContaining({
        name: '40 Aniversario',
        isActive: false,
        accrualMethod: 'PERCENTAGE',
        pointValue: 1,
        minRedemptionPoints: 100,
        maxRedemptionPercent: 50,
      }),
    );
    expect(result.tiers.map((tier: any) => tier.name)).toEqual(['Silver', 'Gold', 'Black Diamond']);
    expect(result.tiers.map((tier: any) => tier.rewardRatePercent)).toEqual([5, 10, 15]);
  });

  it.each([Role.VENDEDOR, Role.REVENDEDOR])('rejects %s from administration', async (role) => {
    await expect(service.getAdminProgram({ id: 'actor', tenantId: 'tenant-a', role })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it.each([Role.TENANT_ADMIN, Role.SYSTEM_ADMIN])('allows %s to access administration and loyalty view', async (role) => {
    prisma.loyaltyProgram.findUnique.mockResolvedValue(null);
    const adminRes = await service.getAdminProgram({ id: 'actor', tenantId: 'tenant-a', role });
    const selfRes = await service.getSelf({ id: 'actor', tenantId: 'tenant-a', role });
    expect(adminRes.program.name).toBe('40 Aniversario');
    expect(selfRes.program.name).toBe('40 Aniversario');
  });

  it('computes exact percentage points with floor rounding and decimal precision', () => {
    expect(computePercentageReward(14000, 5, 1)).toEqual({ rewardAmount: 700, earnedPoints: 700 });
    expect(computePercentageReward(14000, 10, 1)).toEqual({ rewardAmount: 1400, earnedPoints: 1400 });
    expect(computePercentageReward(14000, 15, 1)).toEqual({ rewardAmount: 2100, earnedPoints: 2100 });
    expect(computePercentageReward(1234, 5, 1)).toEqual({ rewardAmount: 61.7, earnedPoints: 61 });
  });

  it('evaluates tier BEFORE purchase and applies tier upgrade to subsequent purchases', async () => {
    const tx: any = {
      loyaltyProgram: { findUnique: jest.fn().mockResolvedValue(JEWELRY_PROGRAM) },
      loyaltyLedgerEntry: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn() },
      loyaltyAccount: {
        upsert: jest.fn().mockResolvedValue({
          id: 'acc-1',
          pointsBalance: 0,
          lifetimePoints: 0,
          lifetimeSpend: 25000, // Silver (< 30,000) before purchase
          currentTierName: 'Silver',
          version: 0,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    await service.accrueSaleInTx(
      tx,
      {
        id: 'sale-upgrade',
        tenantId: 'tenant-a',
        resellerId: 'reseller-a',
        clientId: 'client-1',
        salesChannel: 'RESELLER_POS',
        status: 'PAID',
        creditedAmount: 0,
        totalAmount: 14000,
      },
      'cashier',
    );
    // Earned at Silver (5% of 14,000 = 700 pts), upgraded to Gold (25k + 14k = 39k >= 30k) for NEXT purchase
    expect(tx.loyaltyAccount.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'acc-1', tenantId: 'tenant-a', version: 0 }),
        data: expect.objectContaining({
          pointsBalance: { increment: 700 },
          currentTierName: 'Gold',
        }),
      }),
    );
    expect(tx.loyaltyLedgerEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          points: 700,
          tierNameSnapshot: 'Silver',
          rewardRateSnapshot: 5,
        }),
      }),
    );
  });

  it('accrues 900 points for $10,000 Gold sale with $1,000 covered by redeemed points ($9,000 eligible)', async () => {
    const tx: any = {
      loyaltyProgram: { findUnique: jest.fn().mockResolvedValue(JEWELRY_PROGRAM) },
      loyaltyLedgerEntry: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn() },
      loyaltyAccount: {
        upsert: jest.fn().mockResolvedValue({
          id: 'acc-gold',
          pointsBalance: 500,
          lifetimePoints: 1500,
          lifetimeSpend: 35000, // Gold
          currentTierName: 'Gold',
          version: 0,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    await service.accrueSaleInTx(
      tx,
      {
        id: 'sale-gold-redeem',
        tenantId: 'tenant-a',
        resellerId: 'reseller-a',
        clientId: 'client-gold',
        salesChannel: 'RESELLER_POS',
        status: 'PAID',
        creditedAmount: 0,
        totalAmount: 9000, // $10,000 - $1,000 points
      },
      'cashier',
    );
    expect(tx.loyaltyLedgerEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          points: 900,
          tierNameSnapshot: 'Gold',
          rewardRateSnapshot: 10,
        }),
      }),
    );
  });

  it('accrues 0 points for EXPIRED, PENDING_PAYMENT, or inactive program', async () => {
    const tx: any = {
      loyaltyProgram: { findUnique: jest.fn().mockResolvedValue({ ...JEWELRY_PROGRAM, isActive: false }) },
      loyaltyLedgerEntry: { findUnique: jest.fn(), create: jest.fn() },
      loyaltyAccount: { upsert: jest.fn(), update: jest.fn() },
    };

    await service.accrueSaleInTx(
      tx,
      { id: 's-exp', tenantId: 't', resellerId: 'r', salesChannel: 'RESELLER_POS', status: 'EXPIRED', totalAmount: 14000 },
      'cashier',
    );
    await service.accrueSaleInTx(
      tx,
      { id: 's-pend', tenantId: 't', resellerId: 'r', salesChannel: 'RESELLER_POS', status: 'PENDING_PAYMENT', totalAmount: 14000 },
      'cashier',
    );
    await service.accrueSaleInTx(
      tx,
      { id: 's-inact', tenantId: 't', resellerId: 'r', salesChannel: 'RESELLER_POS', status: 'PAID', totalAmount: 14000 },
      'cashier',
    );
    expect(tx.loyaltyAccount.upsert).not.toHaveBeenCalled();
    expect(tx.loyaltyLedgerEntry.create).not.toHaveBeenCalled();
  });

  it('enforces idempotency on duplicate confirmation (single accrual)', async () => {
    const tx: any = {
      loyaltyProgram: { findUnique: jest.fn().mockResolvedValue(JEWELRY_PROGRAM) },
      loyaltyLedgerEntry: {
        findUnique: jest.fn().mockResolvedValue({ id: 'existing-entry', points: 700 }),
        create: jest.fn(),
      },
      loyaltyAccount: { upsert: jest.fn(), updateMany: jest.fn() },
    };
    await service.accrueSaleInTx(
      tx,
      { id: 'sale-dup', tenantId: 'tenant-a', resellerId: 'r', salesChannel: 'RESELLER_POS', status: 'PAID', totalAmount: 14000 },
      'cashier',
    );
    expect(tx.loyaltyAccount.updateMany).not.toHaveBeenCalled();
    expect(tx.loyaltyLedgerEntry.create).not.toHaveBeenCalled();
  });

  it('rejects redemption exceeding balance and prevents concurrent double redemption', async () => {
    const txInsufficient: any = {
      loyaltyProgram: { findUnique: jest.fn().mockResolvedValue(JEWELRY_PROGRAM) },
      loyaltyAccount: {
        findUnique: jest.fn().mockResolvedValue({ id: 'acc-1', pointsBalance: 150, version: 1 }),
      },
    };
    await expect(
      service.redeemSaleInTx(txInsufficient, {
        tenantId: 'tenant-a',
        actorId: 'cashier',
        actorRole: Role.VENDEDOR,
        sale: { id: 'sale-1', salesChannel: 'RESELLER_POS', resellerId: 'r1', clientId: 'c1', totalAmount: 10000 },
        points: 200,
        idempotencyKey: 'idem-key-1234567890',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    const txConcurrent: any = {
      loyaltyProgram: { findUnique: jest.fn().mockResolvedValue(JEWELRY_PROGRAM) },
      loyaltyAccount: {
        findUnique: jest.fn().mockResolvedValue({ id: 'acc-1', pointsBalance: 500, version: 1 }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      loyaltyLedgerEntry: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    await expect(
      service.redeemSaleInTx(txConcurrent, {
        tenantId: 'tenant-a',
        actorId: 'cashier',
        actorRole: Role.VENDEDOR,
        sale: { id: 'sale-1', salesChannel: 'RESELLER_POS', resellerId: 'r1', clientId: 'c1', totalAmount: 10000 },
        points: 200,
        idempotencyKey: 'idem-key-concurrent-123',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('reverses earned points on paid sale cancellation without allowing negative balance', async () => {
    const tx: any = {
      loyaltyProgram: { findUnique: jest.fn().mockResolvedValue(JEWELRY_PROGRAM) },
      loyaltyLedgerEntry: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue({
          id: 'earn-1',
          accountId: 'acc-1',
          type: LoyaltyLedgerType.EARN,
          points: 700,
          tierNameSnapshot: 'Silver',
        }),
        create: jest.fn(),
      },
      loyaltyAccount: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'acc-1',
          pointsBalance: 500, // 200 pts already redeemed previously
          lifetimeSpend: 14000,
          currentTierName: 'Silver',
          version: 1,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      commerceAuditLog: { create: jest.fn() },
    };

    const res = await service.reverseSaleInTx(tx, {
      tenantId: 'tenant-a',
      actorId: 'admin',
      sale: { id: 'sale-rev', totalAmount: 14000 },
      reversalKey: 'rev-1',
    });

    expect(res.reversedPoints).toBe(500);
    expect(res.shortfall).toBe(200);
    expect(tx.loyaltyAccount.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'acc-1', tenantId: 'tenant-a', version: 1 }),
        data: expect.objectContaining({ pointsBalance: 0, version: { increment: 1 } }),
      }),
    );
    expect(tx.commerceAuditLog.create).toHaveBeenCalled();
  });

  it('preserves legacy SPEND_BLOCK compatibility when configured', async () => {
    const tx: any = {
      loyaltyProgram: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'program-legacy',
          isActive: true,
          accrualMethod: LoyaltyAccrualMethod.SPEND_BLOCK,
          spendBlockMxn: 20,
          pointValueMxn: 1,
          rulesVersion: 2,
          tiers: [
            { name: 'Bronce', minLifetimeSpend: 0, pointsPerBlock: 1, isActive: true },
            { name: 'Plata', minLifetimeSpend: 501, pointsPerBlock: 2, isActive: true },
          ],
        }),
      },
      loyaltyLedgerEntry: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn() },
      loyaltyAccount: {
        upsert: jest.fn().mockResolvedValue({ id: 'account', pointsBalance: 10, lifetimePoints: 10, lifetimeSpend: 480, version: 0 }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    await service.accrueSaleInTx(
      tx,
      { id: 'sale-legacy', tenantId: 'tenant-a', resellerId: 'reseller-a', salesChannel: 'RESELLER_POS', status: 'PAID', creditedAmount: 0, totalAmount: 40 },
      'cashier',
    );
    expect(tx.loyaltyAccount.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ version: 0 }),
        data: expect.objectContaining({ pointsBalance: { increment: 2 }, currentTierName: 'Plata' }),
      }),
    );
    expect(tx.loyaltyLedgerEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ points: 2, tierNameSnapshot: 'Bronce' }) }),
    );
  });

  it('rejects concurrent accrual on version conflict via optimistic locking', async () => {
    const txConflict: any = {
      loyaltyProgram: { findUnique: jest.fn().mockResolvedValue(JEWELRY_PROGRAM) },
      loyaltyLedgerEntry: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn() },
      loyaltyAccount: {
        upsert: jest.fn().mockResolvedValue({
          id: 'acc-race',
          pointsBalance: 100,
          lifetimePoints: 100,
          lifetimeSpend: 1000,
          currentTierName: 'Silver',
          version: 3,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };

    await expect(
      service.accrueSaleInTx(
        txConflict,
        {
          id: 'sale-race',
          tenantId: 'tenant-a',
          clientId: 'client-1',
          salesChannel: 'JEWELRY_INTERNAL',
          status: 'PAID',
          creditedAmount: 0,
          totalAmount: 10000,
        },
        'cashier',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(txConflict.loyaltyLedgerEntry.create).not.toHaveBeenCalled();
  });

  it('allows VENDEDOR/TENANT_ADMIN/SYSTEM_ADMIN to read POS summary & client summary while blocking REVENDEDOR and cross-tenant clients', async () => {
    const prisma: any = {
      client: {
        findFirst: jest.fn().mockImplementation(async ({ where }: any) =>
          where.id === 'client-tenant-a' && where.tenantId === 'tenant-a' ? { id: 'client-tenant-a' } : null,
        ),
      },
      loyaltyProgram: { findUnique: jest.fn().mockResolvedValue(JEWELRY_PROGRAM) },
      loyaltyAccount: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'acc-client',
          pointsBalance: 700,
          lifetimePoints: 700,
          lifetimeSpend: 14000,
          currentTierName: 'Silver',
        }),
      },
    };
    const posService = new LoyaltyService(prisma);

    for (const role of [Role.VENDEDOR, Role.TENANT_ADMIN, Role.SYSTEM_ADMIN]) {
      const summary = await posService.getPosSummary({ id: 'u-1', tenantId: 'tenant-a', role });
      expect(summary.program.isActive).toBe(true);

      const clientSummary = await posService.getPosClientSummary(
        { id: 'u-1', tenantId: 'tenant-a', role },
        'client-tenant-a',
      );
      expect(clientSummary.found).toBe(true);
      expect(clientSummary.account.pointsBalance).toBe(700);
    }

    await expect(
      posService.getPosSummary({ id: 'r-1', tenantId: 'tenant-a', role: Role.REVENDEDOR }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      posService.getPosClientSummary({ id: 'u-1', tenantId: 'tenant-a', role: Role.VENDEDOR }, 'client-other-tenant'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('hides cross-reseller ledger movements from REVENDEDOR when querying getSelf by clientId and enforces tenant ownership', async () => {
    const prisma: any = {
      client: {
        findFirst: jest.fn().mockImplementation(async ({ where }: any) =>
          where.id === 'client-1' && where.tenantId === 'tenant-a' ? { id: 'client-1' } : null,
        ),
      },
      loyaltyProgram: { findUnique: jest.fn().mockResolvedValue(JEWELRY_PROGRAM) },
      loyaltyAccount: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'acc-1',
          pointsBalance: 500,
          lifetimePoints: 500,
          lifetimeSpend: 10000,
          currentTierName: 'Silver',
        }),
      },
      loyaltyLedgerEntry: {
        findMany: jest.fn().mockResolvedValue([{ id: 'led-1', points: 500 }]),
      },
    };
    const s = new LoyaltyService(prisma);

    const resellerView = await s.getSelf(
      { id: 'res-1', tenantId: 'tenant-a', role: Role.REVENDEDOR },
      { clientId: 'client-1', purchaseAmount: 1000 },
    );
    expect(resellerView.account.pointsBalance).toBe(500);
    expect(resellerView.movements).toEqual([]);
    expect(resellerView.estimate?.estimatedPoints).toBe(50);
    expect(prisma.loyaltyLedgerEntry.findMany).not.toHaveBeenCalled();

    await expect(
      s.getSelf(
        { id: 'res-1', tenantId: 'tenant-a', role: Role.REVENDEDOR },
        { clientId: 'foreign-client' },
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('allows JEWELRY_INTERNAL redemption with clientId, blocks without clientId, and returns structured accrual summary', async () => {
    const txDirect: any = {
      loyaltyProgram: { findUnique: jest.fn().mockResolvedValue(JEWELRY_PROGRAM) },
      loyaltyAccount: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'acc-direct',
          pointsBalance: 500,
          currentTierName: 'Silver',
          version: 2,
        }),
        upsert: jest.fn().mockResolvedValue({
          id: 'acc-direct',
          pointsBalance: 300,
          lifetimePoints: 500,
          lifetimeSpend: 25000,
          currentTierName: 'Silver',
          version: 3,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      loyaltyLedgerEntry: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
      },
    };

    await expect(
      service.redeemSaleInTx(txDirect, {
        tenantId: 'tenant-a',
        actorId: 'cashier',
        actorRole: Role.VENDEDOR,
        sale: { id: 'sale-direct-no-client', salesChannel: 'JEWELRY_INTERNAL', totalAmount: 5000 },
        points: 200,
        idempotencyKey: 'idem-direct-no-client',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    const redeemed = await service.redeemSaleInTx(txDirect, {
      tenantId: 'tenant-a',
      actorId: 'cashier',
      actorRole: Role.VENDEDOR,
      sale: {
        id: 'sale-direct-ok',
        salesChannel: 'JEWELRY_INTERNAL',
        clientId: 'client-direct',
        totalAmount: 5000,
      },
      points: 200,
      idempotencyKey: 'idem-direct-ok',
    });
    expect(redeemed.points).toBe(200);
    expect(redeemed.discount).toBe(200);

    const accrued = await service.accrueSaleInTx(
      txDirect,
      {
        id: 'sale-direct-ok',
        tenantId: 'tenant-a',
        clientId: 'client-direct',
        salesChannel: 'JEWELRY_INTERNAL',
        status: 'PAID',
        creditedAmount: 0,
        totalAmount: 10000,
      },
      'cashier',
    );
    expect(accrued).toEqual({
      points: 500,
      rewardAmount: 500,
      preTierName: 'Silver',
      postTierName: 'Gold',
      tierUpgraded: true,
    });
  });

  it('expires inactive loyalty accounts older than inactivityMonths with EXPIRATION ledger entry', async () => {
    const now = new Date('2026-12-15T12:00:00.000Z');
    const oldActivity = new Date('2025-10-01T12:00:00.000Z');

    prisma.loyaltyProgram.findMany.mockResolvedValue([
      {
        id: 'program-jewelry',
        tenantId: 'tenant-a',
        inactivityMonths: 12,
        rulesVersion: 1,
        pointValueMxn: 1,
      },
    ]);
    prisma.loyaltyAccount.findMany.mockResolvedValue([
      {
        id: 'acc-old',
        pointsBalance: 450,
        version: 3,
        updatedAt: oldActivity,
        ledgerEntries: [{ createdAt: oldActivity }],
      },
    ]);

    const tx: any = {
      loyaltyLedgerEntry: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'exp-1' }),
      },
      loyaltyAccount: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'acc-old',
          tenantId: 'tenant-a',
          pointsBalance: 450,
          version: 3,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    prisma.$transaction.mockImplementation((cb: any) => cb(tx));

    const result = await service.expireInactiveAccountsGlobally(now);

    expect(result).toEqual({ expiredAccounts: 1, expiredPoints: 450 });
    expect(tx.loyaltyAccount.updateMany).toHaveBeenCalledWith({
      where: { id: 'acc-old', tenantId: 'tenant-a', version: 3, pointsBalance: 450 },
      data: { pointsBalance: 0, version: { increment: 1 } },
    });
    expect(tx.loyaltyLedgerEntry.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant-a',
        programId: 'program-jewelry',
        accountId: 'acc-old',
        type: LoyaltyLedgerType.EXPIRATION,
        points: -450,
        balanceAfter: 0,
        eventKey: 'account:acc-old:expire:2026-12',
      }),
    });
  });

  it('skips accounts with recent activity within inactivityMonths', async () => {
    const now = new Date('2026-12-15T12:00:00.000Z');
    const recentActivity = new Date('2026-06-01T12:00:00.000Z');

    prisma.loyaltyProgram.findMany.mockResolvedValue([
      {
        id: 'program-jewelry',
        tenantId: 'tenant-a',
        inactivityMonths: 12,
        rulesVersion: 1,
        pointValueMxn: 1,
      },
    ]);
    prisma.loyaltyAccount.findMany.mockResolvedValue([
      {
        id: 'acc-recent',
        pointsBalance: 300,
        version: 2,
        updatedAt: recentActivity,
        ledgerEntries: [{ createdAt: recentActivity }],
      },
    ]);

    const result = await service.expireInactiveAccountsGlobally(now);

    expect(result).toEqual({ expiredAccounts: 0, expiredPoints: 0 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('skips writing EXPIRATION ledger entry when optimistic version lock conflicts', async () => {
    const now = new Date('2026-12-15T12:00:00.000Z');
    const oldActivity = new Date('2025-01-01T12:00:00.000Z');

    prisma.loyaltyProgram.findMany.mockResolvedValue([
      {
        id: 'program-jewelry',
        tenantId: 'tenant-a',
        inactivityMonths: 12,
        rulesVersion: 1,
        pointValueMxn: 1,
      },
    ]);
    prisma.loyaltyAccount.findMany.mockResolvedValue([
      {
        id: 'acc-race',
        pointsBalance: 800,
        version: 4,
        updatedAt: oldActivity,
        ledgerEntries: [{ createdAt: oldActivity }],
      },
    ]);

    const tx: any = {
      loyaltyLedgerEntry: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
      },
      loyaltyAccount: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'acc-race',
          tenantId: 'tenant-a',
          pointsBalance: 800,
          version: 4,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    prisma.$transaction.mockImplementation((cb: any) => cb(tx));

    const result = await service.expireInactiveAccountsGlobally(now);

    expect(result).toEqual({ expiredAccounts: 0, expiredPoints: 0 });
    expect(tx.loyaltyLedgerEntry.create).not.toHaveBeenCalled();
  });
});
