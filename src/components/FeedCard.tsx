import {
  ArrowUp,
  ExternalLink,
  GitFork,
  Heart,
  MessageSquare,
  Repeat2,
  Star,
} from 'lucide-react';
import { useState } from 'react';
import type { FeedItem } from '../types';
import { getLanguageColor, SOURCE_STYLES } from '../utils/colors';
import { formatCompactNumber, formatRelativeTime } from '../utils/format';

interface FeedCardProps {
  item: FeedItem;
  index: number;
  nowMs: number;
}

function AvatarThumb({ src, label }: { src?: string; label?: string }) {
  const [failed, setFailed] = useState(false);
  const initial = (label?.[0] ?? 'P').toUpperCase();

  if (!src || failed) {
    return (
      <span
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#1E2836] bg-[#1A222E] text-xs font-semibold text-[#94A3B8]"
        aria-hidden="true"
      >
        {initial}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={label ? `${label} avatar` : 'Author avatar'}
      width={28}
      height={28}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-7 w-7 shrink-0 rounded-lg border border-[#1E2836] bg-[#1A222E] object-cover"
    />
  );
}

function CoverImage({ src, alt }: { src?: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;

  return (
    <div className="mb-3 overflow-hidden rounded-xl border border-[#1E2836] bg-[#0E141C]">
      <img
        src={src}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-36 w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
      />
    </div>
  );
}

export function FeedCard({ item, index, nowMs }: FeedCardProps) {
  const sourceStyle = SOURCE_STYLES[item.source];
  const relativeTime = formatRelativeTime(item.publishedAt, nowMs);
  const isGitHub = item.source === 'github';
  const isDevTo = item.source === 'devto';
  const isMastodon = item.source === 'mastodon';
  // Cap stagger delay so cards below the fold never wait noticeably
  const delayMs = Math.min(index, 8) * 28;

  return (
    <a
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
      style={{ animationDelay: `${delayMs}ms` }}
      className="animate-card-in group flex h-full flex-col justify-between rounded-2xl border border-[#1E2836] bg-[#121821] p-4 sm:p-5 transition-colors duration-150 hover:border-[#2DD4BF]/45 hover:bg-[#161E29] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF]"
    >
      <div>
        {/* Optional DEV.to cover image */}
        {isDevTo && item.coverImage && (
          <CoverImage src={item.coverImage} alt={item.title} />
        )}

        {/* Source Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold leading-4 whitespace-nowrap shrink-0 ${sourceStyle.badgeBg} ${sourceStyle.badgeText} ${sourceStyle.badgeBorder}`}
            >
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: sourceStyle.dotColor }}
                aria-hidden="true"
              />
              {item.sourceLabel}
            </span>
            {item.subLabel && (
              <span className="truncate text-[11px] text-[#94A3B8]">
                {item.subLabel}
              </span>
            )}
          </div>
          {relativeTime && (
            <span className="font-mono text-[11px] tabular-nums text-[#94A3B8] whitespace-nowrap shrink-0">
              {relativeTime}
            </span>
          )}
        </div>

        {/* Title / Author Row */}
        {isGitHub ? (
          <div className="mt-3 flex items-start gap-2.5">
            <AvatarThumb src={item.ownerAvatar} label={item.ownerLogin} />
            <h3
              title={item.title}
              className="min-w-0 line-clamp-2 break-words text-[15px] leading-[1.35] tracking-tight text-[#EDF2F7] transition-colors group-hover:text-[#2DD4BF]"
            >
              {item.title.includes('/') ? (
                <>
                  <span className="font-normal text-[#94A3B8]">
                    {item.title.split('/')[0]}/
                  </span>
                  <span className="font-semibold">
                    {item.title.slice(item.title.indexOf('/') + 1)}
                  </span>
                </>
              ) : (
                <span className="font-semibold">{item.title}</span>
              )}
            </h3>
          </div>
        ) : isMastodon ? (
          <div className="mt-3 flex items-center gap-2.5">
            <AvatarThumb src={item.ownerAvatar} label={item.ownerLogin || item.title} />
            <h3 className="min-w-0 truncate text-[15px] font-semibold leading-snug text-[#EDF2F7] transition-colors group-hover:text-[#2DD4BF]">
              {item.title}
            </h3>
          </div>
        ) : (
          <h3 className="mt-3 text-[16px] font-semibold leading-[1.38] tracking-[0.005em] text-[#EDF2F7] [text-wrap:balance] transition-colors group-hover:text-[#2DD4BF]">
            {item.title}
          </h3>
        )}

        {/* Description / Post Content */}
        {item.description && (
          <p
            className={`mt-2 break-words text-[13.5px] leading-[1.55] text-[#94A3B8] ${
              isMastodon ? 'line-clamp-4' : 'line-clamp-3'
            }`}
          >
            {item.description}
          </p>
        )}

        {/* Topics / Tags (GitHub & DEV.to) */}
        {(isGitHub || isDevTo) && item.topics && item.topics.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {item.topics.map((topic) => (
              <span
                key={topic}
                className="rounded-md bg-[#1A2330] px-2 py-0.5 font-mono text-[11px] text-[#CBD5E1]"
              >
                {isDevTo ? `#${topic}` : topic}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Stats Footer */}
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-[#1E2836]/80 pt-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-1 font-mono text-[12px] tabular-nums text-[#94A3B8]">
          {isGitHub ? (
            <>
              <span className="inline-flex items-center gap-1 text-[#EDF2F7]">
                <Star className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
                {formatCompactNumber(item.stars ?? 0)}
              </span>
              <span className="inline-flex items-center gap-1">
                <GitFork className="h-3.5 w-3.5" aria-hidden="true" />
                {formatCompactNumber(item.forks ?? 0)}
              </span>
              {item.language && (
                <span className="inline-flex items-center gap-1.5 truncate font-sans text-[12px]">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: getLanguageColor(item.language) }}
                    aria-hidden="true"
                  />
                  {item.language}
                </span>
              )}
            </>
          ) : isMastodon ? (
            <>
              <span className="inline-flex items-center gap-1 text-[#EDF2F7]">
                <Heart className="h-3.5 w-3.5 text-[#A5B4FC]" aria-hidden="true" />
                {formatCompactNumber(item.points ?? 0)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Repeat2 className="h-3.5 w-3.5" aria-hidden="true" />
                {formatCompactNumber(item.reblogs ?? 0)}
              </span>
              {item.domain && (
                <span className="truncate font-sans text-[12px] text-[#64748B]">
                  {item.domain}
                </span>
              )}
            </>
          ) : (
            <>
              {typeof item.points === 'number' && (
                <span className="inline-flex items-center gap-1 text-[#EDF2F7]">
                  {isDevTo ? (
                    <Heart className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
                  ) : (
                    <ArrowUp className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
                  )}
                  {formatCompactNumber(item.points)}
                </span>
              )}
              {typeof item.comments === 'number' && (
                <span className="inline-flex items-center gap-1">
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  {formatCompactNumber(item.comments)}
                </span>
              )}
              {item.domain && (
                <span className="truncate font-sans text-[12px] text-[#64748B]">
                  {item.domain}
                </span>
              )}
            </>
          )}
        </div>
        <ExternalLink
          className="h-3.5 w-3.5 shrink-0 text-[#64748B] transition-colors group-hover:text-[#2DD4BF]"
          aria-hidden="true"
        />
      </div>
    </a>
  );
}
