import type { FeedItem } from '../types';

/**
 * Interests personalization (Lot 2, ChatGPT audit 1 Jan 2027).
 *
 * Opt-in and local-only: nothing is selected by default, preferences
 * never leave the device. When interests are set, matching items are
 * BOOSTED up the AI News / GitHub lists — non-matching items are
 * never hidden, so a feed can never go empty because of a preference.
 * Ranking is deterministic: interest score desc, then original order.
 */
export const INTERESTS_STORAGE_KEY = 'pulseai-interests:v1';

export interface Interest {
  id: string;
  label: string;
  keywords: string[];
}

export const INTERESTS: ReadonlyArray<Interest> = [
  { id: 'ai', label: 'AI & LLMs', keywords: ['ai', 'llm', 'gpt', 'claude', 'gemini', 'openai', 'anthropic', 'machine learning', 'neural', 'agent', 'chatbot', 'model'] },
  { id: 'android', label: 'Android', keywords: ['android', 'kotlin', 'apk', 'jetpack', 'compose'] },
  { id: 'windows', label: 'Windows', keywords: ['windows', 'winui', 'powershell', 'microsoft'] },
  { id: 'os', label: 'Custom OS', keywords: ['linux', 'distro', 'operating system', 'kernel', 'rom', 'lineageos', 'debian', 'ubuntu', 'arch'] },
  { id: 'coding', label: 'Coding Tools', keywords: ['developer', 'programming', 'compiler', 'debugger', 'ide', 'editor', 'cli', 'api', 'framework', 'library', 'open source'] },
  { id: 'opensource', label: 'Open Source', keywords: ['open source', 'open-source', 'github', 'foss', 'mit license', 'gpl'] },
  { id: 'startups', label: 'Startups & SaaS', keywords: ['startup', 'saas', 'funding', 'raises', 'valuation', 'revenue', 'founder'] },
  { id: 'hardware', label: 'Hardware', keywords: ['chip', 'gpu', 'cpu', 'processor', 'semiconductor', 'nvidia', 'amd', 'intel', 'device', 'phone', 'laptop'] },
  { id: 'security', label: 'Cybersecurity', keywords: ['security', 'vulnerability', 'exploit', 'malware', 'ransomware', 'encryption', 'privacy', 'breach', 'hacker'] },
  { id: 'gaming', label: 'Gaming', keywords: ['game', 'gaming', 'xbox', 'playstation', 'nintendo', 'steam', 'esports'] },
];

const VALID_IDS = new Set(INTERESTS.map((i) => i.id));

export function parseInterests(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((v): v is string => typeof v === 'string' && VALID_IDS.has(v)))];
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

export function loadInterests(): string[] {
  return parseInterests(storage()?.getItem(INTERESTS_STORAGE_KEY) ?? null);
}

export function persistInterests(ids: string[]): void {
  try {
    storage()?.setItem(INTERESTS_STORAGE_KEY, JSON.stringify(ids.filter((id) => VALID_IDS.has(id))));
  } catch { /* ignore */ }
}

function keywordHit(haystack: string, keyword: string): boolean {
  // Word-ish match so "ai" doesn't fire inside "said"/"available".
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(haystack);
}

/** Distinct selected-interest keywords matched; title/topic hits weigh double. */
export function interestScore(item: FeedItem, selectedIds: string[]): number {
  if (selectedIds.length === 0) return 0;
  const selected = INTERESTS.filter((i) => selectedIds.includes(i.id));
  if (selected.length === 0) return 0;
  const strong = `${item.title} ${(item.topics ?? []).join(' ')} ${item.language ?? ''}`.toLowerCase();
  const weak = `${item.description} ${item.sourceLabel}`.toLowerCase();
  let score = 0;
  const counted = new Set<string>();
  for (const interest of selected) {
    for (const keyword of interest.keywords) {
      if (counted.has(keyword)) continue;
      if (keywordHit(strong, keyword)) {
        score += 2;
        counted.add(keyword);
      } else if (keywordHit(weak, keyword)) {
        score += 1;
        counted.add(keyword);
      }
    }
  }
  return score;
}

export function matchesInterests(item: FeedItem, selectedIds: string[]): boolean {
  return interestScore(item, selectedIds) >= 2;
}

/**
 * Boost matching items up, keep everything, deterministic:
 * score desc, original index asc. No interests = original order.
 */
export function boostByInterests(items: FeedItem[], selectedIds: string[]): FeedItem[] {
  if (selectedIds.length === 0 || items.length < 2) return items;
  return items
    .map((item, index) => ({ item, index, score: interestScore(item, selectedIds) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.item);
}
