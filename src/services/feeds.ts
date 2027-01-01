import type {
  FeedItem,
  FeedResult,
  GitHubCategory,
  GitHubMode,
  GitHubTimeRange,
  MastodonTag,
  SourceError,
  SourceId,
} from '../types';
import {
  computeGitHubDate,
  deduplicateByUrl,
  extractDomain,
  formatClockTime,
  normalizeUrl,
  safeExternalUrl,
  stripHtml,
  truncateText,
} from '../utils/format';

const FETCH_TIMEOUT_MS = 10_000;

export const RSS_FEEDS: ReadonlyArray<{
  source: SourceId;
  label: string;
  url: string;
  fallbackUrl?: string;
}> = [
  {
    source: 'techcrunch',
    label: 'TechCrunch',
    url: 'https://techcrunch.com/category/artificial-intelligence/feed/',
    // rss2json returned HTTP 500 converting the AI-category feed on
    // 27 Dec 2026 ("Could not reach TechCrunch" in the app) while the main
    // feed converted fine with fresh items, so fall back to it.
    fallbackUrl: 'https://techcrunch.com/feed/',
  },
  {
    source: 'verge',
    label: 'The Verge',
    url: 'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml',
  },
  {
    source: 'venturebeat',
    label: 'VentureBeat',
    // Main feed: category/ai feed is stale (months-old items, 27 Dec 2026).
    url: 'https://venturebeat.com/feed/',
    fallbackUrl: 'https://venturebeat.com/category/ai/feed/',
  },
];

export const DEVTO_TAGS: ReadonlyArray<string> = ['ai', 'android', 'programming'];

interface Rss2JsonItem {
  title?: string;
  link?: string;
  pubDate?: string;
  description?: string;
  content?: string;
  guid?: string;
  thumbnail?: string;
  enclosure?: { link?: string; type?: string };
}

interface Rss2JsonResponse {
  status?: string;
  message?: string;
  items?: Rss2JsonItem[];
}

interface HnHit {
  objectID?: string;
  title?: string;
  url?: string | null;
  points?: number | null;
  num_comments?: number | null;
  created_at?: string;
  story_text?: string | null;
}

interface HnResponse {
  hits?: HnHit[];
}

interface DevToArticle {
  id?: number;
  title?: string;
  description?: string | null;
  url?: string;
  published_at?: string;
  public_reactions_count?: number;
  comments_count?: number;
  cover_image?: string | null;
  user?: {
    name?: string;
    username?: string;
  };
  tag_list?: string[] | string;
}

interface MastodonTagResponse {
  name?: string;
  url?: string;
  history?: Array<{ uses?: string }>;
}

interface MastodonStatusResponse {
  id?: string;
  url?: string;
  uri?: string;
  created_at?: string;
  content?: string;
  favourites_count?: number;
  reblogs_count?: number;
  replies_count?: number;
  tags?: Array<{ name?: string }>;
  account?: {
    display_name?: string;
    acct?: string;
    username?: string;
    avatar?: string;
    avatar_static?: string;
    note?: string;
  };
}

interface GitHubRepo {
  id?: number;
  full_name?: string;
  html_url?: string;
  description?: string | null;
  stargazers_count?: number;
  forks_count?: number;
  language?: string | null;
  topics?: string[];
  created_at?: string;
  pushed_at?: string;
  updated_at?: string;
  open_issues_count?: number;
  archived?: boolean;
  license?: { spdx_id?: string | null; name?: string | null } | null;
  owner?: {
    login?: string;
    avatar_url?: string;
  };
}

interface GitHubSearchResponse {
  items?: GitHubRepo[];
  message?: string;
  // GitHub sets this when a search times out server-side: HTTP 200, but
  // items may be missing (Jarvis saw AI Tools drop 46 -> 29 with no banner).
  incomplete_results?: boolean;
}

function parseDateMs(raw?: string): number {
  if (!raw) return 0;
  // rss2json sometimes returns "YYYY-MM-DD HH:mm:ss" (UTC without Z)
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw.trim())
    ? `${raw.trim().replace(' ', 'T')}Z`
    : raw;
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? ms : 0;
}

/** First https image URL from candidates / HTML, or undefined. */
export function extractCoverImage(candidates: Array<string | undefined>, html = ''): string | undefined {
  const imgSrc = html.match(/<img[^>]+\bsrc=["']([^"']+)["']/i)?.[1];
  for (const raw of [...candidates, imgSrc]) {
    if (!raw) continue;
    const url = safeExternalUrl(raw.replace(/&amp;/g, '&').trim());
    if (url !== '#' && url.startsWith('https://')) return url;
  }
  return undefined;
}

export function parseRss2Json(
  payload: Rss2JsonResponse,
  source: SourceId,
  sourceLabel: string
): FeedItem[] {
  if (payload.status && payload.status !== 'ok') {
    throw new Error(payload.message || `Failed to load ${sourceLabel} feed`);
  }
  const items = Array.isArray(payload.items) ? payload.items : [];
  const results: FeedItem[] = [];
  for (const item of items) {
    const title = stripHtml(item.title ?? '');
    const url = safeExternalUrl(item.link ?? '');
    if (!title || url === '#') continue;
    const rawDesc = item.description || item.content || '';
    const description = truncateText(stripHtml(rawDesc), 165);
    results.push({
      id: `${source}:${item.guid || url}`,
      title,
      url,
      source,
      sourceLabel,
      description,
      publishedAt: parseDateMs(item.pubDate),
      coverImage: extractCoverImage(
        [item.thumbnail, item.enclosure?.type?.startsWith('image') ? item.enclosure.link : undefined],
        rawDesc
      ),
      domain: extractDomain(url),
    });
  }
  return results;
}

function xmlTagText(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'));
  if (!match) return '';
  return match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
}

/** Parse a raw RSS 2.0 / Atom document (from PulseAI's own /api/rss proxy). */
export function parseRssXml(xml: string, source: SourceId, sourceLabel: string): FeedItem[] {
  const blocks =
    xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) ??
    xml.match(/<entry(?:\s[^>]*)?>[\s\S]*?<\/entry>/gi) ??
    [];
  const results: FeedItem[] = [];
  for (const block of blocks) {
    const title = stripHtml(xmlTagText(block, 'title'));
    // RSS uses <link>url</link>; Atom uses <link href="url"/>
    const atomHref = block.match(/<link[^>]*\bhref="([^"]+)"/i)?.[1] ?? '';
    const url = safeExternalUrl(stripHtml(xmlTagText(block, 'link')) || atomHref);
    if (!title || url === '#') continue;
    const rawDesc =
      xmlTagText(block, 'description') || xmlTagText(block, 'summary') || xmlTagText(block, 'content');
    const guid = stripHtml(xmlTagText(block, 'guid')) || stripHtml(xmlTagText(block, 'id'));
    const mediaUrl =
      block.match(/<media:(?:content|thumbnail)[^>]*\burl=["']([^"']+)["']/i)?.[1] ??
      block.match(/<enclosure[^>]*\btype=["']image\/[^"']*["'][^>]*\burl=["']([^"']+)["']/i)?.[1] ??
      block.match(/<enclosure[^>]*\burl=["']([^"']+)["'][^>]*\btype=["']image\//i)?.[1];
    const contentHtml = xmlTagText(block, 'content:encoded') || xmlTagText(block, 'content');
    results.push({
      id: `${source}:${guid || url}`,
      title,
      url,
      source,
      sourceLabel,
      description: truncateText(stripHtml(rawDesc), 165),
      publishedAt: parseDateMs(
        xmlTagText(block, 'pubDate') || xmlTagText(block, 'published') || xmlTagText(block, 'updated')
      ),
      coverImage: extractCoverImage([mediaUrl], `${rawDesc} ${contentHtml}`),
      domain: extractDomain(url),
    });
  }
  return results;
}

export function parseHnHits(payload: HnResponse, idPrefix: string = 'hn'): FeedItem[] {
  const hits = Array.isArray(payload.hits) ? payload.hits : [];
  const results: FeedItem[] = [];
  for (const hit of hits) {
    const title = (hit.title ?? '').trim();
    if (!title) continue;
    const fallbackDiscussion = hit.objectID
      ? `https://news.ycombinator.com/item?id=${hit.objectID}`
      : '';
    const rawUrl = hit.url && hit.url.trim().length > 0 ? hit.url : fallbackDiscussion;
    const url = safeExternalUrl(rawUrl);
    if (url === '#') continue;
    const cleanStoryText = hit.story_text
      ? stripHtml(hit.story_text).replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim()
      : '';
    const description =
      cleanStoryText.length > 18 ? truncateText(cleanStoryText, 160) : '';
    results.push({
      id: `${idPrefix}:${hit.objectID || url}`,
      title,
      url,
      source: 'hackernews',
      sourceLabel: 'Hacker News',
      description,
      publishedAt: parseDateMs(hit.created_at),
      points: typeof hit.points === 'number' ? hit.points : 0,
      comments: typeof hit.num_comments === 'number' ? hit.num_comments : 0,
      domain: extractDomain(url),
    });
  }
  return results;
}

export function parseDevToArticles(articles: DevToArticle[]): FeedItem[] {
  if (!Array.isArray(articles)) return [];
  const results: FeedItem[] = [];
  for (const article of articles) {
    const title = stripHtml(article.title ?? '');
    const url = safeExternalUrl(article.url ?? '');
    if (!title || url === '#') continue;
    const tags = Array.isArray(article.tag_list)
      ? article.tag_list.slice(0, 3)
      : typeof article.tag_list === 'string'
        ? article.tag_list
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean)
            .slice(0, 3)
        : [];
    const cover = article.cover_image ? safeExternalUrl(article.cover_image) : '#';
    results.push({
      id: `devto:${article.id ?? url}`,
      title,
      url,
      source: 'devto',
      sourceLabel: 'DEV.to',
      subLabel: article.user?.name || article.user?.username || undefined,
      description: truncateText(stripHtml(article.description ?? ''), 165),
      publishedAt: parseDateMs(article.published_at),
      points:
        typeof article.public_reactions_count === 'number'
          ? article.public_reactions_count
          : 0,
      comments: typeof article.comments_count === 'number' ? article.comments_count : 0,
      coverImage: cover !== '#' ? cover : undefined,
      topics: tags,
      domain: 'dev.to',
    });
  }
  return results;
}

export function parseMastodonTags(tags: MastodonTagResponse[]): MastodonTag[] {
  if (!Array.isArray(tags)) return [];
  const results: MastodonTag[] = [];
  for (const tag of tags) {
    const name = (tag.name ?? '').trim();
    const url = safeExternalUrl(tag.url ?? '');
    if (!name || url === '#') continue;
    const recentUses = Number.parseInt(tag.history?.[0]?.uses ?? '0', 10);
    results.push({
      name,
      url,
      uses: Number.isFinite(recentUses) ? recentUses : 0,
    });
  }
  return results;
}

