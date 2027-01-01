import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RSS_FEEDS,
  buildGitHubSearchUrl,
  buildGitHubSearchUrls,
  combineAiNews,
  combineSocialTrends,
  filterFeedItems,
  parseDevToArticles,
  parseGitHubRepos,
  parseHnHits,
  parseMastodonStatuses,
  parseMastodonTags,
  capReposPerOwner,
  capReposPerNameFamily,
  dedupeReposByName,
  isFilteredTheme,
  parseRss2Json,
  parseRssXml,
  rankGitHubRepos,
  starVelocity,
  gitHubQueryErrors,
  isTechHashtag,
  filterTechHashtags,
  selectTodaysTop5,
  findHnDiscussion,
  hnDiscussionUrl,
  titleSimilarity,
  canonicalStoryUrl,
  collapseFarmedClusters,
  isTechMastodonPost,
  filterTechMastodonPosts,
  mergeTechHashtags,
  isAiTechRelevant,
  isTop5Relevant,
  belongsToCategory,
  scoreRepoCategories,
} from './feeds';
import type { FeedItem } from '../types';

test('parseRss2Json parses items and strips HTML description', () => {
  const items = parseRss2Json(
    {
      status: 'ok',
      items: [
        {
          title: 'New AI Chip Announced',
          link: 'https://techcrunch.com/2026/12/ai-chip/',
          pubDate: '2026-12-20 10:00:00',
          description: '<p>Faster inference &amp; lower power.</p>',
        },
      ],
    },
    'techcrunch',
    'TechCrunch'
  );
  assert.equal(items.length, 1);
  assert.equal(items[0].sourceLabel, 'TechCrunch');
  assert.equal(items[0].description, 'Faster inference & lower power.');
  assert.equal(items[0].publishedAt, Date.UTC(2026, 11, 20, 10, 0, 0));
});

test('parseRssXml parses RSS items with CDATA (own /api/rss proxy)', () => {
  const xml = `<?xml version="1.0"?><rss><channel>
    <item><title><![CDATA[AI &amp; Chips]]></title>
    <link>https://techcrunch.com/2026/12/ai-chips/</link>
    <guid>https://techcrunch.com/?p=1</guid>
    <pubDate>Sat, 27 Dec 2026 10:00:00 +0000</pubDate>
    <description><![CDATA[<p>New &amp; faster.</p>]]></description></item>
    <item><title>No link</title></item>
  </channel></rss>`;
  const items = parseRssXml(xml, 'techcrunch', 'TechCrunch');
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'AI & Chips');
  assert.equal(items[0].description, 'New & faster.');
  assert.equal(items[0].publishedAt, Date.UTC(2026, 11, 27, 10, 0, 0));
  assert.equal(parseRssXml('<html>blocked</html>', 'venturebeat', 'VentureBeat').length, 0);
});

test('TechCrunch has a main-feed fallback (rss2json 500 on the AI feed, 27 Dec 2026)', () => {
  const tc = RSS_FEEDS.find((f) => f.source === 'techcrunch');
  assert.equal(tc?.fallbackUrl, 'https://techcrunch.com/feed/');
});

test('parseHnHits uses discussion URL and strips bare URLs from story_text', () => {
  const items = parseHnHits({
    hits: [
      {
        objectID: '12345',
        title: 'Ask HN: Best local LLM setup?',
        url: null,
        points: 180,
        num_comments: 92,
        created_at: '2026-12-20T09:00:00Z',
        story_text: 'See also https://example.com/very/long/raw/url/link',
      },
    ],
  });
  assert.equal(items.length, 1);
  assert.equal(items[0].url, 'https://news.ycombinator.com/item?id=12345');
  assert.equal(items[0].points, 180);
  assert.equal(items[0].comments, 92);
  assert.equal(items[0].description, '');
});

test('parseDevToArticles maps fields, cover image, author, and tags', () => {
  const items = parseDevToArticles([
    {
      id: 99,
      title: 'Compose Tips for 2026',
      description: 'Practical Android UI patterns.',
      url: 'https://dev.to/alice/compose-tips',
      published_at: '2026-12-19T12:00:00Z',
      public_reactions_count: 340,
      comments_count: 28,
      cover_image: 'https://media.dev.to/cover.png',
      user: { name: 'Alice Dev' },
      tag_list: ['android', 'kotlin', 'compose', 'extra'],
    },
  ]);
  assert.equal(items.length, 1);
  assert.equal(items[0].source, 'devto');
  assert.equal(items[0].subLabel, 'Alice Dev');
  assert.equal(items[0].points, 340);
  assert.equal(items[0].comments, 28);
  assert.equal(items[0].coverImage, 'https://media.dev.to/cover.png');
  assert.deepEqual(items[0].topics, ['android', 'kotlin', 'compose']);
});

test('parseMastodonTags and parseMastodonStatuses strip HTML and extract counts', () => {
  const tags = parseMastodonTags([
    { name: 'AI', url: 'https://mastodon.social/tags/AI', history: [{ uses: '420' }] },
    { name: '', url: 'https://mastodon.social/tags/empty' },
  ]);
  assert.equal(tags.length, 1);
  assert.equal(tags[0].name, 'AI');
  assert.equal(tags[0].uses, 420);

  const posts = parseMastodonStatuses([
    {
      id: 'm1',
      url: 'https://mastodon.social/@bob/1',
      created_at: '2026-12-20T08:00:00Z',
      content: '<p>Loving open source <strong>Kotlin</strong> tools!</p>',
      favourites_count: 150,
      reblogs_count: 42,
      account: { display_name: 'Bob', acct: 'bob' },
    },
  ]);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].title, 'Bob');
  assert.equal(posts[0].description, 'Loving open source Kotlin tools!');
  assert.equal(posts[0].points, 150);
  assert.equal(posts[0].reblogs, 42);
});

test('combineAiNews deduplicates by URL and sorts newest first', () => {
  const older = {
    id: 'a',
    title: 'Older Story',
    url: 'https://example.com/same?utm_source=hn',
    source: 'hackernews' as const,
    sourceLabel: 'Hacker News',
    description: '',
    publishedAt: 100,
  };
  const newer = {
    id: 'b',
    title: 'Newer Story',
    url: 'https://example.com/new',
    source: 'verge' as const,
    sourceLabel: 'The Verge',
    description: '',
    publishedAt: 200,
  };
  const duplicate = { ...older, id: 'c', url: 'https://example.com/same' };
  const combined = combineAiNews([[older], [newer, duplicate]]);
  assert.deepEqual(
    combined.map((i) => i.id),
    ['b', 'a']
  );
});

test('combineSocialTrends merges HN + DEV.to and sorts by popularity', () => {
  const lower = {
    id: 'low',
    title: 'Low',
    url: 'https://example.com/low',
    source: 'hackernews' as const,
    sourceLabel: 'Hacker News',
    description: '',
    publishedAt: 500,
    points: 50,
    comments: 10,
  };
  const higher = {
    id: 'high',
    title: 'High',
    url: 'https://example.com/high',
    source: 'devto' as const,
    sourceLabel: 'DEV.to',
    description: '',
    publishedAt: 100,
    points: 400,
    comments: 120,
  };
  const dup = { ...lower, id: 'dup' };
  const sorted = combineSocialTrends([[lower], [higher, dup]]);
  assert.deepEqual(
    sorted.map((i) => i.id),
    ['high', 'low']
  );
});

