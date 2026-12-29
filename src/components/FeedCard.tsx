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
  /** hero = large lead story; compact = slim row (default). */
  variant?: 'hero' | 'compact';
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

/**
 * Story image at a consistent ratio (hero 16:9, row thumb 4:3) with a
 * placeholder of the same size when the story has no image or it fails,
 * so rows never shift or show empty boxes.
 */
function StoryImage({
  src,
  alt,
  sourceLabel,
  dotColor,
  variant,
}: {
  src?: string;
  alt: string;
  sourceLabel: string;
  dotColor: string;
  variant: 'hero' | 'compact';
}) {
  const [failed, setFailed] = useState(false);
  const frame =
    variant === 'hero'
      ? // Fixed 16:9, height-capped so the wide desktop hero (col-span-2)
        // never becomes a giant box; object-cover crops, ratio preserved.
        'aspect-video max-h-72 w-full rounded-xl sm:max-h-80'
      : 'aspect-[4/3] w-[76px] shrink-0 self-start rounded-lg sm:w-20';

  if (!src || failed) {
    return (
      <span
        className={`${frame} flex items-center justify-center border border-[var(--border)] bg-gradient-to-br from-[var(--surface-2)] to-[var(--surface)]`}
        aria-hidden="true"
      >
        <span className="flex flex-col items-center gap-1">
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: dotColor }}
          />
          <span
            className={`font-bold text-[var(--text-2)] ${variant === 'hero' ? 'text-3xl' : 'text-lg'}`}
          >
            {(sourceLabel?.[0] ?? 'P').toUpperCase()}
          </span>
        </span>
      </span>
    );
  }

  return (
    <span className={`${frame} block overflow-hidden border border-[var(--border)] bg-[var(--surface-2)]`}>
      <img
        src={src}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
      />
    </span>
  );
}