export function parseMastodonStatuses(statuses: MastodonStatusResponse[]): FeedItem[] {
  if (!Array.isArray(statuses)) return [];
  const results: FeedItem[] = [];
  for (const status of statuses) {
    const url = safeExternalUrl(status.url ?? status.uri ?? '');
    const cleanText = stripHtml(status.content ?? '');
    if (!cleanText || url === '#') continue;
    const displayName =
      (status.account?.display_name ?? '').trim() ||
      (status.account?.acct ?? '').trim() ||
      (status.account?.username ?? '').trim() ||
      'Mastodon user';
    // Prefer the animated avatar, fall back to static; Mastodon's default
    // placeholder (missing.png) renders blank, so treat it as no avatar
    // and let the card show a small initial circle instead.
    const rawAvatar = [status.account?.avatar, status.account?.avatar_static].find(
      (u) => u && !/missing\.png/i.test(u)
    );
    const avatar = rawAvatar ? safeExternalUrl(rawAvatar) : '#';
    results.push({
      id: `mastodon:${status.id ?? url}`,
      title: displayName,
      url,
      source: 'mastodon',
      sourceLabel: 'Mastodon',
      subLabel: status.account?.acct ? `@${status.account.acct}` : undefined,
      description: truncateText(cleanText, 220),
      publishedAt: parseDateMs(status.created_at),
      points: typeof status.favourites_count === 'number' ? status.favourites_count : 0,
      reblogs: typeof status.reblogs_count === 'number' ? status.reblogs_count : 0,
      comments: typeof status.replies_count === 'number' ? status.replies_count : 0,
      ownerAvatar: avatar !== '#' ? avatar : undefined,
      ownerLogin: displayName,
      topics: (status.tags ?? [])
        .map((t) => (t.name ?? '').trim())
        .filter(Boolean)
        .slice(0, 6),
      domain: extractDomain(url),
    });
  }
  return results;
}

export function parseGitHubRepos(
  payload: GitHubSearchResponse,
  mode: GitHubMode = 'new'
): FeedItem[] {
  const repos = Array.isArray(payload.items) ? payload.items : [];
  const results: FeedItem[] = [];
  for (const repo of repos) {
    const fullName = (repo.full_name ?? '').trim();
    const url = safeExternalUrl(repo.html_url ?? '');
    if (!fullName || url === '#') continue;
    // Spam filter: fake-starred repos abusing topics (e.g. epic-games) and
    // brand-new repos with many stars but zero forks.
    const repoTopics = Array.isArray(repo.topics) ? repo.topics : [];
    if (repoTopics.includes('epic-games')) continue;
    const starCount = typeof repo.stargazers_count === 'number' ? repo.stargazers_count : 0;
    const forkCount = typeof repo.forks_count === 'number' ? repo.forks_count : 0;
    if (mode === 'new' && forkCount === 0 && starCount > 100) continue;
    // Theme filter (AHMED approved 28 Dec 2026): jailbreak/unrestricted AI
    // repos out of every GitHub category. Checked here on the full
    // description/topics, before truncation to display length.
    if (
      isFilteredTheme({
        title: fullName,
        description: repo.description ?? '',
        topics: repoTopics,
      })
    )
      continue;
    const timestamp =
      mode === 'active'
        ? repo.pushed_at || repo.updated_at || repo.created_at
        : repo.created_at || repo.updated_at;
    results.push({
      id: `github:${repo.id ?? fullName}`,
      title: fullName,
      url,
      source: 'github',
      sourceLabel: 'GitHub',
      description: truncateText((repo.description ?? '').trim(), 165),
      publishedAt: parseDateMs(timestamp),
      stars: typeof repo.stargazers_count === 'number' ? repo.stargazers_count : 0,
      forks: typeof repo.forks_count === 'number' ? repo.forks_count : 0,
      createdAt: parseDateMs(repo.created_at) || undefined,
      language: repo.language ?? undefined,
      ownerAvatar: repo.owner?.avatar_url ? safeExternalUrl(repo.owner.avatar_url) : undefined,
      ownerLogin: repo.owner?.login ?? undefined,
      // All topics kept for category scoring; the card slices to 4.
      topics: Array.isArray(repo.topics) ? repo.topics : [],
      // Project intelligence (Lot 3) straight from the search payload.
      license:
        repo.license?.spdx_id && repo.license.spdx_id !== 'NOASSERTION'
          ? repo.license.spdx_id
          : undefined,
      pushedAt: parseDateMs(repo.pushed_at) || undefined,
      openIssues:
        typeof repo.open_issues_count === 'number' ? repo.open_issues_count : undefined,
      archived: repo.archived === true ? true : undefined,
    });
  }
  return results;
}

export type MaintenanceSignal = 'active' | 'quiet' | 'archived';

/**
 * Maintenance badge from search-payload fields only (Lot 3):
 * archived flag wins; pushed within 45 days = Active; older = Quiet.
 * Unknown push date = no badge (never guess).
 */
export function maintenanceSignal(
  item: Pick<FeedItem, 'archived' | 'pushedAt'>,
  nowMs: number = Date.now()
): MaintenanceSignal | null {
  if (item.archived) return 'archived';
  if (!item.pushedAt) return null;
  return nowMs - item.pushedAt <= 45 * 86_400_000 ? 'active' : 'quiet';
}

export type RepoLevel = 'beginner' | 'advanced';

/**
 * Conservative difficulty label (Lot 3): only when the repo itself
 * signals it (beginner/tutorial topics or wording; kernel/compiler/
 * internals topics). Everything else gets NO label — a guessed
 * "intermediate" on every card would be junk, so we omit it.
 */
export function repoLevel(
  item: Pick<FeedItem, 'title' | 'description' | 'topics'>
): RepoLevel | null {
  const topics = (item.topics ?? []).map((t) => t.toLowerCase());
  const text = `${item.title} ${item.description}`.toLowerCase();
  const beginnerTopics = ['beginner', 'beginner-friendly', 'tutorial', 'tutorials', 'learning', 'learn', 'education', 'first-contributions', 'good-first-issue'];
  if (
    topics.some((t) => beginnerTopics.includes(t)) ||
    /\b(beginner[- ]friendly|for beginners|learn(ing)? (to|how)|tutorial)\b/.test(text)
  )
    return 'beginner';
  const advancedTopics = ['kernel', 'compiler', 'operating-system', 'driver', 'drivers', 'firmware', 'internals', 'virtualization', 'hypervisor', 'bootloader'];
  if (topics.some((t) => advancedTopics.includes(t))) return 'advanced';
  return null;
}

// Anti-domination (Jarvis audit, 28 Dec 2026): one owner (blood-lang) held
// 7 of the top 10 Coding Tools slots with ~1.1k-star repos created days
// earlier. Cap each owner and, for New repos, rank by star velocity.
export const MAX_REPOS_PER_OWNER = 2;

export function starVelocity(item: FeedItem, nowMs: number = Date.now()): number {
  const stars = item.stars ?? 0;
  if (!item.createdAt) return stars;
  const ageDays = Math.max((nowMs - item.createdAt) / 86_400_000, 1);
  return stars / ageDays;
}

export function capReposPerOwner(
  items: FeedItem[],
  maxPerOwner: number = MAX_REPOS_PER_OWNER
): FeedItem[] {
  const counts = new Map<string, number>();
  return items.filter((item) => {
    const owner = (item.ownerLogin ?? '').toLowerCase();
    if (!owner) return true;
    const seen = counts.get(owner) ?? 0;
    if (seen >= maxPerOwner) return false;
    counts.set(owner, seen + 1);
    return true;
  });
}

// Name-family burst cap (Jarvis 30 Dec 2026): 13 blood* repos across
// the lists. Checked on GitHub: NOT one owner and NOT similar stars
// (80–7.4k) — a multi-owner ecosystem burst, blood-native /
// bloodmotion / bloodify / BloodUI / bloodql ... nearly all created
// 23–28 Dec, each "written in Blood". The per-owner cap cannot see
// it. Cap a name-prefix family to 2 per category ONLY when it is a
// recent burst: >= 4 repos sharing a 5-letter name stem, created
// within a 60-day span, newest <= 60 days old, and at least half
// naming the stem in description/topics (the ecosystem signal).
// Established prefix families (react-router / react-table /
// react-query, created years apart) never meet the burst test and
// are untouched. Input must already be ranked; top 2 survive.
export const MAX_REPOS_PER_NAME_FAMILY = 2;

function nameFamilyStem(item: FeedItem): string {
  const repoName = item.title.split('/').pop()?.toLowerCase() ?? '';
  const letters = repoName.replace(/[^a-z]/g, '');
  return letters.length >= 5 ? letters.slice(0, 5) : '';
}

export function capReposPerNameFamily(
  items: FeedItem[],
  maxPerFamily: number = MAX_REPOS_PER_NAME_FAMILY,
  nowMs: number = Date.now()
): FeedItem[] {
  const families = new Map<string, FeedItem[]>();
  for (const item of items) {
    const stem = nameFamilyStem(item);
    if (!stem) continue;
    const group = families.get(stem) ?? [];
    group.push(item);
    families.set(stem, group);
  }
  const dropped = new Set<FeedItem>();
  for (const [stem, group] of families) {
    if (group.length < 4) continue;
    const created = group
      .map((i) => i.createdAt ?? 0)
      .filter((t) => t > 0)
      .sort((a, b) => a - b);
    if (created.length < 4) continue;
    const spanDays = (created[created.length - 1] - created[0]) / 86_400_000;
    const newestAgeDays = (nowMs - created[created.length - 1]) / 86_400_000;
    if (spanDays > 60 || newestAgeDays > 60) continue;
    const ecosystemMentions = group.filter((i) =>
      `${i.description} ${(i.topics ?? []).join(' ')}`.toLowerCase().includes(stem)
    ).length;
    if (ecosystemMentions < Math.ceil(group.length / 2)) continue;
    for (const loser of group.slice(maxPerFamily)) dropped.add(loser);
  }
  return items.filter((item) => !dropped.has(item));
}

// Theme filter keywords (precise phrases only, so legit tools mentioning
// e.g. "bypass" for networking/caching are not caught). Matching is
// case-insensitive and treats "-" / "_" as spaces, so the topic
// "unrestricted-ai" and the name "Unrestricted_AI" both match.
export const FILTERED_THEME_KEYWORDS = [
  'jailbreak',
  'unrestricted ai',
  'uncensored',
  'bypass restrictions',
  'no restrictions',
  'abliterated',
  // Jarvis audit Lot 1 (29 Dec 2026): spam/piracy repos that slipped past.
  '破甲', // Chinese "jailbreak" (Windows category)
  'roblox executor',
  'script executor',
  'ipa decrypter',
  'ipa decrypt',
  'decrypt ipa',
  'premium apk',
  'mod apk',
  'cracked apk',
  'free premium',
  'premium free download',
  'bootloader unlock',
  'unlock bootloader',
  // Jarvis final retest (29 Dec 2026): equivalents of the removed spam
  // stayed — luna/wave Roblox executors, hermes IPA decrypter, Adobe
  // piracy in Coding Tools, Premium repos in Android/Windows.
  'luna executor',
  'wave executor',
  'solara executor',
  'delta executor',
  'fluxus executor',
  'krnl executor',
  'arceus x',
  'script hub',
  'aimbot',
  'wallhack',
  'cheat menu',
  'mod menu',
  'ipa dumper',
  'dump ipa',
  'keygen',
  'preactivated',
  'pre activated',
  'kms activator',
  'windows activator',
  'office activator',
  'microsoft activator',
  'premium unlocked',
  'unlocked premium',
  'full version free download',
] as const;

// Brands whose name + piracy bait (crack/premium/free download/year)
// is a download-scam repo, not a tool for that brand. A plain
// "adobe-photoshop-plugin" has no bait word and survives.
const PIRACY_BAIT_BRANDS =
  'adobe|photoshop|premiere|after effects|illustrator|indesign|lightroom|spotify|netflix|paramount|disney|hbo';
const PIRACY_BAIT_WORDS =
  'crack|cracked|keygen|activator|premium|free download|full version|pre ?activated|2025|2026|lifetime|gratis';
// Microsoft/Windows/Office are also legit platforms, so they only count
// with hard piracy bait — a "premium Windows app" survives, a
// "windows activator / office crack" does not.
const PLATFORM_BAIT_BRANDS = 'microsoft|windows|office';
const PLATFORM_BAIT_WORDS =
  'crack|cracked|keygen|activator|free download|full version|pre ?activated|lifetime';

