import { ExternalLink, Sparkles, X } from 'lucide-react';
import { useEffect } from 'react';
import type { FeedItem } from '../types';
import type { SummaryResult } from '../services/summarize';

interface SummarySheetProps {
  item: FeedItem;
  result: SummaryResult | 'loading';
  onClose: () => void;
}

/**
 * AI summary sheet (Lot 4). Grounded in title+snippet only — the
 * disclaimer is always shown, and the original article is one tap
 * away. When the server has no GEMINI_API_KEY yet, this explains the
 * dormant state instead of erroring.
 */
export function SummarySheet({ item, result, onClose }: SummarySheetProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`AI summary: ${item.title}`}
      onClick={onClose}
    >
      <div
        className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[var(--border)] bg-[var(--surface)] p-5 pb-[calc(env(safe-area-inset-bottom)_+_20px)] sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <p className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--text)]">
            <Sparkles className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            AI summary
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close summary"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <h2 className="mt-2 break-words text-[15px] font-semibold leading-snug text-[var(--text)]">
          {item.title}
        </h2>
        <p className="mt-0.5 text-[12.5px] text-[var(--text-2)]">{item.sourceLabel}</p>

        {result === 'loading' && (
          <p role="status" className="mt-4 flex items-center gap-2 text-sm text-[var(--text-2)]">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--accent)]" aria-hidden="true" />
            Summarizing…
          </p>
        )}

        {result !== 'loading' && result.status === 'not_configured' && (
          <div className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-4 text-sm leading-relaxed text-[var(--text-2)]">
            AI summaries are built but not switched on yet — the server needs a
            <span className="font-mono text-[13px]"> GEMINI_API_KEY </span>
            in Vercel environment variables. Everything else in PulseAI works without it.
          </div>
        )}

        {result !== 'loading' && result.status === 'error' && (
          <p role="alert" className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-4 text-sm text-[var(--text-2)]">
            {result.message}
          </p>
        )}

        {result !== 'loading' && result.status === 'ok' && (
          <div className="mt-4 space-y-4 text-sm leading-relaxed text-[var(--text-soft)]">
            <p>{result.summary.short}</p>
            {result.summary.keyPoints.length > 0 && (
              <div>
                <h3 className="text-[13px] font-bold uppercase tracking-wide text-[var(--text)]">Key points</h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-5">
                  {result.summary.keyPoints.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              </div>
            )}
            {result.summary.whyItMatters && (
              <div>
                <h3 className="text-[13px] font-bold uppercase tracking-wide text-[var(--text)]">Why it matters</h3>
                <p className="mt-1">{result.summary.whyItMatters}</p>
              </div>
            )}
            {result.summary.beginner && (
              <div>
                <h3 className="text-[13px] font-bold uppercase tracking-wide text-[var(--text)]">In simple words</h3>
                <p className="mt-1">{result.summary.beginner}</p>
              </div>
            )}
            <p className="text-[12px] text-[var(--muted)]">
              Generated from the {result.summary.groundedIn === 'title-only' ? 'headline only' : 'headline and snippet'} —
              it may miss details from the full article.
              {result.cached ? ' (saved on this device)' : ''}
            </p>
          </div>
        )}

        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-5 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-[13px] font-semibold text-[var(--on-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          Read the original
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}
