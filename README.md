# PulseAI

AI news, trending GitHub projects and smart alerts in one app.
Mobile-first, installable PWA + Android APK (Capacitor), listed in the
Orion Store. Live: https://pulseai-phi-seven.vercel.app

## Tabs

- **AI News** — TechCrunch AI, The Verge AI, VentureBeat AI (RSS via the
  app's own `/api/rss` proxy) plus Hacker News AI stories. Today's Top 5,
  daily briefing, source chips, search.
- **Social** — Hacker News front page, DEV.to top articles, Mastodon
  trending tech.
- **GitHub** — Android, Windows, Custom OS, Coding Tools and AI Tools.
  New/Active, Today/Week/Month. Spam and farmed-star repos are filtered.
  Cards show stars, language, license, open issues, maintenance status
  and level (beginner-friendly/advanced) when the repo signals it.
- **Saved** — bookmarks stored on-device (works offline), search,
  export as JSON, interests picker, alerts settings.

## Features

- **AI summaries** — optional server-side Gemini summarizer
  (`api/summarize.js`). The key lives only in the `GEMINI_API_KEY`
  environment variable on Vercel; never in frontend code or the APK.
  Without it, the endpoint returns a clear `not_configured` response
  and the app keeps working. Summaries are grounded in the available
  headline/snippet and labelled as such.
- **Interests** — pick topics; matching stories/repos are boosted
  ("For you"), never hidden. Stored on-device only.
- **Smart notifications** — opt-in. Android: real system notifications
  (`@capacitor/local-notifications`), keyword alerts when the app checks
  feeds, quiet hours, and a scheduled 08:00 daily briefing that fires
  even when the app is closed. Web/PWA: Notification API. An alert is
  only marked delivered after the notification service confirms it.
- **Offline** — PWA service worker caches the app shell; saved items
  are local and open without a network connection. Feeds fall back to
  the last cached copy with a freshness label.

## Develop

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # unit tests (tsx --test)
npm run lint       # tsc --noEmit
```

`npm run build` runs the test suite first, then `vite build` — so CI
and Vercel deploys fail if tests fail.

## Android APK

Built by GitHub Actions (`.github/workflows/android.yml`): Capacitor
sync, release-signed, version `1.0.<run number>`. Releases are
published on GitHub; the Orion Store listing picks up the latest one.

## Environment variables (Vercel, server-side only)

| Name | Purpose |
|---|---|
| `GEMINI_API_KEY` | Enables AI summaries + briefing. Optional. |

Data sources: Hacker News, DEV.to, Mastodon, GitHub, TechCrunch,
The Verge, VentureBeat. No accounts, no tracking; preferences,
bookmarks and alerts stay on the device.
