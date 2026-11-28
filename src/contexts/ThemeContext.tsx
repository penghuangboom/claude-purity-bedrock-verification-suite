import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';

export type ThemeId = 'midnight' | 'ocean' | 'charcoal' | 'twilight' | 'light';

export const THEMES: ThemeId[] = ['midnight', 'ocean', 'charcoal', 'twilight', 'light'];

export const THEME_META: Record<ThemeId, { icon: string; label: string; description: string }> = {
  midnight: { icon: '🌑', label: '午夜黑', description: '深邃纯黑，经典深色' },
  ocean:    { icon: '🌊', label: '深海蓝', description: '冷蓝调深色主题' },
  charcoal: { icon: '🪨', label: '炭灰',   description: '暖灰系深色主题' },
  twilight: { icon: '🌆', label: '暮光',   description: '稍亮的蓝灰深色' },
  light:    { icon: '☀️', label: '明亮',   description: '清爽浅色主题' },
};

type ThemeContextType = {
  theme: ThemeId;
  setTheme: (t: ThemeId) => void;
};

const ThemeContext = createContext<ThemeContextType | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>(() => {
    try {
      const saved = localStorage.getItem('purity-theme') as ThemeId | null;
      return saved && THEMES.includes(saved) ? saved : 'midnight';
    } catch { return 'midnight'; }
  });

  const setTheme = (t: ThemeId) => {
    setThemeState(t);
    try { localStorage.setItem('purity-theme', t); } catch {}
  };

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Set on mount (SSR-safe: runs once)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { document.documentElement.dataset.theme = theme; }, []);

  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
