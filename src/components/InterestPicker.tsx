import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { INTERESTS } from '../services/interests';

interface InterestPickerProps {
  selected: string[];
  onChange: (ids: string[]) => void;
}

/**
 * Opt-in interests (Lot 2). Collapsed by default so feeds stay clean;
 * selected interests only boost matching items up — nothing is hidden
 * and preferences stay on this device.
 */
export function InterestPicker({ selected, onChange }: InterestPickerProps) {
  const [open, setOpen] = useState(false);
  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((v) => v !== id) : [...selected, id]);
  const selectedLabels = INTERESTS.filter((i) => selected.includes(i.id)).map((i) => i.label);

  return (
    <section
      aria-label="Your interests"
      className="mb-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)]"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-2xl px-4 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        <span className="inline-flex min-w-0 items-center gap-1.5 text-sm font-semibold text-[var(--text)]">
          <SlidersHorizontal className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
          <span className="truncate">
            Your interests
            {selectedLabels.length > 0 ? (
              <span className="font-normal text-[var(--text-2)]"> · {selectedLabels.join(', ')}</span>
            ) : (
              <span className="font-normal text-[var(--text-2)]"> · off — tap to personalize</span>
            )}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[var(--text-2)] transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div className="border-t border-[var(--border)]/70 px-4 py-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Choose interests">
            {INTERESTS.map((interest) => {
              const active = selected.includes(interest.id);
              return (
                <button
                  key={interest.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggle(interest.id)}
                  className={`inline-flex min-h-[40px] items-center rounded-2xl border px-3.5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                    active
                      ? 'border-[var(--accent)]/60 bg-[var(--accent)]/14 text-[var(--accent)]'
                      : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)] hover:border-[var(--border-hover)]'
                  }`}
                >
                  {interest.label}
                </button>
              );
            })}
          </div>
          <p className="mt-2.5 text-[12.5px] leading-snug text-[var(--text-2)]">
            Matching stories and repos move up with a “For you” badge. Nothing is hidden, and your
            picks stay on this device.
            {selected.length > 0 && (
              <>
                {' '}
                <button
                  type="button"
                  onClick={() => onChange([])}
                  className="font-semibold text-[var(--accent)] underline"
                >
                  Turn off
                </button>
              </>
            )}
          </p>
        </div>
      )}
    </section>
  );
}
