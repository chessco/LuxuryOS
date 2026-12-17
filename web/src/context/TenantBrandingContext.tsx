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

export function isCaredBranding(branding?: { slug?: string | null; domain?: string | null; name?: string | null }): boolean {
    const slug = String(branding?.slug || '').toLowerCase();
    const domain = String(branding?.domain || '').toLowerCase();
    const hostname = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
    if (slug === 'fabiola' || domain.includes('fabiola') || hostname === 'fabiola.pitayacode.io') {
        return false;
    }
    return (
        slug === 'cared' ||
        domain === 'cared.pitayacode.io' ||
        domain === 'luxuryos.pitayacode.io' ||
        hostname === 'cared.pitayacode.io' ||
        hostname === 'luxuryos.pitayacode.io'
    );
}

const KNOWN_HOST_DEFAULTS: Record<string, TenantBranding> = {
    'fabiola.pitayacode.io': {
        tenantId: null,
        name: 'Joyería Fabiola',
        slug: 'fabiola',
        domain: 'fabiola.pitayacode.io',
        logoUrl: '/fabiola-wordmark.png',
        primaryColor: '#FEB505',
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

    const faviconUrl =
        branding.slug === 'fabiola'
            ? '/fabiola-icon.png'
            : branding.slug === 'cared' || branding.logoUrl === '/cared-logo.png'
            ? '/favicon.png'
            : branding.logoUrl;
    if (faviconUrl) {
        const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
        if (iconLink) {
            iconLink.href = faviconUrl;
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
                const defaultLogo = data.slug === 'fabiola' ? '/fabiola-wordmark.png' : null;
                const next: TenantBranding = {
                    tenantId: data.tenantId ?? null,
                    name: data.name,
                    slug: data.slug ?? null,
                    domain: data.domain || hostname,
                    logoUrl: data.logoUrl ?? defaultLogo,
                    primaryColor: data.primaryColor || '#e01520',
                };
                setBranding(next);
                applyDocumentBranding(next);
                try {
                    sessionStorage.setItem(`tenant_branding:${hostname}`, JSON.stringify(next));
                } catch {
                    // ignore storage errors
                }

                // Si SYSTEM_ADMIN tiene un token previo de otro tenant y no eligió otro manualmente,
                // alinear automáticamente el tenant activo al del dominio actual (ej. Fabiola).
                try {
                    const token = localStorage.getItem('token');
                    const rawUser = localStorage.getItem('user');
                    const manualOverride = sessionStorage.getItem('tenant_manual_override');
                    const autoAlignedKey = `tenant_auto_aligned:${hostname}:${next.tenantId}`;
                    if (
                        token &&
                        rawUser &&
                        next.tenantId &&
                        !manualOverride &&
                        !sessionStorage.getItem(autoAlignedKey)
                    ) {
                        const parsedUser = JSON.parse(rawUser);
                        if (parsedUser?.role === 'SYSTEM_ADMIN' && parsedUser?.tenantId !== next.tenantId) {
                            sessionStorage.setItem(autoAlignedKey, '1');
                            const switchRes = await api.post('/auth/switch-tenant', {
                                tenantId: next.tenantId,
                            });
                            if (switchRes.data?.access_token) {
                                localStorage.setItem('token', switchRes.data.access_token);
                            }
                            if (switchRes.data?.user) {
                                localStorage.setItem('user', JSON.stringify(switchRes.data.user));
                            }
                            window.location.reload();
                            return;
                        }
                    }
                } catch {
                    // ignore auto-switch errors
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
