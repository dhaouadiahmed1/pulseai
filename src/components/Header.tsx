import { Bookmark, Bot, Flame, MonitorSmartphone, Moon, RefreshCw, Star, Sun } from 'lucide-react';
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
  savedCount?: number;
}

const TABS: ReadonlyArray<{ id: TabId; label: string; shortLabel: string; Icon: typeof Bot }> = [
  { id: 'ai', label: 'AI News', shortLabel: 'AI News', Icon: Bot },
  { id: 'social', label: 'Social Trends', shortLabel: 'Social', Icon: Flame },
  { id: 'github', label: 'GitHub', shortLabel: 'GitHub', Icon: Star },
  { id: 'saved', label: 'Saved', shortLabel: 'Saved', Icon: Bookmark },
];

export function Header({
  activeTab,
  onSelectTab,
  lastUpdated,
  isRefreshing,
  onRefresh,
  theme,
  onToggleTheme,
  savedCount = 0,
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

        {/* Header tabs: desktop only; mobile uses the bottom tab bar */}
        <TabList activeTab={activeTab} onSelectTab={onSelectTab} variant="header" savedCount={savedCount} />
      </div>
    </header>
  );
}

function TabList({
  activeTab,
  onSelectTab,
  variant,
  savedCount = 0,
}: {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  variant: 'header' | 'bottom';
  savedCount?: number;
}) {
  const idPrefix = variant === 'header' ? 'tab' : 'tab-bottom';
  return (
    <nav
      role="tablist"
      aria-label="PulseAI feeds"
      className={
        variant === 'header'
          ? 'hidden h-11 md:flex md:gap-6'
          : 'grid grid-cols-4'
      }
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
        document.getElementById(`${idPrefix}-${nextTab.id}`)?.focus();
      }}
    >
      {TABS.map(({ id, label, shortLabel, Icon }) => {
        const isActive = activeTab === id;
        return (
          <button
            key={id}
            role="tab"
            type="button"
            id={`${idPrefix}-${id}`}
            aria-selected={isActive}
            aria-controls={`panel-${id}`}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onSelectTab(id)}
            className={
              variant === 'header'
                ? `relative flex h-full items-center justify-center gap-1.5 px-1 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)] ${
                    isActive ? 'text-[var(--accent)]' : 'text-[var(--text-2)] hover:text-[var(--text)]'
                  }`
                : `relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)] ${
                    isActive ? 'text-[var(--accent)]' : 'text-[var(--text-2)] hover:text-[var(--text)]'
                  }`
            }
          >
            <span className={`relative inline-flex shrink-0 ${id === 'saved' && savedCount > 0 ? 'mr-2.5' : ''}`}>
              <Icon className={variant === 'header' ? 'h-4 w-4 shrink-0' : 'h-5 w-5 shrink-0'} aria-hidden="true" />
              {id === 'saved' && savedCount > 0 && (
                <span
                  className="absolute -right-3 -top-2 inline-flex ring-2 ring-[var(--canvas)] min-h-[16px] min-w-[16px] items-center justify-center rounded-full bg-[var(--accent)] px-1 font-mono text-[10px] font-bold tabular-nums text-[var(--on-accent)]"
                  aria-label={`${savedCount} saved items`}
                >
                  {savedCount > 99 ? '99+' : savedCount}
                </span>
              )}
            </span>
            <span>{variant === 'header' ? label : shortLabel}</span>
            {isActive && (
              <span
                className={
                  variant === 'header'
                    ? 'absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[var(--accent)]'
                    : 'absolute left-6 right-6 top-0 h-[2px] rounded-full bg-[var(--accent)]'
                }
                aria-hidden="true"
              />
            )}
          </button>
        );
      })}
    </nav>
  );
}

/** Mobile bottom tab bar: thumb reach, safe-area aware. Desktop keeps header tabs. */
export function BottomTabBar({
  activeTab,
  onSelectTab,
  savedCount = 0,
}: {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  savedCount?: number;
}) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--canvas)]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden">
      <TabList activeTab={activeTab} onSelectTab={onSelectTab} variant="bottom" savedCount={savedCount} />
    </div>
  );
}
