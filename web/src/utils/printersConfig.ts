import api from '../services/api';

export type PrinterConnectionType = 'AIRPRINT' | 'IP_TCP';
export type PrinterPaperSize = '62mm' | '80mm' | '58mm';

export interface PrinterProfile {
    id: string;
    name: string;
    connectionType: PrinterConnectionType;
    paperSize: PrinterPaperSize;
    ipAddress?: string;
    port?: number;
    columns?: number;
    isDefault?: boolean;
}

export interface PrintersConfig {
    printers: PrinterProfile[];
    stations: {
        workshopLabelPrinterId: string;
        posTicketPrinterId: string;
        kioskTicketPrinterId: string;
    };
    options: {
        autoOpenLabelModalOnOrderCreate: boolean;
        defaultLabelCopies: number;
        bridgeUrl: string;
    };
}

export const PRINTERS_CONFIG_SETTING_KEY = 'printers_config';

export const DEFAULT_PRINTERS_CONFIG: PrintersConfig = {
    printers: [
        {
            id: 'brother-ql-810w',
            name: 'Brother QL-810W (Etiquetas)',
            connectionType: 'AIRPRINT',
            paperSize: '62mm',
            columns: 32,
            isDefault: true,
        },
    ],
    stations: {
        workshopLabelPrinterId: 'brother-ql-810w',
        posTicketPrinterId: '',
        kioskTicketPrinterId: '',
    },
    options: {
        autoOpenLabelModalOnOrderCreate: true,
        defaultLabelCopies: 1,
        bridgeUrl: '',
    },
};

export function parsePrintersConfig(raw: unknown): PrintersConfig {
    if (!raw) return DEFAULT_PRINTERS_CONFIG;
    try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (!parsed || typeof parsed !== 'object') return DEFAULT_PRINTERS_CONFIG;
        const p = parsed as Partial<PrintersConfig>;
        const printers = Array.isArray(p.printers) && p.printers.length > 0
            ? p.printers.map((item, idx) => ({
                id: String(item.id || `printer-${idx + 1}`),
                name: String(item.name || 'Impresora'),
                connectionType: (item.connectionType === 'IP_TCP' ? 'IP_TCP' : 'AIRPRINT') as PrinterConnectionType,
                paperSize: (item.paperSize === '80mm' || item.paperSize === '58mm' ? item.paperSize : '62mm') as PrinterPaperSize,
                ipAddress: typeof item.ipAddress === 'string' ? item.ipAddress.trim() : '',
                port: Number(item.port) > 0 ? Number(item.port) : 9100,
                columns: Number(item.columns) > 0 ? Number(item.columns) : 32,
                isDefault: Boolean(item.isDefault),
            }))
            : DEFAULT_PRINTERS_CONFIG.printers;

        return {
            printers,
            stations: {
                workshopLabelPrinterId: String(p.stations?.workshopLabelPrinterId ?? printers[0]?.id ?? ''),
                posTicketPrinterId: String(p.stations?.posTicketPrinterId ?? ''),
                kioskTicketPrinterId: String(p.stations?.kioskTicketPrinterId ?? ''),
            },
            options: {
                autoOpenLabelModalOnOrderCreate: p.options?.autoOpenLabelModalOnOrderCreate !== false,
                defaultLabelCopies: Math.min(5, Math.max(1, Number(p.options?.defaultLabelCopies) || 1)),
                bridgeUrl: typeof p.options?.bridgeUrl === 'string' ? p.options.bridgeUrl.trim() : '',
            },
        };
    } catch {
        return DEFAULT_PRINTERS_CONFIG;
    }
}

export function readLocalPrintersConfig(): PrintersConfig {
    try {
        return parsePrintersConfig(localStorage.getItem(PRINTERS_CONFIG_SETTING_KEY));
    } catch {
        return DEFAULT_PRINTERS_CONFIG;
    }
}

export async function loadPrintersConfigFromServer(): Promise<PrintersConfig> {
    try {
        const { data } = await api.get('/settings');
        if (data?.[PRINTERS_CONFIG_SETTING_KEY]) {
            const parsed = parsePrintersConfig(data[PRINTERS_CONFIG_SETTING_KEY]);
            try {
                localStorage.setItem(PRINTERS_CONFIG_SETTING_KEY, JSON.stringify(parsed));
            } catch {}
            return parsed;
        }
    } catch {
        // Fallback to local cache
    }
    return readLocalPrintersConfig();
}

export async function savePrintersConfigToServer(config: PrintersConfig): Promise<PrintersConfig> {
    const normalized = parsePrintersConfig(config);
    await api.post('/settings', {
        [PRINTERS_CONFIG_SETTING_KEY]: JSON.stringify(normalized),
    });
    try {
        localStorage.setItem(PRINTERS_CONFIG_SETTING_KEY, JSON.stringify(normalized));
    } catch {}
    return normalized;
}
