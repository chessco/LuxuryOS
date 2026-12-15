import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LoyaltyAccrualMethod, LoyaltyLedgerType, Prisma, Role, SalesChannel } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { LoyaltyAdjustmentDto, UpdateLoyaltyProgramDto } from './dto/loyalty.dto';

type LoyaltyActor = { id?: string; sub?: string; tenantId?: string; role?: Role };

const DEFAULT_JEWELRY_TIERS = [
  {
    name: 'Silver',
    minLifetimeSpend: 0,
    pointsPerBlock: 1,
    rewardRatePercent: 5,
    color: 'Silver',
    icon: 'diamond',
    description: 'Nivel inicial con acumulación en cada compra liquidada.',
    benefits: 'Acumulación de puntos · Beneficios de cumpleaños · Promociones especiales',
    freeShipping: false,
    isActive: true,
    sortOrder: 0,
  },
  {
    name: 'Gold',
    minLifetimeSpend: 30000,
    pointsPerBlock: 2,
    rewardRatePercent: 10,
    color: 'Gold',
    icon: 'diamond',
    description: 'Mayor retorno en puntos y atención preferencial en joyería.',
    benefits:
      'Mayor acumulación de puntos · Atención preferencial · Limpiezas de cortesía · Preventas · Beneficios especiales en servicios',
    freeShipping: true,
    isActive: true,
    sortOrder: 1,
  },
  {
    name: 'Black Diamond',
    minLifetimeSpend: 75000,
    pointsPerBlock: 3,
    rewardRatePercent: 15,
    color: 'Black Diamond',
    icon: 'workspace_premium',
    description: 'Membresía VIP con máxima acumulación y experiencias exclusivas.',
    benefits:
      'Máxima acumulación de puntos · Atención personalizada · Eventos privados · Acceso anticipado a colecciones · Beneficios VIP',
    freeShipping: true,
    isActive: true,
    sortOrder: 2,
  },
];

