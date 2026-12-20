import { Bot, Flame, RefreshCw, Star } from 'lucide-react';
import type { TabId } from '../types';
import { formatClockTime } from '../utils/format';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  lastUpdated: number | null;
  isRefreshing: boolean;
  onRefresh: () => void;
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
}: HeaderProps) {
  const updatedText = lastUpdated ? formatClockTime(lastUpdated) : '';

  return (
    <header className="sticky top-0 z-30 border-b border-[#1E2836] bg-[#0B0F14]/92 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Top Row: Brand, Last Updated, Install, Refresh */}
        <div className="flex h-[52px] items-center justify-between gap-3 sm:h-14">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#2DD4BF]/25 bg-[#121821]"
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none">
                <path
                  d="M2.5 12.5H6.5L8.9 7.2L12.1 17.5L15 9.4L16.9 12.5H21.5"
                  stroke="#2DD4BF"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <h1 className="text-lg font-bold tracking-tight text-[#EDF2F7] whitespace-nowrap shrink-0">
              Pulse<span className="text-[#2DD4BF]">AI</span>
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {updatedText && (
              <span
                className="font-mono text-[11px] tabular-nums text-[#94A3B8] whitespace-nowrap shrink-0 sm:text-xs"
                aria-label={`Last updated at ${updatedText}`}
              >
                <span className="hidden sm:inline">Updated </span>
                {updatedText}
              </span>
            )}
            <PWAInstallButton />
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              aria-label={isRefreshing ? 'Refreshing feed' : 'Refresh feed'}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#1E2836] bg-[#121821] px-3 text-xs font-semibold text-[#EDF2F7] whitespace-nowrap shrink-0 transition-colors hover:border-[#2DD4BF]/45 hover:bg-[#171F2B] disabled:cursor-wait disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 shrink-0 text-[#2DD4BF] ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Sticky Tab Bar */}
        <nav
          role="tablist"
          aria-label="PulseAI feeds"
          className="grid h-11 grid-cols-3 gap-1 sm:flex sm:gap-6"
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
                onClick={() => onSelectTab(id)}
                className={`relative flex h-full items-center justify-center gap-1.5 px-2 text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors sm:justify-start sm:px-1 sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2DD4BF] ${
                  isActive
                    ? 'text-[#2DD4BF]'
                    : 'text-[#94A3B8] hover:text-[#EDF2F7]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="sm:hidden">{shortLabel}</span>
                <span className="hidden sm:inline">{label}</span>
                {isActive && (
                  <span
                    className="absolute bottom-0 left-1 right-1 h-[2px] rounded-full bg-[#2DD4BF] sm:left-0 sm:right-0"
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