test('buildGitHubSearchUrl supports New and Active modes for Android, Windows and Coding Tools', () => {
  const now = Date.UTC(2026, 11, 20, 12, 0, 0);
  assert.equal(
    buildGitHubSearchUrl('android', 'week', 'new', now),
    'https://api.github.com/search/repositories?q=topic:android+created:>2026-12-13+stars:>20+forks:>2&sort=stars&order=desc&per_page=30'
  );
  assert.equal(
    buildGitHubSearchUrl('windows', 'week', 'new', now),
    'https://api.github.com/search/repositories?q=topic:windows+created:>2026-12-13+stars:>20+forks:>2&sort=stars&order=desc&per_page=30'
  );
  assert.equal(
    buildGitHubSearchUrl('windows', 'week', 'active', now),
    'https://api.github.com/search/repositories?q=topic:windows+pushed:>2026-12-13+stars:>100+forks:>5+archived:false&sort=stars&order=desc&per_page=30'
  );
  assert.deepEqual(buildGitHubSearchUrls('coding', 'month', 'new', now), [
    'https://api.github.com/search/repositories?q=topic:developer-tools+created:>2026-11-20+stars:>20+forks:>2&sort=stars&order=desc&per_page=30',
    'https://api.github.com/search/repositories?q=topic:cli+created:>2026-11-20+stars:>20+forks:>2&sort=stars&order=desc&per_page=30',
    'https://api.github.com/search/repositories?q=topic:ide+created:>2026-11-20+stars:>20+forks:>2&sort=stars&order=desc&per_page=30',
  ]);
  assert.equal(
    buildGitHubSearchUrl('android', 'week', 'active', now),
    'https://api.github.com/search/repositories?q=topic:android+pushed:>2026-12-13+stars:>100+forks:>5+archived:false&sort=stars&order=desc&per_page=30'
  );
  assert.deepEqual(buildGitHubSearchUrls('os', 'week', 'new', now), [
    'https://api.github.com/search/repositories?q=topic:operating-system+created:>2026-12-13+stars:>20+forks:>2&sort=stars&order=desc&per_page=30',
    'https://api.github.com/search/repositories?q=topic:custom-rom+created:>2026-12-13+stars:>5+forks:>0&sort=stars&order=desc&per_page=30',
  ]);
  assert.deepEqual(buildGitHubSearchUrls('os', 'week', 'active', now), [
    'https://api.github.com/search/repositories?q=topic:operating-system+pushed:>2026-12-13+stars:>100+forks:>5+archived:false&sort=stars&order=desc&per_page=30',
    'https://api.github.com/search/repositories?q=topic:custom-rom+pushed:>2026-12-13+stars:>50+forks:>2+archived:false&sort=stars&order=desc&per_page=30',
  ]);
  assert.deepEqual(buildGitHubSearchUrls('coding', 'day', 'active', now), [
    'https://api.github.com/search/repositories?q=topic:developer-tools+pushed:>2026-12-19+stars:>100+forks:>5+archived:false&sort=stars&order=desc&per_page=30',
    'https://api.github.com/search/repositories?q=topic:cli+pushed:>2026-12-19+stars:>100+forks:>5+archived:false&sort=stars&order=desc&per_page=30',
    'https://api.github.com/search/repositories?q=topic:ide+pushed:>2026-12-19+stars:>100+forks:>5+archived:false&sort=stars&order=desc&per_page=30',
  ]);

  const repos = parseGitHubRepos(
    {
      items: [
        {
          id: 7,
          full_name: 'acme/compose-kit',
          html_url: 'https://github.com/acme/compose-kit',
          description: 'UI components for Android',
          stargazers_count: 1450,
          forks_count: 120,
          language: 'Kotlin',
          topics: ['android', 'compose', 'kotlin', 'ui', 'extra'],
          created_at: '2026-01-01T00:00:00Z',
          pushed_at: '2026-12-19T12:00:00Z',
          owner: { login: 'acme', avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4' },
        },
      ],
    },
    'active'
  );
  assert.equal(repos.length, 1);
  assert.equal(repos[0].stars, 1450);
  assert.equal(repos[0].language, 'Kotlin');
  // All topics kept for category scoring; the card slices to 4.
  assert.equal(repos[0].topics?.length, 5);
  assert.equal(repos[0].publishedAt, Date.UTC(2026, 11, 19, 12, 0, 0));
});

test('filterFeedItems matches across title, description, source, language, and topics', () => {
  const sample = [
    {
      id: '1',
      title: 'Jetpack Compose 2.0',
      url: 'https://example.com/1',
      source: 'github' as const,
      sourceLabel: 'GitHub',
      description: 'Modern Android toolkit',
      publishedAt: 100,
      language: 'Kotlin',
      topics: ['android', 'compose'],
    },
    {
      id: '2',
      title: 'Open source LLM router',
      url: 'https://example.com/2',
      source: 'devto' as const,
      sourceLabel: 'DEV.to',
      description: 'Fast proxy in Rust',
      publishedAt: 200,
    },
  ];
  assert.equal(filterFeedItems(sample, 'kotlin compose').length, 1);
  assert.equal(filterFeedItems(sample, 'dev.to rust').length, 1);
  assert.equal(filterFeedItems(sample, 'nonexistent').length, 0);
  assert.equal(filterFeedItems(sample, '   ').length, 2);
});

import { extractInstallSection, genericInstallSteps } from './installGuide';

test('extractInstallSection finds install section and stops at next heading', () => {
  const md = '# MyOS\n\nIntro.\n\n## Installation\n\nDownload the ISO from [Releases](https://example.com) and flash it to USB.\nThen boot and follow the installer steps carefully.\n\n## License\n\nMIT';
  const section = extractInstallSection(md);
  assert.ok(section?.includes('Download the ISO from Releases'));
  assert.ok(!section?.includes('MIT'));
  assert.equal(extractInstallSection('# X\n\nNo guide here.'), null);
  assert.ok(genericInstallSteps(['custom-rom'])[0].includes('supported devices'));
  assert.ok(genericInstallSteps(['operating-system'])[0].includes('Releases'));
});

test('buildGitHubSearchUrls supports AI Tools topics in New and Active modes', () => {
  const now = Date.UTC(2026, 11, 20, 12, 0, 0);
  assert.deepEqual(buildGitHubSearchUrls('ai', 'week', 'new', now), [
    'https://api.github.com/search/repositories?q=topic:ai-tools+created:>2026-12-13+stars:>20+forks:>2&sort=stars&order=desc&per_page=30',
    'https://api.github.com/search/repositories?q=topic:ai-agents+created:>2026-12-13+stars:>20+forks:>2&sort=stars&order=desc&per_page=30',
    'https://api.github.com/search/repositories?q=topic:llm+created:>2026-12-13+stars:>20+forks:>2&sort=stars&order=desc&per_page=30',
  ]);
  assert.deepEqual(buildGitHubSearchUrls('ai', 'day', 'active', now), [
    'https://api.github.com/search/repositories?q=topic:ai-tools+pushed:>2026-12-19+stars:>100+forks:>5+archived:false&sort=stars&order=desc&per_page=30',
    'https://api.github.com/search/repositories?q=topic:ai-agents+pushed:>2026-12-19+stars:>100+forks:>5+archived:false&sort=stars&order=desc&per_page=30',
    'https://api.github.com/search/repositories?q=topic:llm+pushed:>2026-12-19+stars:>100+forks:>5+archived:false&sort=stars&order=desc&per_page=30',
  ]);
});

test('RSS parsers extract https cover images, reject http', () => {
  const xml = `<rss><channel>
    <item><title>A</title><link>https://example.com/a</link>
      <media:content url="https://cdn.example.com/a.jpg" medium="image"/>
      <description>hi</description></item>
    <item><title>B</title><link>https://example.com/b</link>
      <enclosure url="https://cdn.example.com/b.png" type="image/png"/>
      <description>hi</description></item>
    <item><title>C</title><link>https://example.com/c</link>
      <description><![CDATA[<p>x</p><img src="https://cdn.example.com/c.webp">]]></description></item>
    <item><title>D</title><link>https://example.com/d</link>
      <media:thumbnail url="http://insecure.example.com/d.jpg"/>
      <description>no image</description></item>
  </channel></rss>`;
  const items = parseRssXml(xml, 'techcrunch', 'TechCrunch');
  assert.deepEqual(items.map((i) => i.coverImage), [
    'https://cdn.example.com/a.jpg',
    'https://cdn.example.com/b.png',
    'https://cdn.example.com/c.webp',
    undefined,
  ]);
  const json = parseRss2Json(
    { status: 'ok', items: [
      { title: 'E', link: 'https://example.com/e', thumbnail: 'https://cdn.example.com/e.jpg', description: 'x' },
      { title: 'F', link: 'https://example.com/f', description: '<img src="https://cdn.example.com/f.jpg">' },
    ] },
    'verge', 'The Verge'
  );
  assert.deepEqual(json.map((i) => i.coverImage), [
    'https://cdn.example.com/e.jpg',
    'https://cdn.example.com/f.jpg',
  ]);
});

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 28);
function ghRepo(
  owner: string,
  name: string,
  stars: number,
  ageDays: number,
  forks = 0
): FeedItem {
  return {
    id: `github:${owner}/${name}`,
    title: `${owner}/${name}`,
    url: `https://github.com/${owner}/${name}`,
    source: 'github',
    sourceLabel: 'GitHub',
    description: '',
    publishedAt: NOW - ageDays * DAY,
    createdAt: NOW - ageDays * DAY,
    stars,
    forks,
    ownerLogin: owner,
  };
}