export function FeedCard({
  item,
  index,
  nowMs,
  showInstallGuide = false,
  hnDiscussionUrl,
  variant = 'compact',
}: FeedCardProps) {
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
  const isHero = variant === 'hero' && !isGitHub;
  // Cap stagger delay so cards below the fold never wait noticeably
  const delayMs = Math.min(index, 8) * 28;

  // Source dot + source + age on ONE line. Source color lives on the dot
  // only; accent is reserved for active/tappable elements.
  const metaLine = (
    <div className="flex min-w-0 items-center gap-1.5 text-[12.5px] leading-5 text-[var(--text-2)]">
      <span
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: sourceStyle.dotColor }}
        aria-hidden="true"
      />
      <span className="shrink-0 font-semibold">{item.sourceLabel}</span>
      {item.subLabel && (
        <span className="min-w-0 truncate">· {item.subLabel}</span>
      )}
      {relativeTime && (
        <span className="shrink-0 tabular-nums">· {relativeTime}</span>
      )}
    </div>
  );

  const title = isGitHub ? (
    <h3
      title={item.title}
      className="mt-1.5 line-clamp-2 break-words text-[15px] leading-[1.35] tracking-tight text-[var(--text)] transition-colors group-hover:text-[var(--accent)]"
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
  ) : isMastodon ? (
    <h3 className="mt-1.5 truncate text-[15px] font-semibold leading-snug text-[var(--text)] transition-colors group-hover:text-[var(--accent)]">
      {item.title}
    </h3>
  ) : (
    <h3
      className={`mt-1.5 font-semibold text-[var(--text)] [text-wrap:balance] transition-colors group-hover:text-[var(--accent)] ${
        isHero
          ? 'line-clamp-3 text-[19px] leading-[1.3] sm:text-[21px]'
          : 'line-clamp-2 text-[15.5px] leading-[1.38]'
      }`}
    >
      {item.title}
    </h3>
  );

  const summary = item.description && (
    <p
      className={`mt-1 line-clamp-2 break-words text-[14px] leading-[1.5] text-[var(--text-soft)] ${
        isHero ? 'sm:text-[15px]' : ''
      }`}
    >
      {item.description}
    </p>
  );

  const topics =
    (isGitHub || isDevTo) && item.topics && item.topics.length > 0 ? (
      <div className="mt-2 flex flex-wrap gap-1.5">
        {item.topics.slice(0, 4).map((topic) => (
          <span
            key={topic}
            className="rounded-md bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-soft)]"
          >
            {isDevTo ? `#${topic}` : topic}
          </span>
        ))}
      </div>
    ) : null;

  // Stats inline, no divider, no domain footer (source already shown).
  const stats = (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-1 text-[12.5px] tabular-nums text-[var(--text-2)]">
      {isGitHub ? (
        <>
          <span className="inline-flex items-center gap-1 font-semibold text-[var(--text)]">
            <Star className="h-3.5 w-3.5" aria-hidden="true" />
            {formatCompactNumber(item.stars ?? 0)}
          </span>
          <span className="inline-flex items-center gap-1">
            <GitFork className="h-3.5 w-3.5" aria-hidden="true" />
            {formatCompactNumber(item.forks ?? 0)}
          </span>
          {item.language && (
            <span className="inline-flex items-center gap-1.5 truncate">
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
          <span className="inline-flex items-center gap-1 font-semibold text-[var(--text)]">
            <Heart className="h-3.5 w-3.5" aria-hidden="true" />
            {formatCompactNumber(item.points ?? 0)}
          </span>
          <span className="inline-flex items-center gap-1">
            <Repeat2 className="h-3.5 w-3.5" aria-hidden="true" />
            {formatCompactNumber(item.reblogs ?? 0)}
          </span>
        </>
      ) : (
        <>
          {typeof item.points === 'number' && (
            <span className="inline-flex items-center gap-1 font-semibold text-[var(--text)]">
              {isDevTo ? (
                <Heart className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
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
        </>
      )}
    </div>
  );

  const hnBadge = hnDiscussionUrl && (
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
      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-2.5 py-1.5 text-[12px] font-semibold text-[var(--accent)]"
    >
      <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
      Also discussed on Hacker News
    </span>
  );

  const actionButtonClass =
    'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[12px] font-semibold text-[var(--accent)]';

  const githubActions = isGitHub && (
    <>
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
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            window.open(
              `https://www.youtube.com/results?search_query=${encodeURIComponent(item.title)}`,
              '_blank',
              'noopener,noreferrer'
            );
          }
        }}
        className={actionButtonClass}
      >
        <Play className="h-3.5 w-3.5" aria-hidden="true" />
        Videos
      </span>
      {showInstallGuide && (
        <span
          role="button"
          tabIndex={0}
          aria-expanded={guideOpen}
          onClick={toggleGuide}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') toggleGuide(e as unknown as React.MouseEvent);
          }}
          className={actionButtonClass}
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          How to install
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${guideOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </span>
      )}
    </>
  );

  const guidePanel = showInstallGuide && isGitHub && guideOpen && (
    <div
      className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 text-[13px] leading-[1.55] text-[var(--text-soft)]"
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
  );

  const cardClass =
    'animate-card-in group rounded-2xl border border-[var(--border)] bg-[var(--surface)] transition-colors duration-150 hover:border-[var(--accent)]/45 hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]';

  if (isHero) {
    const hasImage = Boolean(item.coverImage);
    return (
      <a
        href={item.url}
        target="_blank"
        rel="noopener noreferrer"
        style={{ animationDelay: `${delayMs}ms` }}
        className={`${cardClass} flex flex-col self-start p-3 sm:p-4 md:col-span-2 ${
          hasImage ? '' : 'border-l-4 border-l-[var(--accent)]'
        }`}
      >
        {hasImage && (
          <StoryImage
            src={item.coverImage}
            alt={item.title}
            sourceLabel={item.sourceLabel}
            dotColor={sourceStyle.dotColor}
            variant="hero"
          />
        )}
        <div className={hasImage ? 'mt-3' : ''}>
          {metaLine}
          {title}
          {summary}
          {topics}
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {stats}
            {hnBadge}
            <ExternalLink
              className="ml-auto h-3.5 w-3.5 shrink-0 text-[var(--muted)] transition-colors group-hover:text-[var(--accent)]"
              aria-hidden="true"
            />
          </div>
        </div>
      </a>
    );
  }

  // Compact row: text left, small thumbnail right (GitHub: owner avatar).
  return (
    <a
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
      style={{ animationDelay: `${delayMs}ms` }}
      className={`${cardClass} flex gap-3 self-start p-3 sm:p-4`}
    >
      <div className="flex min-w-0 flex-1 flex-col">
        {metaLine}
        {isMastodon ? (
          <div className="flex items-center gap-2">
            <span className="mt-1.5 shrink-0">
              <AvatarThumb src={item.ownerAvatar} label={item.ownerLogin || item.title} />
            </span>
            <span className="min-w-0 flex-1">{title}</span>
          </div>
        ) : (
          title
        )}
        {summary}
        {topics}
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
          {stats}
          {hnBadge}
          {githubActions}
        </div>
        {guidePanel}
      </div>
      {isGitHub ? (
        <span className="shrink-0 pt-0.5">
          <AvatarThumb src={item.ownerAvatar} label={item.ownerLogin} />
        </span>
      ) : (
        <StoryImage
          src={item.coverImage}
          alt={item.title}
          sourceLabel={item.sourceLabel}
          dotColor={sourceStyle.dotColor}
          variant="compact"
        />
      )}
    </a>
  );
}
