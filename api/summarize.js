// AI summarizer endpoint for PulseAI (Lot 4, ChatGPT audit 1 Jan 2027).
//
// The Gemini API key lives ONLY in Vercel env (GEMINI_API_KEY) — never
// in frontend JS or the APK. Until AHMED adds it, this endpoint returns
// 503 { error: 'not_configured' } and the UI disables cleanly.
// GET  -> { configured: boolean } (cheap probe, leaks nothing)
// POST { title, description, url, source } -> grounded summary JSON.
// Summaries are grounded ONLY in the provided title+snippet; the prompt
// forbids inventing details and the UI discloses that limitation.

const MAX_TITLE = 300;
const MAX_DESCRIPTION = 2000;
const MAX_URL = 1000;

// Best-effort per-IP quota (serverless instances are ephemeral, so this
// is a speed bump against abuse, not a billing guarantee).
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = 30;
const hits = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= MAX_PER_WINDOW) {
    hits.set(ip, list);
    return true;
  }
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return false;
}

function clean(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (req.method === 'GET') {
    res.status(200).json({ configured: Boolean(apiKey) });
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }
  if (!apiKey) {
    res.status(503).json({
      error: 'not_configured',
      message: 'AI summaries are not configured yet (GEMINI_API_KEY missing on the server).',
    });
    return;
  }

  const ip = String(req.headers['x-forwarded-for'] ?? 'unknown').split(',')[0].trim();
  if (rateLimited(ip)) {
    res.status(429).json({ error: 'rate_limited', message: 'Too many summary requests, try later.' });
    return;
  }

  const body = typeof req.body === 'object' && req.body !== null ? req.body : {};
  const title = clean(body.title, MAX_TITLE);
  const description = clean(body.description, MAX_DESCRIPTION);
  const url = clean(body.url, MAX_URL);
  const source = clean(body.source, 80);
  if (!title) {
    res.status(400).json({ error: 'invalid_input', message: 'title is required' });
    return;
  }

  // Model IDs get retired; discover a live Flash model from the API
  // itself (using the server key) instead of hard-coding one that 404s.
  let model = process.env.GEMINI_MODEL || '';
  if (!model) {
    try {
      const listRes = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
        headers: { 'x-goog-api-key': apiKey },
        signal: AbortSignal.timeout(10000),
      });
      if (listRes.ok) {
        const list = await listRes.json();
        const candidates = (list.models ?? []).filter(
          (m) => (m.supportedGenerationMethods ?? []).includes('generateContent')
        );
        const flash = candidates.find((m) => /flash/i.test(m.name) && !/image|tts|audio|live/i.test(m.name));
        model = (flash ?? candidates[0])?.name?.replace(/^models\//, '') ?? '';
      }
    } catch { /* fall through to default below */ }
  }
  if (!model) model = 'gemini-2.5-flash';
  const prompt = [
    'You summarize a tech news item for the PulseAI app.',
    'Use ONLY the title and snippet below. Do NOT invent facts, numbers,',
    'names or quotes that are not in them. If the snippet is thin, say',
    'what is known and keep it short.',
    '',
    `Source: ${source || 'unknown'}`,
    `Title: ${title}`,
    `Snippet: ${description || '(no snippet available)'}`,
    '',
    'Reply with JSON only, exactly this shape:',
    '{"short":"2-3 sentence summary","keyPoints":["point 1","point 2","point 3"],',
    '"whyItMatters":"1-2 sentences","beginner":"plain-language explanation for a beginner, 2-3 sentences"}',
  ].join('\n');

  try {
    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.3,
            maxOutputTokens: 700,
            responseMimeType: 'application/json',
          },
        }),
        signal: AbortSignal.timeout(20000),
      }
    );
    if (!upstream.ok) {
      res.status(502).json({ error: 'upstream_error', message: `AI provider returned ${upstream.status}` });
      return;
    }
    const payload = await upstream.json();
    const text =
      payload?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      res.status(502).json({ error: 'bad_ai_response' });
      return;
    }
    const summary = {
      short: clean(parsed.short, 1200),
      keyPoints: Array.isArray(parsed.keyPoints)
        ? parsed.keyPoints.map((p) => clean(p, 300)).filter(Boolean).slice(0, 5)
        : [],
      whyItMatters: clean(parsed.whyItMatters, 800),
      beginner: clean(parsed.beginner, 1200),
      sourceUrl: url,
      groundedIn: description ? 'title+snippet' : 'title-only',
    };
    if (!summary.short) {
      res.status(502).json({ error: 'bad_ai_response' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(summary);
  } catch {
    res.status(502).json({ error: 'upstream_unreachable' });
  }
}