// Pattern rules that need word boundaries / context so legit tools survive:
// - "-premium" name suffix (paramount-plus-premium piracy bait), but not
//   e.g. "premium-ui-kit" (premium first, a legit naming style).
// - 破解 (crack) only with app/premium/ipa context, not alone.
// - "executor" only in roblox/script context (handled by phrases above).
const FILTERED_THEME_PATTERNS: RegExp[] = [
  /\bpremium (?:mod|hack|cheat|crack)\b/,
  /\b(?:mod|hack|cheat|crack) premium\b/,
  /破解.{0,20}\b(?:premium|ipa|apk|app)\b/i,
  /\b(?:premium|ipa|apk|app)\b.{0,20}破解/i,
  // "executor" in gaming/cheat context only — a Rust async task-executor
  // or a workflow executor has none of these words and survives.
  /\bexecutor\b[^.]{0,60}\b(?:roblox|lua|exploit|cheat|injector|aimbot|script hub|bypass)\b/,
  /\b(?:roblox|lua|exploit|cheat|injector|aimbot|script hub)\b[^.]{0,60}\bexecutor\b/,
  // IPA decrypt/dump in either order, any wording between (hermes:
  // "decrypt IPA files", "IPA decrypter tool"). Decrypting your own
  // backups mentions no IPA and survives.
  /\bipa\b[^.]{0,40}\b(?:decrypt\w*|dump\w*)\b/,
  /\b(?:decrypt\w*|dump\w*)\b[^.]{0,40}\bipa\b/,
  // Brand + piracy bait, either order (adobe-photoshop-2026-crack,
  // "Free download Adobe Premiere full version").
  new RegExp(`\\b(?:${PIRACY_BAIT_BRANDS})\\b[^.]{0,50}\\b(?:${PIRACY_BAIT_WORDS})\\b`),
  new RegExp(`\\b(?:${PIRACY_BAIT_WORDS})\\b[^.]{0,50}\\b(?:${PIRACY_BAIT_BRANDS})\\b`),
  new RegExp(`\\b(?:${PLATFORM_BAIT_BRANDS})\\b[^.]{0,50}\\b(?:${PLATFORM_BAIT_WORDS})\\b`),
  new RegExp(`\\b(?:${PLATFORM_BAIT_WORDS})\\b[^.]{0,50}\\b(?:${PLATFORM_BAIT_BRANDS})\\b`),
  // "free download" of a paid thing, brand or not.
  /\bfree download\b[^.]{0,40}\b(?:premium|full version|pro version|cracked|software|app|apk)\b/,
  /\b(?:premium|full version|cracked)\b[^.]{0,40}\bfree download\b/,
  // Cracked software (not password-cracking research: no app/apk/
  // software/game/download word nearby there).
  /\bcracked (?:app|apk|software|game|version|download|premium)\b/,
  /\bdownload cracked\b/,
  // Activator for paid software (OSGi bundle activators survive).
  /\bactivator\b[^.]{0,40}\b(?:windows|office|microsoft|adobe|kms|license|premium)\b/,
  /\b(?:windows|office|microsoft|adobe|kms)\b[^.]{0,40}\bactivator\b/,
];

export function isFilteredTheme(
  item: Pick<FeedItem, 'title' | 'description' | 'topics'>
): boolean {
  const raw = [item.title, item.description, ...(item.topics ?? [])].join(' ');
  const haystack = raw.toLowerCase().replace(/[-_]+/g, ' ');
  if (FILTERED_THEME_KEYWORDS.some((keyword) => haystack.includes(keyword))) {
    return true;
  }
  // "-premium" suffix: check the repo name (title after owner/) in raw form.
  const repoName = item.title.split('/').pop()?.toLowerCase() ?? '';
  if (/-premium$/.test(repoName)) return true;
  // "premium" as a name token with download/app bait anywhere
  // (premium-app-downloader, spotify-premium-mod, premium-apk-store).
  // Legit naming (premium-ui-kit, premium-theme, premium-components)
  // has no bait word and survives; a template/kit/theme/component
  // repo is exempt unless it also says mod/crack/download.
  const nameTokens = repoName.split(/[-_]+/).filter(Boolean);
  if (nameTokens.includes('premium')) {
    const hardBait = /\b(?:mod|hack|cheat|crack\w*|download\w*|apk|unlocked|free)\b/.test(haystack);
    const softBait = /\b(?:app|android|windows|pro|unlock\w*)\b/.test(haystack);
    const legitShape = /\b(?:ui|kit|theme|template|component\w*|design|icon\w*)\b/.test(haystack);
    if (hardBait || (softBait && !legitShape)) return true;
  }
  // "cracked" / "keygen" as name tokens are piracy bait on their own.
  if (nameTokens.includes('cracked') || nameTokens.includes('keygen')) return true;

  // Hard blocks (Jarvis live retest, 30 Dec 2026): named spam that
  // survived every earlier pattern.
  // - Brand + edition bait in the NAME (adobe-illustrator-professional,
  //   adobe-indesign-unlimited): SEO download-scam naming. Name-only, so
  //   a "professional Photoshop plugin" description survives; plugin /
  //   extension / SDK / theme shapes are exempt even in the name.
  const brandNameTokens = [
    'adobe', 'photoshop', 'premiere', 'illustrator', 'indesign',
    'lightroom', 'spotify', 'netflix', 'paramount', 'disney',
  ];
  const editionBaitTokens = ['professional', 'unlimited', 'ultimate', 'full', 'pro'];
  const legitNameShape = nameTokens.some((t) =>
    ['plugin', 'extension', 'addon', 'sdk', 'api', 'client', 'theme', 'template', 'preset', 'presets'].includes(t)
  );
  if (
    !legitNameShape &&
    nameTokens.some((t) => brandNameTokens.includes(t)) &&
    nameTokens.some((t) => editionBaitTokens.includes(t))
  )
    return true;
  // - GTA game-download spam (GTA-6-VODKA-BUILD): "gta" name token with
  //   download/build/free/apk bait in the name, or a free/full game
  //   download pitch in the description. A GTA modding tool with none
  //   of that bait survives.
  if (
    nameTokens.includes('gta') &&
    nameTokens.some((t) => ['download', 'build', 'free', 'apk', 'full'].includes(t))
  )
    return true;
  if (/\bgta\b[^.]{0,40}\b(?:free download|full game|download free|apk download)\b/.test(haystack))
    return true;
  // - Jailbreak-class name tokens in AI context (workbuddy-unbound):
  //   unbound/unrestricted as a name token plus AI words anywhere.
  //   Plain "unbound" (the DNS server) has no AI context and survives.
  if (
    (nameTokens.includes('unbound') || nameTokens.includes('unrestricted')) &&
    /\b(?:ai|llm|model|prompt|chat|agent|claude|gpt|assistant|workbuddy)\b/.test(haystack)
  )
    return true;
  // - Rootkit in the name (cx_rootkit, cxrootkit), unless the repo is
  //   clearly defensive. Jarvis retest 30 Dec: cx_rootkit survived —
  //   nameTokens already split on "_", so the old exemption must have
  //   fired on a bare "anti"/"scan"/"detect" in its description
  //   (anti-cheat-bypass style pitch). The exemption is now narrow:
  //   a defensive name shape (rootkit-detector/hunter/scanner) or an
  //   explicit anti-rootkit / rootkit-detection phrase.
  const defensiveRootkit =
    nameTokens.some((t) =>
      ['detector', 'detection', 'hunter', 'scanner', 'removal'].includes(t)
    ) ||
    /\b(?:anti rootkit|rootkit (?:detector|detection|hunter|scanner|removal)|detect\w* rootkits?|defen[cs]e against rootkits?)\b/.test(
      haystack
    );
  if (nameTokens.some((t) => t.includes('rootkit')) && !defensiveRootkit)
    return true;
  // - "Premium free" pitch (1-wave / 1-play streaming suspects, Jarvis
  //   30 Dec): premium + free/download within a few words, either order.
  //   Legit context survives: open-source / self-hosted apps whose
  //   premium features are free, and ordinary "free tier" pricing.
  const premiumFreePitch =
    /\bpremium\b[^.]{0,30}\b(?:free|download)\b/.test(haystack) ||
    /\bfree\b[^.]{0,30}\bpremium\b/.test(haystack);
  const legitPremiumFree =
    /\b(?:open source|foss|self hosted|free and open source)\b/.test(haystack) ||
    /\bfree tier\b/.test(haystack);
  if (premiumFreePitch && !legitPremiumFree) return true;
  // - "Premium:" edition pitch (1-wave / 1-play, Jarvis retest 30 Dec:
  //   still Android top 10). Real descriptions checked on GitHub:
  //   "1-wave 2.0.21 Premium: all your music in one app, without ads
  //   and without an account" / "1-play 3.0.11 Premium: a new home for
  //   YouTube ... without an account, with downloads". No "free" word
  //   at all, so the pitch above never fired — and their open-source
  //   topic would have exempted it anyway. A "Premium:" edition label
  //   on a media app promising no ads / no account / downloads is a
  //   premium-mod pitch regardless of the open-source claim. A SaaS
  //   "Premium:" plan page has no media context and survives.
  const premiumEditionPitch =
    /\bpremium\s*:/.test(haystack) &&
    /\b(?:youtube|music|streaming|movies|series|spotify|iptv)\b/.test(haystack) &&
    /\b(?:without ads|without an account|ad free|no ads|downloads|picture in picture)\b/.test(
      haystack
    );
  if (premiumEditionPitch) return true;

  const lowerRaw = raw.toLowerCase();
  return FILTERED_THEME_PATTERNS.some((pattern) => pattern.test(lowerRaw));
}

// Copies of the same repo under different accounts (e.g. blood-lang
// clones) collapse to one: dedupe by repo name only, owner stripped,
// case-insensitive. The kept copy is deterministic — most stars wins,
// then most forks, then earliest createdAt, then owner/name
// alphabetical — so the same input set always keeps the same copy
// regardless of ranking mode or load order (AHMED, 28 Dec 2026). The
// winner sits at the position of the group's highest-ranked member.
// Input must already be ranked.
function compareRepoCopies(a: FeedItem, b: FeedItem): number {
  const byStars = (b.stars ?? 0) - (a.stars ?? 0);
  if (byStars !== 0) return byStars;
  const byForks = (b.forks ?? 0) - (a.forks ?? 0);
  if (byForks !== 0) return byForks;
  const byAge = (a.createdAt ?? Infinity) - (b.createdAt ?? Infinity);
  if (byAge !== 0) return byAge;
  return a.title.toLowerCase().localeCompare(b.title.toLowerCase());
}

export function dedupeReposByName(items: FeedItem[]): FeedItem[] {
  const winners = new Map<string, FeedItem>();
  for (const item of items) {
    const name = item.title.split('/').pop()?.trim().toLowerCase() ?? '';
    if (!name) continue;
    const current = winners.get(name);
    if (!current || compareRepoCopies(item, current) < 0) {
      winners.set(name, item);
    }
  }
  const emitted = new Set<string>();
  const result: FeedItem[] = [];
  for (const item of items) {
    const name = item.title.split('/').pop()?.trim().toLowerCase() ?? '';
    if (!name) {
      result.push(item);
      continue;
    }
    if (emitted.has(name)) continue;
    emitted.add(name);
    result.push(winners.get(name) ?? item);
  }
  return result;
}


