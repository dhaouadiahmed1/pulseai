import { Search, X } from 'lucide-react';
import type { GitHubCategory, GitHubMode, GitHubTimeRange, TabId } from '../types';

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
}

const GITHUB_CATEGORIES: ReadonlyArray<{ id: GitHubCategory; label: string }> = [
  { id: 'android', label: 'Android' },
  { id: 'coding', label: 'Coding Tools' },
];

const GITHUB_MODES: ReadonlyArray<{ id: GitHubMode; label: string }> = [
  { id: 'new', label: 'New' },
  { id: 'active', label: 'Active' },
];

const GITHUB_RANGES: ReadonlyArray<{ id: GitHubTimeRange; label: string }> = [
  { id: 'day', label: 'Today' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
];

const PLACEHOLDERS: Record<TabId, string> = {
  ai: 'Search AI news, models, or sources...',
  social: 'Search HN, DEV.to, or Mastodon...',
  github: 'Search repos, languages, or topics...',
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
}: FeedToolbarProps) {
  const showCount = !isLoading && totalCount > 0;

  return (
    <div className="mb-5 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="relative min-w-0 flex-1 sm:max-w-lg">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={PLACEHOLDERS[activeTab]}
            aria-label={PLACEHOLDERS[activeTab]}
            className="h-11 w-full rounded-2xl border border-[#1E2836] bg-[#121821] pl-10 pr-10 text-sm text-[#EDF2F7] placeholder:text-[#64748B] transition-colors focus:border-[#2DD4BF] focus:outline-none focus:ring-2 focus:ring-[#2DD4BF]/25 [&::-webkit-search-cancel-button]:hidden"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#94A3B8] transition-colors hover:bg-[#1E2836] hover:text-[#EDF2F7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {showCount && (
          <p className="font-mono text-[11px] sm:text-xs tabular-nums text-[#94A3B8] whitespace-nowrap shrink-0">
            {searchQuery.trim()
              ? `${visibleCount}/${totalCount}`
              : `${totalCount} items`}
          </p>
        )}
      </div>

      {activeTab === 'github' && (
        <div className="space-y-2.5">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              {/* Category Chips */}
              <div className="flex items-center gap-2" role="group" aria-label="Repository category">
                {GITHUB_CATEGORIES.map(({ id, label }) => {
                  const selected = githubCategory === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onGitHubCategoryChange(id)}
                      className={`min-h-[40px] rounded-xl border px-4 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] ${
                        selected
                          ? 'border-[#2DD4BF]/60 bg-[#2DD4BF]/14 text-[#2DD4BF]'
                          : 'border-[#1E2836] bg-[#121821] text-[#94A3B8] hover:border-[#2C3A4E] hover:text-[#EDF2F7]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {/* New / Active Toggle */}
              <div
                className="inline-flex items-center gap-1 rounded-xl border border-[#1E2836] bg-[#121821] p-1"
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
                      className={`min-h-[32px] rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] ${
                        selected
                          ? 'bg-[#1D2735] text-[#2DD4BF]'
                          : 'text-[#94A3B8] hover:text-[#EDF2F7]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Time Range Selector */}
            <div
              className="grid grid-cols-3 gap-1 rounded-xl border border-[#1E2836] bg-[#121821] p-1 sm:inline-flex sm:w-auto"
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
                    className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] ${
                      selected
                        ? 'bg-[#1D2735] text-[#EDF2F7]'
                        : 'text-[#94A3B8] hover:text-[#EDF2F7]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <p className="text-xs text-[#94A3B8]">
            {githubMode === 'new'
              ? 'New projects created in the selected period — ranked by total stars in the period.'
              : 'Established projects (100+ stars, not archived) with recent pushes — ranked by total stars in the period.'}
          </p>
        </div>
      )}
    </div>
  );
}
