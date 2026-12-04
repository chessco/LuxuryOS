import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { LoyaltyLedgerType, Prisma, Role, SalesChannel } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { LoyaltyAdjustmentDto, UpdateLoyaltyProgramDto } from './dto/loyalty.dto';

type LoyaltyActor = { id?: string; sub?: string; tenantId?: string; role?: Role };

const DEFAULT_TIERS = [
  { name: 'Bronce', minLifetimeSpend: 0, pointsPerBlock: 1, color: 'Bronce', benefits: 'Acumulación base en cada compra.', freeShipping: false },
  { name: 'Plata', minLifetimeSpend: 501, pointsPerBlock: 2, color: 'Plata', benefits: 'Doble tasa de acumulación.', freeShipping: false },
  { name: 'Oro', minLifetimeSpend: 2501, pointsPerBlock: 3, color: 'Oro', benefits: 'Triple tasa y beneficios preferentes.', freeShipping: true },
  { name: 'Diamante', minLifetimeSpend: 6001, pointsPerBlock: 5, color: 'Diamante', benefits: 'Máxima tasa y atención prioritaria.', freeShipping: true },
];

@Injectable()
export class LoyaltyService {
  constructor(private readonly prisma: PrismaService) {}

  private tenantAdmin(actor: LoyaltyActor) {
    const id = actor.id || actor.sub;
    if (!id || !actor.tenantId || (actor.role !== Role.TENANT_ADMIN && actor.role !== Role.SYSTEM_ADMIN)) {
      throw new ForbiddenException('Sólo administradores pueden administrar 40 Aniversario');
    }
    return { id, tenantId: actor.tenantId };
  }

  private self(actor: LoyaltyActor) {
    const id = actor.id || actor.sub;
    if (!id || !actor.tenantId || (actor.role !== Role.REVENDEDOR && actor.role !== Role.TENANT_ADMIN && actor.role !== Role.SYSTEM_ADMIN)) {
      throw new ForbiddenException('Sólo el revendedor o administrador puede consultar 40 Aniversario');
    }
    return { id, tenantId: actor.tenantId };
  }

  private cashier(actor: LoyaltyActor) {
    const id = actor.id || actor.sub;
    if (!id || !actor.tenantId || (actor.role !== Role.VENDEDOR && actor.role !== Role.TENANT_ADMIN)) {
      throw new ForbiddenException('No autorizado para consultar o aplicar lealtad en caja');
    }
    return { id, tenantId: actor.tenantId, role: actor.role };
  }

  private include = { tiers: { orderBy: { minLifetimeSpend: 'asc' as const } } };

  async getAdminProgram(actor: LoyaltyActor) {
    const session = this.tenantAdmin(actor);
    const program = await this.prisma.loyaltyProgram.findUnique({
      where: { tenantId_salesChannel: { tenantId: session.tenantId, salesChannel: SalesChannel.RESELLER_POS } },
      include: this.include,
    });
    if (program) return this.serializeProgram(program);
    return this.defaultProgram();
  }