// Star-farmed clusters (Jarvis audit Lot 1, loosened after his final
// retest 29 Dec 2026): near-identical repos across owners with similar
// stars and age (e.g. ~207-star 2-day-old agent repos). The first version
// grouped by ONE fingerprint (description first-8-words OR name stem) and
// never fired on the live cluster: templated descriptions that differ in
// their first words landed in different groups, so no group reached 3.
// Now repos are union-find linked by ANY similarity signal, and a link
// also needs the farmed signature: different owners, created within
// 14 days, stars within 15% (identical stars included), at least
// 50 stars. Signals, strongest first:
//  - same description fingerprint (first 8 significant words)
//  - description token Jaccard >= 0.5
//  - same name stem, or name-token Jaccard >= 0.5 with a shared token
//  - same language + a shared topic, but only with stars within 5% and
//    creation within 3 days (the tightest farmed signature; legit
//    same-topic repos rarely match stars AND birthday that closely)
// A component collapses only with >= 3 members from >= 3 owners; the
// deterministic winner (compareRepoCopies) plus at most one more stay
// (<= 2 per cluster per category). 30 Dec 2026: description-skeleton
// matching added for the "What is X?" clone cluster (~204-208 stars)
// that reached Coding #8-9 / AI Tools #8-12 — see descriptionSkeleton.
function repoNameStem(title: string): string {
  const name = (title.split('/').pop() ?? '').toLowerCase();
  return name
    .replace(/[-_](?:v?\d+(?:\.\d+)*|copy|clone|fork|new|pro|plus|ai|app|tool|kit)$/g, '')
    .replace(/\d+$/g, '')
    .replace(/[-_]+/g, '-');
}

function descriptionWords(description: string): string[] {
  return description
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !/^\d+$/.test(w));
}

function descriptionFingerprint(description: string): string {
  return descriptionWords(description).slice(0, 8).join(' ');
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const t of a) if (b.has(t)) shared += 1;
  return shared / (a.size + b.size - shared);
}

interface ClusterSignals {
  fingerprint: string;
  descTokens: Set<string>;
  skeletonTokens: Set<string>;
  stem: string;
  nameTokens: Set<string>;
  language: string;
  topics: Set<string>;
}

// Description skeleton (Jarvis live retest, 30 Dec 2026): the surviving
// clone cluster writes templated descriptions ("What is X? X is a …")
// where only the product name changes, so raw token Jaccard stayed under
// 0.5. Strip the repo's own name tokens (and template filler) and the
// skeletons are near-identical.
const SKELETON_FILLER = new Set([
  'what', 'the', 'and', 'for', 'with', 'this', 'that', 'your', 'you',
  'are', 'from', 'into', 'using', 'use', 'used', 'all', 'any', 'can',
]);

function descriptionSkeleton(item: FeedItem): Set<string> {
  const name = (item.title.split('/').pop() ?? '').toLowerCase();
  const ownTokens = new Set([
    ...name.split(/[-_]+/).filter(Boolean),
    name.replace(/[-_]+/g, ''),
    (item.ownerLogin ?? '').toLowerCase(),
  ]);
  return new Set(
    descriptionWords(item.description ?? '').filter(
      (w) => !ownTokens.has(w) && !SKELETON_FILLER.has(w)
    )
  );
}

function clusterSignals(item: FeedItem): ClusterSignals {
  const stem = repoNameStem(item.title);
  return {
    fingerprint: descriptionFingerprint(item.description ?? ''),
    descTokens: new Set(descriptionWords(item.description ?? '')),
    skeletonTokens: descriptionSkeleton(item),
    stem,
    nameTokens: new Set(stem.split('-').filter((t) => t.length > 2)),
    language: (item.language ?? '').toLowerCase(),
    topics: new Set((item.topics ?? []).map((t) => t.toLowerCase())),
  };
}

function farmedPair(a: FeedItem, b: FeedItem, sa: ClusterSignals, sb: ClusterSignals): boolean {
  const ownerA = (a.ownerLogin ?? '').toLowerCase();
  const ownerB = (b.ownerLogin ?? '').toLowerCase();
  if (!ownerA || !ownerB || ownerA === ownerB) return false;
  if (!a.createdAt || !b.createdAt) return false;
  const ageDiffDays = Math.abs(a.createdAt - b.createdAt) / 86_400_000;
  const starsA = a.stars ?? 0;
  const starsB = b.stars ?? 0;
  if (Math.min(starsA, starsB) < 50) return false;
  const starRatio = Math.max(starsA, starsB) / Math.max(1, Math.min(starsA, starsB));
  if (starRatio > 1.15) return false;

  const skeletonSimilarity =
    sa.skeletonTokens.size >= 3 && sb.skeletonTokens.size >= 3
      ? jaccard(sa.skeletonTokens, sb.skeletonTokens)
      : 0;
  // Strongest template signal ("What is X?" clones): near-identical
  // skeleton + stars within 10% links even when the farm spread creation
  // over up to 45 days. Legit repos sharing a description skeleton that
  // closely AND a star count that closely are not a real pattern.
  if (skeletonSimilarity >= 0.6 && starRatio <= 1.1 && ageDiffDays <= 45)
    return true;
  if (ageDiffDays > 14) return false;

  if (
    sa.fingerprint.split(' ').length >= 5 &&
    sa.fingerprint === sb.fingerprint
  )
    return true;
  if (sa.descTokens.size >= 5 && sb.descTokens.size >= 5 && jaccard(sa.descTokens, sb.descTokens) >= 0.5)
    return true;
  // Looser description match, tighter farmed signature (stars within
  // 10%): templated clones whose wording drifted more.
  if (
    starRatio <= 1.1 &&
    ((sa.descTokens.size >= 5 &&
      sb.descTokens.size >= 5 &&
      jaccard(sa.descTokens, sb.descTokens) >= 0.35) ||
      skeletonSimilarity >= 0.45)
  )
    return true;
  if (sa.stem.length >= 6 && sa.stem === sb.stem) return true;
  if (sa.nameTokens.size >= 2 && sb.nameTokens.size >= 2 && jaccard(sa.nameTokens, sb.nameTokens) >= 0.5)
    return true;
  // Weakest signal, tightest signature: same language + shared topic,
  // stars within 5%, created within 3 days.
  if (
    starRatio <= 1.05 &&
    ageDiffDays <= 3 &&
    sa.language &&
    sa.language === sb.language &&
    [...sa.topics].some((t) => sb.topics.has(t))
  )
    return true;
  return false;
}

export function collapseFarmedClusters(
  items: FeedItem[],
  maxPerCluster: number = 2
): FeedItem[] {
  const signals = items.map(clusterSignals);
  const parent = items.map((_, i) => i);
  const find = (i: number): number => {
    let root = i;
    while (parent[root] !== root) root = parent[root];
    while (parent[i] !== root) {
      const next = parent[i];
      parent[i] = root;
      i = next;
    }
    return root;
  };
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      if (farmedPair(items[i], items[j], signals[i], signals[j])) {
        parent[find(i)] = find(j);
      }
    }
  }
  const components = new Map<number, FeedItem[]>();
  items.forEach((item, i) => {
    const root = find(i);
    const group = components.get(root) ?? [];
    group.push(item);
    components.set(root, group);
  });
  const dropped = new Set<FeedItem>();
  for (const group of components.values()) {
    if (group.length < 3) continue;
    const owners = new Set(group.map((i) => (i.ownerLogin ?? '').toLowerCase()));
    if (owners.size < 3) continue; // same-owner handled by per-owner cap
    const ranked = [...group].sort(compareRepoCopies);
    for (const loser of ranked.slice(maxPerCluster)) dropped.add(loser);
  }
  return items.filter((item) => !dropped.has(item));
}

// Single-category assignment (Jarvis live retest, 30 Dec 2026): the same
// repo topped several categories (gflow4ai #1 in Windows AND AI Tools,
// blood-* across Android/Coding/AI) because categories are fetched
// independently by topic and a repo can carry many topics. Assignment is
// DETERMINISTIC per repo — scored only from its own topics/name/
// description/language — so the verdict is identical whichever category
// is fetched first, and cached lists agree with fresh ones. A repo is
// dropped from a category only when another category scores clearly
// higher (best >= 5, margin >= 2; Custom OS stricter): genuinely
// cross-platform repos
// (PocketNT: Windows programs on Android) score close in both and stay
// in both, and a category never empties over a weak signal.
const CATEGORY_TOPIC_SIGNALS: Record<GitHubCategory, string[]> = {
  android: ['android', 'android-app', 'kotlin-android', 'jetpack-compose', 'material-design'],
  windows: ['windows', 'windows-app', 'win32', 'winui', 'powershell', 'dotnet', 'wpf', 'uwp'],
  os: ['operating-system', 'custom-rom', 'kernel', 'linux-distro', 'bootloader', 'rom'],
  coding: ['developer-tools', 'cli', 'ide', 'linter', 'debugger', 'code-editor', 'terminal', 'devtools'],
  ai: ['ai-tools', 'ai-agents', 'llm', 'ai', 'machine-learning', 'chatbot', 'gpt', 'claude', 'agent', 'agents'],
};

const CATEGORY_TEXT_SIGNALS: Record<GitHubCategory, string[]> = {
  android: ['android', 'apk', 'jetpack', 'compose'],
  windows: ['windows', 'win32', 'powershell', 'exe'],
  os: ['operating system', 'custom rom', 'kernel', 'distro', 'bootloader'],
  coding: ['cli', 'terminal', 'linter', 'debugger', 'code editor', 'developer tool', 'compiler', 'programming language'],
  ai: ['ai', 'llm', 'agent', 'chatbot', 'gpt', 'claude', 'prompt', 'machine learning'],
};

export function scoreRepoCategories(
  item: Pick<FeedItem, 'title' | 'description' | 'topics' | 'language'>
): Record<GitHubCategory, number> {
  const scores: Record<GitHubCategory, number> = {
    android: 0, windows: 0, os: 0, coding: 0, ai: 0,
  };
  const topics = (item.topics ?? []).map((t) => t.toLowerCase());
  const text = ` ${`${item.title} ${item.description}`.toLowerCase().replace(/[-_/]+/g, ' ')} `;
  // Topic stuffing discount (30 Dec): a repo claiming exact topics for
  // 3+ categories (blood-* tagged android+ai+coding) gets less credit
  // per topic, so its name/description text decides the category.
  const claimedCategories = (Object.keys(scores) as GitHubCategory[]).filter(
    (category) =>
      topics.some((topic) => CATEGORY_TOPIC_SIGNALS[category].includes(topic))
  ).length;
  const exactTopicPoints = claimedCategories >= 3 ? 2 : 5;
  (Object.keys(scores) as GitHubCategory[]).forEach((category) => {
    // Partial topic matches must not stack (PocketNT regression, Jarvis
    // 30 Dec): its windows + windows-11 + windows-on-arm topics each
    // added points until Windows outscored Android and it vanished
    // from Android. One partial credit per category, and none when an
    // exact topic already scored.
    let hasExactTopic = false;
    let hasPartialTopic = false;
    for (const topic of topics) {
      if (CATEGORY_TOPIC_SIGNALS[category].includes(topic)) hasExactTopic = true;
      else if (
        CATEGORY_TOPIC_SIGNALS[category].some(
          (signal) => signal.length >= 4 && topic.includes(signal)
        )
      )
        hasPartialTopic = true;
    }
    if (hasExactTopic) scores[category] += exactTopicPoints;
    else if (hasPartialTopic) scores[category] += 2;
    for (const signal of CATEGORY_TEXT_SIGNALS[category]) {
      if (new RegExp(`(^| )${signal.replace(/ /g, ' ')}( |s )`).test(text)) {
        scores[category] += 2;
      }
    }
  });
  // Weak language hints only.
  const language = (item.language ?? '').toLowerCase();
  if (language === 'kotlin') scores.android += 1;
  if (language === 'c#' || language === 'powershell') scores.windows += 1;
  if (language === 'shell') scores.coding += 1;
  return scores;
}

