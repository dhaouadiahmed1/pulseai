import { ChevronDown, Flame } from 'lucide-react';
import { useState } from 'react';
import type { FeedItem } from '../types';
import { formatCompactNumber, formatRelativeTime } from '../utils/format';
import { SOURCE_STYLES } from '../utils/colors';

interface TodaysTop5Props {
  items: FeedItem[];
  nowMs: number;
}

function summaryLine(item: FeedItem): string {
  if (item.description.trim()) return item.description.trim();
  const bits: string[] = [];
  if ((item.points ?? 0) > 0) bits.push(`${formatCompactNumber(item.points ?? 0)} points`);
  if ((item.comments ?? 0) > 0) bits.push(`${formatCompactNumber(item.comments ?? 0)} comments`);
  if (bits.length > 0) return `${bits.join(' · ')} on ${item.sourceLabel}`;
  return item.domain ?? item.sourceLabel;
}

export function TodaysTop5({ items, nowMs }: TodaysTop5Props) {
  const [open, setOpen] = useState(true);
  if (items.length === 0) return null;

  return (
    <section
      aria-label="Today's top 5"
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
          Today&rsquo;s top 5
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
    </section>
  );
}