  async updateProgram(actor: LoyaltyActor, input: UpdateLoyaltyProgramDto, idempotencyKey?: string) {
    const session = this.tenantAdmin(actor);
    const key = String(idempotencyKey || '').trim();
    if (key.length < 16 || key.length > 191) throw new BadRequestException('Idempotency-Key inválido');
    const tiers = [...input.tiers].sort((a, b) => Number(a.minLifetimeSpend) - Number(b.minLifetimeSpend));
    if (tiers[0]?.minLifetimeSpend !== 0) throw new BadRequestException('El primer nivel debe iniciar en $0');
    if (new Set(tiers.map(t => t.name.trim().toLowerCase())).size !== tiers.length || new Set(tiers.map(t => Number(t.minLifetimeSpend))).size !== tiers.length) {
      throw new BadRequestException('Los niveles deben tener nombres y umbrales únicos');
    }
    return this.prisma.$transaction(async tx => {
      const replay = await tx.commerceAuditLog.findFirst({ where: { tenantId: session.tenantId, entityType: 'LOYALTY_PROGRAM', action: 'LOYALTY_CONFIG_UPDATED', payload: { path: '$.idempotencyKey', equals: key } } });
      if (replay) {
        const existing = await tx.loyaltyProgram.findUniqueOrThrow({ where: { tenantId_salesChannel: { tenantId: session.tenantId, salesChannel: SalesChannel.RESELLER_POS } }, include: this.include });
        return this.serializeProgram(existing);
      }
      const program = await tx.loyaltyProgram.upsert({
        where: { tenantId_salesChannel: { tenantId: session.tenantId, salesChannel: SalesChannel.RESELLER_POS } },
        create: { tenantId: session.tenantId, salesChannel: SalesChannel.RESELLER_POS, name: '40 Aniversario', isActive: input.isActive, spendBlockMxn: new Prisma.Decimal(input.spendBlockMxn), pointValueMxn: new Prisma.Decimal(input.pointValueMxn), minRedemptionPoints: input.minRedemptionPoints, maxRedemptionPercent: new Prisma.Decimal(input.maxRedemptionPercent), inactivityMonths: input.inactivityMonths },
        update: { name: '40 Aniversario', isActive: input.isActive, spendBlockMxn: new Prisma.Decimal(input.spendBlockMxn), pointValueMxn: new Prisma.Decimal(input.pointValueMxn), minRedemptionPoints: input.minRedemptionPoints, maxRedemptionPercent: new Prisma.Decimal(input.maxRedemptionPercent), inactivityMonths: input.inactivityMonths, rulesVersion: { increment: 1 } },
      });
      await tx.loyaltyTier.deleteMany({ where: { programId: program.id } });
      await tx.loyaltyTier.createMany({ data: tiers.map((tier, index) => ({ programId: program.id, name: tier.name.trim(), minLifetimeSpend: new Prisma.Decimal(tier.minLifetimeSpend), pointsPerBlock: tier.pointsPerBlock, color: tier.color?.trim() || null, benefits: tier.benefits?.trim() || null, freeShipping: Boolean(tier.freeShipping), sortOrder: index })) });
      await tx.commerceAuditLog.create({ data: { tenantId: session.tenantId, actorId: session.id, entityType: 'LOYALTY_PROGRAM', entityId: program.id, action: 'LOYALTY_CONFIG_UPDATED', payload: { idempotencyKey: key, name: '40 Aniversario', rulesVersion: program.rulesVersion } } });
      return this.serializeProgram(await tx.loyaltyProgram.findUniqueOrThrow({ where: { id: program.id }, include: this.include }));
    });
  }

  async listMembers(actor: LoyaltyActor) {
    const session = this.tenantAdmin(actor);
    const items = await this.prisma.loyaltyAccount.findMany({ where: { tenantId: session.tenantId }, include: { reseller: { select: { id: true, name: true, email: true } } }, orderBy: { updatedAt: 'desc' } });
    return { items: items.map(a => ({ resellerId: a.resellerId, name: a.reseller.name, email: a.reseller.email, pointsBalance: a.pointsBalance, lifetimePoints: a.lifetimePoints, lifetimeSpend: Number(a.lifetimeSpend), currentTier: a.currentTierName, updatedAt: a.updatedAt })), total: items.length };
  }