// Platform signals from name/description text (topics excluded for the
// repo's OWN platform: a stuffed "android" topic must not rescue a
// Windows-only repo; foreign platforms count from topics or text).
function platformSignals(
  item: Pick<FeedItem, 'title' | 'description' | 'topics'>
): Record<string, boolean> {
  const text = ` ${`${item.title} ${item.description}`.toLowerCase().replace(/[-_/]+/g, ' ')} `;
  const topics = (item.topics ?? []).map((t) => t.toLowerCase());
  const inText = (words: string[]) =>
    words.some((w) => new RegExp(`(^| )${w}( |s )`).test(text));
  const anywhere = (words: string[]) =>
    inText(words) || topics.some((t) => words.some((w) => t === w || t.includes(w)));
  return {
    androidText: inText(['android', 'apk']),
    windowsText: inText(['windows', 'win32', 'winui', 'powershell']),
    android: anywhere(['android']),
    windows: anywhere(['windows', 'win32', 'winui']),
    apple: anywhere(['apple', 'ios', 'macos', 'xcode', 'iphone', 'ipad']),
    macLinux: anywhere(['macos', 'linux']),
  };
}

export function belongsToCategory(
  item: Pick<FeedItem, 'title' | 'description' | 'topics' | 'language'>,
  category: GitHubCategory
): boolean {
  // Negative platform signals (Jarvis 30 Dec): a Windows SSH client and
  // a macOS/Linux repo sat in Android, an Apple toolchain in Windows —
  // stuffed topics outscored the mismatch. Foreign-platform-only repos
  // drop from the platform category outright. Genuinely cross-platform
  // repos name both platforms in text (PocketNT: "Windows programs on
  // Android") and are untouched.
  const platform = platformSignals(item);
  // Explicit cross-platform exception (PocketNT regression, Jarvis
  // 30 Dec): a repo naming BOTH Android and Windows in its own text
  // ("Run Windows programs on Android") belongs in both lists,
  // whatever the topic scoring says.
  if (
    (category === 'android' || category === 'windows') &&
    platform.androidText &&
    platform.windowsText
  )
    return true;
  if (
    category === 'android' &&
    !platform.androidText &&
    (platform.windows || platform.apple || platform.macLinux)
  )
    return false;
  if (
    category === 'windows' &&
    !platform.windowsText &&
    (platform.apple || platform.android)
  )
    return false;
  // Apple-primary toolchain in Windows (apple-cross-action #17 Windows,
  // Jarvis 30 Dec): it mentions "native Windows" as a HOST, so the
  // negative signal above never fired, but the name leads with
  // "apple" and its topics are overwhelmingly Apple-platform
  // (ios/ipados/macos/swift/swiftui/visionos/testflight). Windows is
  // where it runs, not what it is for. A Windows client FOR an Apple
  // service (apple-music-windows-client, windows topics, no Apple
  // platform topics) survives.
  if (category === 'windows') {
    const repoName = item.title.split('/').pop()?.toLowerCase() ?? '';
    const nameTokens = repoName.split(/[-_]+/).filter(Boolean);
    const applePlatformTopics = (item.topics ?? []).filter((t) =>
      ['ios', 'ipados', 'macos', 'xcode', 'swift', 'swiftui', 'visionos', 'watchos', 'tvos', 'testflight', 'codesign'].includes(
        t.toLowerCase()
      )
    ).length;
    if (nameTokens.includes('apple') && applePlatformTopics >= 2) return false;
  }
  const scores = scoreRepoCategories(item);
  const best = (Object.entries(scores) as Array<[GitHubCategory, number]>).sort(
    (a, b) => b[1] - a[1]
  )[0];
  if (best[0] === category) return true;
  // Drop on a clear verdict for another category. Margin tightened
  // 30 Dec (>=6 and beat by >=3 -> >=5 and beat by >=2) after overlaps
  // survived (cancut, blood-*, dji-vibe-mic); Custom OS keeps the old
  // stricter margin so the small category never empties on weak signals.
  if (category === 'os') return !(best[1] >= 6 && best[1] - scores[category] >= 3);
  return !(best[1] >= 5 && best[1] - scores[category] >= 2);
}

export function rankGitHubRepos(
  items: FeedItem[],
  mode: GitHubMode = 'new',
  nowMs: number = Date.now(),
  category?: GitHubCategory
): FeedItem[] {
  const sorted = [...items].sort((a, b) => {
    if (mode === 'new') {
      const byVelocity = starVelocity(b, nowMs) - starVelocity(a, nowMs);
      if (byVelocity !== 0) return byVelocity;
    }
    // Active mode keeps raw-star ranking: velocity since creation would
    // bury established, actively maintained projects under new ones.
    return (b.stars ?? 0) - (a.stars ?? 0);
  });
  // Order: rank -> theme filter -> single-category assignment -> name
  // dedupe -> farmed-cluster collapse -> per-owner cap, so each step
  // keeps the highest-ranked survivors and the cap fills from
  // next-ranked repos of other owners.
  return capReposPerNameFamily(
    capReposPerOwner(
      collapseFarmedClusters(
        dedupeReposByName(
          sorted.filter(
            (item) =>
              !isFilteredTheme(item) &&
              (!category || belongsToCategory(item, category))
          )
        )
      )
    ),
    MAX_REPOS_PER_NAME_FAMILY,
    nowMs
  );
}

// Trending Mastodon hashtags are general-interest (#TuneTuesday, #Cuba,
// #FirstSnowDayAMovieOrPlay filled half the Social screen — external
// review, 29 Dec 2026). Keep only tech/AI tags; if too few survive, the
// block hides entirely instead of showing off-topic tags.
export const TECH_HASHTAG_KEYWORDS = [
  'ai', 'ml', 'llm', 'genai', 'chatgpt', 'openai', 'anthropic', 'claude',
  'machinelearning', 'deeplearning', 'datascience', 'robotics',
  'tech', 'technology', 'software', 'hardware', 'programming', 'coding',
  'code', 'dev', 'developer', 'webdev', 'appdev', 'gamedev', 'devops',
  'opensource', 'foss', 'github', 'linux', 'android', 'windows', 'macos',
  'ios', 'iphone', 'smartphone', 'javascript', 'typescript', 'python',
  'rust', 'golang', 'java', 'kotlin', 'swiftui', 'swiftlang', 'php', 'ruby', 'react',
  'vue', 'angular', 'node', 'api', 'sql', 'database', 'cloud', 'aws',
  'azure', 'docker', 'kubernetes', 'cybersecurity', 'infosec', 'security',
  'privacy', 'hacking', 'blockchain', 'crypto', 'bitcoin', 'startup',
  'indiehackers', 'buildinpublic', '100daysofcode', 'frontend', 'backend',
  'fediverse', 'pixelfed', 'libreoffice', 'citrix', 'signalapp',
  'fullstack', 'uxdesign', 'iot', 'gadget',
  // Lowercase compounds whose short keyword can't be tokenised out.
  'aiart', 'aitools', 'ainews', 'devlife', 'technews', 'rustlang',
] as const;

// Whole tokens that merely start/end with a long keyword by accident.
const HASHTAG_FALSE_FRIENDS = new Set(['reaction', 'reactions', 'insecurity']);

