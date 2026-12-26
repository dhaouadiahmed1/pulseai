import type { FeedItem, FeedResult, GitHubCategory, GitHubMode, GitHubTimeRange } from '../types';
import { fetchGitHubRepos } from './feeds';

/**
 * Popular videos about the trending GitHub repos.
 * No YouTube API key in the app, so search goes through public
 * Piped / Invidious instances (keyless YouTube front-ends).
 * If every instance is down, each repo still gets a card linking
 * to the YouTube search for it, so the section never looks broken.
 */

// Instance health checked 2026-12-25 evening: only private.coffee (Piped)
// and yt.chocolatemoo53.com (Invidious) answered with video results.
// kavin.rocks (521) and leptons.xyz (502) kept as later fallbacks in case
// they recover; adminforge (410), api.piped.yt (DNS gone), inv.nadeko.net
// (search endpoint disabled) and nerdvpn.de (auth required) removed.
const PIPED_INSTANCES = [
  'https://api.piped.private.coffee',
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.leptons.xyz',
];

const INVIDIOUS_INSTANCES = [
  'https://yt.chocolatemoo53.com',
];

interface PipedItem {
  url?: string;
  title?: string;
  thumbnail?: string;
  uploaderName?: string;
  views?: number;
  duration?: number;
  uploaded?: number;
}

interface InvidiousItem {
  type?: string;
  videoId?: string;
  title?: string;
  author?: string;
  viewCount?: number;
  lengthSeconds?: number;
  published?: number;
  videoThumbnails?: Array<{ url?: string; quality?: string }>;
}

async function fetchJson(url: string, timeoutMs = 7000): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    window.clearTimeout(timer);
  }
}

export function parsePipedItems(payload: unknown, repoName: string): FeedItem[] {
  const items = (payload as { items?: PipedItem[] })?.items;
  if (!Array.isArray(items)) return [];
  const results: FeedItem[] = [];
  for (const item of items) {
    const videoId = item.url?.match(/[?&]v=([\w-]{6,})/)?.[1];
    if (!videoId || !item.title) continue;
    results.push({
      id: `youtube:${videoId}`,
      title: item.title,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      source: 'youtube',
      sourceLabel: 'YouTube',
      subLabel: repoName,
      description: item.uploaderName ? `by ${item.uploaderName}` : '',
      publishedAt: typeof item.uploaded === 'number' ? item.uploaded : 0,
      points: typeof item.views === 'number' ? item.views : 0,
      coverImage: item.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      domain: 'youtube.com',
    });
  }
  return results;
}

export function parseInvidiousItems(payload: unknown, repoName: string): FeedItem[] {
  if (!Array.isArray(payload)) return [];
  const results: FeedItem[] = [];
  for (const raw of payload as InvidiousItem[]) {
    if (raw.type && raw.type !== 'video') continue;
    if (!raw.videoId || !raw.title) continue;
    const thumb =
      raw.videoThumbnails?.find((t) => t.quality === 'high')?.url ||
      raw.videoThumbnails?.[0]?.url ||
      `https://i.ytimg.com/vi/${raw.videoId}/hqdefault.jpg`;
    results.push({
      id: `youtube:${raw.videoId}`,
      title: raw.title,
      url: `https://www.youtube.com/watch?v=${raw.videoId}`,
      source: 'youtube',
      sourceLabel: 'YouTube',
      subLabel: repoName,
      description: raw.author ? `by ${raw.author}` : '',
      publishedAt: typeof raw.published === 'number' ? raw.published * 1000 : 0,
      points: typeof raw.viewCount === 'number' ? raw.viewCount : 0,
      coverImage: thumb,
      domain: 'youtube.com',
    });
  }
  return results;
}

async function searchVideosForRepo(repoName: string): Promise<FeedItem[]> {
  const query = encodeURIComponent(`${repoName} github`);
  for (const base of PIPED_INSTANCES) {
    try {
      const data = await fetchJson(`${base}/search?q=${query}&filter=videos`);
      const parsed = parsePipedItems(data, repoName);
      if (parsed.length > 0) return parsed.slice(0, 4);
    } catch {
      // try next instance
    }
  }
  for (const base of INVIDIOUS_INSTANCES) {
    try {
      const data = await fetchJson(`${base}/api/v1/search?q=${query}&type=video&sort_by=view_count`);
      const parsed = parseInvidiousItems(data, repoName);
      if (parsed.length > 0) return parsed.slice(0, 4);
    } catch {
      // try next instance
    }
  }
  return [];
}

export async function fetchRepoVideos(
  category: GitHubCategory,
  range: GitHubTimeRange,
  mode: GitHubMode = 'new'
): Promise<FeedResult> {
  const fetchedAt = Date.now();
  const repos = await fetchGitHubRepos(category, range, mode);
  if (repos.items.length === 0) {
    return { items: [], errors: repos.errors, fetchedAt };
  }
  const topRepos = repos.items.slice(0, 6);
  const perRepo = await Promise.all(
    topRepos.map(async (repo) => {
      const videos = await searchVideosForRepo(repo.title);
      if (videos.length > 0) return videos;
      // Fallback: a search card so the repo is still represented.
      return [
        {
          id: `youtube-search:${repo.title}`,
          title: `Popular videos about ${repo.title}`,
          url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${repo.title} github`)}`,
          source: 'youtube' as const,
          sourceLabel: 'YouTube',
          subLabel: repo.title,
          description: 'Open the YouTube search for this trending repo.',
          publishedAt: repo.publishedAt,
          points: 0,
          domain: 'youtube.com',
        },
      ];
    })
  );
  const seen = new Set<string>();
  const merged = perRepo
    .flat()
    .filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    })
    .sort((a, b) => (b.points ?? 0) - (a.points ?? 0));
  return { items: merged, errors: [], fetchedAt };
}
