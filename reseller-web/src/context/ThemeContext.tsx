import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';

export type ThemeVariant = 'pitaya' | 'notion' | 'cared' | 'fabiola';
export type ThemeMode = 'light' | 'dark';

type ThemeContextValue = {
  variant: ThemeVariant;
  mode: ThemeMode;
  setVariant: (variant: ThemeVariant) => void;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
};

const themeVariants: ThemeVariant[] = ['pitaya', 'notion', 'cared', 'fabiola'];
const themeModes: ThemeMode[] = ['light', 'dark'];
const DEFAULT_MIGRATION_KEY = 'reseller-theme-fabiola-default-v1';
const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function ensureDefaultFabiolaMigration() {
  try {
    if (!localStorage.getItem(DEFAULT_MIGRATION_KEY)) {
      localStorage.setItem('theme-variant', 'fabiola');
      localStorage.setItem('theme-mode', 'light');
      localStorage.setItem(DEFAULT_MIGRATION_KEY, '1');
    }
  } catch {
    // ignore storage errors
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [variant, setVariant] = useState<ThemeVariant>(() => {
    ensureDefaultFabiolaMigration();
    const saved = localStorage.getItem('theme-variant') as ThemeVariant;
    return themeVariants.includes(saved) ? saved : 'fabiola';
  });
  const [mode, setMode] = useState<ThemeMode>(() => {
    ensureDefaultFabiolaMigration();
    const saved = localStorage.getItem('theme-mode') as ThemeMode;
    return themeModes.includes(saved) ? saved : 'light';
  });

  useEffect(() => {
    const root = window.document.documentElement;
    const effectiveMode = variant === 'cared' ? 'dark' : mode;

    root.classList.remove('light', 'dark', 'theme-pitaya', 'theme-notion', 'theme-cared', 'theme-fabiola');
    root.classList.add(effectiveMode, `theme-${variant}`);
    localStorage.setItem('theme-variant', variant);
    localStorage.setItem('theme-mode', mode);
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      'content',
      effectiveMode === 'dark' ? '#000000' : '#ffffff',
    );
  }, [mode, variant]);

  const toggleMode = () => {
    if (variant === 'cared') {
      setVariant('pitaya');
      setMode('light');
      return;
    }
    setMode((current) => (current === 'light' ? 'dark' : 'light'));
  };

  return (
    <ThemeContext.Provider value={{ variant, mode, setVariant, setMode, toggleMode }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used inside ThemeProvider');
  return context;
}