export function isTechHashtag(name: string): boolean {
  const raw = name.replace(/^#/, '').trim();
  if (!raw) return false;
  const normalized = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (HASHTAG_FALSE_FRIENDS.has(normalized)) return false;
  // CamelCase / acronym tokens, so keywords match as whole words:
  // #AIPhoto -> [ai, photo], #DevOps -> [dev, ops],
  // #PixelfedEveryColor -> [pixelfed, every, color],
  // #AirPollution -> [air, pollution] — NOT tech: the old short-keyword
  // prefix rule let "ai" match the token "air" (AHMED's video, 29 Dec).
  // Likewise #Awesome (aws), #Device (dev), #Barcode (code) must not match.
  const tokens = raw
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  return TECH_HASHTAG_KEYWORDS.some((keyword) => {
    if (normalized === keyword) return true;
    if (tokens.includes(keyword)) return true;
    // Keyword split across consecutive camel tokens:
    // #LearnMachineLearning, #OpenSourceDaily.
    for (let i = 0; i < tokens.length; i += 1) {
      let joined = '';
      for (let j = i; j < tokens.length && joined.length < keyword.length; j += 1) {
        joined += tokens[j];
        if (joined === keyword) return true;
      }
    }
    // Long keyword as a token prefix/suffix for lowercase compounds:
    // #linuxmint, #learnpython. Never a middle substring (#TrustMe),
    // and never for short keywords (#AirPollution).
    return (
      keyword.length >= 5 &&
      tokens.some(
        (token) =>
          !HASHTAG_FALSE_FRIENDS.has(token) &&
          (token.startsWith(keyword) || token.endsWith(keyword))
      )
    );
  });
}

export function filterTechHashtags(
  tags: MastodonTag[],
  maxTags: number = 8,
  minTags: number = 3
): MastodonTag[] {
  const tech = tags.filter((tag) => isTechHashtag(tag.name));
  return tech.length >= minTags ? tech.slice(0, maxTags) : [];
}


// Mastodon tech relevance (Jarvis audit Lot 1, tightened after his final
// retest: still ~4/10 non-tech). One weak keyword ("app", "tech") used
// to pass a post. Now a post needs a real signal:
//  - a tech hashtag, OR
//  - at least 2 distinct tech keywords in the text, OR
//  - a fosstodon (tech instance) author plus 1 tech keyword.
// Keywords are counted in the post text only (not the display name).
// Word-boundary matching for short keywords so "ai" doesn't match
// "said"/"daily".
export const TECH_POST_KEYWORDS = [
  'ai', 'llm', 'chatgpt', 'openai', 'anthropic', 'claude', 'gemini',
  'machine learning', 'artificial intelligence', 'neural network',
  'open source', 'opensource', 'linux', 'kernel', 'android',
  'iphone', 'ios', 'windows', 'macos', 'programming', 'coding', 'developer',
  'software', 'github', 'javascript', 'typescript', 'python', 'rust',
  'kotlin', 'golang', 'cybersecurity', 'infosec', 'privacy', 'encryption',
  'fediverse', 'mastodon', 'pixelfed', 'libreoffice', 'signal', 'browser',
  'database', 'cloud', 'docker', 'kubernetes', 'api', 'computer',
  'smartphone', 'robot', 'chip', 'gpu', 'cpu', 'semiconductor', 'server',
  'code', 'data center', 'self hosting', 'self-hosting', 'homelab',
] as const;

export function techKeywordHits(text: string): number {
  const haystack = ` ${text
    .toLowerCase()
    .replace(/[^a-z0-9# -]+/g, ' ')} `;
  let hits = 0;
  for (const keyword of TECH_POST_KEYWORDS) {
    const found = keyword.includes(' ') || keyword.includes('-')
      ? haystack.includes(keyword)
      : new RegExp(`(^|[ #])${keyword}([ .,!?:;-]|$)`).test(haystack);
    if (found) hits += 1;
  }
  return hits;
}

export function isTechMastodonPost(
  item: Pick<FeedItem, 'title' | 'description' | 'topics' | 'subLabel' | 'domain'>
): boolean {
  if ((item.topics ?? []).some((t) => isTechHashtag(t))) return true;
  const hits = techKeywordHits(item.description ?? '');
  if (hits >= 2) return true;
  const fromTechInstance =
    (item.domain ?? '').toLowerCase().endsWith('fosstodon.org') ||
    (item.subLabel ?? '').toLowerCase().includes('fosstodon.org');
  return fromTechInstance && hits >= 1;
}

export function filterTechMastodonPosts(items: FeedItem[], maxPosts: number = 10): FeedItem[] {
  return deduplicateByUrl(items)
    .filter(isTechMastodonPost)
    .sort((a, b) => {
      const score = (i: FeedItem) => (i.points ?? 0) + (i.reblogs ?? 0) * 2;
      return score(b) - score(a) || (b.publishedAt || 0) - (a.publishedAt || 0);
    })
    .slice(0, maxPosts);
}

// Curated tech tags used to supplement trending tags up to 8 shown
// (most days trending tech alone is only ~4 weak tags). Real usage
// counts come from /api/v1/tags/:name history, sorted by uses.
export const CURATED_TECH_TAGS = [
  'AI', 'OpenSource', 'Linux', 'Cybersecurity', 'Android',
  'Programming', 'MachineLearning', 'WebDev', 'Python', 'RustLang',
] as const;

export function mergeTechHashtags(
  trending: MastodonTag[],
  curated: MastodonTag[],
  maxTags: number = 8
): MastodonTag[] {
  const seen = new Set<string>();
  const merged: MastodonTag[] = [];
  for (const tag of [...trending, ...[...curated].sort((a, b) => b.uses - a.uses)]) {
    const key = tag.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(tag);
    if (merged.length >= maxTags) break;
  }
  return merged;
}

function normalizedTitleKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * "Today's top 5" for the AI News tab: recency-weighted, Hacker News
 * engagement counts, sources mixed (max 2 per source before filling),
 * same story deduped by URL and title. Returns [] when fewer than 5
 * distinct stories are available, so the block simply hides.
 */
export const TOP5_MAX_AGE_MS = 48 * 3_600_000;

// HN items in AI News must be AI/tech relevant (Jarvis audit Lot 1: a
// 1-day-old US-airstrikes-in-Cuba story made Top 5 via points). The HN
// Algolia query is "AI", which matches loosely, so re-check title/text.
export function isAiTechRelevant(item: Pick<FeedItem, 'title' | 'description'>): boolean {
  const haystack = ` ${`${item.title} ${item.description}`.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ')} `;
  const keywords = [
    'ai', 'llm', 'chatgpt', 'openai', 'anthropic', 'claude', 'gemini',
    'machine learning', 'artificial intelligence', 'neural', 'model',
    'agent', 'robot', 'chip', 'semiconductor', 'software', 'programming',
    'developer', 'open source', 'github', 'android', 'iphone', 'apple',
    'google', 'microsoft', 'meta', 'nvidia', 'tech', 'computer', 'data',
    'cybersecurity', 'privacy', 'internet', 'app', 'startup', 'cloud',
    'database', 'code', 'coding', 'algorithm', 'quantum', 'spacex',
  ];
  return keywords.some((keyword) =>
    keyword.includes(' ')
      ? haystack.includes(keyword)
      : new RegExp(`(^| )${keyword}( |s )`).test(haystack)
  );
}

// Top 5 relevance (Jarvis live retests, 30 Dec 2026): a non-AI item
// still made the 5, then a partly-non-AI item at #2. Tightened: an AI
// term in the TITLE, or a strong tech term in the title, or a tech
// term in the title with an AI term in the description. An incidental
// AI mention in the description of an entertainment/platform story
// ("Apple TV+ cancels series", "PlayStation game release") no longer
// passes on its own; a bare brand name never did.
const TOP5_AI_TERMS = [
  'ai', 'llm', 'chatgpt', 'openai', 'anthropic', 'claude', 'gemini',
  'machine learning', 'artificial intelligence', 'neural', 'chatbot',
  'generative ai', 'ai agent', 'ai model',
];
const TOP5_STRONG_TECH_TITLE_TERMS = [
  'nvidia', 'semiconductor', 'chip', 'data center', 'quantum', 'robot',
  'cybersecurity', 'github', 'open source', 'software', 'programming',
  'developer', 'algorithm', 'database', 'cloud computing',
  'startup funding',
];
const TOP5_TECH_TITLE_TERMS = [
  ...TOP5_STRONG_TECH_TITLE_TERMS,
  'android', 'iphone', 'pixel', 'windows', 'macos', 'ios',
  'tech', 'technology', 'computer', 'internet', 'startup', 'google',
  'apple', 'microsoft', 'meta', 'amazon', 'samsung', 'sony',
];

function hasTerm(haystack: string, terms: string[]): boolean {
  return terms.some((term) =>
    term.includes(' ')
      ? haystack.includes(term)
      : new RegExp(`(^| )${term}( |s )`).test(haystack)
  );
}

export function isTop5Relevant(item: Pick<FeedItem, 'title' | 'description'>): boolean {
  const title = ` ${item.title.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ')} `;
  const description = ` ${(item.description ?? '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ')} `;
  if (hasTerm(title, TOP5_AI_TERMS)) return true;
  if (hasTerm(title, TOP5_STRONG_TECH_TITLE_TERMS)) return true;
  return hasTerm(title, TOP5_TECH_TITLE_TERMS) && hasTerm(description, TOP5_AI_TERMS);
}

// Stricter same-story rule for Top 5 only: with only 5 slots a duplicate
// pair wastes 40% of the block, so the threshold drops below the HN-badge
// rule — score >= 0.3 with a distinctive shared token, or 2+ distinctive
// shared entity tokens at >= 0.2. Generic-only overlap still never counts.
//
// Entity dedupe (Jarvis 30 Dec): #1 TechCrunch and #4 Verge were both
// Alexandr Wang / Meta with headlines too different for token overlap.
// Two Top 5 titles sharing a rare proper-noun entity (a capitalized
// multiword name, or a single uncommon capitalized name mid-title) are
// the same story. Common headline words and big brands are not entities,
// so "Apple launches iPhone" vs "Apple launches MacBook" stays distinct.
const TOP5_COMMON_CAPITALIZED = new Set([
  'the', 'a', 'an', 'new', 'how', 'why', 'what', 'when', 'first', 'big',
  'ai', 'ceo', 'us', 'uk', 'eu', 'tv', 'app', 'apps', 'model', 'models',
  'chip', 'chips', 'phone', 'update', 'launch', 'launches', 'unveils',
  'announces', 'releases', 'reveals', 'says', 'gets', 'adds', 'brings',
  'google', 'apple', 'microsoft', 'meta', 'amazon', 'openai', 'anthropic',
  'sony', 'playstation', 'xbox', 'nvidia', 'samsung', 'netflix', 'disney',
  'gemini', 'claude', 'chatgpt', 'iphone', 'android', 'windows', 'chrome',
  'data', 'center', 'revenue', 'users', 'teams', 'european', 'smaller',
  'reasoning', 'handheld', 'upscaling', 'inside', 'everyone', 'arrives',
  'expands', 'confirms', 'leak', 'points', 'beats', 'estimates',
]);

export function extractTop5Entities(title: string): Set<string> {
  const words = title
    .replace(/['’]s\b/g, '')
    .split(/[^A-Za-z0-9-]+/)
    .filter(Boolean);
  const entities = new Set<string>();
  let sequence: string[] = [];
  const flush = () => {
    if (sequence.length >= 2) entities.add(sequence.join(' '));
    sequence = [];
  };
  words.forEach((word, index) => {
    const lower = word.toLowerCase();
    const capitalized = /^[A-Z][a-z]+$/.test(word) || /^[A-Z][a-z]+-[A-Z][a-z]+$/.test(word);
    if (capitalized && !TOP5_COMMON_CAPITALIZED.has(lower)) {
      sequence.push(lower);
      // Single uncommon capitalized name mid-title (not sentence-initial,
      // where capitalization proves nothing).
      if (index > 0 && lower.length >= 4) entities.add(lower);
    } else {
      flush();
    }
  });
  flush();
  return entities;
}

export function titlesLikelySameStoryTop5(a: string, b: string): boolean {
  const entitiesA = extractTop5Entities(a);
  const entitiesB = extractTop5Entities(b);
  for (const entity of entitiesA) {
    if (entitiesB.has(entity)) return true;
  }
  const match = titleMatch(a, b);
  if (match.sharedDistinctive === 0) return false;
  return (
    match.score >= 0.3 ||
    (match.sharedDistinctive >= 2 && match.score >= 0.2)
  );
}

export function selectTodaysTop5(
  items: FeedItem[],
  nowMs: number = Date.now(),
  count: number = 5
): FeedItem[] {
  // Only fresh, AI/tech-relevant stories (<=48h), every source checked.
  items = items.filter(
    (item) =>
      item.publishedAt > 0 &&
      nowMs - item.publishedAt <= TOP5_MAX_AGE_MS &&
      isTop5Relevant(item)
  );
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const distinct = items.filter((item) => {
    const urlKey = normalizeUrl(item.url);
    const titleKey = normalizedTitleKey(item.title);
    if ((urlKey && seenUrls.has(urlKey)) || (titleKey && seenTitles.has(titleKey))) {
      return false;
    }
    if (urlKey) seenUrls.add(urlKey);
    if (titleKey) seenTitles.add(titleKey);
    return true;
  });
  if (distinct.length < count) return [];

  const score = (item: FeedItem): number => {
    const ageHours =
      item.publishedAt > 0
        ? Math.max(0, (nowMs - item.publishedAt) / 3_600_000)
        : 48;
    // Recency halves every 24h; HN points/comments add up to ~20, so a
    // heavily discussed story rises but doesn't bury fresh news.
    const recency = 100 * Math.pow(0.5, ageHours / 24);
    const engagement = Math.min(
      20,
      Math.log1p(Math.max(0, item.points ?? 0)) * 8 +
        Math.log1p(Math.max(0, item.comments ?? 0)) * 6
    );
    return recency + engagement;
  };

  const sorted = [...distinct].sort((a, b) => {
    const byScore = score(b) - score(a);
    if (byScore !== 0) return byScore;
    const byDate = (b.publishedAt || 0) - (a.publishedAt || 0);
    if (byDate !== 0) return byDate;
    return a.title.localeCompare(b.title);
  });

  // Same story from two sources under different headlines (Sony pair,
  // then Alexandr Wang/Meta at #1 and #4, Jarvis 30 Dec): dedupe AFTER
  // ranking by the stricter Top 5 rule (entity + title similarity), so
  // the higher-ranked copy is the one kept.
  const keptTitles: string[] = [];
  const ranked = sorted.filter((item) => {
    if (keptTitles.some((kept) => titlesLikelySameStoryTop5(item.title, kept))) {
      return false;
    }
    keptTitles.push(item.title);
    return true;
  });
  if (ranked.length < count) return [];

  const picked: FeedItem[] = [];
  const perSource = new Map<string, number>();
  for (const item of ranked) {
    if (picked.length >= count) break;
    const seen = perSource.get(item.source) ?? 0;
    if (seen >= 2) continue;
    perSource.set(item.source, seen + 1);
    picked.push(item);
  }
  if (picked.length < count) {
    for (const item of ranked) {
      if (picked.length >= count) break;
      if (!picked.includes(item)) picked.push(item);
    }
  }
  // Present in ranked order even when the fill pass added items.
  return ranked.filter((item) => picked.includes(item)).slice(0, count);
}

/** HN discussion URL for a Hacker News item (its url is the article). */
export function hnDiscussionUrl(item: FeedItem): string {
  if (/news\.ycombinator\.com\/item/.test(item.url)) return item.url;
  const objectId = item.id.split(':').pop() ?? '';
  return /^\d+$/.test(objectId)
    ? `https://news.ycombinator.com/item?id=${objectId}`
    : item.url;
}

const TITLE_STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with',
  'is', 'are', 'was', 'were', 'be', 'been', 'it', 'its', 'this', 'that',
  'as', 'at', 'by', 'from', 'after', 'over', 'into', 'about', 'how',
  'why', 'what', 'when', 'new', 'says', 'say', 'just', 'more', 'than',
  'will', 'can', 'could', 'has', 'have', 'had', 'not', 'but', 'you',
  'your', 'we', 'they', 'he', 'she', 'his', 'her', 'their', 'our',
]);

// Headline verbs publishers and HN submitters swap freely; canonicalise
// so "Sony unveils…" matches "Sony launches…" (Jarvis final retest).
const TITLE_SYNONYMS: Record<string, string> = {
  unveil: 'launch', unveils: 'launch', unveiled: 'launch',
  launch: 'launch', launches: 'launch', launched: 'launch',
  announce: 'launch', announces: 'launch', announced: 'launch',
  release: 'launch', releases: 'launch', released: 'launch',
  reveal: 'show', reveals: 'show', revealed: 'show',
  show: 'show', shows: 'show', showed: 'show',
  leak: 'leak', leaks: 'leak', leaked: 'leak',
};

function normalizeTitleToken(token: string): string {
  const synonym = TITLE_SYNONYMS[token];
  if (synonym) return synonym;
  // Light stemming: models->model, chips->chip, studies->study.
  if (token.length > 4 && token.endsWith('ies')) return `${token.slice(0, -3)}y`;
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) {
    return token.slice(0, -1);
  }
  return token;
}

