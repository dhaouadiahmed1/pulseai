import { Bookmark, Download, SearchX, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FullErrorState, PartialErrorBanner } from './components/ErrorNotice';
import { FeedCard } from './components/FeedCard';
import { FeedToolbar } from './components/FeedToolbar';
import { BottomTabBar, Header } from './components/Header';
import { SplashScreen } from './components/SplashScreen';
import { MastodonPostsSection, MastodonTagsRow } from './components/MastodonTrends';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SkeletonGrid } from './components/SkeletonGrid';
import { TodaysTop5 } from './components/TodaysTop5';
import { InterestPicker } from './components/InterestPicker';
import { SummarySheet } from './components/SummarySheet';
import { AlertsPanel } from './components/AlertsPanel';
import {
  cachedResultsBanner,
  getCachedFeed,
  getCachedFeedEntry,
  resolveFeedFallback,
  setCachedFeed,
} from './services/cache';
import {
  fetchAiNews,
  fetchGitHubRepos,
  fetchSocialTrends,
  filterFeedItems,
  findHnDiscussion,
  hnDiscussionUrl,
  selectTodaysTop5,
} from './services/feeds';
import {
  dailyMarker,
  loadAlertPrefs,
  loadNotifiedUrls,
  persistAlertPrefs,
  persistNotifiedUrls,
  selectAlertsToNotify,
  type AlertPrefs,
} from './services/alerts';
import { showNotification, syncDailyBriefingSchedule } from './services/notify';
import { briefingDigest } from './services/briefing';
import { fetchSummary, type SummaryResult } from './services/summarize';
import {
  boostByInterests,
  loadInterests,
  matchesInterests,
  persistInterests,
} from './services/interests';
import {
  isSaved as isSavedItem,
  loadSaved,
  persistSaved,
  savedExportJson,
  toggleSaved,
  type SavedItem,
} from './services/saved';
import type {
  AiNewsSourceFilter,
  FeedItem,
  FeedResult,
  GitHubCategory,
  GitHubMode,
  GitHubTimeRange,
  TabId,
} from './types';

function getCacheKey(
  tab: TabId,
  githubCategory: GitHubCategory,
  githubMode: GitHubMode,
  githubRange: GitHubTimeRange
): string {
  if (tab === 'github')
    return `${tab}:${githubCategory}:${githubMode}:${githubRange}`;
  return tab;
}

