import React, { createContext, useContext, useEffect, useState } from 'react';

type ThemeVariant = 'pitaya' | 'notion' | 'cared' | 'fabiola';
type ThemeMode = 'light' | 'dark';

interface ThemeContextType {
    variant: ThemeVariant;
    mode: ThemeMode;
    toggleMode: () => void;
    setVariant: (variant: ThemeVariant) => void;
    setMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function getDefaultVariantForHost(): ThemeVariant {
    if (typeof window !== 'undefined' && window.location.hostname.toLowerCase() === 'fabiola.pitayacode.io') {
        return 'fabiola';
    }
    return 'cared';
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [variant, setVariantState] = useState<ThemeVariant>(() => {
        const isFabiolaHost = typeof window !== 'undefined' && window.location.hostname.toLowerCase() === 'fabiola.pitayacode.io';
        const manualChoice = localStorage.getItem('theme-variant-manual');
        if (isFabiolaHost && !manualChoice) {
            return 'fabiola';
        }
        const saved = localStorage.getItem('theme-variant') as ThemeVariant;
        return (saved && ['pitaya', 'notion', 'cared', 'fabiola'].includes(saved)) ? saved : getDefaultVariantForHost();
    });

    const [mode, setMode] = useState<ThemeMode>(() => {
        const saved = localStorage.getItem('theme-mode') as ThemeMode;
        if (saved && ['light', 'dark'].includes(saved)) return saved;
        return 'light';
    });

    const setVariant = (next: ThemeVariant) => {
        try {
            localStorage.setItem('theme-variant-manual', next);
        } catch {}
        setVariantState(next);
    };

    useEffect(() => {
        const root = window.document.documentElement;
        // Remove all possible theme classes
        root.classList.remove('light', 'dark', 'theme-pitaya', 'theme-notion', 'theme-cared', 'theme-fabiola');

        // Cared es un tema oscuro único; Fabiola, Pitaya y Notion respetan el modo claro/oscuro (claro por default)
        const effectiveMode = variant === 'cared' ? 'dark' : mode;
        root.classList.add(effectiveMode);
        root.classList.add(`theme-${variant}`);

        localStorage.setItem('theme-variant', variant);
        localStorage.setItem('theme-mode', mode);
    }, [variant, mode]);

    const toggleMode = () => {
        // Desde Cared, el botón de modo regresa al estilo Pitaya en claro
        if (variant === 'cared') {
            setVariant('pitaya');
            setMode('light');
            return;
        }
        setMode(prev => (prev === 'light' ? 'dark' : 'light'));
    };

    return (
        <ThemeContext.Provider value={{ variant, mode, toggleMode, setVariant, setMode }}>
            {children}
        </ThemeContext.Provider>
    );
};

export const useTheme = () => {
    const context = useContext(ThemeContext);
    if (context === undefined) {
        throw new Error('useTheme must be used within a ThemeProvider');
    }
    return context;
};
