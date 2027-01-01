import type { FeedItem } from '../types';

/**
 * AI summarizer client (Lot 4). The key never reaches the client:
 * requests go to PulseAI's own /api/summarize serverless endpoint,
 * which answers 503 not_configured until GEMINI_API_KEY is set in
 * Vercel env. Summaries are cached locally per article URL.
 */
export const SUMMARIZE_ENDPOINT = 'https://pulseai-phi-seven.vercel.app/api/summarize';
export const SUMMARY_CACHE_KEY = 'pulseai-summaries:v1';
const MAX_CACHED_SUMMARIES = 100;

export interface ArticleSummary {
  short: string;
  keyPoints: string[];
  whyItMatters: string;
  beginner: string;
  sourceUrl: string;
  groundedIn: 'title+snippet' | 'title-only';
}

export type SummaryResult =
  | { status: 'ok'; summary: ArticleSummary; cached: boolean }
  | { status: 'not_configured' }
  | { status: 'error'; message: string };

export function parseSummary(payload: unknown): ArticleSummary | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as Partial<ArticleSummary>;
  if (typeof p.short !== 'string' || !p.short.trim()) return null;
  return {
    short: p.short,
    keyPoints: Array.isArray(p.keyPoints)
      ? p.keyPoints.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).slice(0, 5)
      : [],
    whyItMatters: typeof p.whyItMatters === 'string' ? p.whyItMatters : '',
    beginner: typeof p.beginner === 'string' ? p.beginner : '',
    sourceUrl: typeof p.sourceUrl === 'string' ? p.sourceUrl : '',
    groundedIn: p.groundedIn === 'title-only' ? 'title-only' : 'title+snippet',
  };
}

type SummaryCache = Record<string, { summary: ArticleSummary; at: number }>;

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadSummaryCache(raw?: string | null): SummaryCache {
  try {
    const parsed = JSON.parse(raw ?? storage()?.getItem(SUMMARY_CACHE_KEY) ?? 'null') as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: SummaryCache = {};
    for (const [url, entry] of Object.entries(parsed as Record<string, unknown>)) {
      const e = entry as { summary?: unknown; at?: unknown };
      const summary = parseSummary(e?.summary);
      if (summary && typeof e.at === 'number') out[url] = { summary, at: e.at };
    }
    return out;
  } catch {
    return {};
  }
}

export function getCachedSummary(url: string): ArticleSummary | null {
  return loadSummaryCache()[url]?.summary ?? null;
}

export function cacheSummary(url: string, summary: ArticleSummary, nowMs: number = Date.now()): void {
  const cache = loadSummaryCache();
  cache[url] = { summary, at: nowMs };
  const entries = Object.entries(cache)
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, MAX_CACHED_SUMMARIES);
  try {
    storage()?.setItem(SUMMARY_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch { /* ignore */ }
}

export async function fetchSummary(
  item: Pick<FeedItem, 'title' | 'description' | 'url' | 'sourceLabel'>,
  fetchFn: typeof fetch = fetch
): Promise<SummaryResult> {
  const cached = getCachedSummary(item.url);
  if (cached) return { status: 'ok', summary: cached, cached: true };
  try {
    const response = await fetchFn(SUMMARIZE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: item.title,
        description: item.description,
        url: item.url,
        source: item.sourceLabel,
      }),
    });
    const payload = (await response.json().catch(() => null)) as
      | (Partial<ArticleSummary> & { error?: string; message?: string })
      | null;
    if (response.status === 503 && payload?.error === 'not_configured') {
      return { status: 'not_configured' };
    }
    if (!response.ok) {
      return {
        status: 'error',
        message: payload?.message ?? `Summary failed (${response.status})`,
      };
    }
    const summary = parseSummary(payload);
    if (!summary) return { status: 'error', message: 'The AI returned an unreadable summary.' };
    cacheSummary(item.url, summary);
    return { status: 'ok', summary, cached: false };
  } catch {
    return { status: 'error', message: 'Could not reach the summary service. Check your connection.' };
  }
}