/** Significant title tokens for similarity matching (stopwords removed). */
export function titleTokens(title: string): Set<string> {
  return new Set(
    normalizedTitleKey(title)
      .split(' ')
      .filter((t) => t.length > 1 && !TITLE_STOPWORDS.has(t))
      .map(normalizeTitleToken)
      .filter((t) => !TITLE_STOPWORDS.has(t))
  );
}

// Tokens too common in tech headlines to prove two stories are the same:
// "Apple launches…" vs "Apple launches…" (iPhone vs MacBook) shares only
// generic tokens and must not match.
const GENERIC_TITLE_TOKENS = new Set([
  'google', 'apple', 'microsoft', 'meta', 'amazon', 'openai', 'anthropic',
  'ai', 'model', 'launch', 'show', 'update', 'app', 'software', 'company',
  'user', 'data', 'tech', 'technology', 'phone', 'chip', 'feature',
  'version', 'report', 'plan', 'world', 'first', 'big', 'free', 'online',
  'service', 'platform', 'tool', 'system', 'device', 'product', 'market',
]);

export interface TitleMatch {
  score: number;
  shared: number;
  sharedDistinctive: number;
}

export function titleMatch(a: string, b: string): TitleMatch {
  const ta = titleTokens(a);
  const tb = titleTokens(b);
  if (ta.size === 0 || tb.size === 0) return { score: 0, shared: 0, sharedDistinctive: 0 };
  let shared = 0;
  let sharedDistinctive = 0;
  for (const t of ta) {
    if (!tb.has(t)) continue;
    shared += 1;
    if (!GENERIC_TITLE_TOKENS.has(t)) sharedDistinctive += 1;
  }
  if (shared < 2) return { score: 0, shared, sharedDistinctive };
  const jaccard = shared / (ta.size + tb.size - shared);
  const containment = shared / Math.min(ta.size, tb.size);
  return { score: Math.max(jaccard, containment * 0.9), shared, sharedDistinctive };
}

/**
 * Same story under different headlines: similarity >= 0.45 with at
 * least one distinctive shared token (Gemini, Sony, PlayStation…), or
 * >= 2 distinctive tokens at lower similarity. Generic-only overlap
 * (brand + launch verb) never counts.
 */
export function titlesLikelySameStory(a: string, b: string): boolean {
  const match = titleMatch(a, b);
  if (match.sharedDistinctive === 0) return false;
  return (
    match.score >= 0.45 ||
    (match.sharedDistinctive >= 2 && match.score >= 0.3)
  );
}

/**
 * Title similarity 0..1: max of Jaccard and containment of the smaller
 * token set, so "Gemini 3 leak" matches "Google's Gemini 3 leak reveals
 * new model" while unrelated stories sharing a word or two do not.
 */
export function titleSimilarity(a: string, b: string): number {
  return titleMatch(a, b).score;
}

/** Canonical URL key for cross-source matching (scheme/www/amp/utm off). */
export function canonicalStoryUrl(rawUrl: string): string {
  return normalizeUrl(rawUrl)
    .replace(/^https?:\/\//, '')
    .replace(/\/(amp|amp\/|output=1)$/, '')
    .replace(/\.(html|htm)$/, '');
}

/**
 * "Also discussed on Hacker News": match a non-HN story against HN items
 * already loaded (AI News HN source / Social front page). Exact canonical
 * URL first, then title similarity (headlines differ between publisher
 * and HN submitter — exact-title matching found only 1/60, Jarvis audit
 * Lot 2). No extra fetches.
 */
export function findHnDiscussion(
  item: FeedItem,
  hnItems: FeedItem[]
): FeedItem | undefined {
  if (item.source === 'hackernews') return undefined;
  const candidates = hnItems.filter((hn) => hn.source === 'hackernews');
  const urlKey = canonicalStoryUrl(item.url);
  const byUrl = urlKey
    ? candidates.find((hn) => canonicalStoryUrl(hn.url) === urlKey)
    : undefined;
  if (byUrl) return byUrl;
  // Loosened after Jarvis's final retest (still 1/60 at 0.55): same-story
  // rule is >= 0.45 with a distinctive shared token, or 2+ distinctive
  // tokens at >= 0.3 — generic brand+verb overlap never matches. The
  // pool already includes Social front-page HN items (App hnPool).
  let best: FeedItem | undefined;
  let bestScore = 0;
  for (const hn of candidates) {
    if (!titlesLikelySameStory(item.title, hn.title)) continue;
    const score = titleSimilarity(item.title, hn.title);
    if (score > bestScore) {
      bestScore = score;
      best = hn;
    }
  }
  return best;
}

export function combineAiNews(itemLists: FeedItem[][]): FeedItem[] {
  const merged = deduplicateByUrl(itemLists.flat());
  return merged.sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0));
}

export function combineSocialTrends(itemLists: FeedItem[][]): FeedItem[] {
  const merged = deduplicateByUrl(itemLists.flat());
  // Sort by popularity (points/reactions with light weight for comment engagement)
  return merged.sort((a, b) => {
    const scoreA = (a.points ?? 0) + (a.comments ?? 0) * 0.5;
    const scoreB = (b.points ?? 0) + (b.comments ?? 0) * 0.5;
    if (scoreB !== scoreA) return scoreB - scoreA;
    return (b.publishedAt || 0) - (a.publishedAt || 0);
  });
}