  async adjust(actor: LoyaltyActor, resellerId: string, input: LoyaltyAdjustmentDto, idempotencyKey?: string) {
    const session = this.tenantAdmin(actor);
    const key = String(idempotencyKey || '').trim();
    const reason = String(input.reason || '').trim();
    if (key.length < 16 || !Number.isInteger(input.points) || input.points === 0 || !reason) throw new BadRequestException('Ajuste, motivo e Idempotency-Key son obligatorios');
    const program = await this.prisma.loyaltyProgram.findUnique({ where: { tenantId_salesChannel: { tenantId: session.tenantId, salesChannel: SalesChannel.RESELLER_POS } } });
    if (!program) throw new NotFoundException('Configura 40 Aniversario antes de ajustar puntos');
    const reseller = await this.prisma.user.findFirst({ where: { id: resellerId, tenantId: session.tenantId, role: Role.REVENDEDOR }, select: { id: true } });
    if (!reseller) throw new NotFoundException('Revendedor no encontrado');
    return this.prisma.$transaction(async tx => {
      const prior = await tx.loyaltyLedgerEntry.findUnique({ where: { tenantId_programId_eventKey: { tenantId: session.tenantId, programId: program.id, eventKey: `manual:${key}` } } });
      if (prior) return prior;
      const account = await tx.loyaltyAccount.upsert({ where: { tenantId_programId_resellerId: { tenantId: session.tenantId, programId: program.id, resellerId } }, create: { tenantId: session.tenantId, programId: program.id, resellerId }, update: {} });
      const next = account.pointsBalance + input.points;
      if (next < 0) throw new ConflictException('El ajuste excede el saldo disponible');
      const claimed = await tx.loyaltyAccount.updateMany({ where: { id: account.id, version: account.version }, data: { pointsBalance: next, lifetimePoints: input.points > 0 ? { increment: input.points } : undefined, version: { increment: 1 } } });
      if (claimed.count !== 1) throw new ConflictException('El saldo cambió; vuelve a intentar');
      const entry = await tx.loyaltyLedgerEntry.create({ data: { tenantId: session.tenantId, programId: program.id, accountId: account.id, type: LoyaltyLedgerType.MANUAL_ADJUSTMENT, points: input.points, balanceAfter: next, sourceType: 'ADMIN', sourceId: session.id, eventKey: `manual:${key}`, description: reason, rulesVersion: program.rulesVersion, actorId: session.id } });
      await tx.commerceAuditLog.create({ data: { tenantId: session.tenantId, actorId: session.id, entityType: 'LOYALTY_ACCOUNT', entityId: account.id, action: 'LOYALTY_MANUAL_ADJUSTMENT', payload: { resellerId, points: input.points, reason, idempotencyKey: key } } });
      return entry;
    });
  }

  async getSelf(actor: LoyaltyActor) {
    const session = this.self(actor);
    const program = await this.prisma.loyaltyProgram.findUnique({ where: { tenantId_salesChannel: { tenantId: session.tenantId, salesChannel: SalesChannel.RESELLER_POS } }, include: this.include });
    if (!program) return { program: this.defaultProgram().program, account: this.emptyAccount(), movements: [] };
    const account = await this.prisma.loyaltyAccount.findUnique({ where: { tenantId_programId_resellerId: { tenantId: session.tenantId, programId: program.id, resellerId: session.id } } });
    const movements = account ? await this.prisma.loyaltyLedgerEntry.findMany({ where: { tenantId: session.tenantId, accountId: account.id }, orderBy: { createdAt: 'desc' }, take: 50 }) : [];
    return { program: this.serializeProgram(program).program, account: account ? this.accountView(account, program.tiers) : this.emptyAccount(program.tiers), movements: movements.map(m => ({ id: m.id, type: m.type, points: m.points, description: m.description, createdAt: m.createdAt, balanceAfter: m.balanceAfter })) };
  }

  async getSaleEligibility(actor: LoyaltyActor, saleId: string) {
    const session = this.cashier(actor);
    const sale = await this.prisma.commerceSale.findFirst({ where: { id: saleId, tenantId: session.tenantId, salesChannel: SalesChannel.RESELLER_POS }, select: { id: true, resellerId: true, totalAmount: true, status: true } });
    if (!sale) throw new NotFoundException('Orden de revendedor no encontrada');
    const program = await this.prisma.loyaltyProgram.findUnique({ where: { tenantId_salesChannel: { tenantId: session.tenantId, salesChannel: SalesChannel.RESELLER_POS } }, include: this.include });
    if (!program?.isActive) return { eligible: false, reason: 'PROGRAM_INACTIVE', pointsBalance: 0, maxPointsToRedeem: 0, discountAmount: 0 };
    const account = await this.prisma.loyaltyAccount.findUnique({ where: { tenantId_programId_resellerId: { tenantId: session.tenantId, programId: program.id, resellerId: sale.resellerId } } });
    const balance = account?.pointsBalance || 0;
    const percentCap = Number(sale.totalAmount) * Number(program.maxRedemptionPercent) / 100;
    const maxByPurchase = Math.floor(percentCap / Number(program.pointValueMxn));
    const maxPoints = Math.max(0, Math.min(balance, maxByPurchase));
    return { eligible: balance >= program.minRedemptionPoints && maxPoints >= program.minRedemptionPoints, program: { name: '40 Aniversario', minRedemptionPoints: program.minRedemptionPoints, pointValue: Number(program.pointValueMxn), maxRedemptionPercent: Number(program.maxRedemptionPercent) }, resellerId: sale.resellerId, pointsBalance: balance, maxPointsToRedeem: maxPoints, discountAmount: Math.round(maxPoints * Number(program.pointValueMxn) * 100) / 100 };
  }