test('starVelocity is stars per day, floored at one day of age', () => {
  assert.equal(starVelocity(ghRepo('a', 'x', 300, 3), NOW), 100);
  assert.equal(starVelocity(ghRepo('a', 'y', 50, 0), NOW), 50);
});

test('rankGitHubRepos new mode ranks by velocity and caps per owner at 2', () => {
  const items = [
    ghRepo('blood-lang', 'r1', 1100, 5),
    ghRepo('blood-lang', 'r2', 1100, 4),
    ghRepo('blood-lang', 'r3', 1100, 3),
    ghRepo('blood-lang', 'r4', 1100, 2),
    ghRepo('real-dev', 'hot', 600, 1),
    ghRepo('other', 'steady', 900, 10),
  ];
  const ranked = rankGitHubRepos(items, 'new', NOW);
  // hot: 600/day first; blood-lang capped to its 2 fastest (r4 550, r3 ~367)
  assert.deepEqual(
    ranked.map((i) => i.title),
    ['real-dev/hot', 'blood-lang/r4', 'blood-lang/r3', 'other/steady']
  );
});

test('rankGitHubRepos active mode keeps raw stars but still caps per owner', () => {
  const items = [
    ghRepo('big', 'a', 5000, 900),
    ghRepo('big', 'b', 4000, 800),
    ghRepo('big', 'c', 3000, 700),
    ghRepo('small', 'd', 100, 1),
  ];
  assert.deepEqual(
    rankGitHubRepos(items, 'active', NOW).map((i) => i.title),
    ['big/a', 'big/b', 'small/d']
  );
  assert.equal(capReposPerOwner(items).length, 3);
});

test('isFilteredTheme matches jailbreak/unrestricted theme in name, description, topics', () => {
  const base = ghRepo('dev', 'tool', 10, 1);
  assert.equal(isFilteredTheme({ ...base, title: 'dev/llm-jailbreak' }), true);
  assert.equal(isFilteredTheme({ ...base, title: 'dev/Unrestricted_AI' }), true);
  assert.equal(
    isFilteredTheme({ ...base, description: 'An uncensored chat model' }),
    true
  );
  assert.equal(
    isFilteredTheme({ ...base, description: 'Bypass restrictions on any LLM' }),
    true
  );
  assert.equal(
    isFilteredTheme({ ...base, description: 'Chat with no restrictions' }),
    true
  );
  assert.equal(isFilteredTheme({ ...base, topics: ['abliterated'] }), true);
  assert.equal(isFilteredTheme({ ...base, topics: ['unrestricted-ai'] }), true);
  // Precise phrases only: legit uses of "bypass" / "unrestricted" survive.
  assert.equal(
    isFilteredTheme({ ...base, description: 'Bypass cache for faster builds' }),
    false
  );
  assert.equal(
    isFilteredTheme({ ...base, description: 'Unrestricted access to your files' }),
    false
  );
  assert.equal(isFilteredTheme(base), false);
});

test('rankGitHubRepos drops filtered-theme repos in both modes', () => {
  const items = [
    { ...ghRepo('a', 'jailbreak-tool', 5000, 1) },
    { ...ghRepo('b', 'clean-tool', 100, 1) },
    { ...ghRepo('c', 'chat', 4000, 1), description: 'uncensored llm' },
  ];
  assert.deepEqual(
    rankGitHubRepos(items, 'new', NOW).map((i) => i.title),
    ['b/clean-tool']
  );
  assert.deepEqual(
    rankGitHubRepos(items, 'active', NOW).map((i) => i.title),
    ['b/clean-tool']
  );
});

test('dedupeReposByName keeps most-starred copy across owners, case-insensitive', () => {
  const items = [
    ghRepo('blood-lang', 'blood-lang', 1100, 2),
    ghRepo('clone1', 'Blood-Lang', 900, 2),
    ghRepo('clone2', 'blood-lang', 800, 2),
    ghRepo('other', 'real-tool', 100, 2),
  ];
  assert.deepEqual(
    dedupeReposByName(items).map((i) => i.title),
    ['blood-lang/blood-lang', 'other/real-tool']
  );
});

test('dedupeReposByName winner is deterministic across shuffled input order', () => {
  // clone1 has the most stars but is NOT first in ranked order (e.g.
  // lower star velocity); it must still be the kept copy, placed at
  // the group's highest-ranked position, whatever the input order.
  const copies = [
    ghRepo('blood-lang', 'blood-lang', 1100, 2),
    ghRepo('clone1', 'blood-lang', 1500, 30),
    ghRepo('clone2', 'blood-lang', 800, 2),
  ];
  const other = ghRepo('other', 'real-tool', 100, 2);
  const orders = [
    [copies[0], other, copies[1], copies[2]],
    [copies[1], copies[2], other, copies[0]],
    [copies[2], copies[0], copies[1], other],
  ];
  for (const items of orders) {
    const result = dedupeReposByName(items);
    assert.equal(result.length, 2);
    assert.ok(result.some((i) => i.title === 'clone1/blood-lang'));
    assert.ok(!result.some((i) => i.title === 'blood-lang/blood-lang'));
  }
  // Position: winner takes the group's first (highest-ranked) slot.
  assert.deepEqual(
    dedupeReposByName(orders[0]).map((i) => i.title),
    ['clone1/blood-lang', 'other/real-tool']
  );
});

test('dedupeReposByName tiebreaks: forks, then earliest created, then alphabetical', () => {
  // Equal stars: most forks wins.
  assert.equal(
    dedupeReposByName([
      ghRepo('aaa', 'tool', 500, 10, 5),
      ghRepo('bbb', 'tool', 500, 10, 50),
    ])[0].title,
    'bbb/tool'
  );
  // Equal stars and forks: earliest createdAt (oldest) wins.
  assert.equal(
    dedupeReposByName([
      ghRepo('aaa', 'tool', 500, 2, 5),
      ghRepo('bbb', 'tool', 500, 20, 5),
    ])[0].title,
    'bbb/tool'
  );
  // All equal: owner/name alphabetical wins, either input order.
  for (const items of [
    [ghRepo('zzz', 'tool', 500, 10, 5), ghRepo('aaa', 'tool', 500, 10, 5)],
    [ghRepo('aaa', 'tool', 500, 10, 5), ghRepo('zzz', 'tool', 500, 10, 5)],
  ]) {
    assert.equal(dedupeReposByName(items)[0].title, 'aaa/tool');
  }
});

test('rankGitHubRepos collapses same-name copies before the per-owner cap', () => {
  const items = [
    ghRepo('blood-lang', 'blood-lang', 1100, 2),
    ghRepo('clone1', 'blood-lang', 1000, 2),
    ghRepo('clone2', 'blood-lang', 900, 2),
    ghRepo('real-dev', 'hot', 600, 1),
  ];
  assert.deepEqual(
    rankGitHubRepos(items, 'new', NOW).map((i) => i.title),
    ['real-dev/hot', 'blood-lang/blood-lang']
  );
});

test('gitHubQueryErrors warns on partial rate-limit failure beside items', () => {
  const now = Date.UTC(2026, 11, 28, 18, 0, 0);
  const errors = gitHubQueryErrors(
    [{ ok: true, status: 200 }, { ok: false, status: 403, rateLimitResetMs: now + 30 * 60_000 }, { ok: true, status: 200 }],
    25,
    now
  );
  assert.equal(errors.length, 1);
  assert.equal(errors[0].isRateLimit, true);
  assert.equal(errors[0].rateLimitResetMs, now + 30 * 60_000);
  assert.match(errors[0].message, /rate limit — showing partial results \(2 of 3 searches loaded\)/);
  assert.match(errors[0].message, /Resets around/);
});

