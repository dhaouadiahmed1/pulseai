import { AlertCircle, Clock, RotateCw } from 'lucide-react';
import type { SourceError } from '../types';

interface PartialErrorBannerProps {
  errors: SourceError[];
  onRetry: () => void;
}

export function PartialErrorBanner({ errors, onRetry }: PartialErrorBannerProps) {
  if (errors.length === 0) return null;

  return (
    <div
      role="status"
      className="mb-4 flex flex-col gap-2.5 rounded-2xl border border-[#1E2836] bg-[#121821] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-2.5 text-xs leading-relaxed text-[#CBD5E1]">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
        <div className="space-y-0.5">
          {errors.map((err) => (
            <p key={err.source}>{err.message}</p>
          ))}
        </div>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 self-start rounded-xl border border-[#1E2836] bg-[#171F2B] px-3 text-xs font-semibold text-[#2DD4BF] transition-colors hover:border-[#2DD4BF]/45 sm:self-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF]"
      >
        <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
        Retry
      </button>
    </div>
  );
}

interface FullErrorStateProps {
  errors: SourceError[];
  onRetry: () => void;
}

export function FullErrorState({ errors, onRetry }: FullErrorStateProps) {
  const isRateLimit = errors.some((e) => e.isRateLimit);
  const title = isRateLimit ? 'GitHub rate limit reached' : 'Could not load this feed';
  const primaryMessage =
    errors[0]?.message ?? 'Something went wrong while fetching live updates.';

  return (
    <div
      role="alert"
      className="mx-auto my-8 flex max-w-md flex-col items-center rounded-2xl border border-[#1E2836] bg-[#121821] px-6 py-8 text-center"
    >
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1A2330] text-[#2DD4BF]">
        {isRateLimit ? (
          <Clock className="h-6 w-6" aria-hidden="true" />
        ) : (
          <AlertCircle className="h-6 w-6 text-amber-400" aria-hidden="true" />
        )}
      </span>
      <h2 className="mt-4 text-base font-semibold text-[#EDF2F7]">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">{primaryMessage}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2DD4BF] px-5 text-sm font-semibold text-[#0B0F14] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#121821]"
      >
        <RotateCw className="h-4 w-4" aria-hidden="true" />
        Retry
      </button>
    </div>
  );
}