  async redeemSaleInTx(tx: any, args: { tenantId: string; actorId: string; actorRole: Role; sale: any; points: number; idempotencyKey: string }) {
    if (args.actorRole !== Role.VENDEDOR && args.actorRole !== Role.TENANT_ADMIN) throw new ForbiddenException('No autorizado para aplicar puntos en caja');
    if (args.sale.salesChannel !== SalesChannel.RESELLER_POS) throw new BadRequestException('40 Aniversario sólo aplica a ventas de revendedores');
    const program = await tx.loyaltyProgram.findUnique({ where: { tenantId_salesChannel: { tenantId: args.tenantId, salesChannel: SalesChannel.RESELLER_POS } } });
    if (!program?.isActive) throw new ConflictException('40 Aniversario no está activo');
    const points = Number(args.points);
    if (!Number.isInteger(points) || points < program.minRedemptionPoints) throw new BadRequestException(`El canje mínimo es ${program.minRedemptionPoints} puntos`);
    const account = await tx.loyaltyAccount.findUnique({ where: { tenantId_programId_resellerId: { tenantId: args.tenantId, programId: program.id, resellerId: args.sale.resellerId } } });
    if (!account || account.pointsBalance < points) throw new ConflictException('Saldo de puntos insuficiente');
    const discount = Math.round(points * Number(program.pointValueMxn) * 100) / 100;
    const maxDiscount = Math.round(Number(args.sale.totalAmount) * Number(program.maxRedemptionPercent)) / 100;
    if (discount > maxDiscount) throw new BadRequestException('El canje excede el tope permitido para esta compra');
    const eventKey = `sale:${args.sale.id}:redeem:${args.idempotencyKey}`;
    const existing = await tx.loyaltyLedgerEntry.findUnique({ where: { tenantId_programId_eventKey: { tenantId: args.tenantId, programId: program.id, eventKey } } });
    if (existing) return { points, discount, program, account, replayed: true };
    const next = account.pointsBalance - points;
    const claim = await tx.loyaltyAccount.updateMany({ where: { id: account.id, tenantId: args.tenantId, version: account.version, pointsBalance: { gte: points } }, data: { pointsBalance: next, version: { increment: 1 } } });
    if (claim.count !== 1) throw new ConflictException('El saldo de puntos cambió; vuelve a intentar');
    await tx.loyaltyLedgerEntry.create({ data: { tenantId: args.tenantId, programId: program.id, accountId: account.id, type: LoyaltyLedgerType.REDEEM, points: -points, balanceAfter: next, sourceType: 'COMMERCE_SALE', sourceId: args.sale.id, eventKey, description: 'Canje aplicado en caja Cared', rulesVersion: program.rulesVersion, tierNameSnapshot: account.currentTierName, pointValueSnapshot: program.pointValueMxn, actorId: args.actorId } });
    return { points, discount, program, account, replayed: false };
  }

