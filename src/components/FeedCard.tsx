import {
  ArrowUp,
  ChevronDown,
  Download,
  ExternalLink,
  GitFork,
  Heart,
  MessageSquare,
  Play,
  Repeat2,
  Star,
} from 'lucide-react';
import { useState } from 'react';
import type { FeedItem } from '../types';
import { getLanguageColor, SOURCE_STYLES } from '../utils/colors';
import { formatCompactNumber, formatRelativeTime } from '../utils/format';
import { fetchInstallGuide, type InstallGuide } from '../services/installGuide';

interface FeedCardProps {
  item: FeedItem;
  index: number;
  nowMs: number;
  showInstallGuide?: boolean;
  /** HN discussion URL when this story is also on Hacker News. */
  hnDiscussionUrl?: string;
}

function AvatarThumb({ src, label }: { src?: string; label?: string }) {
  const [failed, setFailed] = useState(false);
  const initial = (label?.[0] ?? 'P').toUpperCase();

  if (!src || failed) {
    return (
      <span
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--text-2)]"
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
      className="h-7 w-7 shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] object-cover"
    />
  );
}

function CoverImage({ src, alt }: { src?: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;

  return (
    <div className="mb-3 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-2)]">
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

export function FeedCard({ item, index, nowMs, showInstallGuide = false, hnDiscussionUrl }: FeedCardProps) {
  const [guideOpen, setGuideOpen] = useState(false);
  const [guide, setGuide] = useState<InstallGuide | null>(null);
  const [guideLoading, setGuideLoading] = useState(false);
  const toggleGuide = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const next = !guideOpen;
    setGuideOpen(next);
    if (next && !guide && !guideLoading) {
      setGuideLoading(true);
      void fetchInstallGuide(item.title, item.topics ?? [])
        .then(setGuide)
        .finally(() => setGuideLoading(false));
    }
  };
  const sourceStyle = SOURCE_STYLES[item.source];
  const relativeTime = formatRelativeTime(item.publishedAt, nowMs);
  const isGitHub = item.source === 'github';
  const isDevTo = item.source === 'devto';
  const isMastodon = item.source === 'mastodon';
  const isYouTube = item.source === 'youtube';
  // Cap stagger delay so cards below the fold never wait noticeably
  const delayMs = Math.min(index, 8) * 28;

  return (
    <a
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
      style={{ animationDelay: `${delayMs}ms` }}
      className="animate-card-in group flex h-full flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 transition-colors duration-150 hover:border-[var(--accent)]/45 hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
    >
      <div>
        {/* Optional cover image (DEV.to, YouTube, RSS thumbnails) */}
        {item.coverImage && (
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
              <span className="truncate text-[11px] text-[var(--text-2)]">
                {item.subLabel}
              </span>
            )}
          </div>
          {relativeTime && (
            <span className="font-mono text-[11px] tabular-nums text-[var(--text-2)] whitespace-nowrap shrink-0">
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
              className="min-w-0 line-clamp-2 break-words text-[15px] leading-[1.35] tracking-tight text-[var(--text)] transition-colors group-hover:text-[var(--accent)]"
            >
              {item.title.includes('/') ? (
                <>
                  <span className="font-normal text-[var(--text-2)]">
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
            <h3 className="min-w-0 truncate text-[15px] font-semibold leading-snug text-[var(--text)] transition-colors group-hover:text-[var(--accent)]">
              {item.title}
            </h3>
          </div>
        ) : (
          <h3 className="mt-3 text-[16px] font-semibold leading-[1.38] tracking-[0.005em] text-[var(--text)] [text-wrap:balance] transition-colors group-hover:text-[var(--accent)]">
            {item.title}
          </h3>
        )}

        {/* Description / Post Content */}
        {item.description && (
          <p
            className={`mt-2 break-words text-[13.5px] leading-[1.55] text-[var(--text-2)] ${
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
                className="rounded-md bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-soft)]"
              >
                {isDevTo ? `#${topic}` : topic}
              </span>
            ))}
          </div>
        )}
      </div>


      {hnDiscussionUrl && (
        <div className="mt-3">
          <span
            role="button"
            tabIndex={0}
            aria-label={`Also discussed on Hacker News: ${item.title}`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              window.open(hnDiscussionUrl, '_blank', 'noopener,noreferrer');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                window.open(hnDiscussionUrl, '_blank', 'noopener,noreferrer');
              }
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-orange-500/35 bg-orange-500/10 px-2.5 py-1.5 text-[12px] font-semibold text-orange-500"
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            Also discussed on Hacker News
          </span>
        </div>
      )}

      {isGitHub && (
        <div className="mt-3 flex flex-wrap gap-2">
          <span
            role="button"
            tabIndex={0}
            aria-label={`Watch videos about ${item.title} on YouTube`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              window.open(
                `https://www.youtube.com/results?search_query=${encodeURIComponent(item.title)}`,
                '_blank',
                'noopener,noreferrer'
              );
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[12px] font-semibold text-[var(--accent)]"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Videos
          </span>
        </div>
      )}

      {showInstallGuide && isGitHub && (
        <div className="mt-3">
          <span
            role="button"
            tabIndex={0}
            aria-expanded={guideOpen}
            onClick={toggleGuide}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') toggleGuide(e as unknown as React.MouseEvent);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[12px] font-semibold text-[var(--accent)]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            How to install
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${guideOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </span>
          {guideOpen && (
            <div
              className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 text-[12.5px] leading-[1.55] text-[var(--text-2)]"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
            >
              {guideLoading && <p>Loading install guide…</p>}
              {guide && (
                <>
                  {guide.excerpt ? (
                    <p className="whitespace-pre-wrap break-words">{guide.excerpt}</p>
                  ) : (
                    <ol className="list-decimal space-y-1 pl-4">
                      {guide.fallbackSteps.map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ol>
                  )}
                  <p className="mt-2 flex flex-wrap gap-x-3">
                    <a
                      href={guide.releasesUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[var(--accent)] underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      Downloads (Releases)
                    </a>
                    <a
                      href={guide.readmeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[var(--accent)] underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      Full guide on GitHub
                    </a>
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Stats Footer */}
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-[var(--border)]/80 pt-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-1 font-mono text-[12px] tabular-nums text-[var(--text-2)]">
          {isGitHub ? (
            <>
              <span className="inline-flex items-center gap-1 text-[var(--text)]">
                <Star className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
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
              <span className="inline-flex items-center gap-1 text-[var(--text)]">
                <Heart className="h-3.5 w-3.5 text-[var(--indigo)]" aria-hidden="true" />
                {formatCompactNumber(item.points ?? 0)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Repeat2 className="h-3.5 w-3.5" aria-hidden="true" />
                {formatCompactNumber(item.reblogs ?? 0)}
              </span>
              {item.domain && (
                <span className="truncate font-sans text-[12px] text-[var(--muted)]">
                  {item.domain}
                </span>
              )}
            </>
          ) : (
            <>
              {typeof item.points === 'number' && (
                <span className="inline-flex items-center gap-1 text-[var(--text)]">
                  {isDevTo ? (
                    <Heart className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                  ) : (
                    <ArrowUp className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                  )}
                  {formatCompactNumber(item.points)}
                  {isYouTube && item.points > 0 ? ' views' : ''}
                </span>
              )}
              {typeof item.comments === 'number' && (
                <span className="inline-flex items-center gap-1">
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  {formatCompactNumber(item.comments)}
                </span>
              )}
              {item.domain && (
                <span className="truncate font-sans text-[12px] text-[var(--muted)]">
                  {item.domain}
                </span>
              )}
            </>
          )}
        </div>
        <ExternalLink
          className="h-3.5 w-3.5 shrink-0 text-[var(--muted)] transition-colors group-hover:text-[var(--accent)]"
          aria-hidden="true"
        />
      </div>
    </a>
  );
}