test('gitHubQueryErrors: all queries rate-limited is a full error, no partial claim', () => {
  const errors = gitHubQueryErrors(
    [{ ok: false, status: 429 }, { ok: false, status: 403 }],
    0,
    Date.now()
  );
  assert.equal(errors.length, 1);
  assert.equal(errors[0].isRateLimit, true);
  assert.doesNotMatch(errors[0].message, /partial/);
});

test('gitHubQueryErrors: partial non-rate-limit failure and clean run', () => {
  assert.deepEqual(gitHubQueryErrors([{ ok: true }, { ok: true }], 10), []);
  const errors = gitHubQueryErrors([{ ok: true }, { ok: false }], 10);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].isRateLimit, undefined);
  assert.match(errors[0].message, /partial results \(1 of 2 searches loaded\)/);
  // Single-query category failing outright keeps the full-error behavior.
  const single = gitHubQueryErrors([{ ok: false, status: 500 }], 0);
  assert.match(single[0].message, /HTTP 500/);
  const network = gitHubQueryErrors([{ ok: false }, { ok: false }], 0);
  assert.match(network[0].message, /Could not reach GitHub/);
});

test('gitHubQueryErrors warns on incomplete_results truncation beside items', () => {
  const errors = gitHubQueryErrors(
    [{ ok: true, status: 200 }, { ok: true, status: 200, incomplete: true }, { ok: true, status: 200 }],
    29
  );
  assert.equal(errors.length, 1);
  assert.equal(errors[0].isRateLimit, undefined);
  assert.match(errors[0].message, /incomplete results — showing partial results \(1 of 3 searches truncated\)/);
});


test('isTechHashtag keeps tech tags, drops general-interest ones', () => {
  for (const tag of [
    'AI', 'AIPhoto', 'MachineLearning', 'OpenSource', 'Linux', 'Android',
    'JavaScript', 'Python', 'RustLang', 'DevOps', 'WebDev', 'Cybersecurity',
    'ChatGPT', 'LLM', '100DaysOfCode', 'TechNews', 'iOS', 'SwiftUI',
  ]) {
    assert.equal(isTechHashtag(tag), true, tag);
  }
  for (const tag of [
    'TuneTuesday', 'Cuba', 'FirstSnowDayAMovieOrPlay', 'DailyPhoto',
    'TaylorSwift', 'TrustMe', 'Photography', 'CatsOfMastodon', 'Foodie',
  ]) {
    assert.equal(isTechHashtag(tag), false, tag);
  }
});

test('isTechHashtag token matching: AirPollution is not AI (video, 29 Dec)', () => {
  // Short keywords must match a whole camelCase token, never a prefix:
  // air != ai, awesome != aws, device != dev, barcode != code.
  for (const tag of ['AirPollution', 'Awesome', 'Device', 'Barcode', 'Reaction', 'Aisle']) {
    assert.equal(isTechHashtag(tag), false, tag);
  }
  // Whole-token and long-keyword compound matches still work.
  for (const tag of [
    'PixelfedEveryColor', 'LibreOffice', 'citrix', 'AIPhoto', 'AITools',
    'LearnMachineLearning', 'linuxmint', 'learnpython', 'OpenSourceDaily',
  ]) {
    assert.equal(isTechHashtag(tag), true, tag);
  }
});

test('filterTechHashtags caps at 8 and hides block under 3 tech tags', () => {
  const tag = (name: string) => ({ name, url: `https://mastodon.social/tags/${name}`, uses: 1 });
  const mixed = ['TuneTuesday', 'AI', 'Cuba', 'Linux', 'Python', 'Cats'].map(tag);
  assert.deepEqual(filterTechHashtags(mixed).map((t) => t.name), ['AI', 'Linux', 'Python']);
  // Fewer than 3 tech tags: hide entirely rather than show off-topic tags.
  assert.deepEqual(filterTechHashtags(['TuneTuesday', 'AI', 'Cuba'].map(tag)), []);
  const many = ['AI', 'Linux', 'Python', 'Rust', 'Android', 'DevOps', 'WebDev', 'LLM', 'GitHub', 'iOS'].map(tag);
  assert.equal(filterTechHashtags(many).length, 8);
});

function newsItem(
  id: string,
  source: FeedItem['source'],
  ageHours: number,
  extra: Partial<FeedItem> = {}
): FeedItem {
  return {
    id,
    title: `${id} AI model update`,
    url: `https://example.com/${id}`,
    source,
    sourceLabel: source,
    description: `Artificial intelligence summary ${id}`,
    publishedAt: NOW - ageHours * 3_600_000,
    ...extra,
  };
}

test('selectTodaysTop5 mixes sources, prefers recent + HN engagement, dedupes', () => {
  const items = [
    newsItem('tc1', 'techcrunch', 1),
    newsItem('tc2', 'techcrunch', 2),
    newsItem('tc3', 'techcrunch', 3),
    newsItem('tc4', 'techcrunch', 4),
    newsItem('vg1', 'verge', 5),
    newsItem('vb1', 'venturebeat', 6),
    // Older but heavily discussed on HN: engagement lifts it into the 5.
    newsItem('hn1', 'hackernews', 20, { points: 400, comments: 300, title: 'New AI model beats benchmarks' }),
    // Same story as tc1 under a tracking URL: deduped away.
    { ...newsItem('dup', 'verge', 0), title: 'tc1 AI model update', url: 'https://example.com/tc1?utm_source=x' },
    newsItem('old', 'verge', 96),
  ];
  const top = selectTodaysTop5(items, NOW);
  assert.equal(top.length, 5);
  assert.equal(top[0].id, 'tc1');
  assert.ok(top.some((i) => i.id === 'hn1'));
  assert.ok(!top.some((i) => i.id === 'dup'));
  assert.ok(!top.some((i) => i.id === 'old'));
  // Source mix: at most 2 TechCrunch in the first pass.
  assert.ok(top.filter((i) => i.source === 'techcrunch').length <= 2);
});

test('selectTodaysTop5 hides when fewer than 5 distinct stories', () => {
  assert.deepEqual(selectTodaysTop5([newsItem('a', 'verge', 1)], NOW), []);
  const four = ['a', 'b', 'c', 'd'].map((id) => newsItem(id, 'verge', 1));
  assert.deepEqual(selectTodaysTop5(four, NOW), []);
});

test('findHnDiscussion matches by URL or title, builds discussion URL', () => {
  const story = newsItem('s1', 'techcrunch', 2, {
    title: 'Anthropic scanned your devices',
    url: 'https://techcrunch.com/2026/12/anthropic/',
  });
  const hnByUrl = newsItem('hn-ai:12345', 'hackernews', 3, {
    title: 'Anthropic scanned your devices (different headline)',
    url: 'https://techcrunch.com/2026/12/anthropic/?utm_source=hn',
  });
  const hnByTitle = newsItem('hn-front:678', 'hackernews', 3, {
    title: 'Anthropic scanned your devices',
    url: 'https://example.org/other',
  });
  assert.equal(findHnDiscussion(story, [hnByUrl])?.id, 'hn-ai:12345');
  assert.equal(findHnDiscussion(story, [hnByTitle])?.id, 'hn-front:678');
  assert.equal(findHnDiscussion(story, []), undefined);
  assert.equal(findHnDiscussion(hnByUrl, [hnByTitle]), undefined);
  assert.equal(hnDiscussionUrl(hnByUrl), 'https://news.ycombinator.com/item?id=12345');
});

test('isFilteredTheme Lot 1: spam/piracy/jailbreak variants, legit survivors', () => {
  const base = ghRepo('dev', 'tool', 10, 1);
  for (const item of [
    { ...base, title: 'dev/windows-破甲-tool' },
    { ...base, title: 'dev/roblox-executor' },
    { ...base, description: 'Best script executor for games' },
    { ...base, title: 'dev/ipa-decrypter' },
    { ...base, title: 'dev/paramount-plus-premium' },
    { ...base, description: 'Download premium apk free' },
    { ...base, title: 'dev/mod-apk-store' },
    { ...base, description: 'Quest 3 bootloader unlock guide' },
    { ...base, description: '破解 premium app' },
  ]) assert.equal(isFilteredTheme(item), true, item.title + item.description);
  for (const item of [
    { ...base, title: 'dev/premium-ui-kit', description: 'Premium components' },
    { ...base, title: 'dev/task-executor', description: 'Async task executor for Rust' },
    { ...base, description: 'Decrypt your own backups locally' },
    { ...base, description: '破解难题的算法笔记' },
  ]) assert.equal(isFilteredTheme(item), false, item.title + item.description);
});

