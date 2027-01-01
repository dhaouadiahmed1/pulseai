import type { FeedItem } from '../types';

/**
 * Daily briefing helpers (Lot 4). Built entirely from already-fetched
 * data — no AI, no extra requests. The optional AI intro is a
 * separate summarize call the user explicitly taps.
 */

export interface LearnPick {
  title: string;
  detail: string;
  url?: string;
}

/**
 * "One thing to learn today": deterministic per calendar day, grounded
 * in a trending repo's language/topic when available, else the top
 * story's source topic. Never invents a fact about the item.
 */
export function pickLearnToday(
  topStories: FeedItem[],
  trendingRepos: FeedItem[],
  nowMs: number = Date.now()
): LearnPick | null {
  const daySeed = Math.floor(nowMs / 86_400_000);
  const repoPool = trendingRepos.filter((r) => r.language || (r.topics?.length ?? 0) > 0);
  if (repoPool.length > 0) {
    const repo = repoPool[daySeed % repoPool.length];
    const subject = repo.topics?.[0] ?? repo.language ?? 'open source';
    return {
      title: `Explore ${subject}`,
      detail: `${repo.title} is trending${repo.language ? ` (${repo.language})` : ''} — open it and read how it is built.`,
      url: repo.url,
    };
  }
  if (topStories.length > 0) {
    const story = topStories[daySeed % topStories.length];
    return {
      title: 'Dig into today’s top story',
      detail: `Read “${story.title}” on ${story.sourceLabel} and follow one link inside it.`,
      url: story.url,
    };
  }
  return null;
}

/** Headline digest sent to the summarizer for the optional AI intro. */
export function briefingDigest(topStories: FeedItem[], trendingRepos: FeedItem[]): string {
  const stories = topStories.map((s, i) => `${i + 1}. ${s.title} (${s.sourceLabel})`).join('\n');
  const repos = trendingRepos
    .slice(0, 5)
    .map((r) => `- ${r.title}${r.language ? ` (${r.language})` : ''}, ${r.stars ?? 0} stars`)
    .join('\n');
  return ['Top stories:', stories, '', 'Trending repos:', repos].join('\n').slice(0, 2000);
}
