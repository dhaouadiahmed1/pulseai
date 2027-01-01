import type { CacheEntry, FeedResult, GitHubCategory, SourceError } from '../types';
import { formatClockTime, isCacheValid, TEN_MINUTES_MS } from '../utils/format';
import {
  belongsToCategory,
  capReposPerNameFamily,
  capReposPerOwner,
  collapseFarmedClusters,
  dedupeReposByName,
  isFilteredTheme,
} from './feeds';

/**
 * Feed cache with rate-limit resilience (AHMED screenshot, 29 Dec 2026:
 * GitHub tab showed a full-screen rate-limit error with nothing to fall
 * back on).
 *
 * - GitHub results persist in localStorage with a ~45 min TTL, so app
 *   reloads / tab switches within the TTL make no network requests.
 * - Expired entries are kept as *stale* fallback (up to 24 h) instead of
 *   being deleted: if a refetch hits GitHub's rate limit, the stale
 *   results stay on screen with a small banner instead of a full error.
 * - Other tabs keep the previous 10-min in-memory cache (plus the same
 *   stale fallback while the app stays open).
 * - Persisted entries may predate the current deploy (Jarvis retest,
 *   31 Dec 2026: the 1c442ea filter fixes were live, but his browser
 *   kept showing the pre-fix lists from localStorage, so the targeted
 *   spam sat in the exact same positions). Two guards: the storage
 *   prefix is versioned (bump it when filter rules change materially,
 *   old entries are purged unread), and a persisted GitHub entry is
 *   re-run through the current filter pipeline on load, preserving its
 *   cached order. In-memory entries were produced by this session's
 *   code, so they are served as-is.
 */
export const GITHUB_CACHE_TTL_MS = 45 * 60 * 1000;
export const STALE_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const STORAGE_PREFIX = 'pulseai-feed-cache:v3:';
const LEGACY_STORAGE_PREFIXES = ['pulseai-feed-cache:v1:', 'pulseai-feed-cache:v2:'];

const memoryCache = new Map<string, CacheEntry>();

export interface CachedFeedEntry {
  result: FeedResult;
  expiresAt: number;
  /** True while within TTL: safe to serve with no network request. */
  fresh: boolean;
}

function isGitHubKey(key: string): boolean {
  return key.startsWith('github:');
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // storage unavailable (private mode, SSR, tests)
  }
}

function isFeedResult(value: unknown): value is FeedResult {
  if (!value || typeof value !== 'object') return false;
  const result = value as Partial<FeedResult>;
  return (
    Array.isArray(result.items) &&
    Array.isArray(result.errors) &&
    typeof result.fetchedAt === 'number' &&
    Number.isFinite(result.fetchedAt)
  );
}

const GITHUB_CATEGORIES: ReadonlyArray<GitHubCategory> = [
  'android', 'windows', 'os', 'coding', 'ai',
];

/**
 * Re-run a persisted GitHub result through the current filter pipeline
 * (same steps and order as rankGitHubRepos, minus the re-sort: cached
 * order is the ranking from fetch time). Items the current rules would
 * drop — spam patterns or category rules added since the entry was
 * stored — never reach the screen. Re-filtering can only remove items;
 * a repo wrongly excluded by old rules returns on the next fresh fetch,
 * which the prefix bump above forces once.
 */
function refilterPersistedGitHubResult(key: string, result: FeedResult): FeedResult {
  const category = key.split(':')[1] as GitHubCategory;
  if (!GITHUB_CATEGORIES.includes(category)) return result;
  const items = capReposPerNameFamily(
    capReposPerOwner(
      collapseFarmedClusters(
        dedupeReposByName(
          result.items.filter(
            (item) => !isFilteredTheme(item) && belongsToCategory(item, category)
          )
        )
      )
    )
  );
  return items.length === result.items.length ? result : { ...result, items };
}

function purgeLegacyPersisted(store: Storage): void {
  try {
    for (let i = store.length - 1; i >= 0; i -= 1) {
      const existing = store.key(i);
      if (existing && LEGACY_STORAGE_PREFIXES.some((p) => existing.startsWith(p))) {
        store.removeItem(existing);
      }
    }
  } catch { /* ignore */ }
}

