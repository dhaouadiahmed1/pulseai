import assert from 'node:assert/strict';
import test from 'node:test';
import type { FeedItem } from '../types';
import {
  boostByInterests,
  interestScore,
  matchesInterests,
  parseInterests,
} from './interests';

function item(id: string, title: string, description = '', topics: string[] = []): FeedItem {
  return {
    id,
    title,
    url: `https://example.com/${id}`,
    source: 'techcrunch',
    sourceLabel: 'TechCrunch',
    description,
    publishedAt: 1_700_000_000_000,
    topics,
  };
}

test('interests: off by default, parse keeps only valid unique ids', () => {
  assert.deepEqual(parseInterests(null), []);
  assert.deepEqual(parseInterests('["ai","bogus","ai","android",42]'), ['ai', 'android']);
  assert.deepEqual(parseInterests('{bad'), []);
  const items = [item('a', 'Cooking tips'), item('b', 'New LLM model')];
  assert.deepEqual(boostByInterests(items, []).map((i) => i.id), ['a', 'b']);
});

test('interests: boost matching up, never hide, deterministic ties', () => {
  const items = [
    item('plain1', 'Local weather report'),
    item('ai1', 'OpenAI ships a new LLM agent'),
    item('plain2', 'Cooking tips for winter'),
    item('ai2', 'Anthropic Claude update', 'A chatbot model release'),
  ];
  const boosted = boostByInterests(items, ['ai']);
  assert.equal(boosted.length, 4);
  assert.deepEqual(boosted.slice(0, 2).map((i) => i.id).sort(), ['ai1', 'ai2']);
  assert.deepEqual(boosted.slice(2).map((i) => i.id), ['plain1', 'plain2']);
  // Same input, same output.
  assert.deepEqual(boostByInterests(items, ['ai']).map((i) => i.id), boosted.map((i) => i.id));
});

test('interests: "ai" keyword does not fire inside other words', () => {
  const sneaky = item('s', 'He said the available train was delayed');
  assert.equal(interestScore(sneaky, ['ai']), 0);
  assert.equal(matchesInterests(sneaky, ['ai']), false);
  const real = item('r', 'AI chips get faster', '', ['android']);
  assert.ok(interestScore(real, ['ai', 'android']) >= 4);
  assert.equal(matchesInterests(real, ['android']), true);
});
