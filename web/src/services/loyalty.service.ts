import api from './api';

export type LoyaltyAccrualMethod = 'PERCENTAGE' | 'SPEND_BLOCK';

export type LoyaltyTier = {
    id?: string;
    name: string;
    minimumSpend: number;
    pointsPerBlock: number;
    rewardRatePercent: number;
    color: string;
    icon: string;
    description: string;
    freeShipping: boolean;
    benefits: string;
    isActive: boolean;
    sortOrder: number;
};

export type LoyaltyProgram = {
    id?: string;
    name: string;
    active: boolean;
    accrualMethod: LoyaltyAccrualMethod;
    spendBlockAmount: number;
    pointValue: number;
    minimumRedemptionPoints: number;
    maximumRedemptionPercent: number;
    welcomeBonusPoints: number;
    anniversaryBonusPoints: number;
    referralBonusPoints: number;
    inactivityExpirationMonths: number;
    evaluationMonths: number;
    campaignMultiplier: number;
    campaignName?: string;
};

export type LoyaltyMember = {
    id: string;
    resellerId: string;
    clientId?: string | null;
    resellerName: string;
    resellerEmail?: string;
    tierName: string;
    pointsBalance: number;
    lifetimePoints: number;
    lifetimeSpend: number;
    updatedAt: string;
};

export type LoyaltySaleEligibility = {
    eligible: boolean;
    reason?: string;
    program?: {
        name: string;
        minRedemptionPoints: number;
        pointValue: number;
        maxRedemptionPercent: number;
    };
    resellerId?: string;
    clientId?: string | null;
    pointsBalance: number;
    maxPointsToRedeem: number;
    discountAmount: number;
};

export type LoyaltyClientAccountSummary = {
    pointsBalance: number;
    lifetimePoints: number;
    lifetimeSpend: number;
    currentTier: {
        id?: string;
        name: string;
        minSpend?: number;
        rewardRatePercent?: number;
    } | null;
    nextTier?: {
        id?: string;
        name: string;
        minSpend?: number;
    } | null;
    progressPercent?: number;
};