function readPersisted(key: string): CacheEntry | null {
  const store = storage();
  if (!store) return null;
  purgeLegacyPersisted(store);
  try {
    const raw = store.getItem(STORAGE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CacheEntry>;
    if (!isFeedResult(parsed.result) || typeof parsed.expiresAt !== 'number') {
      store.removeItem(STORAGE_PREFIX + key);
      return null;
    }
    return {
      result: refilterPersistedGitHubResult(key, parsed.result),
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

function persist(key: string, entry: CacheEntry): void {
  if (!isGitHubKey(key)) return;
  const store = storage();
  if (!store) return;
  try {
    store.setItem(STORAGE_PREFIX + key, JSON.stringify(entry));
  } catch {
    // Quota: drop other persisted feeds and retry once.
    try {
      for (let i = store.length - 1; i >= 0; i -= 1) {
        const existing = store.key(i);
        if (existing?.startsWith(STORAGE_PREFIX) && existing !== STORAGE_PREFIX + key) {
          store.removeItem(existing);
        }
      }
      store.setItem(STORAGE_PREFIX + key, JSON.stringify(entry));
    } catch {
      // Persistence is best-effort; the memory cache still works.
    }
  }
}

/**
 * Cache entry for a key, fresh or stale. Returns null only when there is
 * nothing usable (never fetched, or older than the stale max age).
 */
export function getCachedFeedEntry(
  key: string,
  nowMs: number = Date.now()
): CachedFeedEntry | null {
  let entry = memoryCache.get(key);
  if (!entry && isGitHubKey(key)) {
    entry = readPersisted(key) ?? undefined;
    if (entry) memoryCache.set(key, entry);
  }
  if (!entry) return null;
  if (nowMs - entry.result.fetchedAt > STALE_CACHE_MAX_AGE_MS) {
    memoryCache.delete(key);
    try {
      storage()?.removeItem(STORAGE_PREFIX + key);
    } catch { /* ignore */ }
    return null;
  }
  return { result: entry.result, expiresAt: entry.expiresAt, fresh: isCacheValid(entry.expiresAt, nowMs) };
}

/** Fresh cached result only (within TTL), or null. */
export function getCachedFeed(key: string, nowMs: number = Date.now()): FeedResult | null {
  const entry = getCachedFeedEntry(key, nowMs);
  return entry?.fresh ? entry.result : null;
}

export function setCachedFeed(
  key: string,
  result: FeedResult,
  ttlMs: number = isGitHubKey(key) ? GITHUB_CACHE_TTL_MS : TEN_MINUTES_MS
): void {
  const entry: CacheEntry = {
    result,
    expiresAt: result.fetchedAt + ttlMs,
  };
  memoryCache.set(key, entry);
  persist(key, entry);
}

export function clearFeedCache(key?: string): void {
  const store = storage();
  if (key) {
    memoryCache.delete(key);
    try {
      store?.removeItem(STORAGE_PREFIX + key);
    } catch { /* ignore */ }
    return;
  }
  memoryCache.clear();
  if (!store) return;
  try {
    for (let i = store.length - 1; i >= 0; i -= 1) {
      const existing = store.key(i);
      if (existing?.startsWith(STORAGE_PREFIX)) store.removeItem(existing);
    }
  } catch { /* ignore */ }
}

/** Small banner shown above cached results when a refetch failed. */
export function cachedResultsBanner(errors: SourceError[]): SourceError {
  const rateLimit = errors.find((e) => e.isRateLimit);
  if (rateLimit) {
    const resetMs = rateLimit.rateLimitResetMs;
    return {
      source: 'GitHub',
      message:
        resetMs && resetMs > Date.now()
          ? `Showing cached results · GitHub limit resets ${formatClockTime(resetMs)}`
          : 'Showing cached results · GitHub rate limit reached, try Refresh in a few minutes',
      isRateLimit: true,
      rateLimitResetMs: resetMs,
    };
  }
  return {
    source: errors[0]?.source ?? 'Feed',
    message: 'Showing cached results · refresh failed, try again in a few minutes',
  };
}

/**
 * Decide what to display after a fetch: a failed/partial result never
 * replaces fuller cached results. When the cached copy wins, it is
 * returned with a "Showing cached results" banner error; the cache entry
 * itself is left untouched (original fetchedAt/expiry preserved).
 * Full error screens therefore only happen with no cache at all.
 */
export function resolveFeedFallback(
  previous: FeedResult | null | undefined,
  result: FeedResult
): FeedResult {
  if (result.errors.length === 0) return result;
  if (!previous || previous.items.length <= result.items.length) return result;
  return { ...previous, errors: [cachedResultsBanner(result.errors)] };
}
