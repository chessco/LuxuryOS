import api from './api';

export type CreatedOrdersReportFilters = {
    from?: string;
    to?: string;
    type?: string;
    createdBy?: string;
    status?: 'ACTIVE' | 'DELETED' | 'ALL';
    search?: string;
    limit?: number;
};

export type CreatedOrderReportItem = {
    id: string;
    orderCode?: string | null;
    createdAt: string;
    client?: { name?: string | null; phone?: string | null } | null;
    type?: string | null;
    pieces: string[];
    totalAmount?: number | null;
    createdBy?: { name?: string | null; email?: string | null } | null;
    assignedTo?: string | null;
    status?: string | null;
    recordStatus: 'ACTIVE' | 'DELETED';
    deletedAt?: string | null;
    deletionReason?: string | null;
    deletedBy?: { name?: string | null; email?: string | null } | null;
};

export type CreatedOrdersReportResponse = {
    items: CreatedOrderReportItem[];
    summary: { total: number; active: number; deleted: number };
};

export const CreatedOrdersReportService = {
    getAll: async (filters: CreatedOrdersReportFilters): Promise<CreatedOrdersReportResponse> => {
        const response = await api.get('/kanban/reports/created-orders', { params: filters });
        return response.data;
    },
};