export function computePercentageReward(
  eligibleAmount: number | string | Prisma.Decimal,
  rewardRatePercent: number | string | Prisma.Decimal,
  pointValueMxn: number | string | Prisma.Decimal,
): { rewardAmount: number; earnedPoints: number } {
  const eligible = new Prisma.Decimal(eligibleAmount || 0);
  const rate = new Prisma.Decimal(rewardRatePercent || 0);
  const pointValue = new Prisma.Decimal(pointValueMxn || 1);
  if (eligible.lte(0) || rate.lte(0) || pointValue.lte(0)) {
    return { rewardAmount: 0, earnedPoints: 0 };
  }
  const rewardDecimal = eligible.mul(rate).div(100);
  const earnedPoints = rewardDecimal.div(pointValue).floor().toNumber();
  const rewardAmount = Number(rewardDecimal.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2));
  return {
    rewardAmount,
    earnedPoints: Number.isFinite(earnedPoints) && earnedPoints > 0 ? earnedPoints : 0,
  };
}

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
    if (
      !id ||
      !actor.tenantId ||
      (actor.role !== Role.REVENDEDOR &&
        actor.role !== Role.VENDEDOR &&
        actor.role !== Role.TENANT_ADMIN &&
        actor.role !== Role.SYSTEM_ADMIN)
    ) {
      throw new ForbiddenException('Sólo el revendedor o administrador puede consultar 40 Aniversario');
    }
    return { id, tenantId: actor.tenantId, role: actor.role };
  }

  private cashier(actor: LoyaltyActor) {
    const id = actor.id || actor.sub;
    if (!id || !actor.tenantId || (actor.role !== Role.VENDEDOR && actor.role !== Role.TENANT_ADMIN && actor.role !== Role.SYSTEM_ADMIN)) {
      throw new ForbiddenException('No autorizado para consultar o aplicar lealtad en caja');
    }
    return { id, tenantId: actor.tenantId, role: actor.role };
  }

  private include = {
    tiers: {
      orderBy: [{ sortOrder: 'asc' as const }, { minLifetimeSpend: 'asc' as const }],
    },
  };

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

    const programName = String(input.name || '40 Aniversario').trim() || '40 Aniversario';
    const accrualMethod: LoyaltyAccrualMethod =
      input.accrualMethod === 'SPEND_BLOCK' ? LoyaltyAccrualMethod.SPEND_BLOCK : LoyaltyAccrualMethod.PERCENTAGE;
    const spendBlockMxn = Number(input.spendBlockMxn ?? 20);
    const pointValueMxn = Number(input.pointValueMxn);
    const minRedemptionPoints = Number(input.minRedemptionPoints);
    const maxRedemptionPercent = Number(input.maxRedemptionPercent);
    const inactivityMonths = Number(input.inactivityMonths);
    const evaluationMonths = Number(input.evaluationMonths ?? 12);

    if (!Number.isFinite(pointValueMxn) || pointValueMxn <= 0) {
      throw new BadRequestException('El valor monetario del punto debe ser mayor a cero');
    }
    if (!Number.isInteger(minRedemptionPoints) || minRedemptionPoints < 0) {
      throw new BadRequestException('El mínimo de canje debe ser un entero no negativo');
    }
    if (!Number.isFinite(maxRedemptionPercent) || maxRedemptionPercent < 0 || maxRedemptionPercent > 100) {
      throw new BadRequestException('El tope de canje debe estar entre 0% y 100%');
    }
    if (!Number.isInteger(inactivityMonths) || inactivityMonths < 1 || !Number.isInteger(evaluationMonths) || evaluationMonths < 1) {
      throw new BadRequestException('Las vigencias en meses deben ser al menos 1 mes');
    }

    const tiers = [...input.tiers].sort((a, b) => Number(a.minLifetimeSpend) - Number(b.minLifetimeSpend));
    const activeTiers = tiers.filter((t) => t.isActive !== false);
    if (activeTiers.length === 0) {
      throw new BadRequestException('Debe existir al menos una membresía activa');
    }
    if (Number(activeTiers[0]?.minLifetimeSpend) !== 0) {
      throw new BadRequestException('Debe existir un nivel inicial activo con umbral de $0');
    }
    if (
      new Set(tiers.map((t) => t.name.trim().toLowerCase())).size !== tiers.length ||
      new Set(activeTiers.map((t) => Number(t.minLifetimeSpend))).size !== activeTiers.length
    ) {
      throw new BadRequestException('Los niveles deben tener nombres y umbrales únicos');
    }
    for (const tier of tiers) {
      if (Number(tier.minLifetimeSpend) < 0) {
        throw new BadRequestException('Los umbrales de gasto no pueden ser negativos');
      }
      const rate = Number(tier.rewardRatePercent ?? 0);
      if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
        throw new BadRequestException('El porcentaje de recompensa debe estar entre 0% y 100%');
      }
    }

    const warnings = this.collectTierWarnings(activeTiers);

    return this.prisma.$transaction(async (tx) => {
      const replay = await tx.commerceAuditLog.findFirst({
        where: {
          tenantId: session.tenantId,
          entityType: 'LOYALTY_PROGRAM',
          action: 'LOYALTY_CONFIG_UPDATED',
          payload: { path: '$.idempotencyKey', equals: key },
        },
      });
      if (replay) {
        const existing = await tx.loyaltyProgram.findUniqueOrThrow({
          where: { tenantId_salesChannel: { tenantId: session.tenantId, salesChannel: SalesChannel.RESELLER_POS } },
          include: this.include,
        });
        return { ...this.serializeProgram(existing), warnings };
      }

      const program = await tx.loyaltyProgram.upsert({
        where: { tenantId_salesChannel: { tenantId: session.tenantId, salesChannel: SalesChannel.RESELLER_POS } },
        create: {
          tenantId: session.tenantId,
          salesChannel: SalesChannel.RESELLER_POS,
          name: programName,
          isActive: input.isActive,
          accrualMethod,
          spendBlockMxn: new Prisma.Decimal(spendBlockMxn),
          pointValueMxn: new Prisma.Decimal(pointValueMxn),
          minRedemptionPoints,
          maxRedemptionPercent: new Prisma.Decimal(maxRedemptionPercent),
          inactivityMonths,
          evaluationMonths,
        },
        update: {
          name: programName,
          isActive: input.isActive,
          accrualMethod,
          spendBlockMxn: new Prisma.Decimal(spendBlockMxn),
          pointValueMxn: new Prisma.Decimal(pointValueMxn),
          minRedemptionPoints,
          maxRedemptionPercent: new Prisma.Decimal(maxRedemptionPercent),
          inactivityMonths,
          evaluationMonths,
          rulesVersion: { increment: 1 },
        },
      });

      const existingTiers = await tx.loyaltyTier.findMany({ where: { programId: program.id } });
      const incomingNames = new Set(tiers.map((t) => t.name.trim().toLowerCase()));

      // Preserve historical tiers instead of physically deleting them
      for (const existing of existingTiers) {
        if (!incomingNames.has(existing.name.trim().toLowerCase())) {
          await tx.loyaltyTier.update({
            where: { id: existing.id },
            data: { isActive: false },
          });
        }
      }

      for (let index = 0; index < tiers.length; index += 1) {
        const tier = tiers[index];
        const trimmedName = tier.name.trim();
        await tx.loyaltyTier.upsert({
          where: { programId_name: { programId: program.id, name: trimmedName } },
          create: {
            programId: program.id,
            name: trimmedName,
            minLifetimeSpend: new Prisma.Decimal(tier.minLifetimeSpend),
            pointsPerBlock: Number(tier.pointsPerBlock ?? 1),
            rewardRatePercent: new Prisma.Decimal(tier.rewardRatePercent ?? 0),
            color: tier.color?.trim() || null,
            icon: tier.icon?.trim() || 'diamond',
            description: tier.description?.trim() || null,
            benefits: tier.benefits?.trim() || null,
            freeShipping: Boolean(tier.freeShipping),
            isActive: tier.isActive !== false,
            sortOrder: tier.sortOrder ?? index,
          },
          update: {
            minLifetimeSpend: new Prisma.Decimal(tier.minLifetimeSpend),
            pointsPerBlock: Number(tier.pointsPerBlock ?? 1),
            rewardRatePercent: new Prisma.Decimal(tier.rewardRatePercent ?? 0),
            color: tier.color?.trim() || null,
            icon: tier.icon?.trim() || 'diamond',
            description: tier.description?.trim() || null,
            benefits: tier.benefits?.trim() || null,
            freeShipping: Boolean(tier.freeShipping),
            isActive: tier.isActive !== false,
            sortOrder: tier.sortOrder ?? index,
          },
        });
      }

      await tx.commerceAuditLog.create({
        data: {
          tenantId: session.tenantId,
          actorId: session.id,
          entityType: 'LOYALTY_PROGRAM',
          entityId: program.id,
          action: 'LOYALTY_CONFIG_UPDATED',
          payload: {
            idempotencyKey: key,
            name: programName,
            accrualMethod,
            rulesVersion: program.rulesVersion,
          },
        },
      });

      const saved = await tx.loyaltyProgram.findUniqueOrThrow({
        where: { id: program.id },
        include: this.include,
      });
      return { ...this.serializeProgram(saved), warnings };
    });
  }

  async listMembers(actor: LoyaltyActor) {
    const session = this.tenantAdmin(actor);
    const items = await this.prisma.loyaltyAccount.findMany({
      where: { tenantId: session.tenantId },
      include: {
        reseller: { select: { id: true, name: true, email: true } },
        client: { select: { id: true, name: true, email: true, phone: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
    return {
      items: items.map((a) => ({
        id: a.id,
        resellerId: a.resellerId,
        clientId: a.clientId,
        name: a.client?.name || a.reseller?.name || 'Cliente',
        email: a.client?.email || a.reseller?.email || null,
        phone: a.client?.phone || null,
        pointsBalance: a.pointsBalance,
        lifetimePoints: a.lifetimePoints,
        lifetimeSpend: Number(a.lifetimeSpend),
        currentTier: a.currentTierName,
        updatedAt: a.updatedAt,
      })),
      total: items.length,
    };
  }

  async adjust(actor: LoyaltyActor, memberId: string, input: LoyaltyAdjustmentDto, idempotencyKey?: string) {
    const session = this.tenantAdmin(actor);
    const key = String(idempotencyKey || '').trim();
    const reason = String(input.reason || '').trim();
    if (key.length < 16 || !Number.isInteger(input.points) || input.points === 0 || !reason) {
      throw new BadRequestException('Ajuste, motivo e Idempotency-Key son obligatorios');
    }
    const program = await this.prisma.loyaltyProgram.findUnique({
      where: { tenantId_salesChannel: { tenantId: session.tenantId, salesChannel: SalesChannel.RESELLER_POS } },
    });
    if (!program) throw new NotFoundException('Configura 40 Aniversario antes de ajustar puntos');

    const [reseller, client] = await Promise.all([
      this.prisma.user.findFirst({ where: { id: memberId, tenantId: session.tenantId, role: Role.REVENDEDOR }, select: { id: true } }),
      this.prisma.client.findFirst({ where: { id: memberId, tenantId: session.tenantId }, select: { id: true } }),
    ]);
    if (!reseller && !client) throw new NotFoundException('Cliente o revendedor no encontrado');

    return this.prisma.$transaction(async (tx) => {
      const prior = await tx.loyaltyLedgerEntry.findUnique({
        where: { tenantId_programId_eventKey: { tenantId: session.tenantId, programId: program.id, eventKey: `manual:${key}` } },
      });
      if (prior) return prior;

      const account = client
        ? await tx.loyaltyAccount.upsert({
            where: { tenantId_programId_clientId: { tenantId: session.tenantId, programId: program.id, clientId: client.id } },
            create: { tenantId: session.tenantId, programId: program.id, clientId: client.id },
            update: {},
          })
        : await tx.loyaltyAccount.upsert({
            where: { tenantId_programId_resellerId: { tenantId: session.tenantId, programId: program.id, resellerId: reseller!.id } },
            create: { tenantId: session.tenantId, programId: program.id, resellerId: reseller!.id },
            update: {},
          });

      const next = account.pointsBalance + input.points;
      if (next < 0) throw new ConflictException('El ajuste excede el saldo disponible');
      const claimed = await tx.loyaltyAccount.updateMany({
        where: { id: account.id, version: account.version },
        data: {
          pointsBalance: next,
          lifetimePoints: input.points > 0 ? { increment: input.points } : undefined,
          version: { increment: 1 },
        },
      });
      if (claimed.count !== 1) throw new ConflictException('El saldo cambió; vuelve a intentar');

      const entry = await tx.loyaltyLedgerEntry.create({
        data: {
          tenantId: session.tenantId,
          programId: program.id,
          accountId: account.id,
          type: LoyaltyLedgerType.MANUAL_ADJUSTMENT,
          points: input.points,
          balanceAfter: next,
          sourceType: 'ADMIN',
          sourceId: session.id,
          eventKey: `manual:${key}`,
          description: reason,
          rulesVersion: program.rulesVersion,
          actorId: session.id,
        },
      });
      await tx.commerceAuditLog.create({
        data: {
          tenantId: session.tenantId,
          actorId: session.id,
          entityType: 'LOYALTY_ACCOUNT',
          entityId: account.id,
          action: 'LOYALTY_MANUAL_ADJUSTMENT',
          payload: { memberId, points: input.points, reason, idempotencyKey: key },
        },
      });
      return entry;
    });
  }

  async getPosSummary(actor: LoyaltyActor) {
    const session = this.cashier(actor);
    const program = await this.prisma.loyaltyProgram.findUnique({
      where: { tenantId_salesChannel: { tenantId: session.tenantId, salesChannel: SalesChannel.RESELLER_POS } },
      include: this.include,
    });
    return program ? this.serializeProgram(program) : this.defaultProgram();
  }

  async getPosClientSummary(actor: LoyaltyActor, clientId: string) {
    const session = this.cashier(actor);
    const cleanClientId = String(clientId || '').trim();
    if (!cleanClientId) throw new NotFoundException('Cliente no encontrado');

    if ((this.prisma as any).client?.findFirst) {
      const client = await this.prisma.client.findFirst({
        where: { id: cleanClientId, tenantId: session.tenantId },
        select: { id: true },
      });
      if (!client) throw new NotFoundException('Cliente no encontrado');
    }

    const program = await this.prisma.loyaltyProgram.findUnique({
      where: { tenantId_salesChannel: { tenantId: session.tenantId, salesChannel: SalesChannel.RESELLER_POS } },
      include: this.include,
    });
    if (!program) {
      return {
        clientId: cleanClientId,
        found: false,
        account: this.emptyAccount(this.defaultProgram().tiers),
      };
    }

    const account = await this.prisma.loyaltyAccount.findUnique({
      where: {
        tenantId_programId_clientId: {
          tenantId: session.tenantId,
          programId: program.id,
          clientId: cleanClientId,
        },
      },
    });
    const serialized = this.serializeProgram(program);
    return {
      clientId: cleanClientId,
      found: Boolean(account),
      account: account
        ? this.accountView(account, serialized.tiers)
        : this.emptyAccount(serialized.tiers),
    };
  }

  async getSelf(actor: LoyaltyActor, options?: { clientId?: string; purchaseAmount?: number }) {
    const session = this.self(actor);
    const cleanClientId = options?.clientId?.trim() || undefined;
    if (cleanClientId && (this.prisma as any).client?.findFirst) {
      const client = await this.prisma.client.findFirst({
        where: { id: cleanClientId, tenantId: session.tenantId },
        select: { id: true },
      });
      if (!client) throw new NotFoundException('Cliente no encontrado');
    }

    const program = await this.prisma.loyaltyProgram.findUnique({
      where: { tenantId_salesChannel: { tenantId: session.tenantId, salesChannel: SalesChannel.RESELLER_POS } },
      include: this.include,
    });
    if (!program) {
      const defaults = this.defaultProgram();
      const empty = this.emptyAccount(defaults.tiers);
      return {
        program: defaults.program,
        tiers: defaults.tiers,
        account: empty,
        movements: [],
        estimate: options?.purchaseAmount
          ? this.estimatePurchaseReward(defaults.program, defaults.tiers, empty, options.purchaseAmount)
          : null,
      };
    }

    const account = cleanClientId
      ? await this.prisma.loyaltyAccount.findUnique({
          where: {
            tenantId_programId_clientId: {
              tenantId: session.tenantId,
              programId: program.id,
              clientId: cleanClientId,
            },
          },
        })
      : await this.prisma.loyaltyAccount.findUnique({
          where: {
            tenantId_programId_resellerId: {
              tenantId: session.tenantId,
              programId: program.id,
              resellerId: session.id,
            },
          },
        });

    const hideClientMovements = Boolean(cleanClientId && session.role === Role.REVENDEDOR);
    const movements =
      account && !hideClientMovements
        ? await this.prisma.loyaltyLedgerEntry.findMany({
            where: { tenantId: session.tenantId, accountId: account.id },
            orderBy: { createdAt: 'desc' },
            take: 50,
          })
        : [];

    const serialized = this.serializeProgram(program);
    const accountSummary = account
      ? this.accountView(account, serialized.tiers)
      : this.emptyAccount(serialized.tiers);

    return {
      program: serialized.program,
      tiers: serialized.tiers,
      account: accountSummary,
      movements: movements.map((m) => ({
        id: m.id,
        type: m.type,
        points: m.points,
        description: m.description,
        createdAt: m.createdAt,
        balanceAfter: m.balanceAfter,
        rewardRateSnapshot: m.rewardRateSnapshot != null ? Number(m.rewardRateSnapshot) : null,
      })),
      estimate: options?.purchaseAmount
        ? this.estimatePurchaseReward(serialized.program, serialized.tiers, accountSummary, options.purchaseAmount)
        : null,
    };
  }

  async getSaleEligibility(actor: LoyaltyActor, saleId: string) {
    const session = this.cashier(actor);
    const sale = await this.prisma.commerceSale.findFirst({
      where: { id: saleId, tenantId: session.tenantId },
      select: { id: true, salesChannel: true, resellerId: true, clientId: true, totalAmount: true, status: true },
    });
    if (!sale) throw new NotFoundException('Orden de venta no encontrada');
    if (sale.salesChannel !== SalesChannel.RESELLER_POS && !sale.clientId) {
      return { eligible: false, reason: 'CLIENT_REQUIRED', pointsBalance: 0, maxPointsToRedeem: 0, discountAmount: 0 };
    }
    const program = await this.prisma.loyaltyProgram.findUnique({
      where: { tenantId_salesChannel: { tenantId: session.tenantId, salesChannel: SalesChannel.RESELLER_POS } },
      include: this.include,
    });
    if (!program?.isActive) {
      return { eligible: false, reason: 'PROGRAM_INACTIVE', pointsBalance: 0, maxPointsToRedeem: 0, discountAmount: 0 };
    }

    const account = sale.clientId
      ? await this.prisma.loyaltyAccount.findUnique({
          where: {
            tenantId_programId_clientId: {
              tenantId: session.tenantId,
              programId: program.id,
              clientId: sale.clientId,
            },
          },
        })
      : await this.prisma.loyaltyAccount.findUnique({
          where: {
            tenantId_programId_resellerId: {
              tenantId: session.tenantId,
              programId: program.id,
              resellerId: sale.resellerId,
            },
          },
        });

    const balance = account?.pointsBalance || 0;
    const totalDec = new Prisma.Decimal(sale.totalAmount);
    const percentCap = totalDec.mul(program.maxRedemptionPercent).div(100);
    const maxByPurchase = percentCap.div(program.pointValueMxn).floor().toNumber();
    const maxPoints = Math.max(0, Math.min(balance, maxByPurchase));
    const discountAmount = Number(
      new Prisma.Decimal(maxPoints).mul(program.pointValueMxn).toDecimalPlaces(2).toFixed(2),
    );
    return {
      eligible: balance >= program.minRedemptionPoints && maxPoints >= program.minRedemptionPoints,
      program: {
        name: program.name,
        minRedemptionPoints: program.minRedemptionPoints,
        pointValue: Number(program.pointValueMxn),
        maxRedemptionPercent: Number(program.maxRedemptionPercent),
      },
      resellerId: sale.resellerId,
      clientId: sale.clientId,
      pointsBalance: balance,
      maxPointsToRedeem: maxPoints,
      discountAmount,
    };
  }

  async redeemSaleInTx(
    tx: any,
    args: { tenantId: string; actorId: string; actorRole: Role; sale: any; points: number; idempotencyKey: string },
  ) {
    if (args.actorRole !== Role.VENDEDOR && args.actorRole !== Role.TENANT_ADMIN && args.actorRole !== Role.SYSTEM_ADMIN) {
      throw new ForbiddenException('No autorizado para aplicar puntos en caja');
    }
    if (args.sale.salesChannel !== SalesChannel.RESELLER_POS && !args.sale.clientId) {
      throw new BadRequestException('Selecciona un cliente registrado para canjear puntos 40 Aniversario');
    }
    const program = await tx.loyaltyProgram.findUnique({
      where: { tenantId_salesChannel: { tenantId: args.tenantId, salesChannel: SalesChannel.RESELLER_POS } },
    });
    if (!program?.isActive) throw new ConflictException('40 Aniversario no está activo');

    const points = Number(args.points);
    if (!Number.isInteger(points) || points < program.minRedemptionPoints || points <= 0) {
      throw new BadRequestException(`El canje mínimo es ${program.minRedemptionPoints} puntos`);
    }

    const account = args.sale.clientId
      ? await tx.loyaltyAccount.findUnique({
          where: {
            tenantId_programId_clientId: {
              tenantId: args.tenantId,
              programId: program.id,
              clientId: args.sale.clientId,
            },
          },
        })
      : await tx.loyaltyAccount.findUnique({
          where: {
            tenantId_programId_resellerId: {
              tenantId: args.tenantId,
              programId: program.id,
              resellerId: args.sale.resellerId,
            },
          },
        });

    if (!account || account.pointsBalance < points) {
      throw new ConflictException('Saldo de puntos insuficiente');
    }

    const discountDec = new Prisma.Decimal(points).mul(program.pointValueMxn).toDecimalPlaces(2);
    const maxDiscountDec = new Prisma.Decimal(args.sale.totalAmount)
      .mul(program.maxRedemptionPercent)
      .div(100)
      .toDecimalPlaces(2);
    if (discountDec.gt(maxDiscountDec)) {
      throw new BadRequestException('El canje excede el tope permitido para esta compra');
    }
    const discount = Number(discountDec.toFixed(2));

    const eventKey = `sale:${args.sale.id}:redeem:${args.idempotencyKey}`;
    const existing = await tx.loyaltyLedgerEntry.findUnique({
      where: { tenantId_programId_eventKey: { tenantId: args.tenantId, programId: program.id, eventKey } },
    });
    if (existing) return { points, discount, program, account, replayed: true };

    const next = account.pointsBalance - points;
    const claim = await tx.loyaltyAccount.updateMany({
      where: { id: account.id, tenantId: args.tenantId, version: account.version, pointsBalance: { gte: points } },
      data: { pointsBalance: next, version: { increment: 1 } },
    });
    if (claim.count !== 1) throw new ConflictException('El saldo de puntos cambió; vuelve a intentar');

    await tx.loyaltyLedgerEntry.create({
      data: {
        tenantId: args.tenantId,
        programId: program.id,
        accountId: account.id,
        type: LoyaltyLedgerType.REDEEM,
        points: -points,
        balanceAfter: next,
        sourceType: 'COMMERCE_SALE',
        sourceId: args.sale.id,
        eventKey,
        description: 'Canje aplicado en caja',
        rulesVersion: program.rulesVersion,
        tierNameSnapshot: account.currentTierName,
        pointValueSnapshot: program.pointValueMxn,
        actorId: args.actorId,
      },
    });
    return { points, discount, program, account, replayed: false };
  }

  async accrueSaleInTx(tx: any, sale: any, actorId: string) {
    if (Number(sale.creditedAmount || 0) > 0) return;
    if (sale.salesChannel !== SalesChannel.RESELLER_POS && !sale.clientId) return;
    if (sale.status && sale.status !== 'PAID') return;

    const program = await tx.loyaltyProgram.findUnique({
      where: { tenantId_salesChannel: { tenantId: sale.tenantId, salesChannel: SalesChannel.RESELLER_POS } },
      include: this.include,
    });
    if (!program?.isActive) return;

    const eventKey = `sale:${sale.id}:settled`;
    if (
      await tx.loyaltyLedgerEntry.findUnique({
        where: { tenantId_programId_eventKey: { tenantId: sale.tenantId, programId: program.id, eventKey } },
      })
    ) {
      return;
    }

    const account = sale.clientId
      ? await tx.loyaltyAccount.upsert({
          where: {
            tenantId_programId_clientId: {
              tenantId: sale.tenantId,
              programId: program.id,
              clientId: sale.clientId,
            },
          },
          create: { tenantId: sale.tenantId, programId: program.id, clientId: sale.clientId },
          update: {},
        })
      : await tx.loyaltyAccount.upsert({
          where: {
            tenantId_programId_resellerId: {
              tenantId: sale.tenantId,
              programId: program.id,
              resellerId: sale.resellerId,
            },
          },
          create: { tenantId: sale.tenantId, programId: program.id, resellerId: sale.resellerId },
          update: {},
        });

    const eligibleSpend = new Prisma.Decimal(sale.totalAmount || 0);
    if (eligibleSpend.lte(0)) return;

    const activeTiers = (program.tiers || []).filter((t: any) => t.isActive !== false);
    const priorSpend = new Prisma.Decimal(account.lifetimeSpend || 0);
    // Use tier active immediately BEFORE this purchase
    const prePurchaseTier = this.resolveTierForSpend(activeTiers, Number(priorSpend));

    let points = 0;
    if (program.accrualMethod === LoyaltyAccrualMethod.PERCENTAGE) {
      const rate = Number(prePurchaseTier?.rewardRatePercent ?? 0);
      points = computePercentageReward(eligibleSpend, rate, program.pointValueMxn).earnedPoints;
    } else {
      points =
        eligibleSpend.div(program.spendBlockMxn).floor().toNumber() *
        Number(prePurchaseTier?.pointsPerBlock || 1);
    }

    const nextLifetimeSpend = priorSpend.add(eligibleSpend);
    // Evaluate tier upgrade for subsequent purchases
    const postPurchaseTier = this.resolveTierForSpend(activeTiers, Number(nextLifetimeSpend));

    if (points <= 0) {
      const claim = await tx.loyaltyAccount.updateMany({
        where: { id: account.id, tenantId: sale.tenantId, version: account.version },
        data: {
          lifetimeSpend: { increment: eligibleSpend },
          currentTierName: postPurchaseTier?.name || account.currentTierName || null,
          version: { increment: 1 },
        },
      });
      if (claim.count !== 1) throw new ConflictException('El saldo de puntos cambió; vuelve a intentar');
      const preName = prePurchaseTier?.name || null;
      const postName = postPurchaseTier?.name || account.currentTierName || null;
      return {
        points: 0,
        rewardAmount: 0,
        preTierName: preName,
        postTierName: postName,
        tierUpgraded: Boolean(postName && preName && postName !== preName),
      };
    }

    const balance = account.pointsBalance + points;
    const claim = await tx.loyaltyAccount.updateMany({
      where: { id: account.id, tenantId: sale.tenantId, version: account.version },
      data: {
        pointsBalance: { increment: points },
        lifetimePoints: { increment: points },
        lifetimeSpend: { increment: eligibleSpend },
        currentTierName: postPurchaseTier?.name || null,
        version: { increment: 1 },
      },
    });
    if (claim.count !== 1) throw new ConflictException('El saldo de puntos cambió; vuelve a intentar');
    await tx.loyaltyLedgerEntry.create({
      data: {
        tenantId: sale.tenantId,
        programId: program.id,
        accountId: account.id,
        type: LoyaltyLedgerType.EARN,
        points,
        balanceAfter: balance,
        sourceType: 'COMMERCE_SALE',
        sourceId: sale.id,
        eventKey,
        description: `Puntos por venta liquidada`,
        rulesVersion: program.rulesVersion,
        tierNameSnapshot: prePurchaseTier?.name || null,
        spendBlockSnapshot: program.spendBlockMxn,
        rewardRateSnapshot: prePurchaseTier?.rewardRatePercent ?? null,
        pointValueSnapshot: program.pointValueMxn,
        eligibleSpendSnapshot: eligibleSpend,
        actorId,
      },
    });
    const rewardAmount = Number(
      new Prisma.Decimal(points).mul(program.pointValueMxn).toDecimalPlaces(2).toFixed(2),
    );
    const preName = prePurchaseTier?.name || null;
    const postName = postPurchaseTier?.name || null;
    return {
      points,
      rewardAmount,
      preTierName: preName,
      postTierName: postName,
      tierUpgraded: Boolean(postName && preName && postName !== preName),
    };
  }

  async reverseSaleInTx(
    tx: any,
    args: {
      tenantId: string;
      actorId: string;
      sale: any;
      refundAmount?: number;
      reversalKey: string;
      reason?: string;
    },
  ) {
    const program = await tx.loyaltyProgram.findUnique({
      where: { tenantId_salesChannel: { tenantId: args.tenantId, salesChannel: SalesChannel.RESELLER_POS } },
      include: this.include,
    });
    if (!program) return { reversedPoints: 0, restoredRedeemedPoints: 0 };

    const eventKey = `sale:${args.sale.id}:reversal:${args.reversalKey}`;
    const existing = await tx.loyaltyLedgerEntry.findUnique({
      where: { tenantId_programId_eventKey: { tenantId: args.tenantId, programId: program.id, eventKey } },
    });
    if (existing) return { replayed: true, reversedPoints: Math.abs(existing.points), restoredRedeemedPoints: 0 };

    const earnedEntry = await tx.loyaltyLedgerEntry.findFirst({
      where: {
        tenantId: args.tenantId,
        programId: program.id,
        sourceType: 'COMMERCE_SALE',
        sourceId: args.sale.id,
        type: LoyaltyLedgerType.EARN,
      },
    });
    if (!earnedEntry) return { reversedPoints: 0, restoredRedeemedPoints: 0 };

    const account = await tx.loyaltyAccount.findUnique({ where: { id: earnedEntry.accountId } });
    if (!account) return { reversedPoints: 0, restoredRedeemedPoints: 0 };

    const saleTotal = new Prisma.Decimal(args.sale.totalAmount || 0);
    const refundDec =
      args.refundAmount != null ? new Prisma.Decimal(args.refundAmount) : saleTotal;
    const isFullRefund = refundDec.gte(saleTotal) || saleTotal.lte(0);
    const targetReversePoints = isFullRefund
      ? earnedEntry.points
      : new Prisma.Decimal(earnedEntry.points).mul(refundDec).div(saleTotal).floor().toNumber();

    const actualDeducted = Math.min(account.pointsBalance, Math.max(0, targetReversePoints));
    const shortfall = Math.max(0, targetReversePoints - actualDeducted);
    const nextSpend = Prisma.Decimal.max(
      0,
      new Prisma.Decimal(account.lifetimeSpend || 0).sub(Prisma.Decimal.min(refundDec, saleTotal)),
    );
    const activeTiers = (program.tiers || []).filter((t: any) => t.isActive !== false);
    const nextTier = this.resolveTierForSpend(activeTiers, Number(nextSpend));
    const nextBalance = account.pointsBalance - actualDeducted;

    const updatedAccount = await tx.loyaltyAccount.updateMany({
      where: { id: account.id, tenantId: args.tenantId, version: account.version },
      data: {
        pointsBalance: nextBalance,
        lifetimeSpend: nextSpend,
        currentTierName: nextTier?.name || account.currentTierName,
        version: { increment: 1 },
      },
    });
    if (updatedAccount.count !== 1) {
      throw new ConflictException('La cuenta de lealtad cambió durante la reversión; vuelve a intentar');
    }

    if (actualDeducted > 0) {
      await tx.loyaltyLedgerEntry.create({
        data: {
          tenantId: args.tenantId,
          programId: program.id,
          accountId: account.id,
          type: LoyaltyLedgerType.REVERSAL,
          points: -actualDeducted,
          balanceAfter: nextBalance,
          sourceType: 'COMMERCE_SALE',
          sourceId: args.sale.id,
          eventKey,
          description: args.reason || (isFullRefund ? 'Reversión por cancelación de venta' : 'Reversión parcial por devolución'),
          rulesVersion: program.rulesVersion,
          tierNameSnapshot: earnedEntry.tierNameSnapshot,
          pointValueSnapshot: program.pointValueMxn,
          actorId: args.actorId,
        },
      });
    }

    if (shortfall > 0) {
      await tx.commerceAuditLog.create({
        data: {
          tenantId: args.tenantId,
          actorId: args.actorId,
          entityType: 'LOYALTY_ACCOUNT',
          entityId: account.id,
          action: 'LOYALTY_REVERSAL_SHORTFALL',
          payload: {
            saleId: args.sale.id,
            targetReversePoints,
            actualDeducted,
            shortfall,
          },
        },
      });
    }

    return { reversedPoints: actualDeducted, shortfall, restoredRedeemedPoints: 0 };
  }

  private resolveTierForSpend(tiers: any[], spend: number) {
    const sorted = [...tiers]
      .filter((t: any) => t.isActive !== false)
      .sort((a: any, b: any) => Number(a.minLifetimeSpend) - Number(b.minLifetimeSpend));
    return sorted.filter((t: any) => Number(t.minLifetimeSpend) <= spend).pop() || sorted[0] || null;
  }

  private collectTierWarnings(activeTiers: any[]): string[] {
    const sorted = [...activeTiers].sort((a, b) => Number(a.minLifetimeSpend) - Number(b.minLifetimeSpend));
    const warnings: string[] = [];
    for (let i = 1; i < sorted.length; i += 1) {
      const prevRate = Number(sorted[i - 1].rewardRatePercent ?? 0);
      const currRate = Number(sorted[i].rewardRatePercent ?? 0);
      if (currRate < prevRate) {
        warnings.push(
          `La tasa de ${sorted[i].name} (${currRate}%) es menor que la de ${sorted[i - 1].name} (${prevRate}%).`,
        );
      }
    }
    return warnings;
  }

  private estimatePurchaseReward(program: any, tiers: any[], account: any, purchaseAmount: number) {
    const activeTier = account?.currentTier || this.resolveTierForSpend(tiers, Number(account?.lifetimeSpend || 0));
    const rate = Number(activeTier?.rewardRatePercent ?? 0);
    const pointValue = Number(program?.pointValue ?? 1);
    const { rewardAmount, earnedPoints } =
      program?.accrualMethod === 'SPEND_BLOCK'
        ? {
            earnedPoints:
              Math.floor(purchaseAmount / Number(program?.spendBlock || 20)) *
              Number(activeTier?.pointsPerBlock || 1),
            rewardAmount:
              Math.floor(purchaseAmount / Number(program?.spendBlock || 20)) *
              Number(activeTier?.pointsPerBlock || 1) *
              pointValue,
          }
        : computePercentageReward(purchaseAmount, rate, pointValue);
    return {
      purchaseAmount,
      tierName: activeTier?.name || 'Silver',
      rewardRatePercent: rate,
      estimatedPoints: earnedPoints,
      estimatedRewardMxn: rewardAmount,
    };
  }

  private serializeProgram(program: any) {
    const sortedTiers = [...(program.tiers || [])].sort(
      (a: any, b: any) => Number(a.minLifetimeSpend) - Number(b.minLifetimeSpend),
    );
    return {
      program: {
        id: program.id,
        name: program.name || '40 Aniversario',
        isActive: program.isActive,
        accrualMethod: program.accrualMethod || 'PERCENTAGE',
        spendBlock: Number(program.spendBlockMxn),
        pointValue: Number(program.pointValueMxn),
        minRedemptionPoints: program.minRedemptionPoints,
        maxRedemptionPercent: Number(program.maxRedemptionPercent),
        inactivityMonths: program.inactivityMonths,
        evaluationMonths: program.evaluationMonths ?? 12,
        rulesVersion: program.rulesVersion,
      },
      tiers: sortedTiers.map((t: any, index: number) => ({
        id: t.id,
        name: t.name,
        minLifetimeSpend: Number(t.minLifetimeSpend),
        pointsPerBlock: t.pointsPerBlock,
        rewardRatePercent: Number(t.rewardRatePercent ?? 0),
        color: t.color,
        icon: t.icon || 'diamond',
        description: t.description || '',
        benefits: t.benefits,
        freeShipping: t.freeShipping,
        isActive: t.isActive !== false,
        sortOrder: t.sortOrder ?? index,
      })),
    };
  }

  private defaultProgram() {
    return {
      program: {
        name: '40 Aniversario',
        isActive: false,
        accrualMethod: 'PERCENTAGE',
        spendBlock: 20,
        pointValue: 1,
        minRedemptionPoints: 100,
        maxRedemptionPercent: 50,
        inactivityMonths: 12,
        evaluationMonths: 12,
        rulesVersion: 1,
      },
      tiers: DEFAULT_JEWELRY_TIERS,
    };
  }

  private toTierSummary(tier: any) {
    return tier
      ? {
          id: tier.id,
          name: tier.name,
          color: tier.color ?? null,
          icon: tier.icon ?? 'diamond',
          description: tier.description ?? '',
          benefits: tier.benefits ?? '',
          minSpend: Number(tier.minLifetimeSpend),
          pointsPerBlock: tier.pointsPerBlock,
          rewardRatePercent: Number(tier.rewardRatePercent ?? 0),
          freeShipping: Boolean(tier.freeShipping),
        }
      : null;
  }

  private emptyAccount(tiers: any[] = DEFAULT_JEWELRY_TIERS) {
    const sorted = [...tiers]
      .filter((t) => t.isActive !== false)
      .sort((a, b) => Number(a.minLifetimeSpend) - Number(b.minLifetimeSpend));
    return {
      pointsBalance: 0,
      lifetimePoints: 0,
      lifetimeSpend: 0,
      currentTier: this.toTierSummary(sorted[0]),
      nextTier: this.toTierSummary(sorted[1]),
      progressPercent: 0,
    };
  }

  private accountView(account: any, tiers: any[]) {
    const sorted = [...tiers]
      .filter((t) => t.isActive !== false)
      .sort((a, b) => Number(a.minLifetimeSpend) - Number(b.minLifetimeSpend));
    let currentIndex = 0;
    for (let i = 0; i < sorted.length; i += 1) {
      if (Number(sorted[i].minLifetimeSpend) <= Number(account.lifetimeSpend)) currentIndex = i;
    }
    const current = sorted[currentIndex];
    const next = sorted[currentIndex + 1];
    const progress = next
      ? Math.min(
          100,
          Math.round(
            ((Number(account.lifetimeSpend) - Number(current.minLifetimeSpend)) /
              (Number(next.minLifetimeSpend) - Number(current.minLifetimeSpend))) *
              100,
          ),
        )
      : 100;
    return {
      pointsBalance: account.pointsBalance,
      lifetimePoints: account.lifetimePoints,
      lifetimeSpend: Number(account.lifetimeSpend),
      currentTier:
        this.toTierSummary(current) ||
        (account.currentTierName ? { name: account.currentTierName, minSpend: 0 } : null),
      nextTier: this.toTierSummary(next),
      progressPercent: progress,
    };
  }

  async expireInactiveAccountsGlobally(
    now = new Date(),
  ): Promise<{ expiredAccounts: number; expiredPoints: number }> {
    const programs = await this.prisma.loyaltyProgram.findMany({
      where: { isActive: true, inactivityMonths: { gt: 0 } },
      select: { id: true, tenantId: true, inactivityMonths: true, rulesVersion: true, pointValueMxn: true },
    });

    let expiredAccounts = 0;
    let expiredPoints = 0;
    const periodTag = now.toISOString().slice(0, 7);

    for (const program of programs) {
      const cutoff = new Date(now);
      cutoff.setMonth(cutoff.getMonth() - program.inactivityMonths);

      const accounts = await this.prisma.loyaltyAccount.findMany({
        where: { tenantId: program.tenantId, programId: program.id, pointsBalance: { gt: 0 } },
        take: 200,
        select: {
          id: true,
          pointsBalance: true,
          version: true,
          updatedAt: true,
          ledgerEntries: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true } },
        },
      });

      for (const account of accounts) {
        const lastActivity = account.ledgerEntries?.[0]?.createdAt ?? account.updatedAt;
        if (lastActivity && new Date(lastActivity).getTime() > cutoff.getTime()) {
          continue;
        }

        await this.prisma.$transaction(async (tx: any) => {
          const eventKey = `account:${account.id}:expire:${periodTag}`;
          const existing = await tx.loyaltyLedgerEntry.findUnique({
            where: {
              tenantId_programId_eventKey: {
                tenantId: program.tenantId,
                programId: program.id,
                eventKey,
              },
            },
          });
          if (existing) return;

          const fresh = await tx.loyaltyAccount.findUnique({
            where: { id: account.id },
            select: { id: true, tenantId: true, pointsBalance: true, version: true },
          });
          if (!fresh || fresh.pointsBalance <= 0) return;

          const claimed = await tx.loyaltyAccount.updateMany({
            where: {
              id: fresh.id,
              tenantId: program.tenantId,
              version: fresh.version,
              pointsBalance: fresh.pointsBalance,
            },
            data: { pointsBalance: 0, version: { increment: 1 } },
          });
          if (claimed.count !== 1) return;

          await tx.loyaltyLedgerEntry.create({
            data: {
              tenantId: program.tenantId,
              programId: program.id,
              accountId: fresh.id,
              type: LoyaltyLedgerType.EXPIRATION,
              points: -fresh.pointsBalance,
              balanceAfter: 0,
              sourceType: 'LOYALTY_EXPIRATION',
              sourceId: fresh.id,
              eventKey,
              description: `Expiración automática por ${program.inactivityMonths} meses de inactividad`,
              rulesVersion: program.rulesVersion,
              pointValueSnapshot: program.pointValueMxn,
            },
          });

          expiredAccounts += 1;
          expiredPoints += fresh.pointsBalance;
        });
      }
    }

    return { expiredAccounts, expiredPoints };
  }
}