const idempotencyKey = () => globalThis.crypto?.randomUUID?.()
    || `loyalty-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const mapProgramFromServer = (raw: any): LoyaltyProgram => ({
    id: raw?.id,
    name: raw?.name || '40 Aniversario',
    active: Boolean(raw?.isActive ?? raw?.active ?? false),
    accrualMethod: raw?.accrualMethod === 'SPEND_BLOCK' ? 'SPEND_BLOCK' : 'PERCENTAGE',
    spendBlockAmount: Number(raw?.spendBlock ?? raw?.spendBlockMxn ?? raw?.spendBlockAmount ?? 20),
    pointValue: Number(raw?.pointValue ?? raw?.pointValueMxn ?? 1),
    minimumRedemptionPoints: Number(raw?.minRedemptionPoints ?? raw?.minimumRedemptionPoints ?? 100),
    maximumRedemptionPercent: Number(raw?.maxRedemptionPercent ?? raw?.maximumRedemptionPercent ?? 50),
    welcomeBonusPoints: Number(raw?.welcomeBonusPoints ?? 0),
    anniversaryBonusPoints: Number(raw?.anniversaryBonusPoints ?? 0),
    referralBonusPoints: Number(raw?.referralBonusPoints ?? 0),
    inactivityExpirationMonths: Number(raw?.inactivityMonths ?? raw?.inactivityExpirationMonths ?? 12),
    evaluationMonths: Number(raw?.evaluationMonths ?? 12),
    campaignMultiplier: Number(raw?.campaignMultiplier ?? 1),
    campaignName: raw?.campaignName || '',
});

const mapTiersFromServer = (rawTiers: any[] = []): LoyaltyTier[] =>
    rawTiers.map((t, index) => ({
        id: t?.id,
        name: String(t?.name || ''),
        minimumSpend: Number(t?.minLifetimeSpend ?? t?.minimumSpend ?? 0),
        pointsPerBlock: Number(t?.pointsPerBlock ?? 1),
        rewardRatePercent: Number(t?.rewardRatePercent ?? 0),
        color: String(t?.color || t?.name || 'Silver'),
        icon: String(t?.icon || 'diamond'),
        description: String(t?.description || ''),
        freeShipping: Boolean(t?.freeShipping),
        benefits: String(t?.benefits || ''),
        isActive: t?.isActive !== false,
        sortOrder: Number(t?.sortOrder ?? index),
    }));

const mapMemberFromServer = (raw: any): LoyaltyMember => ({
    id: String(raw?.id || raw?.clientId || raw?.resellerId || ''),
    resellerId: String(raw?.clientId || raw?.resellerId || raw?.id || ''),
    clientId: raw?.clientId ?? null,
    resellerName: String(raw?.resellerName || raw?.name || raw?.email || 'Cliente'),
    resellerEmail: raw?.resellerEmail ?? raw?.email ?? '',
    tierName: String(raw?.tierName || (typeof raw?.currentTier === 'string' ? raw.currentTier : raw?.currentTier?.name) || 'Silver'),
    pointsBalance: Number(raw?.pointsBalance || 0),
    lifetimePoints: Number(raw?.lifetimePoints || 0),
    lifetimeSpend: Number(raw?.lifetimeSpend || 0),
    updatedAt: String(raw?.updatedAt || ''),
});

export const LoyaltyService = {
    getConfiguration: async (): Promise<{ program: LoyaltyProgram; tiers: LoyaltyTier[] }> => {
        const response = await api.get('/commerce/loyalty');
        return {
            program: mapProgramFromServer(response.data?.program),
            tiers: mapTiersFromServer(response.data?.tiers),
        };
    },
    getPosSummary: async (): Promise<{ program: LoyaltyProgram; tiers: LoyaltyTier[] }> => {
        const response = await api.get('/commerce/loyalty/summary');
        return {
            program: mapProgramFromServer(response.data?.program),
            tiers: mapTiersFromServer(response.data?.tiers),
        };
    },
    getPosClientSummary: async (
        clientId: string,
    ): Promise<{ clientId: string; found: boolean; account: LoyaltyClientAccountSummary }> => {
        const response = await api.get(`/commerce/loyalty/clients/${encodeURIComponent(clientId)}`);
        return response.data;
    },
    saveConfiguration: async (program: LoyaltyProgram, tiers: LoyaltyTier[]) => {
        const payload = {
            name: String(program.name || '40 Aniversario').trim() || '40 Aniversario',
            isActive: Boolean(program.active),
            accrualMethod: program.accrualMethod || 'PERCENTAGE',
            spendBlockMxn: Number(program.spendBlockAmount || 20),
            pointValueMxn: Number(program.pointValue),
            minRedemptionPoints: Math.round(Number(program.minimumRedemptionPoints)),
            maxRedemptionPercent: Number(program.maximumRedemptionPercent),
            inactivityMonths: Math.round(Number(program.inactivityExpirationMonths)),
            evaluationMonths: Math.round(Number(program.evaluationMonths || 12)),
            tiers: tiers.map((t, index) => ({
                id: t.id,
                name: String(t.name || '').trim(),
                minLifetimeSpend: Number(t.minimumSpend || 0),
                pointsPerBlock: Math.max(1, Math.round(Number(t.pointsPerBlock || 1))),
                rewardRatePercent: Number(t.rewardRatePercent || 0),
                color: t.color ? String(t.color).trim() : undefined,
                icon: t.icon ? String(t.icon).trim() : 'diamond',
                description: t.description ? String(t.description).trim() : undefined,
                benefits: t.benefits ? String(t.benefits).trim() : undefined,
                freeShipping: Boolean(t.freeShipping),
                isActive: t.isActive !== false,
                sortOrder: Number(t.sortOrder ?? index),
            })),
        };
        const response = await api.put('/commerce/loyalty', payload, {
            headers: { 'Idempotency-Key': idempotencyKey() },
        });
        return {
            program: mapProgramFromServer(response.data?.program),
            tiers: mapTiersFromServer(response.data?.tiers),
            warnings: Array.isArray(response.data?.warnings) ? response.data.warnings : [],
        };
    },
    getMembers: async (search = ''): Promise<{ items: LoyaltyMember[]; total: number }> => {
        const response = await api.get('/commerce/loyalty/members', { params: { search, limit: 200 } });
        const mapped = (Array.isArray(response.data?.items) ? response.data.items : []).map(mapMemberFromServer);
        const q = search.trim().toLowerCase();
        const items = q
            ? mapped.filter(
                  (m: LoyaltyMember) =>
                      m.resellerName.toLowerCase().includes(q) || (m.resellerEmail || '').toLowerCase().includes(q),
              )
            : mapped;
        return { items, total: items.length };
    },
    adjustPoints: async (memberId: string, points: number, reason: string) => {
        const response = await api.post(`/commerce/loyalty/members/${encodeURIComponent(memberId)}/adjustments`, {
            points,
            reason,
        }, { headers: { 'Idempotency-Key': idempotencyKey() } });
        return response.data;
    },
    getSaleEligibility: async (saleId: string): Promise<LoyaltySaleEligibility> => {
        const response = await api.get(`/commerce/loyalty/sales/${encodeURIComponent(saleId)}/eligibility`);
        return response.data;
    },
};
