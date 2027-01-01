export type TabId = 'ai' | 'social' | 'github' | 'saved';

export type SourceId =
  | 'techcrunch'
  | 'verge'
  | 'venturebeat'
  | 'hackernews'
  | 'devto'
  | 'mastodon'
  | 'github'
  | 'youtube';

export type AiNewsSourceFilter = 'all' | 'techcrunch' | 'verge' | 'venturebeat' | 'hackernews';

export type GitHubCategory = 'android' | 'windows' | 'os' | 'coding' | 'ai';

export type GitHubMode = 'new' | 'active';

export type GitHubTimeRange = 'day' | 'week' | 'month';

export interface FeedItem {
  id: string;
  title: string;
  url: string;
  source: SourceId;
  sourceLabel: string;
  subLabel?: string; // e.g., author name
  description: string;
  publishedAt: number; // Unix timestamp in ms
  points?: number;
  comments?: number;
  reblogs?: number;
  stars?: number;
  forks?: number;
  createdAt?: number; // GitHub repo creation, ms (star-velocity ranking)
  language?: string;
  ownerAvatar?: string;
  ownerLogin?: string;
  coverImage?: string;
  topics?: string[];
  domain?: string;
  // GitHub project intelligence (Lot 3): all from the search payload,
  // no per-repo API calls.
  license?: string; // SPDX id, e.g. MIT / Apache-2.0
  pushedAt?: number; // last push, ms
  openIssues?: number;
  archived?: boolean;
}

export interface MastodonTag {
  name: string;
  url: string;
  uses: number;
}

export interface SourceError {
  source: string;
  message: string;
  isRateLimit?: boolean;
  /** When GitHub's rate-limit window resets (ms), if the API said so. */
  rateLimitResetMs?: number;
}

export interface FeedResult {
  items: FeedItem[];
  errors: SourceError[];
  fetchedAt: number;
  mastodonTags?: MastodonTag[];
  mastodonPosts?: FeedItem[];
}

export interface CacheEntry {
  result: FeedResult;
  expiresAt: number;
}