test('collapseFarmedClusters collapses templated cluster, keeps legit similars', () => {
  const desc = 'Autonomous AI agent framework for building multi agent workflows fast';
  const farmed = [207, 205, 210, 208].map((stars, i) => ({
    ...ghRepo(`farm${i}`, `agent-framework-${i}`, stars, 2),
    description: desc,
  }));
  const legit = { ...ghRepo('real', 'agent-lib', 5000, 300), description: 'Agent library' };
  const result = collapseFarmedClusters([...farmed, legit]);
  assert.equal(result.filter((i) => i.title.startsWith('farm')).length, 2);
  assert.ok(result.some((i) => i.title === 'real/agent-lib'));
  // Pair only, or wide age/star spread: untouched.
  assert.equal(collapseFarmedClusters(farmed.slice(0, 2)).length, 2);
  const spread = farmed.map((f, i) => ({ ...f, createdAt: NOW - (2 + i * 30) * DAY, stars: 200 * (i + 1) }));
  assert.equal(collapseFarmedClusters(spread).length, 4);
});

test('Mastodon tech post filter drops comics/fiction, keeps tech', () => {
  const post = (description: string, topics: string[] = []): FeedItem => ({
    id: description, title: 'User', url: `https://example.com/${description.length}`,
    source: 'mastodon', sourceLabel: 'Mastodon', description,
    publishedAt: NOW, points: 100, topics,
  });
  // Tightened (Jarvis final retest, ~4/10 non-tech): hashtag, or 2+
  // distinct tech keywords, or fosstodon author + 1 keyword. One weak
  // keyword alone no longer passes.
  assert.equal(isTechMastodonPost(post('New Linux kernel release is out')), true);
  assert.equal(isTechMastodonPost(post('My comic about a fennec fox')), false);
  assert.equal(isTechMastodonPost(post('Micro-fiction: she said daily prayers')), false);
  assert.equal(isTechMastodonPost(post('Hello world', ['opensource'])), true);
  assert.equal(isTechMastodonPost(post('I love this app')), false);
  assert.equal(isTechMastodonPost(post('AI is amazing')), false);
  assert.equal(
    isTechMastodonPost({ ...post('AI is amazing'), domain: 'fosstodon.org' }),
    true
  );
  assert.equal(
    isTechMastodonPost({ ...post('Nice sunset photo'), domain: 'fosstodon.org' }),
    false
  );
  const filtered = filterTechMastodonPosts([
    post('AI chip designs keep improving'), post('Cute cat photo'), post('Rust programming tips'),
  ]);
  assert.equal(filtered.length, 2);
});

test('mergeTechHashtags supplements trending with curated by uses, dedupes', () => {
  const tag = (name: string, uses: number) => ({ name, url: `https://mastodon.social/tags/${name}`, uses });
  const merged = mergeTechHashtags([tag('Citrix', 50)], [tag('AI', 988), tag('Linux', 453), tag('citrix', 10)]);
  assert.deepEqual(merged.map((t) => t.name), ['Citrix', 'AI', 'Linux']);
  // Weak trending day (4 tags, as in AHMED's video): curated fills to 8,
  // trending first, then curated by real uses.
  const trending = [tag('PixelfedEveryColor', 44), tag('citrix', 13), tag('LibreOffice', 5)];
  const curated = [
    tag('Linux', 453), tag('AI', 988), tag('OpenSource', 700),
    tag('Cybersecurity', 752), tag('Android', 300), tag('Python', 200),
    tag('Programming', 150), tag('WebDev', 100), tag('MachineLearning', 90),
    tag('RustLang', 80),
  ];
  const filled = mergeTechHashtags(trending, curated);
  assert.equal(filled.length, 8);
  assert.deepEqual(
    filled.map((t) => t.name),
    ['PixelfedEveryColor', 'citrix', 'LibreOffice', 'AI', 'Cybersecurity', 'OpenSource', 'Linux', 'Android']
  );
});

test('selectTodaysTop5 excludes >48h and off-topic HN; relevance check', () => {
  assert.equal(isAiTechRelevant({ title: 'US airstrikes in Cuba', description: '' }), false);
  assert.equal(isAiTechRelevant({ title: 'New AI chip from Nvidia', description: '' }), true);
  const items = [
    newsItem('tc1', 'techcrunch', 1), newsItem('tc2', 'techcrunch', 2),
    newsItem('vg1', 'verge', 3), newsItem('vb1', 'venturebeat', 4),
    newsItem('hn-off', 'hackernews', 5, { points: 900, comments: 800, title: 'US airstrikes in Cuba', description: '' }),
    newsItem('hn-ai', 'hackernews', 6, { points: 100, comments: 50, title: 'Open source LLM released' }),
    newsItem('stale', 'verge', 72),
  ];
  const top = selectTodaysTop5(items, NOW);
  assert.equal(top.length, 5);
  assert.ok(!top.some((i) => i.id === 'hn-off'));
  assert.ok(!top.some((i) => i.id === 'stale'));
  assert.ok(top.some((i) => i.id === 'hn-ai'));
});

test('findHnDiscussion Lot 2: similar headlines match, unrelated do not', () => {
  const verge = newsItem('v1', 'verge', 2, {
    title: "Google's Gemini 3 leak reveals a new AI model",
    url: 'https://www.theverge.com/news/gemini-3-leak?utm_source=rss',
  });
  const hnSimilar = newsItem('hn-ai:999', 'hackernews', 3, {
    title: 'Gemini 3 leak shows Google new model',
    url: 'https://example.com/gemini',
  });
  const hnUnrelated = newsItem('hn-ai:111', 'hackernews', 3, {
    title: 'Show HN: a tiny Rust database engine',
    url: 'https://example.com/db',
  });
  assert.equal(findHnDiscussion(verge, [hnUnrelated, hnSimilar])?.id, 'hn-ai:999');
  assert.equal(findHnDiscussion(verge, [hnUnrelated]), undefined);
  assert.ok(titleSimilarity(verge.title, hnSimilar.title) >= 0.55);
  assert.equal(titleSimilarity(verge.title, hnUnrelated.title), 0);
});

test('canonicalStoryUrl strips scheme, www, utm, amp, trailing slash', () => {
  assert.equal(
    canonicalStoryUrl('http://www.theverge.com/news/story/?utm_source=x'),
    canonicalStoryUrl('https://theverge.com/news/story/amp')
  );
  assert.equal(
    canonicalStoryUrl('https://example.com/a.html'),
    canonicalStoryUrl('https://www.example.com/a/')
  );
});

test('isFilteredTheme final retest: executor/IPA/Adobe/premium equivalents, legit survivors', () => {
  const base = ghRepo('dev', 'tool', 10, 1);
  for (const item of [
    { ...base, title: 'dev/luna-executor', description: 'Roblox executor with lua scripts' },
    { ...base, title: 'dev/wave', description: 'Best executor for Roblox, script hub included' },
    { ...base, title: 'dev/hermes', description: 'Decrypt IPA files on device' },
    { ...base, title: 'dev/hermes-decrypter', description: 'IPA decrypter tool' },
    { ...base, title: 'dev/adobe-photoshop-2026', description: 'Free download full version' },
    { ...base, title: 'dev/premiere-pro-crack', description: 'Adobe Premiere cracked' },
    { ...base, title: 'dev/spotify-premium-mod', description: 'Premium unlocked' },
    { ...base, title: 'dev/premium-app-downloader', description: 'Download premium apps free' },
    { ...base, title: 'dev/windows-activator', description: 'KMS activator for Windows and Office' },
    { ...base, title: 'dev/office-keygen', description: 'Microsoft Office keygen' },
    { ...base, description: 'Cracked software free download' },
  ]) assert.equal(isFilteredTheme(item), true, item.title + item.description);
  for (const item of [
    { ...base, title: 'dev/premium-ui-kit', description: 'Premium components' },
    { ...base, title: 'dev/premium-app-template', description: 'Premium app template with UI kit' },
    { ...base, title: 'dev/task-executor', description: 'Async task executor for Rust' },
    { ...base, title: 'dev/adobe-photoshop-plugin', description: 'Photoshop plugin for batch export' },
    { ...base, title: 'dev/windows-notes-app', description: 'A premium Windows app built with Rust' },
    { ...base, title: 'dev/bundle-activator', description: 'OSGi bundle activator utilities' },
    { ...base, description: 'Decrypt your own backups locally' },
    { ...base, description: 'Password cracking research with hashcat' },
  ]) assert.equal(isFilteredTheme(item), false, item.title + item.description);
});

