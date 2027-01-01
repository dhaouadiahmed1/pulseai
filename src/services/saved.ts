import type { FeedItem } from '../types';

/**
 * Bookmarks / Library (Lot 1, ChatGPT audit 1 Jan 2027).
 *
 * Local-first: full FeedItem + savedAt in localStorage under a
 * versioned key, so the Saved tab works offline and survives reloads
 * with no account. Identity is the item URL (stable across feeds and
 * reloads; ids can differ per source for the same story), falling
 * back to id when a URL is missing.
 */
export const SAVED_STORAGE_KEY = 'pulseai-saved:v1';
export const MAX_SAVED_ITEMS = 500;

export interface SavedItem {
  item: FeedItem;
  savedAt: number;
}

export function savedKey(item: Pick<FeedItem, 'id' | 'url'>): string {
  return item.url?.trim() ? item.url.trim() : item.id;
}

function isFeedItem(value: unknown): value is FeedItem {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<FeedItem>;
  return (
    typeof item.id === 'string' &&
    typeof item.title === 'string' &&
    typeof item.url === 'string' &&
    typeof item.source === 'string' &&
    typeof item.sourceLabel === 'string' &&
    typeof item.description === 'string' &&
    typeof item.publishedAt === 'number'
  );
}

/** Parse a stored payload defensively; corrupt entries are dropped. */
export function parseSaved(raw: string | null): SavedItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: SavedItem[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue;
      const { item, savedAt } = entry as Partial<SavedItem>;
      if (!isFeedItem(item) || typeof savedAt !== 'number' || !Number.isFinite(savedAt)) continue;
      const key = savedKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ item, savedAt });
    }
    return out.sort((a, b) => b.savedAt - a.savedAt).slice(0, MAX_SAVED_ITEMS);
  } catch {
    return [];
  }
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadSaved(): SavedItem[] {
  return parseSaved(storage()?.getItem(SAVED_STORAGE_KEY) ?? null);
}

export function persistSaved(saved: SavedItem[]): void {
  try {
    storage()?.setItem(SAVED_STORAGE_KEY, JSON.stringify(saved.slice(0, MAX_SAVED_ITEMS)));
  } catch { /* quota / private mode: in-memory state still works */ }
}

export function isSaved(saved: SavedItem[], item: Pick<FeedItem, 'id' | 'url'>): boolean {
  const key = savedKey(item);
  return saved.some((entry) => savedKey(entry.item) === key);
}

/** Toggle one item; newest first. Pure — caller persists. */
export function toggleSaved(saved: SavedItem[], item: FeedItem, nowMs: number = Date.now()): SavedItem[] {
  const key = savedKey(item);
  if (saved.some((entry) => savedKey(entry.item) === key)) {
    return saved.filter((entry) => savedKey(entry.item) !== key);
  }
  return [{ item, savedAt: nowMs }, ...saved].slice(0, MAX_SAVED_ITEMS);
}

export function removeSaved(saved: SavedItem[], item: Pick<FeedItem, 'id' | 'url'>): SavedItem[] {
  const key = savedKey(item);
  return saved.filter((entry) => savedKey(entry.item) !== key);
}

/** JSON export payload (Saved tab download button). */
export function savedExportJson(saved: SavedItem[]): string {
  return JSON.stringify(
    {
      app: 'PulseAI',
      exportedAt: new Date().toISOString(),
      count: saved.length,
      items: saved.map(({ item, savedAt }) => ({
        title: item.title,
        url: item.url,
        source: item.sourceLabel,
        description: item.description,
        publishedAt: new Date(item.publishedAt).toISOString(),
        savedAt: new Date(savedAt).toISOString(),
      })),
    },
    null,
    2
  );
}
