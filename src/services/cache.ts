import type { CacheEntry, FeedResult } from '../types';
import { isCacheValid, TEN_MINUTES_MS } from '../utils/format';

const memoryCache = new Map<string, CacheEntry>();

export function getCachedFeed(key: string, nowMs: number = Date.now()): FeedResult | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (!isCacheValid(entry.expiresAt, nowMs)) {
    memoryCache.delete(key);
    return null;
  }
  return entry.result;
}

export function setCachedFeed(
  key: string,
  result: FeedResult,
  ttlMs: number = TEN_MINUTES_MS
): void {
  memoryCache.set(key, {
    result,
    expiresAt: result.fetchedAt + ttlMs,
  });
}

export function clearFeedCache(key?: string): void {
  if (key) {
    memoryCache.delete(key);
  } else {
    memoryCache.clear();
  }
}