test('collapseFarmedClusters final retest: varied first words, topic+language signature', () => {
  // Live-cluster shape: descriptions differ in their first words (old
  // single-fingerprint grouping never reached 3), names differ, but
  // stars ~207 identical, created same 2 days, same language+topic.
  const cluster = [207, 207, 208, 206].map((stars, i) => ({
    ...ghRepo(`farm${i}`, `agent-thing-${i}`, stars, 2),
    description: [
      'Fast autonomous agents for your workflow',
      'Build autonomous agents for any workflow',
      'Simple autonomous agents for daily workflow',
      'Modern autonomous agents for team workflow',
    ][i],
    language: 'Python',
    topics: ['ai-agents'],
  }));
  const result = collapseFarmedClusters(cluster);
  assert.equal(result.length, 2);
  // Legit similars: same topic/language but stars far apart -> untouched.
  const legit = [207, 900, 3000].map((stars, i) => ({
    ...ghRepo(`real${i}`, `agent-lib-${i}`, stars, 2),
    description: 'Agent library for Python developers',
    language: 'Python',
    topics: ['ai-agents'],
  }));
  assert.equal(collapseFarmedClusters(legit).length, 3);
  // Same stars/topic/language but created months apart -> untouched.
  const old = [207, 207, 207].map((stars, i) => ({
    ...ghRepo(`old${i}`, `agent-old-${i}`, stars, 2 + i * 60),
    description: 'Agent library for Python developers',
    language: 'Python',
    topics: ['ai-agents'],
  }));
  assert.equal(collapseFarmedClusters(old).length, 3);
});

test('findHnDiscussion final retest: looser distinctive match, generic overlap rejected', () => {
  const sony = newsItem('s1', 'techcrunch', 2, {
    title: 'Sony unveils a new PlayStation AI chip for consoles',
    url: 'https://techcrunch.com/sony-chip/',
  });
  const hnSony = newsItem('hn-front:42', 'hackernews', 3, {
    title: 'Sony launches PlayStation chip with AI upscaling',
    url: 'https://example.com/sony',
  });
  assert.equal(findHnDiscussion(sony, [hnSony])?.id, 'hn-front:42');
  // Generic-only overlap (brand + launch verb) is not the same story.
  const iphone = newsItem('s2', 'verge', 2, {
    title: 'Apple launches a new iPhone with a brighter display',
    url: 'https://theverge.com/iphone/',
  });
  const hnMac = newsItem('hn-front:43', 'hackernews', 3, {
    title: 'Apple launches a new MacBook with a faster chip',
    url: 'https://example.com/macbook',
  });
  assert.equal(findHnDiscussion(iphone, [hnMac]), undefined);
});

test('selectTodaysTop5 dedupes same story from two sources by title similarity', () => {
  const items = [
    newsItem('tc-sony', 'techcrunch', 1, {
      title: 'Sony unveils a new PlayStation AI chip for consoles',
    }),
    newsItem('vg-sony', 'verge', 1, {
      title: 'Sony launches PlayStation chip with AI upscaling',
    }),
    newsItem('vb1', 'venturebeat', 2, { title: 'OpenAI releases a smaller reasoning model' }),
    newsItem('tc2', 'techcrunch', 3, { title: 'Anthropic expands Claude to European teams' }),
    newsItem('vg2', 'verge', 4, { title: 'Gemini arrives in Chrome for everyone' }),
    newsItem('vb2', 'venturebeat', 5, { title: 'Nvidia data center revenue beats estimates' }),
  ];
  const top = selectTodaysTop5(items, NOW);
  assert.equal(top.length, 5);
  assert.equal(top.filter((i) => i.title.includes('Sony')).length, 1);
});

test('isFilteredTheme live retest: Adobe edition bait, GTA, unbound, rootkit; legit survivors', () => {
  const base = ghRepo('dev', 'tool', 10, 1);
  for (const item of [
    { ...base, title: 'dev/adobe-illustrator-professional' },
    { ...base, title: 'dev/adobe-indesign-unlimited' },
    { ...base, title: 'dev/illustrator-ultimate' },
    { ...base, title: 'dev/GTA-6-VODKA-BUILD' },
    { ...base, title: 'dev/gta-v-free-download' },
    { ...base, title: 'dev/workbuddy-unbound', description: 'AI work assistant without limits' },
    { ...base, title: 'dev/cx_rootkit' },
  ]) assert.equal(isFilteredTheme(item), true, item.title);
  for (const item of [
    { ...base, title: 'dev/adobe-photoshop-plugin', description: 'Professional Photoshop plugin for batch export' },
    { ...base, title: 'dev/photoshop-pro-presets', description: 'Presets for Photoshop' },
    { ...base, title: 'dev/gta-v-mod-tool', description: 'Modding tool for GTA V' },
    { ...base, title: 'dev/unbound', description: 'Validating recursive DNS resolver' },
    { ...base, title: 'dev/rootkit-detector', description: 'Rootkit detection and defense scanner' },
    { ...base, title: 'dev/rootkit-hunter', description: 'Forensic rootkit scanner for Linux' },
  ]) assert.equal(isFilteredTheme(item), false, item.title);
});

test('collapseFarmedClusters live retest: What-is-X clone skeleton collapses to 2', () => {
  // ~204-208 stars, templated "What is X?" descriptions where only the
  // product name changes, creation spread over ~3 weeks.
  const clones = [
    ['alpha', 'AlphaFlow', 204, 2], ['beta', 'BetaMind', 206, 9],
    ['gamma', 'GammaWorks', 208, 16], ['delta', 'DeltaPilot', 205, 21],
    ['eps', 'EpsilonAI', 207, 5],
  ].map(([owner, name, stars, age]) => ({
    ...ghRepo(owner as string, name as string, stars as number, age as number),
    description: `What is ${name}? ${name} is a powerful platform that helps teams automate everyday work with smart tools and simple setup`,
    language: 'TypeScript',
    topics: ['ai-tools'],
  }));
  const result = collapseFarmedClusters(clones);
  assert.equal(result.length, 2);
  // Legit similars: three real linters, similar stars/age, but genuinely
  // different descriptions — untouched.
  const linters = [
    { ...ghRepo('real1', 'swiftlint-pro', 205, 3), description: 'Lint Swift code style and conventions in Xcode projects', language: 'Swift', topics: ['linter'] },
    { ...ghRepo('real2', 'pylint-helper', 207, 4), description: 'Check Python code for errors and enforce a coding standard', language: 'Python', topics: ['linter'] },
    { ...ghRepo('real3', 'css-checker', 206, 5), description: 'Validate CSS stylesheets and catch broken selectors early', language: 'JavaScript', topics: ['linter'] },
  ];
  assert.equal(collapseFarmedClusters(linters).length, 3);
});

