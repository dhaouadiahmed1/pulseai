import assert from 'node:assert/strict';
import test from 'node:test';
import type { FeedItem } from '../types';
import {
  isSaved,
  parseSaved,
  removeSaved,
  savedExportJson,
  toggleSaved,
} from './saved';

function item(id: string, url = `https://example.com/${id}`): FeedItem {
  return {
    id,
    title: `Story ${id}`,
    url,
    source: 'techcrunch',
    sourceLabel: 'TechCrunch',
    description: 'desc',
    publishedAt: 1_700_000_000_000,
  };
}

test('saved: toggle adds newest-first, toggles off by URL identity', () => {
  let saved = toggleSaved([], item('a'), 1000);
  saved = toggleSaved(saved, item('b'), 2000);
  assert.deepEqual(saved.map((s) => s.item.id), ['b', 'a']);
  assert.equal(isSaved(saved, item('a')), true);
  // Same URL under a different source id is the same bookmark.
  saved = toggleSaved(saved, item('a-copy', 'https://example.com/a'), 3000);
  assert.deepEqual(saved.map((s) => s.item.id), ['b']);
  assert.equal(isSaved(saved, item('a')), false);
});

test('saved: parse drops corrupt/duplicate entries and sorts by savedAt', () => {
  const raw = JSON.stringify([
    { item: item('old'), savedAt: 100 },
    { item: item('new'), savedAt: 300 },
    { item: item('dupe', 'https://example.com/new'), savedAt: 400 },
    { item: { id: 'broken' }, savedAt: 500 },
    { nope: true },
    'garbage',
  ]);
  assert.deepEqual(parseSaved(raw).map((s) => s.item.id), ['new', 'old']);
  assert.deepEqual(parseSaved(null), []);
  assert.deepEqual(parseSaved('{not json'), []);
  assert.deepEqual(parseSaved('{"a":1}'), []);
});

test('saved: remove + export JSON shape', () => {
  const saved = toggleSaved(toggleSaved([], item('a'), 1000), item('b'), 2000);
  assert.deepEqual(removeSaved(saved, item('b')).map((s) => s.item.id), ['a']);
  const parsed = JSON.parse(savedExportJson(saved)) as {
    app: string;
    count: number;
    items: Array<{ title: string; url: string; savedAt: string }>;
  };
  assert.equal(parsed.app, 'PulseAI');
  assert.equal(parsed.count, 2);
  assert.equal(parsed.items[0].url, 'https://example.com/b');
  assert.ok(parsed.items[0].savedAt.endsWith('Z'));
});
