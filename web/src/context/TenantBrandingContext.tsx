import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../services/api';

export interface TenantBranding {
    tenantId: string | null;
    name: string;
    slug: string | null;
    domain: string;
    logoUrl: string | null;
    primaryColor: string;
}

const KNOWN_HOST_DEFAULTS: Record<string, TenantBranding> = {
    'fabiola.pitayacode.io': {
        tenantId: null,
        name: 'Fabiola',
        slug: 'fabiola',
        domain: 'fabiola.pitayacode.io',
        logoUrl: null,
        primaryColor: '#0f172a',
    },
    '40aniversario.pitayacode.io': {
        tenantId: null,
        name: '40 Aniversario',
        slug: '40aniversario',
        domain: '40aniversario.pitayacode.io',
        logoUrl: null,
        primaryColor: '#b45309',
    },
};

function getInitialBranding(): TenantBranding {
    const hostname = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : 'luxuryos.pitayacode.io';
    try {
        const cached = sessionStorage.getItem(`tenant_branding:${hostname}`);
        if (cached) {
            const parsed = JSON.parse(cached);
            if (parsed && typeof parsed.name === 'string') {
                return parsed;
            }
        }
    } catch {
        // ignore storage errors
    }

    if (KNOWN_HOST_DEFAULTS[hostname]) {
        return KNOWN_HOST_DEFAULTS[hostname];
    }

    return {
        tenantId: null,
        name: 'CARED',
        slug: 'cared',
        domain: hostname || 'luxuryos.pitayacode.io',
        logoUrl: '/cared-logo.png',
        primaryColor: '#e01520',
    };
}

function applyDocumentBranding(branding: TenantBranding) {
    if (typeof document === 'undefined') return;
    document.title = branding.name || 'LuxuryOS';
    document.documentElement.style.setProperty('--brand-primary', branding.primaryColor || '#e01520');

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta && branding.primaryColor) {
        themeMeta.setAttribute('content', branding.primaryColor);
    }

    if (branding.logoUrl) {
        const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
        if (iconLink) {
            iconLink.href = branding.logoUrl;
        }
    }
}

interface TenantBrandingContextValue {
    branding: TenantBranding;
    isLoading: boolean;
    refreshBranding: () => Promise<void>;
}

const TenantBrandingContext = createContext<TenantBrandingContextValue>({
    branding: getInitialBranding(),
    isLoading: false,
    refreshBranding: async () => {},
});

export const TenantBrandingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [branding, setBranding] = useState<TenantBranding>(() => getInitialBranding());
    const [isLoading, setIsLoading] = useState<boolean>(true);

    const refreshBranding = useCallback(async () => {
        const hostname = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
        try {
            const { data } = await api.get('/auth/tenant-branding', {
                params: hostname ? { domain: hostname } : undefined,
            });
            if (data && typeof data.name === 'string') {
                const next: TenantBranding = {
                    tenantId: data.tenantId ?? null,
                    name: data.name,
                    slug: data.slug ?? null,
                    domain: data.domain || hostname,
                    logoUrl: data.logoUrl ?? null,
                    primaryColor: data.primaryColor || '#e01520',
                };
                setBranding(next);
                applyDocumentBranding(next);
                try {
                    sessionStorage.setItem(`tenant_branding:${hostname}`, JSON.stringify(next));
                } catch {
                    // ignore storage errors
                }
            }
        } catch {
            // Keep hostname fallback when offline or API unreachable
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        applyDocumentBranding(branding);
    }, [branding]);

    useEffect(() => {
        void refreshBranding();
    }, [refreshBranding]);

    return (
        <TenantBrandingContext.Provider value={{ branding, isLoading, refreshBranding }}>
            {children}
        </TenantBrandingContext.Provider>
    );
};

export const useTenantBranding = () => useContext(TenantBrandingContext);