export function filterFeedItems(items: FeedItem[], query: string): FeedItem[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return items;
  const terms = normalized.split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    const haystack = [
      item.title,
      item.description,
      item.sourceLabel,
      item.subLabel ?? '',
      item.language ?? '',
      item.domain ?? '',
      ...(item.topics ?? []),
    ]
      .join(' ')
      .toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

async function fetchJsonWithTimeout(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchRssFeed(feed: (typeof RSS_FEEDS)[number]): Promise<FeedItem[]> {
  // Primary: PulseAI's own server-side proxy (api/rss.js on Vercel), which
  // fetches the publisher feed directly. The free rss2json converter this
  // used before intermittently failed per publisher and rate-limits
  // keyless use ("Could not reach TechCrunch / VentureBeat", 27 Dec 2026),
  // so it is only a fallback now, then the feed's fallback URL if it has
  // one (TechCrunch main feed).
  const attempts: Array<() => Promise<FeedItem[]>> = [
    async () => {
      const endpoint = `https://pulseai-phi-seven.vercel.app/api/rss?source=${feed.source}`;
      const response = await fetchJsonWithTimeout(endpoint);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return parseRssXml(await response.text(), feed.source, feed.label);
    },
    async () => {
      const endpoint = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(feed.url)}`;
      const response = await fetchJsonWithTimeout(endpoint);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as Rss2JsonResponse;
      return parseRss2Json(data, feed.source, feed.label);
    },
  ];
  if (feed.fallbackUrl) {
    const fallbackUrl = feed.fallbackUrl;
    attempts.push(async () => {
      const endpoint = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(fallbackUrl)}`;
      const response = await fetchJsonWithTimeout(endpoint);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as Rss2JsonResponse;
      return parseRss2Json(data, feed.source, feed.label);
    });
  }
  let lastError: unknown = null;
  for (const attempt of attempts) {
    try {
      const items = await attempt();
      if (items.length > 0) return items;
      lastError = new Error(`Empty ${feed.label} feed`);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`Could not load ${feed.label}`);
}

export async function fetchAiNews(): Promise<FeedResult> {
  const rssTasks = RSS_FEEDS.map(async (feed) => ({
    label: feed.label,
    items: await fetchRssFeed(feed),
  }));

  const hnTask = (async () => {
    // 7-day cap (Jarvis audit Lot 1: HN items up to 26 days old, off-topic).
    const sevenDaysAgoSec = Math.floor((Date.now() - 7 * 24 * 60 * 60 * 1000) / 1000);
    const response = await fetchJsonWithTimeout(
      `https://hn.algolia.com/api/v1/search?query=AI&tags=story&numericFilters=created_at_i>${sevenDaysAgoSec}&hitsPerPage=30`
    );
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = (await response.json()) as HnResponse;
    return { label: 'Hacker News', items: parseHnHits(data, 'hn-ai').filter(isAiTechRelevant).slice(0, 20) };
  })();

  const sourceLabels = [...RSS_FEEDS.map((f) => f.label), 'Hacker News'];
  const settled = await Promise.allSettled([...rssTasks, hnTask]);

  const itemLists: FeedItem[][] = [];
  const errors: SourceError[] = [];

  settled.forEach((result, index) => {
    const sourceLabel = sourceLabels[index];
    if (result.status === 'fulfilled') {
      itemLists.push(result.value.items);
    } else {
      errors.push({
        source: sourceLabel,
        message: `Could not reach ${sourceLabel}.`,
      });
    }
  });

  return {
    items: combineAiNews(itemLists),
    errors,
    fetchedAt: Date.now(),
  };
}

export async function fetchSocialTrends(): Promise<FeedResult> {
  const hnTask = (async () => {
    const response = await fetchJsonWithTimeout(
      'https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=30'
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = (await response.json()) as HnResponse;
    return parseHnHits(data, 'hn-front');
  })();

  const fetchDevToTags = async (): Promise<FeedItem[][]> => {
    const lists: FeedItem[][] = [];
    for (let i = 0; i < DEVTO_TAGS.length; i += 1) {
      if (i > 0) {
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      const tag = DEVTO_TAGS[i];
      try {
        const response = await fetchJsonWithTimeout(
          `https://dev.to/api/articles?tag=${encodeURIComponent(tag)}&top=7&per_page=15`
        );
        if (!response.ok) continue;
        const data = (await response.json()) as DevToArticle[];
        lists.push(parseDevToArticles(data));
      } catch {
        // Ignore individual DEV.to tag failure quietly so remaining sources still render
      }
    }
    return lists;
  };

  // Mastodon (Jarvis audit Lot 1): trends from mastodon.social + fosstodon
  // (tech instance), tech-filtered; hashtags always supplemented with
  // curated tech tags (real usage counts) to reach 8 shown.
  const fetchMastodonJson = async <T,>(url: string): Promise<T> => {
    const response = await fetchJsonWithTimeout(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return (await response.json()) as T;
  };

  const mastodonTagsTask = (async (): Promise<MastodonTag[]> => {
    const instances = ['mastodon.social', 'fosstodon.org'];
    const settled = await Promise.allSettled(
      instances.map((inst) =>
        fetchMastodonJson<MastodonTagResponse[]>(
          `https://${inst}/api/v1/trends/tags?limit=20`
        )
      )
    );
    const trending = settled.flatMap((r) =>
      r.status === 'fulfilled' ? parseMastodonTags(r.value) : []
    );
    const techTrending = trending.filter((tag) => isTechHashtag(tag.name));
    // Always supplement with curated tags to reach 8 shown (trending
    // tech first); only skip the extra fetches when 8 unique trending
    // tech tags already fill the block.
    const uniqueTrending = new Set(techTrending.map((t) => t.name.toLowerCase()));
    if (uniqueTrending.size >= 8) return mergeTechHashtags(techTrending, []);
    const curatedSettled = await Promise.allSettled(
      CURATED_TECH_TAGS.map((tag) =>
        fetchMastodonJson<MastodonTagResponse>(
          `https://mastodon.social/api/v1/tags/${encodeURIComponent(tag)}`
        )
      )
    );
    const curated = curatedSettled.flatMap((r) =>
      r.status === 'fulfilled' ? parseMastodonTags([r.value]) : []
    );
    return mergeTechHashtags(techTrending, curated);
  })();

  const mastodonStatusesTask = (async (): Promise<FeedItem[]> => {
    // Fetch well past the 10 shown: the tightened tech filter (hashtag
    // or 2+ keywords or fosstodon+1) drops more, so candidates must
    // over-supply to still fill the section.
    const urls = [
      'https://fosstodon.org/api/v1/trends/statuses?limit=40',
      'https://mastodon.social/api/v1/trends/statuses?limit=40',
      'https://fosstodon.org/api/v1/timelines/tag/opensource?limit=20',
      'https://fosstodon.org/api/v1/timelines/tag/ai?limit=20',
      'https://fosstodon.org/api/v1/timelines/tag/linux?limit=20',
      'https://fosstodon.org/api/v1/timelines/tag/programming?limit=20',
    ];
    const settled = await Promise.allSettled(
      urls.map((url) => fetchMastodonJson<MastodonStatusResponse[]>(url))
    );
    const posts = settled.flatMap((r) =>
      r.status === 'fulfilled' ? parseMastodonStatuses(r.value) : []
    );
    return filterTechMastodonPosts(posts);
  })();

  const [hnSettled, devSettled, tagsSettled, statusesSettled] =
    await Promise.allSettled([
      hnTask,
      fetchDevToTags(),
      mastodonTagsTask,
      mastodonStatusesTask,
    ]);

  const itemLists: FeedItem[][] = [];
  const errors: SourceError[] = [];

  if (hnSettled.status === 'fulfilled') {
    itemLists.push(hnSettled.value);
  }
  if (devSettled.status === 'fulfilled') {
    itemLists.push(...devSettled.value);
  }

  // Mastodon sections fail silently as requested
  const mastodonTags =
    tagsSettled.status === 'fulfilled' ? tagsSettled.value : [];
  const mastodonPosts =
    statusesSettled.status === 'fulfilled' ? statusesSettled.value : [];

  const mergedItems = combineSocialTrends(itemLists);

  if (mergedItems.length === 0 && mastodonPosts.length === 0 && mastodonTags.length === 0) {
    errors.push({
      source: 'Social Trends',
      message: 'Could not reach Hacker News or DEV.to. Please try again.',
    });
  }

  return {
    items: mergedItems,
    errors,
    fetchedAt: Date.now(),
    mastodonTags,
    mastodonPosts,
  };
}

export function buildGitHubSearchUrls(
  category: GitHubCategory,
  range: GitHubTimeRange,
  mode: GitHubMode = 'new',
  nowMs?: number
): string[] {
  const dateStr = computeGitHubDate(range, nowMs);
  const url = (query: string) =>
    `https://api.github.com/search/repositories?q=${query}&sort=stars&order=desc&per_page=30`;
  if (category === 'os') {
    // Custom operating systems for PC and phone: PC/mobile OS projects plus
    // phone custom ROMs (smaller community, lower star threshold).
    return mode === 'active'
      ? [
          url(`topic:operating-system+pushed:>${dateStr}+stars:>100+forks:>5+archived:false`),
          url(`topic:custom-rom+pushed:>${dateStr}+stars:>50+forks:>2+archived:false`),
        ]
      : [
          url(`topic:operating-system+created:>${dateStr}+stars:>20+forks:>2`),
          url(`topic:custom-rom+created:>${dateStr}+stars:>5+forks:>0`),
        ];
  }
  if (category === 'ai') {
    // AI tools / agents / LLM projects (merged + deduped by fetchGitHubRepos).
    const topics = ['ai-tools', 'ai-agents', 'llm'];
    return mode === 'active'
      ? topics.map((topic) =>
          url(`topic:${topic}+pushed:>${dateStr}+stars:>100+forks:>5+archived:false`)
        )
      : topics.map((topic) =>
          url(`topic:${topic}+created:>${dateStr}+stars:>20+forks:>2`)
        );
  }
  if (category === 'coding') {
    // Coding tools: developer-tools / CLI / IDE topics (merged + deduped by
    // fetchGitHubRepos), instead of an unfiltered popular-repos query.
    const topics = ['developer-tools', 'cli', 'ide'];
    return mode === 'active'
      ? topics.map((topic) =>
          url(`topic:${topic}+pushed:>${dateStr}+stars:>100+forks:>5+archived:false`)
        )
      : topics.map((topic) =>
          url(`topic:${topic}+created:>${dateStr}+stars:>20+forks:>2`)
        );
  }
  const query =
    mode === 'active'
      ? `topic:${category}+pushed:>${dateStr}+stars:>100+forks:>5+archived:false`
      : `topic:${category}+created:>${dateStr}+stars:>20+forks:>2`;
  return [url(query)];
}

export function buildGitHubSearchUrl(
  category: GitHubCategory,
  range: GitHubTimeRange,
  mode: GitHubMode = 'new',
  nowMs?: number
): string {
  return buildGitHubSearchUrls(category, range, mode, nowMs)[0];
}

export interface GitHubQueryOutcome {
  ok: boolean;
  status?: number; // HTTP status when the query got a response
  rateLimitResetMs?: number | null;
  incomplete?: boolean; // HTTP 200 but GitHub flagged incomplete_results
}

/**
 * Turn per-query outcomes into the errors to surface. Multi-query categories
 * (os/coding/ai) used to merge whichever queries succeeded and silently drop
 * the rest, so a GitHub rate limit showed a truncated list with no warning
 * (Jarvis, 28 Dec 2026). Now: some queries ok + items to show = partial
 * warning beside the list; no query ok (or nothing to show) = full error,
 * same as before.
 */
export function gitHubQueryErrors(
  outcomes: GitHubQueryOutcome[],
  itemCount: number,
  nowMs: number = Date.now()
): SourceError[] {
  const failures = outcomes.filter((o) => !o.ok);
  const incomplete = outcomes.filter((o) => o.ok && o.incomplete);
  if (failures.length === 0 && incomplete.length === 0) return [];
  if (failures.length === 0) {
    // Every query answered, but GitHub truncated at least one server-side.
    // Still a partial list: warn beside the items (and, via errors being
    // non-empty, keep it out of the cache) instead of showing it as complete.
    return [
      {
        source: 'GitHub',
        message:
          itemCount > 0
            ? `GitHub returned incomplete results — showing partial results (${incomplete.length} of ${outcomes.length} searches truncated). Try Refresh.`
            : 'GitHub returned incomplete results. Try Refresh.',
      },
    ];
  }
  const successes = outcomes.length - failures.length;
  const rateLimited = failures.some((o) => o.status === 403 || o.status === 429);
  const resetMs = failures
    .map((o) => o.rateLimitResetMs)
    .filter((ms): ms is number => typeof ms === 'number' && ms > nowMs)
    .sort((a, b) => a - b)[0];
  const resetNote = resetMs
    ? ` Resets around ${formatClockTime(resetMs)}.`
    : ' Try Refresh in a few minutes.';

  if (successes > 0 && itemCount > 0) {
    return [
      {
        source: 'GitHub',
        message: rateLimited
          ? `GitHub rate limit — showing partial results (${successes} of ${outcomes.length} searches loaded).${resetNote}`
          : `Some GitHub searches failed — showing partial results (${successes} of ${outcomes.length} searches loaded). Try Refresh.`,
        isRateLimit: rateLimited || undefined,
        rateLimitResetMs: rateLimited ? resetMs : undefined,
      },
    ];
  }

  if (rateLimited) {
    return [
      {
        source: 'GitHub',
        // Search API limit (not the 60/hr core limit): 10 requests/min
        // unauthenticated, per IP — the reset header is usually ~1 min out.
        message: `GitHub search rate limit reached. Unauthenticated search is limited to 10 requests per minute.${resetNote}`,
        isRateLimit: true,
        rateLimitResetMs: resetMs,
      },
    ];
  }
  const httpFailure = failures.find((o) => typeof o.status === 'number');
  if (httpFailure) {
    return [
      {
        source: 'GitHub',
        message: `GitHub search returned an error (HTTP ${httpFailure.status}).`,
      },
    ];
  }
  return [
    {
      source: 'GitHub',
      message: 'Could not reach GitHub. Check your connection and try again.',
    },
  ];
}

export async function fetchGitHubRepos(
  category: GitHubCategory,
  range: GitHubTimeRange,
  mode: GitHubMode = 'new'
): Promise<FeedResult> {
  const urls = buildGitHubSearchUrls(category, range, mode);
  const fetchedAt = Date.now();
  const outcomes: GitHubQueryOutcome[] = [];
  const payloads: GitHubSearchResponse[] = [];
  // Sequential, not parallel: multi-query categories (coding/ai/os) stop
  // at the first rate-limit response instead of burning the remaining
  // searches against an already-exhausted per-IP quota.
  for (const u of urls) {
    try {
      const response = await fetchJsonWithTimeout(u, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!response.ok) {
        const resetHeader = response.headers.get('x-ratelimit-reset');
        const resetMs = resetHeader ? Number.parseInt(resetHeader, 10) * 1000 : NaN;
        outcomes.push({
          ok: false,
          status: response.status,
          rateLimitResetMs: Number.isFinite(resetMs) ? resetMs : null,
        });
        if (response.status === 403 || response.status === 429) {
          // Remaining searches would fail the same way: count them as
          // rate-limited (honest partial counts) without sending them.
          for (let i = outcomes.length; i < urls.length; i += 1) {
            outcomes.push({
              ok: false,
              status: response.status,
              rateLimitResetMs: Number.isFinite(resetMs) ? resetMs : null,
            });
          }
          break;
        }
        continue;
      }
      const payload = (await response.json()) as GitHubSearchResponse;
      outcomes.push({
        ok: true,
        status: response.status,
        incomplete: payload.incomplete_results === true || undefined,
      });
      payloads.push(payload);
    } catch {
      outcomes.push({ ok: false }); // network error / timeout / bad JSON
    }
  }

  const merged = rankGitHubRepos(
    deduplicateByUrl(payloads.flatMap((data) => parseGitHubRepos(data, mode))),
    mode,
    fetchedAt,
    category
  );
  return {
    items: merged,
    errors: gitHubQueryErrors(outcomes, merged.length, fetchedAt),
    fetchedAt,
  };
}
