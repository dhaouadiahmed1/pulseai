import assert from 'node:assert/strict';
import test from 'node:test';
import type { FeedItem, FeedResult } from '../types';
import {
  clearFeedCache,
  GITHUB_CACHE_TTL_MS,
  getCachedFeed,
  getCachedFeedEntry,
  resolveFeedFallback,
  setCachedFeed,
  STALE_CACHE_MAX_AGE_MS,
} from './cache';

// Minimal localStorage fake (cache.ts reads globalThis.localStorage lazily).
class FakeStorage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  keys(): string[] {
    return [...this.map.keys()];
  }
}

const store = new FakeStorage();
(globalThis as { localStorage?: unknown }).localStorage = store;

const NOW = Date.UTC(2026, 11, 29, 18, 0, 0);

function item(id: string): FeedItem {
  return {
    id,
    title: `owner/${id}`,
    url: `https://github.com/owner/${id}`,
    source: 'github',
    sourceLabel: 'GitHub',
    description: '',
    publishedAt: NOW,
  };
}

function result(count: number, fetchedAt: number, errors: FeedResult['errors'] = []): FeedResult {
  return {
    items: Array.from({ length: count }, (_, i) => item(`repo-${i}`)),
    errors,
    fetchedAt,
  };
}

test('GitHub cache: fresh within 45 min, stale fallback after, gone after 24 h', () => {
  clearFeedCache();
  const key = 'github:android:new:week';
  setCachedFeed(key, result(28, NOW));

  // Persisted for GitHub keys; fresh = serve with no network.
  assert.ok(store.keys().some((k) => k.endsWith(key)));
  assert.equal(getCachedFeed(key, NOW + GITHUB_CACHE_TTL_MS - 1)?.items.length, 28);
  assert.equal(getCachedFeedEntry(key, NOW + 44 * 60_000)?.fresh, true);

  // Past TTL: not fresh, but stale entry survives for rate-limit fallback
  // (previously expired entries were deleted, leaving a full error screen).
  assert.equal(getCachedFeed(key, NOW + GITHUB_CACHE_TTL_MS + 1), null);
  const stale = getCachedFeedEntry(key, NOW + 2 * 60 * 60_000);
  assert.equal(stale?.fresh, false);
  assert.equal(stale?.result.items.length, 28);

  // Older than the stale max age: dropped entirely.
  assert.equal(getCachedFeedEntry(key, NOW + STALE_CACHE_MAX_AGE_MS + 1), null);
  assert.ok(!store.keys().some((k) => k.endsWith(key)));
});

test('non-GitHub feeds are not persisted to localStorage', () => {
  clearFeedCache();
  setCachedFeed('ai', result(10, NOW));
  assert.equal(store.keys().length, 0);
  assert.equal(getCachedFeed('ai', NOW + 9 * 60_000)?.items.length, 10);
  assert.equal(getCachedFeed('ai', NOW + 11 * 60_000), null); // 10-min TTL
});

test('resolveFeedFallback: rate-limited refresh keeps cached results with banner', () => {
  const cached = result(28, NOW - 50 * 60_000);
  const resetMs = Date.now() + 60_000;
  const failed = result(0, NOW, [
    {
      source: 'GitHub',
      message: 'GitHub search rate limit reached.',
      isRateLimit: true,
      rateLimitResetMs: resetMs,
    },
  ]);
  const display = resolveFeedFallback(cached, failed);
  assert.equal(display.items.length, 28);
  assert.equal(display.fetchedAt, cached.fetchedAt);
  assert.match(display.errors[0].message, /^Showing cached results · GitHub limit resets \d{2}:\d{2} GMT[+-]\d{1,2}(:\d{2})?$/);
  assert.equal(display.errors[0].isRateLimit, true);
});

test('resolveFeedFallback: partial result fuller than cache wins; no cache = full error', () => {
  const cached = result(5, NOW - 50 * 60_000);
  const partial = result(20, NOW, [{ source: 'GitHub', message: 'partial', isRateLimit: true }]);
  assert.equal(resolveFeedFallback(cached, partial), partial);

  const failed = result(0, NOW, [{ source: 'GitHub', message: 'rate limit', isRateLimit: true }]);
  assert.equal(resolveFeedFallback(null, failed), failed);
  assert.equal(resolveFeedFallback(undefined, failed), failed);

  const clean = result(30, NOW);
  assert.equal(resolveFeedFallback(cached, clean), clean);
});

test('persisted entry from before a deploy is re-filtered on load (Jarvis 31 Dec)', () => {
  clearFeedCache();
  const key = 'github:android:new:week';
  // Seed localStorage directly, as a previous deploy left it: a legit
  // Android repo plus the 1-wave premium-edition clone the current
  // rules block. Memory cache is empty, so the read hits storage.
  const legit: FeedItem = {
    ...item('legit-app'),
    title: 'real-dev/legit-app',
    description: 'A real Android app',
    topics: ['android'],
  };
  const spam: FeedItem = {
    ...item('1-wave'),
    title: 'clone/1-wave',
    description: '1-wave 2.0.21 Premium: all your music in one app, without ads and without an account',
    topics: ['android', 'open-source'],
  };
  const entry = {
    result: { items: [spam, legit], errors: [], fetchedAt: NOW },
    expiresAt: NOW + GITHUB_CACHE_TTL_MS,
  };
  store.setItem(`pulseai-feed-cache:v3:${key}`, JSON.stringify(entry));

  const loaded = getCachedFeedEntry(key, NOW + 60_000);
  assert.deepEqual(loaded?.result.items.map((i) => i.title), ['real-dev/legit-app']);
});

test('legacy v1 persisted entries are purged unread after the prefix bump', () => {
  clearFeedCache();
  const key = 'github:windows:new:week';
  const entry = {
    result: result(3, NOW),
    expiresAt: NOW + GITHUB_CACHE_TTL_MS,
  };
  store.setItem(`pulseai-feed-cache:v1:${key}`, JSON.stringify(entry));

  assert.equal(getCachedFeedEntry(key, NOW + 60_000), null);
  assert.ok(!store.keys().some((k) => k.startsWith('pulseai-feed-cache:v1:')));
});
