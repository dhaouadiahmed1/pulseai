import { Search, X } from 'lucide-react';
import type { AiNewsSourceFilter, GitHubCategory, GitHubMode, GitHubTimeRange, TabId } from '../types';

interface FeedToolbarProps {
  activeTab: TabId;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  totalCount: number;
  visibleCount: number;
  isLoading: boolean;
  githubCategory: GitHubCategory;
  onGitHubCategoryChange: (category: GitHubCategory) => void;
  githubMode: GitHubMode;
  onGitHubModeChange: (mode: GitHubMode) => void;
  githubRange: GitHubTimeRange;
  onGitHubRangeChange: (range: GitHubTimeRange) => void;
  aiSource: AiNewsSourceFilter;
  onAiSourceChange: (source: AiNewsSourceFilter) => void;
  aiSources: ReadonlyArray<{ id: Exclude<AiNewsSourceFilter, 'all'>; label: string }>;
}

const GITHUB_CATEGORIES: ReadonlyArray<{ id: GitHubCategory; label: string }> = [
  { id: 'android', label: 'Android' },
  { id: 'windows', label: 'Windows' },
  { id: 'os', label: 'Custom OS' },
  { id: 'coding', label: 'Coding Tools' },
  { id: 'ai', label: 'AI Tools' },
];

const GITHUB_MODES: ReadonlyArray<{ id: GitHubMode; label: string }> = [
  { id: 'new', label: 'New' },
  { id: 'active', label: 'Active' },
];

const GITHUB_RANGES: ReadonlyArray<{ id: GitHubTimeRange; label: string }> = [
  { id: 'day', label: 'Today' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
];

const PLACEHOLDERS: Record<TabId, string> = {
  ai: 'Search AI news…',
  social: 'Search social trends…',
  github: 'Search repos…',
};

const SEARCH_LABELS: Record<TabId, string> = {
  ai: 'Search AI news, models, or sources',
  social: 'Search Hacker News, DEV.to, or Mastodon',
  github: 'Search repos, languages, or topics',
};

export function FeedToolbar({
  activeTab,
  searchQuery,
  onSearchChange,
  totalCount,
  visibleCount,
  isLoading,
  githubCategory,
  onGitHubCategoryChange,
  githubMode,
  onGitHubModeChange,
  githubRange,
  onGitHubRangeChange,
  aiSource,
  onAiSourceChange,
  aiSources,
}: FeedToolbarProps) {
  const showCount = !isLoading && totalCount > 0;

  return (
    <div className="mb-5 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="relative min-w-0 flex-1 sm:max-w-lg">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={PLACEHOLDERS[activeTab]}
            aria-label={SEARCH_LABELS[activeTab]}
            className="h-11 w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] pl-10 pr-10 text-sm text-[var(--text)] placeholder:text-[var(--muted)] transition-colors focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 [&::-webkit-search-cancel-button]:hidden"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--text-2)] transition-colors hover:bg-[var(--border)] hover:text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {showCount && (
          <p className="font-mono text-[11px] sm:text-xs tabular-nums text-[var(--text-2)] whitespace-nowrap shrink-0">
            {searchQuery.trim() || (activeTab === 'ai' && aiSource !== 'all')
              ? `${visibleCount}/${totalCount}`
              : `${totalCount} items`}
          </p>
        )}
      </div>

      {activeTab === 'ai' && aiSources.length > 0 && (
        <div className="no-scrollbar -mx-4 flex flex-nowrap items-center gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="group" aria-label="AI news source">
          {[{ id: 'all' as const, label: 'All' }, ...aiSources].map(({ id, label }) => {
            const selected = aiSource === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={selected}
                onClick={() => onAiSourceChange(id)}
                className={`min-h-[40px] rounded-xl border px-3 sm:px-4 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                  selected
                    ? 'border-[var(--accent)]/60 bg-[var(--accent)]/14 text-[var(--accent)]'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] hover:border-[var(--border-hover)] hover:text-[var(--text)]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {activeTab === 'github' && (
        <div className="space-y-2">
          {/* Categories: one horizontally swipeable row on mobile */}
          <div
            className="no-scrollbar -mx-4 flex flex-nowrap items-center gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0"
            role="group"
            aria-label="Repository category"
          >
            {GITHUB_CATEGORIES.map(({ id, label }) => {
              const selected = githubCategory === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onGitHubCategoryChange(id)}
                  className={`min-h-[40px] rounded-xl border px-3 sm:px-4 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                    selected
                      ? 'border-[var(--accent)]/60 bg-[var(--accent)]/14 text-[var(--accent)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] hover:border-[var(--border-hover)] hover:text-[var(--text)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Mode + period + explanation: one compact line */}
          <div className="no-scrollbar -mx-4 flex flex-nowrap items-center gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <div
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1"
              role="group"
              aria-label="Repository activity mode"
            >
              {GITHUB_MODES.map(({ id, label }) => {
                const selected = githubMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onGitHubModeChange(id)}
                    className={`min-h-[32px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                      selected
                        ? 'bg-[var(--surface-2)] text-[var(--accent)]'
                        : 'text-[var(--text-2)] hover:text-[var(--text)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1"
              role="group"
              aria-label="Time range"
            >
              {GITHUB_RANGES.map(({ id, label }) => {
                const selected = githubRange === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onGitHubRangeChange(id)}
                    className={`min-h-[32px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                      selected
                        ? 'bg-[var(--surface-2)] text-[var(--text)]'
                        : 'text-[var(--text-2)] hover:text-[var(--text)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <p
              className="min-w-0 truncate text-[11px] text-[var(--text-2)]"
              title={
                githubMode === 'new'
                  ? 'New projects created in the selected period, ranked by star velocity (stars per day).'
                  : 'Established projects (100+ stars, not archived) with recent pushes, ranked by total stars.'
              }
            >
              {githubMode === 'new'
                ? 'New in period · by star velocity'
                : 'Established · recent pushes · by stars'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
