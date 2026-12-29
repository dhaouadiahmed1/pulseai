import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeGitHubDate,
  deduplicateByUrl,
  formatClockTime,
  formatCompactNumber,
  formatRelativeTime,
  isCacheValid,
  normalizeUrl,
  safeExternalUrl,
  stripHtml,
  truncateText,
} from './format';

test('formatCompactNumber formats thresholds cleanly', () => {
  assert.equal(formatCompactNumber(0), '0');
  assert.equal(formatCompactNumber(42), '42');
  assert.equal(formatCompactNumber(999), '999');
  assert.equal(formatCompactNumber(1200), '1.2k');
  assert.equal(formatCompactNumber(1000), '1k');
  assert.equal(formatCompactNumber(34200), '34k');
  assert.equal(formatCompactNumber(1_450_000), '1.5m');
});

test('formatRelativeTime produces concise relative labels', () => {
  const now = Date.UTC(2026, 11, 20, 12, 0, 0);
  assert.equal(formatRelativeTime(now - 10 * 1000, now), 'just now');
  assert.equal(formatRelativeTime(now - 5 * 60 * 1000, now), '5m ago');
  assert.equal(formatRelativeTime(now - 3 * 60 * 60 * 1000, now), '3h ago');
  assert.equal(formatRelativeTime(now - 2 * 24 * 60 * 60 * 1000, now), '2d ago');
  assert.equal(formatRelativeTime(now - 65 * 24 * 60 * 60 * 1000, now), '2mo ago');
});

test('normalizeUrl strips www, hash, trailing slash, and tracking params', () => {
  const a = normalizeUrl('https://www.techcrunch.com/2026/ai-post/?utm_source=rss&id=7#comments');
  const b = normalizeUrl('https://techcrunch.com/2026/ai-post?id=7');
  assert.equal(a, b);
});

test('deduplicateByUrl removes duplicates preserving first occurrence', () => {
  const items = [
    { id: '1', url: 'https://www.example.com/story/?utm_medium=social' },
    { id: '2', url: 'https://example.com/story' },
    { id: '3', url: 'https://example.com/other' },
  ];
  const deduped = deduplicateByUrl(items);
  assert.deepEqual(
    deduped.map((i) => i.id),
    ['1', '3']
  );
});

test('stripHtml decodes entities and removes tags safely', () => {
  assert.equal(
    stripHtml('<p>Hello <strong>AI</strong> &amp; friends&#39; <script>alert(1)</script></p>'),
    "Hello AI & friends'"
  );
});

test('truncateText avoids cutting words awkwardly', () => {
  const result = truncateText('Building fast mobile dashboards for developers every single day', 30);
  assert.equal(result.endsWith('...'), true);
  assert.equal(result.length <= 33, true);
});

test('computeGitHubDate subtracts 1, 7, and 30 days accurately', () => {
  const now = Date.UTC(2026, 11, 20, 12, 0, 0);
  assert.equal(computeGitHubDate('day', now), '2026-12-19');
  assert.equal(computeGitHubDate('week', now), '2026-12-13');
  assert.equal(computeGitHubDate('month', now), '2026-11-20');
});

test('isCacheValid checks TTL expiration properly', () => {
  const now = 1_000_000;
  assert.equal(isCacheValid(now + 1000, now), true);
  assert.equal(isCacheValid(now - 1, now), false);
  assert.equal(isCacheValid(undefined, now), false);
});

test('safeExternalUrl rejects javascript protocols', () => {
  assert.equal(safeExternalUrl('javascript:alert(1)'), '#');
  assert.equal(safeExternalUrl('https://github.com/google/material-components'), 'https://github.com/google/material-components');
});

test('formatClockTime is local time with GMT offset label, never UTC', () => {
  // Jarvis final retest: "Updated 18:35" shown at 19:35 CET.
  const ms = Date.UTC(2026, 11, 29, 18, 35);
  assert.equal(formatClockTime(ms, 'Europe/Paris'), '19:35 GMT+1');
  assert.equal(formatClockTime(ms, 'Africa/Tunis'), '19:35 GMT+1');
  assert.equal(formatClockTime(ms, 'UTC'), '18:35 GMT+0');
  // Default (no zone): device-local getters + offset label.
  assert.match(formatClockTime(ms), /^\d{2}:\d{2} GMT[+-]\d{1,2}(:\d{2})?$/);
  assert.equal(formatClockTime(0), '');
});
