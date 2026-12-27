// Server-side RSS proxy for PulseAI's AI News sources.
//
// The client used to rely on the free rss2json converter, which
// intermittently failed per publisher ("Could not reach TechCrunch /
// VentureBeat", 27 Dec 2026) and rate-limits keyless use. Fetching the
// feeds here, on Vercel, removes that dependency: the web app and the
// Android APK both call this endpoint and parse the XML themselves.
// Only the three known feeds are proxied (no open proxy).
const FEEDS = {
  techcrunch: [
    'https://techcrunch.com/category/artificial-intelligence/feed/',
    // Fallback if the AI-category feed is unreachable upstream.
    'https://techcrunch.com/feed/',
  ],
  verge: ['https://www.theverge.com/rss/ai-artificial-intelligence/index.xml'],
  venturebeat: [
    'https://venturebeat.com/category/ai/feed/',
    // VentureBeat intermittently refuses the category feed upstream
    // (worked in one retest, failed twice in another, 27 Dec 2026).
    'https://venturebeat.com/feed/',
  ],
};

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const urls = FEEDS[req.query?.source];
  if (!urls) {
    res.status(400).json({ error: 'Unknown source' });
    return;
  }
  let lastStatus = 502;
  // Two passes: upstream refusals are intermittent, a retry often lands.
  for (const url of [...urls, ...urls]) {
    try {
      const upstream = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; PulseAI/1.0; +https://pulseai-phi-seven.vercel.app)',
          Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml',
        },
        signal: AbortSignal.timeout(10000),
      });
      if (!upstream.ok) {
        lastStatus = upstream.status;
        continue;
      }
      const xml = await upstream.text();
      if (!xml.includes('<item') && !xml.includes('<entry')) {
        lastStatus = 502;
        continue;
      }
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=1800');
      res.status(200).send(xml);
      return;
    } catch {
      lastStatus = 502;
    }
  }
  res.status(502).json({ error: `Upstream feed unreachable (${lastStatus})` });
}
