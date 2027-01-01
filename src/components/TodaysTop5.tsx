import { ChevronDown, Flame, GraduationCap, Sparkles, Star } from 'lucide-react';
import { useState } from 'react';
import type { FeedItem } from '../types';
import { formatCompactNumber, formatRelativeTime } from '../utils/format';
import { SOURCE_STYLES } from '../utils/colors';
import { pickLearnToday } from '../services/briefing';

interface TodaysTop5Props {
  items: FeedItem[];
  nowMs: number;
  /** Daily briefing (Lot 4): trending repos from already-fetched data. */
  trendingRepos?: FeedItem[];
  /** Optional AI intro; resolves to text, 'not_configured', or null. */
  onAiIntro?: () => Promise<string | 'not_configured' | null>;
}

function summaryLine(item: FeedItem): string {
  if (item.description.trim()) return item.description.trim();
  const bits: string[] = [];
  if ((item.points ?? 0) > 0) bits.push(`${formatCompactNumber(item.points ?? 0)} points`);
  if ((item.comments ?? 0) > 0) bits.push(`${formatCompactNumber(item.comments ?? 0)} comments`);
  if (bits.length > 0) return `${bits.join(' · ')} on ${item.sourceLabel}`;
  return item.domain ?? item.sourceLabel;
}

export function TodaysTop5({ items, nowMs, trendingRepos = [], onAiIntro }: TodaysTop5Props) {
  const [aiIntro, setAiIntro] = useState<string | 'loading' | 'not_configured' | null>(null);
  const [open, setOpen] = useState(true);
  if (items.length === 0) return null;

  return (
    <section
      aria-label="Daily briefing"
      className="mb-5 rounded-2xl border border-[var(--accent)]/30 bg-[var(--surface)]"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-2xl px-4 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--text)]">
          <Flame className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          Daily briefing · Top 5
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[var(--text-2)] transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      {open && (
        <ol className="divide-y divide-[var(--border)]/70 border-t border-[var(--border)]/70">
          {items.map((item, index) => {
            const age = formatRelativeTime(item.publishedAt, nowMs);
            return (
              <li key={item.id}>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-start gap-3 px-4 py-2.5 transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
                >
                  <span
                    className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)]/14 font-mono text-xs font-bold tabular-nums text-[var(--accent)]"
                    aria-hidden="true"
                  >
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span title={item.title} className="block break-words line-clamp-2 text-sm font-semibold leading-snug text-[var(--text)] group-hover:text-[var(--accent)]">
                      {item.title}
                    </span>
                    <span className="mt-0.5 block truncate text-[13px] leading-snug text-[var(--text-soft)]">
                      {summaryLine(item)}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-[12.5px] tabular-nums text-[var(--text-2)]">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: SOURCE_STYLES[item.source].dotColor }}
                        aria-hidden="true"
                      />
                      <span className="font-semibold">{item.sourceLabel}</span>
                      {age ? <span>· {age}</span> : null}
                    </span>
                  </span>
                </a>
              </li>
            );
          })}
        </ol>
      )}
      {open && (trendingRepos.length > 0 || onAiIntro) && (
        <div className="space-y-3 border-t border-[var(--border)]/70 px-4 py-3">
          {onAiIntro && aiIntro === null && (
            <button
              type="button"
              onClick={() => {
                setAiIntro('loading');
                void onAiIntro().then((text) => setAiIntro(text));
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-[12.5px] font-semibold text-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              AI intro for today
            </button>
          )}
          {aiIntro === 'loading' && (
            <p role="status" className="text-[13px] text-[var(--text-2)]">Writing today&rsquo;s intro…</p>
          )}
          {aiIntro === 'not_configured' && (
            <p className="text-[13px] leading-snug text-[var(--text-2)]">
              AI intro is built but dormant — it switches on when a GEMINI_API_KEY is added in
              Vercel. The briefing above works without it.
            </p>
          )}
          {typeof aiIntro === 'string' && aiIntro !== 'loading' && aiIntro !== 'not_configured' && (
            <p className="text-sm leading-relaxed text-[var(--text-soft)]">{aiIntro}</p>
          )}
          {trendingRepos.length > 0 && (
            <div>
              <h3 className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[var(--text)]">
                <Star className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                Trending repos
              </h3>
              <ul className="mt-1.5 space-y-1">
                {trendingRepos.slice(0, 3).map((repo) => (
                  <li key={repo.id}>
                    <a
                      href={repo.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[13.5px] font-medium text-[var(--text)] hover:text-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                    >
                      {repo.title}
                      <span className="font-normal text-[var(--text-2)]">
                        {repo.language ? ` · ${repo.language}` : ''} · {formatCompactNumber(repo.stars ?? 0)} stars
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(() => {
            const learn = pickLearnToday(items, trendingRepos, nowMs);
            if (!learn) return null;
            return (
              <div>
                <h3 className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[var(--text)]">
                  <GraduationCap className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                  One thing to learn today
                </h3>
                <p className="mt-1 text-[13.5px] leading-snug text-[var(--text-soft)]">
                  <span className="font-semibold text-[var(--text)]">{learn.title}.</span> {learn.detail}{' '}
                  {learn.url && (
                    <a
                      href={learn.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[var(--accent)] underline"
                    >
                      Open
                    </a>
                  )}
                </p>
              </div>
            );
          })()}
        </div>
      )}
    </section>
  );
}
