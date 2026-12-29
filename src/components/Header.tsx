import { Bot, Flame, MonitorSmartphone, Moon, RefreshCw, Star, Sun } from 'lucide-react';
import type { TabId } from '../types';
import { formatClockTime } from '../utils/format';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  lastUpdated: number | null;
  isRefreshing: boolean;
  onRefresh: () => void;
  theme: 'system' | 'dark' | 'light';
  onToggleTheme: () => void;
}

const TABS: ReadonlyArray<{ id: TabId; label: string; shortLabel: string; Icon: typeof Bot }> = [
  { id: 'ai', label: 'AI News', shortLabel: 'AI News', Icon: Bot },
  { id: 'social', label: 'Social Trends', shortLabel: 'Social', Icon: Flame },
  { id: 'github', label: 'GitHub', shortLabel: 'GitHub', Icon: Star },
];

export function Header({
  activeTab,
  onSelectTab,
  lastUpdated,
  isRefreshing,
  onRefresh,
  theme,
  onToggleTheme,
}: HeaderProps) {
  const updatedText = lastUpdated ? formatClockTime(lastUpdated) : '';

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--canvas)]/92 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Top Row: Brand, Last Updated, Install, Refresh */}
        <div className="flex h-[52px] items-center justify-between gap-3 sm:h-14">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--accent)]/25 bg-[var(--surface)]"
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none">
                <path
                  d="M2.5 12.5H6.5L8.9 7.2L12.1 17.5L15 9.4L16.9 12.5H21.5"
                  stroke="var(--accent)"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <h1 className="text-lg font-bold tracking-tight text-[var(--text)] whitespace-nowrap shrink-0">
              Pulse<span className="text-[var(--accent)]">AI</span>
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {updatedText && (
              <span
                className="font-mono text-[11px] tabular-nums text-[var(--text-2)] whitespace-nowrap shrink-0 sm:text-xs"
                aria-label={`Last updated at ${updatedText}`}
              >
                <span>Updated </span>
                {updatedText}
              </span>
            )}
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={
                theme === 'system'
                  ? 'Theme follows system. Tap for light theme'
                  : theme === 'light'
                    ? 'Light theme. Tap for dark theme'
                    : 'Dark theme. Tap to follow system theme'
              }
              title={
                theme === 'system' ? 'Theme: System' : theme === 'light' ? 'Theme: Light' : 'Theme: Dark'
              }
              className="inline-flex h-[38px] min-w-[38px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 text-[var(--accent)] shrink-0 transition-colors hover:border-[var(--accent)]/45 hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              {theme === 'system' ? (
                <MonitorSmartphone className="h-4 w-4" aria-hidden="true" />
              ) : theme === 'light' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
              <span className="hidden text-xs font-semibold text-[var(--text)] md:inline">
                {theme === 'system' ? 'System' : theme === 'light' ? 'Light' : 'Dark'}
              </span>
            </button>
            <PWAInstallButton />
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              aria-label={isRefreshing ? 'Refreshing feed' : 'Refresh feed'}
              title={isRefreshing ? 'Refreshing…' : 'Refresh feed'}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text)] whitespace-nowrap shrink-0 transition-colors hover:border-[var(--accent)]/45 hover:bg-[var(--surface-hover)] disabled:cursor-wait disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 shrink-0 text-[var(--accent)] ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>

        {/* Sticky Tab Bar */}
        <nav
          role="tablist"
          aria-label="PulseAI feeds"
          className="grid h-11 grid-cols-3 gap-0.5 sm:flex sm:gap-6"
          onKeyDown={(event) => {
            const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
            if (!keys.includes(event.key)) return;
            event.preventDefault();
            const currentIndex = TABS.findIndex(({ id }) => id === activeTab);
            let nextIndex = currentIndex;
            if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % TABS.length;
            if (event.key === 'ArrowLeft')
              nextIndex = (currentIndex - 1 + TABS.length) % TABS.length;
            if (event.key === 'Home') nextIndex = 0;
            if (event.key === 'End') nextIndex = TABS.length - 1;
            const nextTab = TABS[nextIndex];
            onSelectTab(nextTab.id);
            document.getElementById(`tab-${nextTab.id}`)?.focus();
          }}
        >
          {TABS.map(({ id, label, shortLabel, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                role="tab"
                type="button"
                id={`tab-${id}`}
                aria-selected={isActive}
                aria-controls={`panel-${id}`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => onSelectTab(id)}
                className={`relative flex h-full items-center justify-center gap-1 px-1 text-[12px] sm:gap-1.5 sm:px-2 sm:text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors sm:justify-start sm:px-1 sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)] ${
                  isActive
                    ? 'text-[var(--accent)]'
                    : 'text-[var(--text-2)] hover:text-[var(--text)]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="sm:hidden">{shortLabel}</span>
                <span className="hidden sm:inline">{label}</span>
                {isActive && (
                  <span
                    className="absolute bottom-0 left-1 right-1 h-[2px] rounded-full bg-[var(--accent)] sm:left-0 sm:right-0"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