  async accrueSaleInTx(tx: any, sale: any, actorId: string) {
    if (sale.salesChannel !== SalesChannel.RESELLER_POS || Number(sale.creditedAmount || 0) > 0) return;
    const program = await tx.loyaltyProgram.findUnique({ where: { tenantId_salesChannel: { tenantId: sale.tenantId, salesChannel: SalesChannel.RESELLER_POS } }, include: this.include });
    if (!program?.isActive) return;
    const eventKey = `sale:${sale.id}:settled`;
    if (await tx.loyaltyLedgerEntry.findUnique({ where: { tenantId_programId_eventKey: { tenantId: sale.tenantId, programId: program.id, eventKey } } })) return;
    const account = await tx.loyaltyAccount.upsert({ where: { tenantId_programId_resellerId: { tenantId: sale.tenantId, programId: program.id, resellerId: sale.resellerId } }, create: { tenantId: sale.tenantId, programId: program.id, resellerId: sale.resellerId }, update: {} });
    const spend = Number(sale.totalAmount);
    const lifetimeSpend = Number(account.lifetimeSpend) + spend;
    const tier = [...program.tiers].filter((t: any) => Number(t.minLifetimeSpend) <= lifetimeSpend).pop() || program.tiers[0];
    const points = Math.floor(spend / Number(program.spendBlockMxn)) * Number(tier?.pointsPerBlock || 1);
    if (points <= 0) return;
    const balance = account.pointsBalance + points;
    await tx.loyaltyAccount.update({ where: { id: account.id }, data: { pointsBalance: balance, lifetimePoints: { increment: points }, lifetimeSpend: new Prisma.Decimal(lifetimeSpend), currentTierName: tier?.name || null, version: { increment: 1 } } });
    await tx.loyaltyLedgerEntry.create({ data: { tenantId: sale.tenantId, programId: program.id, accountId: account.id, type: LoyaltyLedgerType.EARN, points, balanceAfter: balance, sourceType: 'COMMERCE_SALE', sourceId: sale.id, eventKey, description: `Puntos por venta liquidada`, rulesVersion: program.rulesVersion, tierNameSnapshot: tier?.name || null, spendBlockSnapshot: program.spendBlockMxn, pointValueSnapshot: program.pointValueMxn, eligibleSpendSnapshot: sale.totalAmount, actorId } });
  }

  private serializeProgram(program: any) { return { program: { id: program.id, name: '40 Aniversario', isActive: program.isActive, spendBlock: Number(program.spendBlockMxn), pointValue: Number(program.pointValueMxn), minRedemptionPoints: program.minRedemptionPoints, maxRedemptionPercent: Number(program.maxRedemptionPercent), inactivityMonths: program.inactivityMonths, rulesVersion: program.rulesVersion }, tiers: (program.tiers || []).map((t: any) => ({ id: t.id, name: t.name, minLifetimeSpend: Number(t.minLifetimeSpend), pointsPerBlock: t.pointsPerBlock, color: t.color, benefits: t.benefits, freeShipping: t.freeShipping })) }; }
  private defaultProgram() { return { program: { name: '40 Aniversario', isActive: false, spendBlock: 20, pointValue: 1, minRedemptionPoints: 25, maxRedemptionPercent: 50, inactivityMonths: 12, rulesVersion: 1 }, tiers: DEFAULT_TIERS }; }
  private toTierSummary(tier: any) { return tier ? { id: tier.id, name: tier.name, color: tier.color ?? null, minSpend: Number(tier.minLifetimeSpend), pointsPerBlock: tier.pointsPerBlock } : null; }
  private emptyAccount(tiers: any[] = DEFAULT_TIERS) { const sorted = [...tiers].sort((a, b) => Number(a.minLifetimeSpend) - Number(b.minLifetimeSpend)); return { pointsBalance: 0, lifetimePoints: 0, lifetimeSpend: 0, currentTier: this.toTierSummary(sorted[0]), nextTier: this.toTierSummary(sorted[1]), progressPercent: 0 }; }
  private accountView(account: any, tiers: any[]) { const sorted = [...tiers].sort((a, b) => Number(a.minLifetimeSpend) - Number(b.minLifetimeSpend)); let currentIndex = 0; for (let i = 0; i < sorted.length; i += 1) { if (Number(sorted[i].minLifetimeSpend) <= Number(account.lifetimeSpend)) currentIndex = i; } const current = sorted[currentIndex]; const next = sorted[currentIndex + 1]; const progress = next ? Math.min(100, Math.round(((Number(account.lifetimeSpend) - Number(current.minLifetimeSpend)) / (Number(next.minLifetimeSpend) - Number(current.minLifetimeSpend))) * 100)) : 100; return { pointsBalance: account.pointsBalance, lifetimePoints: account.lifetimePoints, lifetimeSpend: Number(account.lifetimeSpend), currentTier: this.toTierSummary(current) || (account.currentTierName ? { name: account.currentTierName, minSpend: 0 } : null), nextTier: this.toTierSummary(next), progressPercent: progress }; }
}
