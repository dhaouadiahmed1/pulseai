import assert from 'node:assert/strict';
import test from 'node:test';
import type { FeedItem } from '../types';
import { briefingDigest, pickLearnToday } from './briefing';
import { fetchSummary, loadSummaryCache, parseSummary } from './summarize';

function item(id: string, title: string, extra: Partial<FeedItem> = {}): FeedItem {
  return {
    id,
    title,
    url: `https://example.com/${id}`,
    source: 'techcrunch',
    sourceLabel: 'TechCrunch',
    description: 'snippet',
    publishedAt: 1_700_000_000_000,
    ...extra,
  };
}

test('summarize: parseSummary validates shape', () => {
  assert.equal(parseSummary(null), null);
  assert.equal(parseSummary({ short: '' }), null);
  const parsed = parseSummary({
    short: 'Short.',
    keyPoints: ['a', 42, 'b'],
    whyItMatters: 'Why.',
    beginner: 'Simple.',
    sourceUrl: 'https://x',
    groundedIn: 'title-only',
  });
  assert.deepEqual(parsed?.keyPoints, ['a', 'b']);
  assert.equal(parsed?.groundedIn, 'title-only');
});

test('summarize: 503 not_configured maps cleanly (dormant until key added)', async () => {
  const fakeFetch = async () =>
    new Response(JSON.stringify({ error: 'not_configured' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  const result = await fetchSummary(item('a', 'Title'), fakeFetch as typeof fetch);
  assert.deepEqual(result, { status: 'not_configured' });
});

test('summarize: ok response parsed; cache loader drops corrupt entries', async () => {
  const fakeFetch = async () =>
    new Response(
      JSON.stringify({
        short: 'S',
        keyPoints: ['k'],
        whyItMatters: 'W',
        beginner: 'B',
        sourceUrl: 'https://example.com/a',
        groundedIn: 'title+snippet',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  const result = await fetchSummary(item('a', 'Title'), fakeFetch as typeof fetch);
  assert.equal(result.status, 'ok');
  const cache = loadSummaryCache(
    JSON.stringify({
      'https://x': { summary: { short: 'S' }, at: 1 },
      'https://y': { summary: { short: '' }, at: 2 },
      'https://z': 'garbage',
    })
  );
  assert.deepEqual(Object.keys(cache), ['https://x']);
});

test('briefing: learn pick is deterministic and grounded; digest bounded', () => {
  const repos = [
    item('r1', 'dev/alpha', { source: 'github', sourceLabel: 'GitHub', language: 'Rust', topics: ['cli'], stars: 900 }),
    item('r2', 'dev/beta', { source: 'github', sourceLabel: 'GitHub', language: 'Kotlin', topics: ['android'], stars: 800 }),
  ];
  const now = Date.UTC(2027, 0, 1, 9);
  const a = pickLearnToday([], repos, now);
  const b = pickLearnToday([], repos, now + 3600_000);
  assert.deepEqual(a, b);
  assert.ok(a?.detail.includes('dev/'));
  assert.equal(pickLearnToday([], [], now), null);
  const digest = briefingDigest([item('s', 'Big AI news')], repos);
  assert.ok(digest.includes('Big AI news'));
  assert.ok(digest.includes('dev/alpha'));
  assert.ok(digest.length <= 2000);
});
