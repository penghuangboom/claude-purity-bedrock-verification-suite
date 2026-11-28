import { useEffect, useRef, useState } from 'react';
import { Palette } from 'lucide-react';
import { useTheme, THEMES, THEME_META } from '../contexts/ThemeContext';

export default function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open]);

  const meta = THEME_META[theme];

  return (
    <div ref={ref} className="relative">
      {/* Trigger */}
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer"
        style={{
          background: 'var(--bg-pill)',
          border: '1px solid var(--border-default)',
          color: 'var(--text-muted)',
        }}
        title="切换主题"
      >
        <span>{meta.icon}</span>
        <Palette className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">{meta.label}</span>
      </button>

      {/* Dropdown */}
      {open && (
        <div
          className="absolute right-0 top-full mt-2 z-50 rounded-2xl shadow-2xl p-2 min-w-[220px] space-y-1"
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-default)',
          }}
        >
          <p
            className="text-[11px] font-semibold uppercase tracking-widest px-2 pb-1.5 pt-0.5"
            style={{ color: 'var(--text-faint)' }}
          >
            选择主题
          </p>
          {THEMES.map(t => {
            const m = THEME_META[t];
            const active = t === theme;
            return (
              <button
                key={t}
                type="button"
                onClick={() => { setTheme(t); setOpen(false); }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer"
                style={{
                  background: active ? 'rgba(245,158,11,0.12)' : 'transparent',
                  border: active ? '1px solid rgba(245,158,11,0.40)' : '1px solid transparent',
                  color: 'var(--text-primary)',
                }}
                onMouseEnter={e => {
                  if (!active) (e.currentTarget as HTMLElement).style.background = 'var(--bg-hover)';
                }}
                onMouseLeave={e => {
                  if (!active) (e.currentTarget as HTMLElement).style.background = 'transparent';
                }}
              >
                <span className="text-lg leading-none w-6 text-center shrink-0">{m.icon}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-xs font-semibold">{m.label}</span>
                  <span className="block text-[11px]" style={{ color: 'var(--text-faint)' }}>{m.description}</span>
                </span>
                {active && (
                  <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