export default function App() {
  const [themePreference, setThemePreference] = useState<'system' | 'dark' | 'light'>(() => {
    try {
      const saved = window.localStorage.getItem('pulseai-theme');
      if (saved === 'system' || saved === 'dark' || saved === 'light') return saved;
    } catch { /* storage unavailable */ }
    return 'system';
  });
  const [systemTheme, setSystemTheme] = useState<'dark' | 'light'>(() =>
    window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  );
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: light)');
    if (!media) return;
    const onChange = (event: MediaQueryListEvent) =>
      setSystemTheme(event.matches ? 'light' : 'dark');
    media.addEventListener?.('change', onChange);
    return () => media.removeEventListener?.('change', onChange);
  }, []);
  const theme = themePreference === 'system' ? systemTheme : themePreference;
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { window.localStorage.setItem('pulseai-theme', themePreference); } catch { /* ignore */ }
  }, [theme, themePreference]);
  const [activeTab, setActiveTab] = useState<TabId>('ai');
  const [githubCategory, setGitHubCategory] = useState<GitHubCategory>('android');
  const [githubMode, setGitHubMode] = useState<GitHubMode>('new');
  const [githubRange, setGitHubRange] = useState<GitHubTimeRange>('week');
  const [aiSource, setAiSource] = useState<AiNewsSourceFilter>('all');
  const [searchByTab, setSearchByTab] = useState<Record<TabId, string>>({
    ai: '',
    social: '',
    github: '',
    saved: '',
  });
  // Bookmarks/Library (Lot 1): local-first, works offline.
  const [savedItems, setSavedItems] = useState<SavedItem[]>(() => loadSaved());
  const handleToggleSave = useCallback((item: FeedItem) => {
    setSavedItems((prev) => {
      const next = toggleSaved(prev, item);
      persistSaved(next);
      return next;
    });
  }, []);
  const checkSaved = useCallback(
    (item: FeedItem) => isSavedItem(savedItems, item),
    [savedItems]
  );
  // Interests (Lot 2): opt-in, local-only, boost-only ranking.
  const [interests, setInterests] = useState<string[]>(() => loadInterests());
  const handleInterestsChange = useCallback((ids: string[]) => {
    setInterests(ids);
    persistInterests(ids);
  }, []);
  // AI summarizer (Lot 4): dormant until GEMINI_API_KEY is set server-side.
  const [summaryItem, setSummaryItem] = useState<FeedItem | null>(null);
  const [summaryResult, setSummaryResult] = useState<SummaryResult | 'loading'>('loading');
  // Alerts (Lot 5): opt-in, off by default.
  const [alertPrefs, setAlertPrefs] = useState<AlertPrefs>(() => loadAlertPrefs());
  const handleAlertPrefsChange = useCallback((prefs: AlertPrefs) => {
    setAlertPrefs(prefs);
    persistAlertPrefs(prefs);
  }, []);
  const handleSummarize = useCallback((item: FeedItem) => {
    setSummaryItem(item);
    setSummaryResult('loading');
    void fetchSummary(item).then(setSummaryResult);
  }, []);
  const [feedState, setFeedState] = useState<Record<string, FeedResult>>({});
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [refreshingKey, setRefreshingKey] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const activeKeyRef = useRef<string>('ai');
  const inFlightRef = useRef<Map<string, Promise<FeedResult | null>>>(new Map());
  const feedStateRef = useRef<Record<string, FeedResult>>({});
  feedStateRef.current = feedState;
  // Known GitHub rate-limit reset: until then, don't burn requests —
  // serve cached results (or the rate-limit error) instead.
  const githubRateLimitResetRef = useRef<number>(0);
  const lastPreloadBatchRef = useRef<number>(0);
  const [preloadingKeys, setPreloadingKeys] = useState<ReadonlySet<string>>(new Set());

  const currentKey = getCacheKey(activeTab, githubCategory, githubMode, githubRange);
  activeKeyRef.current = currentKey;

  // Fresh or stale cache shows immediately on tab/category switch;
  // loadFeed decides whether a network refresh is still needed.
  const currentFeed =
    feedState[currentKey] ?? getCachedFeedEntry(currentKey)?.result ?? null;
  const searchQuery = searchByTab[activeTab];

  // Keep relative timestamps gently fresh every 60s
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const loadFeed = useCallback(
    async (
      tab: TabId,
      category: GitHubCategory,
      mode: GitHubMode,
      range: GitHubTimeRange,
      forceRefresh: boolean = false
    ): Promise<FeedResult | null> => {
      if (tab === 'saved') return null; // local library, no fetch
      const key = getCacheKey(tab, category, mode, range);
      const entry = getCachedFeedEntry(key);
      const stateResult = feedStateRef.current[key];
      // Fuller previous results (fresh cache, stale cache, or what's on
      // screen) are the fallback if this fetch fails or comes back partial.
      const previous =
        entry?.result ??
        (stateResult && stateResult.items.length > 0 ? stateResult : null);

      if (!forceRefresh && entry?.fresh) {
        // Within TTL (GitHub: ~45 min, persisted): no network at all.
        setFeedState((prev) =>
          prev[key] === entry.result ? prev : { ...prev, [key]: entry.result }
        );
        setLoadingKey((prev) => (prev === key ? null : prev));
        return entry.result;
      }

      const inFlight = inFlightRef.current.get(key);
      if (inFlight) {
        // Dedupe every duplicate: preload + tab switch, double-tapped
        // refresh, mode/range toggling back to a loading category.
        if (key === activeKeyRef.current) {
          if (previous?.items.length) setRefreshingKey(key);
          else setLoadingKey(key);
        }
        return inFlight;
      }

      if (tab === 'github' && githubRateLimitResetRef.current > Date.now()) {
        // Known rate-limit window: respect it, even on manual refresh.
        // Cached results stay up with a banner; the full error screen
        // only appears when there is no cache at all.
        const resetMs = githubRateLimitResetRef.current;
        const banner = cachedResultsBanner([
          { source: 'GitHub', message: '', isRateLimit: true, rateLimitResetMs: resetMs },
        ]);
        const result: FeedResult =
          previous && previous.items.length > 0
            ? { ...previous, errors: [banner] }
            : {
                items: [],
                errors: [
                  {
                    source: 'GitHub',
                    message: banner.message.replace(
                      'Showing cached results · ',
                      'GitHub search rate limit reached. '
                    ),
                    isRateLimit: true,
                    rateLimitResetMs: resetMs,
                  },
                ],
                fetchedAt: Date.now(),
              };
        setFeedState((prev) => ({ ...prev, [key]: result }));
        setLoadingKey((prev) => (prev === key ? null : prev));
        return result;
      }

      if (previous && previous.items.length > 0) {
        // Stale-while-revalidate: keep cached results on screen while
        // the refresh runs (spinner, not skeleton).
        setFeedState((prev) => (prev[key] ? prev : { ...prev, [key]: previous }));
        setRefreshingKey(key);
      } else if (key === activeKeyRef.current) {
        setLoadingKey(key);
      }

      const task = (async (): Promise<FeedResult | null> => {
        try {
          let result: FeedResult;
          if (tab === 'ai') {
            result = await fetchAiNews();
          } else if (tab === 'social') {
            result = await fetchSocialTrends();
          } else {
            result = await fetchGitHubRepos(category, range, mode);
          }

          if (tab === 'github') {
            const resetMs = result.errors.find((e) => e.isRateLimit)?.rateLimitResetMs;
            githubRateLimitResetRef.current =
              resetMs && resetMs > Date.now() ? resetMs : 0;
          }

          if (result.errors.length === 0) {
            setCachedFeed(key, result);
          }
          // Failed/partial results never replace fuller cached results
          // and never poison the cache (entry left untouched).
          const display = resolveFeedFallback(previous, result);
          setFeedState((prev) => ({ ...prev, [key]: display }));
          setNowMs(Date.now());
          return display;
        } catch {
          const display = resolveFeedFallback(previous, {
            items: [],
            errors: [
              {
                source: tab === 'github' ? 'GitHub' : 'Feed',
                message: 'Could not load this feed. Check your connection and try again.',
              },
            ],
            fetchedAt: Date.now(),
          });
          setFeedState((prev) => ({ ...prev, [key]: display }));
          return display;
        } finally {
          inFlightRef.current.delete(key);
          setLoadingKey((prev) => (prev === key ? null : prev));
          setRefreshingKey((prev) => (prev === key ? null : prev));
        }
      })();
      inFlightRef.current.set(key, task);
      return task;
    },
    []
  );

  // Trigger fetch whenever active tab or GitHub filter changes.
  // Fresh cache (GitHub ~45 min persisted) serves with no network;
  // stale cache shows instantly while revalidating.
  useEffect(() => {
    void loadFeed(activeTab, githubCategory, githubMode, githubRange, false);
  }, [activeTab, githubCategory, githubMode, githubRange, loadFeed]);

  // True preload (Jarvis audit Lot 2): start as soon as AI News lands
  // (idle-ish, not after a GitHub visit), prioritized categories first.
  // Only stale/missing categories are fetched — with the persisted
  // 45-min cache a warm app preloads nothing. A batch is 9 search
  // requests (android/windows/os 1 each, coding/ai 3 each) against
  // GitHub's unauthenticated 10/min per-IP limit, so batches are at
  // most one per minute (mode/range toggling can't re-burn the quota)
  // and stop at the first error/partial result.
  const aiLoaded = Boolean(feedState['ai']);
  useEffect(() => {
    if (!aiLoaded) return;
    if (Date.now() - lastPreloadBatchRef.current < 60_000) return;
    lastPreloadBatchRef.current = Date.now();

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        void loadFeed('social', 'android', 'new', 'week', false);
        const categories: GitHubCategory[] = ['ai', 'coding', 'android', 'windows', 'os'];
        for (const category of categories) {
          if (cancelled) return;
          const key = getCacheKey('github', category, githubMode, githubRange);
          if (getCachedFeed(key)) continue;
          if (document.hidden) return;
          setPreloadingKeys((prev) => new Set(prev).add(key));
          const result = await loadFeed('github', category, githubMode, githubRange, false);
          setPreloadingKeys((prev) => {
            const next = new Set(prev);
            next.delete(key);
            return next;
          });
          if (!result || result.errors.length > 0) return; // rate limit: stop
          await new Promise((resolve) => window.setTimeout(resolve, 2500));
        }
      })();
    }, 600);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [aiLoaded, githubMode, githubRange, loadFeed]);

  const handleRefresh = useCallback(() => {
    if (activeTab === 'saved') return;
    void loadFeed(activeTab, githubCategory, githubMode, githubRange, true);
  }, [activeTab, githubCategory, githubMode, githubRange, loadFeed]);

  const handleSearchChange = useCallback(
    (value: string) => {
      setSearchByTab((prev) => ({ ...prev, [activeTab]: value }));
    },
    [activeTab]
  );

  const isLoading = loadingKey === currentKey && !currentFeed;
  const isRefreshing =
    refreshingKey === currentKey || (loadingKey === currentKey && Boolean(currentFeed));

  const aiSources = useMemo(() => {
    if (activeTab !== 'ai' || !currentFeed) return [];
    const order: Array<Exclude<AiNewsSourceFilter, 'all'>> = [
      'techcrunch',
      'verge',
      'venturebeat',
      'hackernews',
    ];
    return order
      .filter((id) => currentFeed.items.some((item) => item.source === id))
      .map((id) => ({
        id,
        label: currentFeed.items.find((item) => item.source === id)?.sourceLabel ?? id,
      }));
  }, [activeTab, currentFeed]);

  const filteredItems = useMemo(() => {
    if (!currentFeed) return [];
    const bySource =
      activeTab === 'ai' && aiSource !== 'all'
        ? currentFeed.items.filter((item) => item.source === aiSource)
        : currentFeed.items;
    return filterFeedItems(bySource, searchQuery);
  }, [activeTab, aiSource, currentFeed, searchQuery]);

  const filteredMastodonPosts = useMemo(() => {
    if (activeTab !== 'social' || !currentFeed?.mastodonPosts) return [];
    return filterFeedItems(currentFeed.mastodonPosts, searchQuery);
  }, [activeTab, currentFeed, searchQuery]);

  const mastodonTags = activeTab === 'social' ? currentFeed?.mastodonTags ?? [] : [];

  const todaysTop5 = useMemo(() => {
    if (activeTab !== 'ai' || !currentFeed || currentFeed.errors.length > 0) return [];
    if (searchQuery.trim() || aiSource !== 'all') return [];
    return selectTodaysTop5(currentFeed.items, nowMs);
  }, [activeTab, aiSource, currentFeed, nowMs, searchQuery]);

  // HN items already loaded (AI News HN source + Social front page) for
  // the "Also discussed on Hacker News" badge — no extra fetches.
  const briefingRepos = useMemo(() => {
    const pool = [
      ...(feedState[getCacheKey('github', 'ai', githubMode, githubRange)]?.items ?? []),
      ...(feedState[getCacheKey('github', 'coding', githubMode, githubRange)]?.items ?? []),
    ];
    const seen = new Set<string>();
    return pool.filter((r) => (seen.has(r.url) ? false : (seen.add(r.url), true))).slice(0, 5);
  }, [feedState, githubMode, githubRange]);

  const handleAiIntro = useCallback(async (): Promise<string | 'not_configured' | null> => {
    const result = await fetchSummary({
      title: 'PulseAI daily briefing',
      description: briefingDigest(todaysTop5, briefingRepos),
      url: `https://pulseai-phi-seven.vercel.app/#briefing-${new Date(nowMs).toISOString().slice(0, 10)}`,
      sourceLabel: 'PulseAI',
    });
    if (result.status === 'ok') return result.summary.short;
    if (result.status === 'not_configured') return 'not_configured';
    return null;
  }, [todaysTop5, briefingRepos, nowMs]);

  // Fire web notifications for fresh matches (Lot 5). First AI load of
  // the session is the baseline — no notification burst on open.
  const alertBaselineRef = useRef(false);
  const aiFeedFetchedAt = feedState['ai']?.fetchedAt ?? null;
  useEffect(() => {
    if (!aiFeedFetchedAt) return;
    if (!alertBaselineRef.current) {
      alertBaselineRef.current = true;
      return;
    }
    if (!alertPrefs.enabled) return;
    const items = feedState['ai']?.items ?? [];
    const notified = loadNotifiedUrls();
    const decision = selectAlertsToNotify(items, alertPrefs, notified, new Date());
    if (decision.notify.length === 0) return;
    // Delivery tracking (2.1-A): only mark an alert notified after the
    // notification service confirms it. Failures stay eligible next check.
    void (async () => {
      let delivered = 0;
      for (const item of decision.notify) {
        const ok = await showNotification(`PulseAI · ${item.sourceLabel}`, item.title, item.url);
        if (ok) { notified.add(item.url); delivered++; }
      }
      if (delivered > 0 && alertPrefs.frequency === 'daily') notified.add(dailyMarker());
      if (delivered > 0) persistNotifiedUrls(notified);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiFeedFetchedAt]);

  // Closed-app daily briefing (2.1-A): native scheduled notification
  // fires even when PulseAI is closed; synced whenever prefs change.
  useEffect(() => {
    void syncDailyBriefingSchedule(alertPrefs.enabled);
  }, [alertPrefs.enabled]);

  const hnPool = useMemo(() => {
    const pool = [
      ...(feedState['social']?.items ?? []),
      ...(feedState['ai']?.items ?? []),
    ].filter((item) => item.source === 'hackernews');
    return pool;
  }, [feedState]);

  // Top 5 stories don't repeat verbatim in the feed below (Jarvis Lot 1).
  const displayItems = useMemo(() => {
    const base =
      todaysTop5.length === 0
        ? filteredItems
        : filteredItems.filter((item) => !new Set(todaysTop5.map((i) => i.id)).has(item.id));
    // Interest boost applies to AI News + GitHub only, and never while
    // searching (search results stay in feed order).
    if ((activeTab === 'ai' || activeTab === 'github') && !searchQuery.trim()) {
      return boostByInterests(base, interests);
    }
    return base;
  }, [filteredItems, todaysTop5, activeTab, searchQuery, interests]);

  const savedFiltered = useMemo(
    () => filterFeedItems(savedItems.map((entry) => entry.item), searchByTab.saved),
    [savedItems, searchByTab.saved]
  );

  const totalCount =
    activeTab === 'saved'
      ? savedItems.length
      : (currentFeed?.items.length ?? 0) +
        (activeTab === 'social' ? currentFeed?.mastodonPosts?.length ?? 0 : 0);
  const visibleCount =
    activeTab === 'saved'
      ? savedFiltered.length
      : filteredItems.length + filteredMastodonPosts.length;

  const showFullError =
    !isLoading &&
    currentFeed !== null &&
    currentFeed.items.length === 0 &&
    (currentFeed.mastodonPosts?.length ?? 0) === 0 &&
    currentFeed.errors.length > 0;

  const showPartialBanner =
    !isLoading &&
    currentFeed !== null &&
    currentFeed.items.length > 0 &&
    currentFeed.errors.length > 0;

  const showEmptySearch =
    !isLoading &&
    currentFeed !== null &&
    totalCount > 0 &&
    visibleCount === 0 &&
    (searchQuery.trim().length > 0 || (activeTab === 'ai' && aiSource !== 'all'));

  const showEmptyFeed =
    !isLoading &&
    currentFeed !== null &&
    totalCount === 0 &&
    currentFeed.errors.length === 0;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--canvas)] text-[var(--text)]">
      <SplashScreen ready={Boolean(currentFeed)} />
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        lastUpdated={currentFeed?.fetchedAt ?? null}
        isRefreshing={isRefreshing}
        onRefresh={handleRefresh}
        theme={themePreference}
        savedCount={savedItems.length}
        onToggleTheme={() =>
          setThemePreference((t) => (t === 'system' ? 'light' : t === 'light' ? 'dark' : 'system'))
        }
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-24 pt-5 sm:px-6 md:pb-12 lg:px-8">
        <section
          key={`${activeTab}:${activeTab === 'github' ? `${githubCategory}:${githubMode}:${githubRange}` : ''}`}
          role="tabpanel"
          id={`panel-${activeTab}`}
          aria-labelledby={`tab-${activeTab}`}
          className="animate-panel-in"
        >
          <FeedToolbar
            activeTab={activeTab}
            searchQuery={searchQuery}
            onSearchChange={handleSearchChange}
            totalCount={totalCount}
            visibleCount={visibleCount}
            isLoading={isLoading}
            githubCategory={githubCategory}
            onGitHubCategoryChange={setGitHubCategory}
            githubMode={githubMode}
            onGitHubModeChange={setGitHubMode}
            githubRange={githubRange}
            onGitHubRangeChange={setGitHubRange}
            aiSource={aiSource}
            onAiSourceChange={setAiSource}
            aiSources={aiSources}
          />

          {isLoading &&
            (preloadingKeys.has(currentKey) ? (
              <div role="status" aria-live="polite">
                <p className="mb-3 flex items-center gap-2 text-[13px] font-medium text-[var(--text-2)]">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--accent)]" aria-hidden="true" />
                  Loading this category…
                </p>
                <SkeletonGrid count={3} />
              </div>
            ) : (
              <SkeletonGrid count={9} />
            ))}

          {showFullError && currentFeed && (
            <FullErrorState errors={currentFeed.errors} onRetry={handleRefresh} />
          )}

          {showPartialBanner && currentFeed && (
            <PartialErrorBanner errors={currentFeed.errors} onRetry={handleRefresh} />
          )}

          {(activeTab === 'ai' || activeTab === 'github' || activeTab === 'saved') && (
            <InterestPicker selected={interests} onChange={handleInterestsChange} />
          )}

          {!isLoading && todaysTop5.length > 0 && (
            <TodaysTop5 items={todaysTop5} nowMs={nowMs} trendingRepos={briefingRepos} onAiIntro={handleAiIntro} />
          )}

          {!isLoading && activeTab === 'social' && mastodonTags.length > 0 && (
            <MastodonTagsRow tags={mastodonTags} />
          )}

          {showEmptySearch && (
            <div className="mx-auto my-12 flex max-w-md flex-col items-center rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-6 py-8 text-center">
              <SearchX className="h-8 w-8 text-[var(--muted)]" aria-hidden="true" />
              <h2 className="mt-3 text-base font-semibold text-[var(--text)]">No matching items</h2>
              <p className="mt-1.5 text-sm text-[var(--text-2)]">
                {searchQuery.trim()
                  ? <>No results match &ldquo;{searchQuery.trim()}&rdquo; in this feed.</>
                  : 'No items from this source right now.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  handleSearchChange('');
                  setAiSource('all');
                }}
                className="mt-4 min-h-[40px] rounded-xl border border-[var(--border)] bg-[var(--surface-hover)] px-4 text-xs font-semibold text-[var(--accent)] transition-colors hover:border-[var(--accent)]/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                Clear filters
              </button>
            </div>
          )}

          {showEmptyFeed && (
            <div className="mx-auto my-12 flex max-w-md flex-col items-center rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-6 py-8 text-center">
              <h2 className="text-base font-semibold text-[var(--text)]">Nothing found for this range</h2>
              <p className="mt-1.5 text-sm text-[var(--text-2)]">
                Try expanding the time range or refreshing to check again.
              </p>
              {activeTab === 'github' && githubRange !== 'month' ? (
                <button
                  type="button"
                  onClick={() => setGitHubRange(githubRange === 'day' ? 'week' : 'month')}
                  className="mt-4 min-h-[40px] rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--on-accent)] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  {githubRange === 'day' ? 'Try This Week' : 'Try This Month'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleRefresh}
                  className="mt-4 min-h-[40px] rounded-xl border border-[var(--border)] bg-[var(--surface-hover)] px-4 text-xs font-semibold text-[var(--accent)] transition-colors hover:border-[var(--accent)]/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  Refresh
                </button>
              )}
            </div>
          )}

          {!isLoading && displayItems.length > 0 && (
            <div
              data-testid="feed-grid"
              className="grid grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-3"
            >
              {displayItems.map((item, idx) => (
                <FeedCard
                  key={item.id}
                  item={item}
                  index={idx}
                  variant={activeTab !== 'github' && idx === 0 ? 'hero' : 'compact'}
                  nowMs={nowMs}
                  showInstallGuide={activeTab === 'github' && githubCategory === 'os'}
                  saved={checkSaved(item)}
                  onToggleSave={handleToggleSave}
                  forYou={
                    (activeTab === 'ai' || activeTab === 'github') &&
                    matchesInterests(item, interests)
                  }
                  extraActions={
                    activeTab === 'ai' || activeTab === 'social' ? (
                      <button
                        type="button"
                        aria-label={`AI summary: ${item.title}`}
                        onClick={() => handleSummarize(item)}
                        className="relative z-10 inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[12.5px] font-semibold text-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        Summarize
                      </button>
                    ) : undefined
                  }
                  hnDiscussionUrl={(() => {
                    if (activeTab !== 'ai') return undefined;
                    const discussion = findHnDiscussion(item, hnPool);
                    return discussion ? hnDiscussionUrl(discussion) : undefined;
                  })()}
                />
              ))}
            </div>
          )}

          {activeTab === 'saved' && (
            <AlertsPanel prefs={alertPrefs} onChange={handleAlertPrefsChange} />
          )}
          {activeTab === 'saved' && (
            <SavedLibrary
              savedItems={savedItems}
              visibleItems={savedFiltered}
              searchQuery={searchQuery}
              nowMs={nowMs}
              onToggleSave={handleToggleSave}
              onClearSearch={() => handleSearchChange('')}
            />
          )}

          {!isLoading && activeTab === 'social' && filteredMastodonPosts.length > 0 && (
            <MastodonPostsSection posts={filteredMastodonPosts} nowMs={nowMs} isSavedItem={checkSaved} onToggleSave={handleToggleSave} />
          )}
        </section>
      </main>

      {/* Bottom padding clears the fixed mobile tab bar (56px + safe
          area). calc() needs spaces around + — written with Tailwind
          underscores; the spaceless version was invalid CSS and the
          footer text sat behind the tab bar (29 Dec screenshot). */}
      <footer className="mt-auto border-t border-[var(--border)]/80 bg-[var(--canvas)] pb-[calc(env(safe-area-inset-bottom)_+_88px)] md:pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-5 text-center sm:flex-row sm:px-6 sm:text-left lg:px-8">
          <p className="min-w-0 break-words text-xs leading-relaxed text-[var(--text-2)]">
            Data: Hacker News, DEV.to, Mastodon, GitHub, TechCrunch, The Verge, VentureBeat
          </p>
          <p className="font-mono text-[11px] text-[var(--muted)]">PulseAI</p>
        </div>
      </footer>

      {summaryItem && (
        <SummarySheet
          item={summaryItem}
          result={summaryResult}
          onClose={() => setSummaryItem(null)}
        />
      )}
      <BottomTabBar activeTab={activeTab} onSelectTab={setActiveTab} savedCount={savedItems.length} />
      <OfflineIndicator />
    </div>
  );
}


