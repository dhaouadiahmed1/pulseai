import type { FeedItem } from '../types';

/**
 * Smart notifications (Lot 5, ChatGPT audit 1 Jan 2027).
 *
 * Opt-in only, off by default, permission requested only when the
 * user enables alerts. Web/PWA uses the Notification API while the
 * app is open or backgrounded. The Android APK has no native
 * local-notifications plugin (adding one needs a native rebuild +
 * workflow change), so in the APK alerts settings are stored but
 * system notifications do not fire yet — the UI says so plainly.
 */
export const ALERTS_STORAGE_KEY = 'pulseai-alerts:v1';
export const NOTIFIED_STORAGE_KEY = 'pulseai-alerts-notified:v1';

export interface AlertPrefs {
  enabled: boolean;
  /** Keywords/topics; empty = top stories only. */
  keywords: string[];
  frequency: 'instant' | 'daily';
  /** Quiet hours, local 0-23. Equal start/end = no quiet hours. */
  quietStart: number;
  quietEnd: number;
}

export const DEFAULT_ALERT_PREFS: AlertPrefs = {
  enabled: false,
  keywords: [],
  frequency: 'daily',
  quietStart: 23,
  quietEnd: 7,
};

export function parseAlertPrefs(raw: string | null): AlertPrefs {
  if (!raw) return { ...DEFAULT_ALERT_PREFS };
  try {
    const p = JSON.parse(raw) as Partial<AlertPrefs>;
    const hour = (v: unknown, fallback: number) =>
      typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 23 ? v : fallback;
    return {
      enabled: p.enabled === true,
      keywords: Array.isArray(p.keywords)
        ? [...new Set(p.keywords.filter((k): k is string => typeof k === 'string' && k.trim().length > 0).map((k) => k.trim().toLowerCase()))].slice(0, 20)
        : [],
      frequency: p.frequency === 'instant' ? 'instant' : 'daily',
      quietStart: hour(p.quietStart, DEFAULT_ALERT_PREFS.quietStart),
      quietEnd: hour(p.quietEnd, DEFAULT_ALERT_PREFS.quietEnd),
    };
  } catch {
    return { ...DEFAULT_ALERT_PREFS };
  }
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadAlertPrefs(): AlertPrefs {
  return parseAlertPrefs(storage()?.getItem(ALERTS_STORAGE_KEY) ?? null);
}

export function persistAlertPrefs(prefs: AlertPrefs): void {
  try {
    storage()?.setItem(ALERTS_STORAGE_KEY, JSON.stringify(prefs));
  } catch { /* ignore */ }
}

export function loadNotifiedUrls(): Set<string> {
  try {
    const parsed = JSON.parse(storage()?.getItem(NOTIFIED_STORAGE_KEY) ?? '[]') as unknown;
    return new Set(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []);
  } catch {
    return new Set();
  }
}

export function persistNotifiedUrls(urls: Set<string>): void {
  try {
    storage()?.setItem(NOTIFIED_STORAGE_KEY, JSON.stringify([...urls].slice(-300)));
  } catch { /* ignore */ }
}

export function inQuietHours(prefs: AlertPrefs, date: Date): boolean {
  const { quietStart: start, quietEnd: end } = prefs;
  if (start === end) return false;
  const hour = date.getHours();
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

export function matchesAlert(item: FeedItem, prefs: AlertPrefs): boolean {
  if (prefs.keywords.length === 0) return true;
  const haystack = `${item.title} ${item.description} ${(item.topics ?? []).join(' ')}`.toLowerCase();
  return prefs.keywords.some((keyword) => haystack.includes(keyword));
}

export interface AlertDecision {
  notify: FeedItem[];
  reason: 'ok' | 'disabled' | 'quiet' | 'none';
}

/**
 * Decide what to notify for a fresh batch. Daily = at most the top
 * match, once per calendar day (tracked via notified set marker);
 * instant = up to 3 new matches. Already-notified URLs never repeat.
 */
export function selectAlertsToNotify(
  items: FeedItem[],
  prefs: AlertPrefs,
  notifiedUrls: Set<string>,
  now: Date = new Date()
): AlertDecision {
  if (!prefs.enabled) return { notify: [], reason: 'disabled' };
  if (inQuietHours(prefs, now)) return { notify: [], reason: 'quiet' };
  const fresh = items.filter((item) => matchesAlert(item, prefs) && !notifiedUrls.has(item.url));
  if (fresh.length === 0) return { notify: [], reason: 'none' };
  if (prefs.frequency === 'daily') {
    const dayMarker = `daily:${now.toISOString().slice(0, 10)}`;
    if (notifiedUrls.has(dayMarker)) return { notify: [], reason: 'none' };
    return { notify: [fresh[0]], reason: 'ok' };
  }
  return { notify: fresh.slice(0, 3), reason: 'ok' };
}

export function dailyMarker(now: Date = new Date()): string {
  return `daily:${now.toISOString().slice(0, 10)}`;
}
