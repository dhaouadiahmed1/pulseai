import { ChevronDown, Search, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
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
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
];

const PLACEHOLDERS: Record<TabId, string> = {
  ai: 'Search AI news…',
  social: 'Search social trends…',
  github: 'Search repos…',
};

/**
 * Horizontally swipeable chip row. The scroll area is confined to its
 * own flex box (never slides under the neighbouring dropdown, which
 * used to cut a chip to a single letter — AHMED's video, 29 Dec) and
 * fades at whichever edge still has hidden chips, so a partial chip
 * reads as "swipe for more" instead of a truncation. No fade when
 * everything fits or that edge is reached.
 */
function ChipScrollRow({
  label,
  className = '',
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState({ left: false, right: false });

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setFade({ left: el.scrollLeft > 4, right: el.scrollLeft < max - 4 });
  }, []);

  useEffect(() => {
    update();
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [update, children]);

  const mask =
    fade.left && fade.right
      ? 'linear-gradient(to right, transparent, black 28px, black calc(100% - 28px), transparent)'
      : fade.right
        ? 'linear-gradient(to right, black calc(100% - 28px), transparent)'
        : fade.left
          ? 'linear-gradient(to right, transparent, black 28px)'
          : undefined;

  return (
    <div
      ref={ref}
      onScroll={update}
      role="group"
      aria-label={label}
      style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
      className={`no-scrollbar flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto ${className}`}
    >
      {children}
      {/* End spacer so the last chip can scroll fully clear of the fade */}
      <span className="w-2 shrink-0" aria-hidden="true" />
    </div>
  );
}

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
              : `${totalCount} item${totalCount === 1 ? '' : 's'}`}
          </p>
        )}
      </div>

      {activeTab === 'ai' && aiSources.length > 0 && (
        <ChipScrollRow label="AI news source">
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
        </ChipScrollRow>
      )}

      {activeTab === 'github' && (
        <div className="flex items-center gap-2">
          {/* Categories: swipeable row confined beside the dropdown */}
          <ChipScrollRow label="Repository category" className="flex-1">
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
          </ChipScrollRow>

          <GitHubModeRangeMenu
            githubMode={githubMode}
            onGitHubModeChange={onGitHubModeChange}
            githubRange={githubRange}
            onGitHubRangeChange={onGitHubRangeChange}
          />
        </div>
      )}
    </div>
  );
}

/**
 * Compact "New · This Week" dropdown replacing the mode + period pill
 * groups. Stays open while choosing (so both can change in one visit);
 * closes on outside click, Escape, or the button. Explanation lives in
 * the menu footer and the button title.
 */
function GitHubModeRangeMenu({
  githubMode,
  onGitHubModeChange,
  githubRange,
  onGitHubRangeChange,
}: {
  githubMode: GitHubMode;
  onGitHubModeChange: (mode: GitHubMode) => void;
  githubRange: GitHubTimeRange;
  onGitHubRangeChange: (range: GitHubTimeRange) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const modeLabel = GITHUB_MODES.find((m) => m.id === githubMode)?.label ?? 'New';
  const rangeLabel = GITHUB_RANGES.find((r) => r.id === githubRange)?.label ?? 'This Week';
  const explanation =
    githubMode === 'new'
      ? 'New projects created in the selected period, ranked by star velocity (stars per day).'
      : 'Established projects (100+ stars, not archived) with recent pushes, ranked by total stars.';

  const optionClass = (selected: boolean) =>
    `flex min-h-[38px] w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
      selected
        ? 'bg-[var(--accent)]/14 text-[var(--accent)]'
        : 'text-[var(--text)] hover:bg-[var(--surface-hover)]'
    }`;

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        title={explanation}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold whitespace-nowrap text-[var(--text)] transition-colors hover:border-[var(--border-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        {modeLabel} · {rangeLabel}
        <ChevronDown
          className={`h-3.5 w-3.5 text-[var(--text-2)] transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Repository mode and time range"
          className="absolute right-0 top-[calc(100%+6px)] z-40 w-60 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-xl shadow-black/25"
        >
          <p className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
            Mode
          </p>
          {GITHUB_MODES.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="menuitemradio"
              aria-checked={githubMode === id}
              onClick={() => onGitHubModeChange(id)}
              className={optionClass(githubMode === id)}
            >
              {label}
              {githubMode === id && <span aria-hidden="true">✓</span>}
            </button>
          ))}
          <p className="px-3 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
            Period
          </p>
          {GITHUB_RANGES.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="menuitemradio"
              aria-checked={githubRange === id}
              onClick={() => onGitHubRangeChange(id)}
              className={optionClass(githubRange === id)}
            >
              {label}
              {githubRange === id && <span aria-hidden="true">✓</span>}
            </button>
          ))}
          <p className="border-t border-[var(--border)]/70 px-3 pb-1.5 pt-2.5 text-[12px] leading-snug text-[var(--text-2)]">
            {explanation}
          </p>
        </div>
      )}
    </div>
  );
}