function SavedLibrary({
  savedItems,
  visibleItems,
  searchQuery,
  nowMs,
  onToggleSave,
  onClearSearch,
}: {
  savedItems: SavedItem[];
  visibleItems: FeedItem[];
  searchQuery: string;
  nowMs: number;
  onToggleSave: (item: FeedItem) => void;
  onClearSearch: () => void;
}) {
  if (savedItems.length === 0) {
    return (
      <div className="mx-auto my-12 flex max-w-md flex-col items-center rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-6 py-8 text-center">
        <Bookmark className="h-8 w-8 text-[var(--muted)]" aria-hidden="true" />
        <h2 className="mt-3 text-base font-semibold text-[var(--text)]">Nothing saved yet</h2>
        <p className="mt-1.5 text-sm text-[var(--text-2)]">
          Tap <span className="font-semibold text-[var(--accent)]">Save</span> on any article,
          repo or post and it will live here — on this device, available offline, no account.
        </p>
      </div>
    );
  }
  const exportJson = () => {
    const blob = new Blob([savedExportJson(savedItems)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'pulseai-saved.json';
    link.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-[var(--text-2)]">
          {savedItems.length} saved item{savedItems.length === 1 ? '' : 's'} · stored on this
          device, works offline
        </p>
        <button
          type="button"
          onClick={exportJson}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--accent)] transition-colors hover:border-[var(--accent)]/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Export JSON
        </button>
      </div>
      {visibleItems.length === 0 ? (
        <div className="mx-auto my-12 flex max-w-md flex-col items-center rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-6 py-8 text-center">
          <SearchX className="h-8 w-8 text-[var(--muted)]" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-[var(--text)]">No matching saved items</h2>
          <p className="mt-1.5 text-sm text-[var(--text-2)]">
            Nothing saved matches &ldquo;{searchQuery.trim()}&rdquo;.
          </p>
          <button
            type="button"
            onClick={onClearSearch}
            className="mt-4 min-h-[40px] rounded-xl border border-[var(--border)] bg-[var(--surface-hover)] px-4 text-xs font-semibold text-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            Clear search
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visibleItems.map((item, idx) => (
            <FeedCard
              key={`${item.url}-${idx}`}
              item={item}
              index={idx}
              nowMs={nowMs}
              saved
              onToggleSave={onToggleSave}
            />
          ))}
        </div>
      )}
    </div>
  );
}
