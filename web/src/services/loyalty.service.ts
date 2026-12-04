import api from './api';

export type LoyaltyTier = {
    id?: string;
    name: string;
    minimumSpend: number;
    pointsPerBlock: number;
    color: string;
    freeShipping: boolean;
    benefits: string;
};

export type LoyaltyProgram = {
    id?: string;
    name: string;
    active: boolean;
    spendBlockAmount: number;
    pointValue: number;
    minimumRedemptionPoints: number;
    maximumRedemptionPercent: number;
    welcomeBonusPoints: number;
    anniversaryBonusPoints: number;
    referralBonusPoints: number;
    inactivityExpirationMonths: number;
    campaignMultiplier: number;
    campaignName?: string;
};

export type LoyaltyMember = {
    id: string;
    resellerId: string;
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
    pointsBalance: number;
    maxPointsToRedeem: number;
    discountAmount: number;
};

const idempotencyKey = () => globalThis.crypto?.randomUUID?.()
    || `loyalty-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const mapProgramFromServer = (raw: any): LoyaltyProgram => ({
    id: raw?.id,
    name: raw?.name || '40 Aniversario',
    active: Boolean(raw?.isActive ?? raw?.active ?? false),
    spendBlockAmount: Number(raw?.spendBlock ?? raw?.spendBlockMxn ?? raw?.spendBlockAmount ?? 20),
    pointValue: Number(raw?.pointValue ?? raw?.pointValueMxn ?? 1),
    minimumRedemptionPoints: Number(raw?.minRedemptionPoints ?? raw?.minimumRedemptionPoints ?? 25),
    maximumRedemptionPercent: Number(raw?.maxRedemptionPercent ?? raw?.maximumRedemptionPercent ?? 50),
    welcomeBonusPoints: Number(raw?.welcomeBonusPoints ?? 0),
    anniversaryBonusPoints: Number(raw?.anniversaryBonusPoints ?? 0),
    referralBonusPoints: Number(raw?.referralBonusPoints ?? 0),
    inactivityExpirationMonths: Number(raw?.inactivityMonths ?? raw?.inactivityExpirationMonths ?? 12),
    campaignMultiplier: Number(raw?.campaignMultiplier ?? 1),
    campaignName: raw?.campaignName || '',
});

const mapTiersFromServer = (rawTiers: any[] = []): LoyaltyTier[] =>
    rawTiers.map((t) => ({
        id: t?.id,
        name: String(t?.name || ''),
        minimumSpend: Number(t?.minLifetimeSpend ?? t?.minimumSpend ?? 0),
        pointsPerBlock: Number(t?.pointsPerBlock ?? 1),
        color: String(t?.color || 'Bronce'),
        freeShipping: Boolean(t?.freeShipping),
        benefits: String(t?.benefits || ''),
    }));

const mapMemberFromServer = (raw: any): LoyaltyMember => ({
    id: String(raw?.id || raw?.resellerId || ''),
    resellerId: String(raw?.resellerId || raw?.id || ''),
    resellerName: String(raw?.resellerName || raw?.name || raw?.email || 'Revendedor'),
    resellerEmail: raw?.resellerEmail ?? raw?.email ?? '',
    tierName: String(raw?.tierName || (typeof raw?.currentTier === 'string' ? raw.currentTier : raw?.currentTier?.name) || 'Bronce'),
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
    saveConfiguration: async (program: LoyaltyProgram, tiers: LoyaltyTier[]) => {
        const payload = {
            isActive: Boolean(program.active),
            spendBlockMxn: Number(program.spendBlockAmount),
            pointValueMxn: Number(program.pointValue),
            minRedemptionPoints: Math.round(Number(program.minimumRedemptionPoints)),
            maxRedemptionPercent: Number(program.maximumRedemptionPercent),
            inactivityMonths: Math.round(Number(program.inactivityExpirationMonths)),
            tiers: tiers.map((t) => ({
                name: String(t.name || '').trim(),
                minLifetimeSpend: Number(t.minimumSpend || 0),
                pointsPerBlock: Math.round(Number(t.pointsPerBlock || 1)),
                color: t.color ? String(t.color).trim() : undefined,
                benefits: t.benefits ? String(t.benefits).trim() : undefined,
                freeShipping: Boolean(t.freeShipping),
            })),
        };
        const response = await api.put('/commerce/loyalty', payload, {
            headers: { 'Idempotency-Key': idempotencyKey() },
        });
        return {
            program: mapProgramFromServer(response.data?.program),
            tiers: mapTiersFromServer(response.data?.tiers),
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
    adjustPoints: async (resellerId: string, points: number, reason: string) => {
        const response = await api.post(`/commerce/loyalty/members/${encodeURIComponent(resellerId)}/adjustments`, {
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
