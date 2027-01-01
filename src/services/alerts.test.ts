import assert from 'node:assert/strict';
import test from 'node:test';
import type { FeedItem } from '../types';
import {
  DEFAULT_ALERT_PREFS,
  dailyMarker,
  inQuietHours,
  matchesAlert,
  parseAlertPrefs,
  selectAlertsToNotify,
  type AlertPrefs,
} from './alerts';

function item(id: string, title: string): FeedItem {
  return {
    id,
    title,
    url: `https://example.com/${id}`,
    source: 'techcrunch',
    sourceLabel: 'TechCrunch',
    description: '',
    publishedAt: 1_700_000_000_000,
  };
}

const noon = new Date(2027, 0, 1, 12, 0);
const prefs = (over: Partial<AlertPrefs> = {}): AlertPrefs => ({
  ...DEFAULT_ALERT_PREFS,
  enabled: true,
  ...over,
});

test('alerts: off by default, parse is defensive', () => {
  assert.equal(parseAlertPrefs(null).enabled, false);
  assert.equal(parseAlertPrefs('{bad').enabled, false);
  const parsed = parseAlertPrefs(
    JSON.stringify({ enabled: true, keywords: [' AI ', 'ai', ''], frequency: 'instant', quietStart: 99, quietEnd: 6 })
  );
  assert.deepEqual(parsed.keywords, ['ai']);
  assert.equal(parsed.frequency, 'instant');
  assert.equal(parsed.quietStart, DEFAULT_ALERT_PREFS.quietStart);
  assert.equal(parsed.quietEnd, 6);
});

test('alerts: quiet hours wrap midnight', () => {
  const p = prefs({ quietStart: 23, quietEnd: 7 });
  assert.equal(inQuietHours(p, new Date(2027, 0, 1, 23, 30)), true);
  assert.equal(inQuietHours(p, new Date(2027, 0, 1, 3, 0)), true);
  assert.equal(inQuietHours(p, noon), false);
  assert.equal(inQuietHours(prefs({ quietStart: 7, quietEnd: 7 }), noon), false);
});

test('alerts: keyword matching, disabled and quiet short-circuit', () => {
  const items = [item('a', 'New AI model'), item('b', 'Cooking tips')];
  assert.equal(matchesAlert(items[0], prefs({ keywords: ['ai'] })), true);
  assert.equal(matchesAlert(items[1], prefs({ keywords: ['ai'] })), false);
  assert.equal(matchesAlert(items[1], prefs({ keywords: [] })), true);
  assert.equal(selectAlertsToNotify(items, prefs({ enabled: false }), new Set(), noon).reason, 'disabled');
  assert.equal(
    selectAlertsToNotify(items, prefs(), new Set(), new Date(2027, 0, 1, 2, 0)).reason,
    'quiet'
  );
});

test('alerts: daily = top match once per day; instant = up to 3, deduped', () => {
  const items = [item('a', 'AI one'), item('b', 'AI two'), item('c', 'AI three'), item('d', 'AI four')];
  const daily = selectAlertsToNotify(items, prefs({ frequency: 'daily' }), new Set(), noon);
  assert.deepEqual(daily.notify.map((i) => i.id), ['a']);
  const already = new Set([dailyMarker(noon)]);
  assert.equal(selectAlertsToNotify(items, prefs({ frequency: 'daily' }), already, noon).notify.length, 0);
  const instant = selectAlertsToNotify(
    items,
    prefs({ frequency: 'instant' }),
    new Set(['https://example.com/a']),
    noon
  );
  assert.deepEqual(instant.notify.map((i) => i.id), ['b', 'c', 'd']);
});