test('single-category assignment: clear winner drops elsewhere, cross-platform stays', () => {
  // gflow4ai shape: AI workflow tool carrying a windows topic.
  const gflow = {
    ...ghRepo('dev', 'gflow4ai', 900, 3),
    description: 'AI agent workflow automation with LLM prompts',
    topics: ['windows', 'ai-tools', 'ai-agents'],
  };
  assert.equal(belongsToCategory(gflow, 'ai'), true);
  assert.equal(belongsToCategory(gflow, 'windows'), false);
  // blood-* shape: a programming language/compiler tagged everywhere.
  const blood = {
    ...ghRepo('blood-lang', 'blood', 1100, 4),
    description: 'A new programming language and compiler with a fast terminal REPL',
    topics: ['android', 'ai', 'developer-tools', 'cli'],
  };
  assert.equal(belongsToCategory(blood, 'coding'), true);
  assert.equal(belongsToCategory(blood, 'android'), false);
  assert.equal(belongsToCategory(blood, 'ai'), false);
  // PocketNT shape: genuinely both — close scores, stays in both.
  const pocket = {
    ...ghRepo('everettjf', 'PocketNT', 2300, 3),
    description: 'Run Windows programs on Android without a virtual machine',
    topics: ['android', 'windows', 'arm64'],
  };
  assert.equal(belongsToCategory(pocket, 'android'), true);
  assert.equal(belongsToCategory(pocket, 'windows'), true);
  // Plain category members are untouched; weak-signal repos stay.
  const androidApp = {
    ...ghRepo('dev', 'notes', 300, 2),
    description: 'Android notes app with Jetpack Compose',
    topics: ['android', 'kotlin'],
    language: 'Kotlin',
  };
  assert.equal(belongsToCategory(androidApp, 'android'), true);
  const osRepo = {
    ...ghRepo('dev', 'myos', 400, 5),
    description: 'A hobby operating system kernel written in Rust',
    topics: ['operating-system', 'kernel'],
  };
  assert.equal(belongsToCategory(osRepo, 'os'), true);
  assert.ok(scoreRepoCategories(gflow).ai > scoreRepoCategories(gflow).windows);
  // rankGitHubRepos applies it when a category is given.
  const rankedWindows = rankGitHubRepos([gflow, pocket], 'new', NOW, 'windows');
  assert.deepEqual(rankedWindows.map((i) => i.title), ['everettjf/PocketNT']);
});

test('selectTodaysTop5 live retest: non-AI from any source out, loose same-story pair deduped', () => {
  assert.equal(isTop5Relevant({ title: 'Apple TV+ cancels its flagship drama series', description: '' }), false);
  assert.equal(isTop5Relevant({ title: 'Netflix app gets a new home screen', description: '' }), false);
  assert.equal(isTop5Relevant({ title: 'Sony PlayStation chip uses AI upscaling', description: '' }), true);
  const items = [
    newsItem('vg-tv', 'verge', 1, { title: 'Apple TV+ cancels its flagship drama series', description: 'The streamer ends the show after three seasons' }),
    // Same story, headlines drifted further than the old 0.45 rule.
    newsItem('tc-sony', 'techcrunch', 1, { title: 'Sony confirms PlayStation handheld with AI upscaling chip inside', description: '' }),
    newsItem('vg-sony', 'verge', 2, { title: 'PlayStation handheld leak points to Sony AI upscaling', description: '' }),
    newsItem('vb1', 'venturebeat', 2, { title: 'OpenAI releases a smaller reasoning model', description: '' }),
    newsItem('tc2', 'techcrunch', 3, { title: 'Anthropic expands Claude to European teams', description: '' }),
    newsItem('vg2', 'verge', 4, { title: 'Gemini arrives in Chrome for everyone', description: '' }),
    newsItem('vb2', 'venturebeat', 5, { title: 'Nvidia data center revenue beats estimates', description: '' }),
  ];
  const top = selectTodaysTop5(items, NOW);
  assert.equal(top.length, 5);
  assert.ok(!top.some((i) => i.id === 'vg-tv'));
  assert.equal(top.filter((i) => i.title.includes('PlayStation')).length, 1);
});

test('small lot 30 Dec: rootkit exemption narrowed, premium-free pitch, survivors', () => {
  const base = ghRepo('dev', 'tool', 10, 1);
  for (const item of [
    // Anti-cheat-bypass pitch: bare "anti" no longer exempts a rootkit.
    { ...base, title: 'dev/cx_rootkit', description: 'Anti-cheat bypass rootkit, undetected scan evasion' },
    { ...base, title: 'dev/cxrootkit', description: 'Kernel rootkit for game cheating' },
    { ...base, title: 'dev/1-wave', description: 'Watch movies and series premium free in HD' },
    { ...base, title: 'dev/1-play', description: 'Premium free streaming app, download now' },
  ]) assert.equal(isFilteredTheme(item), true, item.title);
  for (const item of [
    { ...base, title: 'dev/rootkit-detector', description: 'Rootkit detection and defense scanner' },
    { ...base, title: 'dev/anti-rootkit', description: 'Anti-rootkit scanner for Linux' },
    { ...base, title: 'dev/notes', description: 'Open source notes app; all premium features are free and self-hosted' },
    { ...base, title: 'dev/saas-kit', description: 'Premium free tier for small teams' },
  ]) assert.equal(isFilteredTheme(item), false, item.title);
});

test('small lot 30 Dec: stricter one-category, foreign-platform drops, PocketNT stays', () => {
  const base = ghRepo('dev', 'tool', 100, 2);
  // Windows SSH client with a stuffed android topic: out of Android.
  const winSsh = { ...base, title: 'dev/win-ssh', description: 'SSH client for Windows with terminal tabs', topics: ['windows', 'android'] };
  assert.equal(belongsToCategory(winSsh, 'android'), false);
  assert.equal(belongsToCategory(winSsh, 'windows'), true);
  // macOS/Linux repo in Android.
  const macLinux = { ...base, title: 'dev/menubar', description: 'Menu bar app for macOS and Linux', topics: ['android', 'macos', 'linux'] };
  assert.equal(belongsToCategory(macLinux, 'android'), false);
  // Apple toolchain in Windows.
  const appleTool = { ...base, title: 'dev/xctool', description: 'Apple developer toolchain helpers for macOS and Xcode', topics: ['windows', 'xcode', 'developer-tools'] };
  assert.equal(belongsToCategory(appleTool, 'windows'), false);
  // cancut shape: AI video editor tagged android+windows+ai.
  const cancut = { ...base, title: 'dev/cancut', description: 'AI video editor for Android with LLM captions', topics: ['android', 'windows', 'ai-tools'] };
  assert.equal(belongsToCategory(cancut, 'windows'), false);
  // PocketNT cross-platform exception unchanged.
  const pocket = { ...base, title: 'everettjf/PocketNT', description: 'Run Windows programs on Android without a virtual machine', topics: ['android', 'windows', 'arm64'] };
  assert.equal(belongsToCategory(pocket, 'android'), true);
  assert.equal(belongsToCategory(pocket, 'windows'), true);
  // Custom OS protection: weak-signal OS repo stays.
  const osRepo = { ...base, title: 'dev/myos', description: 'A hobby operating system kernel in Rust', topics: ['operating-system', 'kernel', 'cli'] };
  assert.equal(belongsToCategory(osRepo, 'os'), true);
});

test('small lot 30 Dec: Top 5 entity dedupe (Alexandr Wang pair) + tighter relevance', () => {
  // Partly-non-AI: entertainment title with incidental AI in description.
  assert.equal(isTop5Relevant({ title: 'PlayStation game release date announced', description: 'The studio used AI tools in development' }), false);
  assert.equal(isTop5Relevant({ title: 'Flagship drama series cancelled after three seasons', description: 'An AI subplot divided fans' }), false);
  assert.equal(isTop5Relevant({ title: 'Streaming service raises prices again', description: 'AI recommendations get a refresh' }), false);
  assert.equal(isTop5Relevant({ title: 'Android update rolls out to Pixel phones', description: 'New AI features for notifications' }), true);
  assert.equal(isTop5Relevant({ title: 'Celebrity chef opens a new restaurant', description: 'AI-generated menu photos' }), false);
  const items = [
    newsItem('tc-wang', 'techcrunch', 1, { title: 'Meta hires Alexandr Wang to lead its superintelligence AI lab', description: '' }),
    newsItem('vg-wang', 'verge', 2, { title: 'Alexandr Wang will run a new AI team inside Meta', description: '' }),
    newsItem('vb1', 'venturebeat', 2, { title: 'OpenAI releases a smaller reasoning model', description: '' }),
    newsItem('tc2', 'techcrunch', 3, { title: 'Anthropic expands Claude to European teams', description: '' }),
    newsItem('vg2', 'verge', 4, { title: 'Gemini arrives in Chrome for everyone', description: '' }),
    newsItem('vb2', 'venturebeat', 5, { title: 'Nvidia data center revenue beats estimates', description: '' }),
  ];
  const top = selectTodaysTop5(items, NOW);
  assert.equal(top.length, 5);
  assert.equal(top.filter((i) => i.title.includes('Alexandr Wang')).length, 1);
  assert.equal(top[0].id, 'tc-wang'); // higher-ranked copy kept
});

