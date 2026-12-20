# PulseAI

A personal dashboard for the latest AI news, social media trends, and the best
GitHub projects for Android and coding. Mobile-first, dark theme, installable
as a PWA. No backend, no API keys — everything is fetched client-side from
free public sources.

## Tabs

- **AI News** — TechCrunch AI, The Verge AI and VentureBeat AI RSS feeds,
  plus Hacker News AI stories, newest first.
- **Social Trends** — Hacker News front page, DEV.to top articles
  (ai / android / programming) and Mastodon trending hashtags and posts.
- **GitHub** — Android or Coding Tools, New (recently created) or Active
  (recently pushed, established) projects, Today / This Week / This Month,
  ranked by total stars in the period. Spam repos (fake stars, topic abuse)
  are filtered out.

## Develop

```bash
npm install
npm run dev
```

## Build

```bash
npm run build   # outputs dist/, deploy anywhere static (e.g. Vercel)
```

Data: Hacker News, DEV.to, Mastodon, GitHub, TechCrunch, The Verge, VentureBeat.