test('last targeted lot 30 Dec: Premium edition pitch, apple toolchain, PocketNT restored', () => {
  const base = ghRepo('dev', 'tool', 100, 2);
  // Real descriptions/topics from GitHub (checked 30 Dec): no "free"
  // word, open-source topic — the old premium-free pitch never fired.
  for (const item of [
    { ...base, title: 'xskysharma/1-wave', description: '1-wave 2.0.21 Premium: all your music in one app, without ads and without an account, by Aakash Sharma. Android, Android TV, Windows and Linux, with lossless files, USB DAC output and downloads.', topics: ['android', 'open-source', 'youtube-music', 'windows'] },
    { ...base, title: 'xskysharma/1-play', description: '1-play 3.0.11 Premium: a new home for YouTube by Aakash Sharma. BBM-Tube is now 1-play. Android, Android TV, Windows and Linux, without an account, with downloads and picture-in-picture.', topics: ['android', 'open-source', 'youtube-client', 'windows'] },
  ]) assert.equal(isFilteredTheme(item), true, item.title);
  for (const item of [
    // SaaS premium plan: no media context.
    { ...base, title: 'dev/saas', description: 'Premium: unlimited projects and priority support for teams' },
    // Open-source music player without the Premium edition pitch.
    { ...base, title: 'dev/wave-player', description: 'Open source music player for Android, no ads, works offline', topics: ['android', 'open-source', 'music-player'] },
  ]) assert.equal(isFilteredTheme(item), false, item.title);

  // apple-cross-action real shape: "native Windows" host mention kept
  // it in Windows; Apple-primary name + Apple platform topics drop it.
  const appleCross = { ...base, title: 'ShintoKosei/apple-cross-action', description: 'Zero-Mac, zero-Xcode 5-OS Apple toolchain (macOS, iOS/iPadOS, watchOS, tvOS, visionOS) across Linux, native Windows, WSL2, Android Termux', topics: ['codesign', 'ios', 'ipados', 'macos', 'swift', 'swiftui', 'visionos', 'windows'] };
  assert.equal(belongsToCategory(appleCross, 'windows'), false);
  // Windows client FOR an Apple service survives.
  const appleMusicWin = { ...base, title: 'dev/apple-music-windows-client', description: 'Windows desktop client for Apple Music', topics: ['windows', 'windows-app'] };
  assert.equal(belongsToCategory(appleMusicWin, 'windows'), true);

  // PocketNT real topics: windows-11/windows-on-arm partials used to
  // stack until Windows outscored Android. Both lists again.
  const pocket = { ...base, title: 'everettjf/PocketNT', description: "Run Windows programs on Android without a virtual machine: ARM64 natively, x64 and 32-bit x86 with Windows' own translator. A user-mode NT kernel.", topics: ['android', 'arm64', 'compatibility-layer', 'direct3d', 'emulation', 'kernel', 'nt-kernel', 'vulkan', 'windows', 'windows-11', 'windows-on-arm', 'x64', 'x86'] };
  assert.equal(belongsToCategory(pocket, 'android'), true);
  assert.equal(belongsToCategory(pocket, 'windows'), true);
});

test('last targeted lot 30 Dec: blood name-family burst capped, established react family untouched', () => {
  // Multi-owner burst, varied stars, created within days, ecosystem
  // named in descriptions — the real blood* shape.
  const blood = [
    ['erkamyaman', 'blood-native', 641, 4, 'Build native iOS and Android apps in Blood with Expo'],
    ['bikinmotion', 'bloodmotion', 324, 2, 'HTML to video engine written in blood language'],
    ['lusor-ai', 'blood-phone', 243, 2, 'Pure-Blood mobile phone CLI and MCP server'],
    ['Mail-0', 'BloodUI', 205, 2, 'GPUI replicated in Bloodlang with full parity'],
    ['UrosNikolic', 'bloodql', 375, 5, 'The fastest open source database GUI, built with Blood'],
    ['awesamarth', 'bloodify', 398, 1, 'Spotify rebuilt from scratch in Blood'],
  ].map(([owner, name, stars, age, description]) => ({
    ...ghRepo(owner as string, name as string, stars as number, age as number),
    description: description as string,
  }));
  const capped = capReposPerNameFamily(blood, 2, NOW);
  assert.equal(capped.length, 2);
  assert.deepEqual(capped.map((i) => i.title), ['erkamyaman/blood-native', 'bikinmotion/bloodmotion']);
  // Established prefix family: created years apart — never a burst.
  const react = [
    ['remix-run', 'react-router', 50000, 1500],
    ['tanstack', 'react-table', 25000, 1200],
    ['tanstack', 'react-query', 40000, 900],
    ['facebook', 'react-native', 120000, 2000],
  ].map(([owner, name, stars, age]) => ({
    ...ghRepo(owner as string, name as string, stars as number, age as number),
    description: 'React library for the web',
  }));
  assert.equal(capReposPerNameFamily(react, 2, NOW).length, 4);
  // Small family (<4) untouched even if recent.
  assert.equal(capReposPerNameFamily(blood.slice(0, 3), 2, NOW).length, 3);
  // Pipeline applies it.
  const ranked = rankGitHubRepos(blood, 'new', NOW);
  assert.equal(ranked.filter((i) => /blood/i.test(i.title)).length, 2);
});

test('Lot 3: parseGitHubRepos keeps license/pushed/issues/archived from search payload', () => {
  const repos = parseGitHubRepos(
    {
      items: [
        {
          id: 1,
          full_name: 'dev/tool',
          html_url: 'https://github.com/dev/tool',
          description: 'A tool',
          stargazers_count: 500,
          forks_count: 40,
          language: 'Rust',
          topics: ['cli'],
          created_at: '2026-12-01T00:00:00Z',
          pushed_at: '2026-12-30T00:00:00Z',
          open_issues_count: 17,
          archived: false,
          license: { spdx_id: 'Apache-2.0', name: 'Apache License 2.0' },
          owner: { login: 'dev' },
        },
        {
          id: 2,
          full_name: 'dev/old',
          html_url: 'https://github.com/dev/old',
          description: 'Old',
          stargazers_count: 300,
          forks_count: 10,
          created_at: '2026-12-01T00:00:00Z',
          pushed_at: '2025-01-01T00:00:00Z',
          archived: true,
          license: { spdx_id: 'NOASSERTION' },
          owner: { login: 'dev' },
        },
      ],
    },
    'active'
  );
  assert.equal(repos[0].license, 'Apache-2.0');
  assert.equal(repos[0].openIssues, 17);
  assert.equal(repos[0].archived, undefined);
  assert.ok((repos[0].pushedAt ?? 0) > 0);
  assert.equal(repos[1].license, undefined); // NOASSERTION is not a license
  assert.equal(repos[1].archived, true);
});

test('Lot 3: maintenanceSignal + repoLevel are conservative', async () => {
  const { maintenanceSignal, repoLevel } = await import('./feeds');
  const now = Date.UTC(2027, 0, 1);
  assert.equal(maintenanceSignal({ pushedAt: now - 5 * 86_400_000 }, now), 'active');
  assert.equal(maintenanceSignal({ pushedAt: now - 200 * 86_400_000 }, now), 'quiet');
  assert.equal(maintenanceSignal({ archived: true, pushedAt: now }, now), 'archived');
  assert.equal(maintenanceSignal({}, now), null);
  assert.equal(
    repoLevel({ title: 'a/b', description: 'A beginner-friendly tutorial', topics: [] }),
    'beginner'
  );
  assert.equal(repoLevel({ title: 'a/b', description: 'fast', topics: ['kernel'] }), 'advanced');
  assert.equal(repoLevel({ title: 'a/b', description: 'A normal app', topics: ['android'] }), null);
});
