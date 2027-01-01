import {
  ArrowUp,
  Bookmark,
  CircleDot,
  Scale,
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
import React, { useState } from 'react';
import type { FeedItem } from '../types';
import { getLanguageColor, SOURCE_STYLES } from '../utils/colors';
import { formatCompactNumber, formatRelativeTime } from '../utils/format';
import { fetchInstallGuide, type InstallGuide } from '../services/installGuide';
import { maintenanceSignal, repoLevel } from '../services/feeds';

interface FeedCardProps {
  item: FeedItem;
  index: number;
  nowMs: number;
  showInstallGuide?: boolean;
  /** HN discussion URL when this story is also on Hacker News. */
  hnDiscussionUrl?: string;
  /** hero = large lead story; compact = slim row (default). */
  variant?: 'hero' | 'compact';
  /** Bookmarks/Library (Lot 1): saved state + toggle for this item. */
  saved?: boolean;
  onToggleSave?: (item: FeedItem) => void;
  /** Extra action buttons rendered beside Save (summarize, Lot 4). */
  extraActions?: React.ReactNode;
  /** "For you" interest-match badge (Lot 2). */
  forYou?: boolean;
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
 *
 * Cropping (AHMED's video, 29 Dec): wide screenshot images lost their
 * side text under object-cover. Once the natural size loads, images
 * whose aspect is far from the frame (much wider, or portrait/square)
 * switch to object-contain on the surface background — whole image,
 * no cropped text. Near-frame images keep object-cover, anchored top
 * so headlines/faces survive the crop.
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
  const [failedSrc, setFailedSrc] = useState<string | undefined>(undefined);
  const [loaded, setLoaded] = useState<{ src: string; ratio: number } | null>(null);
  const failed = Boolean(src) && failedSrc === src;
  const ratio = loaded && loaded.src === src ? loaded.ratio : undefined;
  const frameRatio = variant === 'hero' ? 16 / 9 : 4 / 3;
  const contain =
    ratio !== undefined && (ratio > frameRatio * 1.35 || ratio < frameRatio * 0.62);
  const frame =
    variant === 'hero'
      ? // Fixed 16:9, height-capped so the wide desktop hero (col-span-2)
        // never becomes a giant box; ratio preserved.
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
    <span
      className={`${frame} block overflow-hidden border border-[var(--border)] ${
        contain
          ? 'bg-gradient-to-br from-[var(--surface-2)] to-[var(--surface)]'
          : 'bg-[var(--surface-2)]'
      }`}
    >
      <img
        src={src}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailedSrc(src)}
        onLoad={(e) => {
          const { naturalWidth, naturalHeight } = e.currentTarget;
          if (naturalWidth > 0 && naturalHeight > 0) {
            setLoaded({ src, ratio: naturalWidth / naturalHeight });
          }
        }}
        className={`h-full w-full transition-transform duration-300 ${
          contain
            ? 'object-contain'
            : 'object-cover object-[center_top] group-hover:scale-[1.02]'
        }`}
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
  saved = false,
  onToggleSave,
  extraActions,
  forYou = false,
}: FeedCardProps) {
  const [guideOpen, setGuideOpen] = useState(false);
  const [guide, setGuide] = useState<InstallGuide | null>(null);
  const [guideLoading, setGuideLoading] = useState(false);
  const toggleGuide = () => {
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
    <div className="flex min-w-0 items-center gap-1.5 text-[13px] leading-5 text-[var(--text-2)]">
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
      className="mt-1.5 line-clamp-3 text-[15px] leading-[1.35] tracking-tight text-[var(--text)] [overflow-wrap:anywhere] transition-colors group-hover:text-[var(--accent)]"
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
      title={item.title}
      className={`mt-1.5 break-words font-semibold text-[var(--text)] [text-wrap:balance] transition-colors group-hover:text-[var(--accent)] ${
        isHero
          ? 'line-clamp-4 text-[19px] leading-[1.3] sm:line-clamp-3 sm:text-[21px]'
          : // 3 lines on mobile: fewer mid-word "…" truncations (video,
            // 29 Dec); density cost is one line only on long titles.
            'line-clamp-3 text-[15.5px] leading-[1.38]'
      }`}
    >
      {item.title}
    </h3>
  );

  const summary = item.description && (
    <p
      className={`mt-1 line-clamp-2 break-words text-[14.5px] leading-[1.5] text-[var(--text-soft)] ${
        isHero ? 'sm:text-[15.5px]' : ''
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
    <div className="flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-1 text-[13px] tabular-nums text-[var(--text-2)]">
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
          {item.license && (
            <span className="inline-flex items-center gap-1" title={`License: ${item.license}`}>
              <Scale className="h-3.5 w-3.5" aria-hidden="true" />
              {item.license}
            </span>
          )}
          {typeof item.openIssues === 'number' && (
            <span className="inline-flex items-center gap-1" title="Open issues">
              <CircleDot className="h-3.5 w-3.5" aria-hidden="true" />
              {formatCompactNumber(item.openIssues)}
            </span>
          )}
          {(() => {
            const signal = maintenanceSignal(item, nowMs);
            if (!signal) return null;
            const label = signal === 'active' ? 'Active' : signal === 'quiet' ? 'Quiet' : 'Archived';
            const pushed = item.pushedAt ? formatRelativeTime(item.pushedAt, nowMs) : '';
            return (
              <span
                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                  signal === 'active'
                    ? 'bg-[var(--accent)]/14 text-[var(--accent)]'
                    : 'bg-[var(--surface-2)] text-[var(--text-2)]'
                }`}
                title={
                  signal === 'archived'
                    ? 'This repository is archived (read-only)'
                    : `Last push ${pushed} ago`
                }
              >
                {label}
                {signal !== 'archived' && pushed ? ` · pushed ${pushed}` : ''}
              </span>
            );
          })()}
          {(() => {
            const level = repoLevel(item);
            if (!level) return null;
            return (
              <span
                className="inline-flex items-center rounded-md bg-[var(--surface-2)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--text-2)]"
                title={
                  level === 'beginner'
                    ? 'The project signals it is beginner-friendly (topics/description)'
                    : 'Low-level project (kernel/compiler/driver topics) — advanced'
                }
              >
                {level === 'beginner' ? 'Beginner-friendly' : 'Advanced'}
              </span>
            );
          })()}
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

  // Real anchor, sibling of the card's stretched title link (z-10 above
  // it) — never interactive content nested inside another link.
  const hnBadge = hnDiscussionUrl && (
    <a
      href={hnDiscussionUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Also discussed on Hacker News: ${item.title}`}
      className="relative z-10 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-2.5 py-1.5 text-[12.5px] font-semibold text-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
    >
      <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
      Also discussed on Hacker News
    </a>
  );

  const actionButtonClass =
    'relative z-10 inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[12.5px] font-semibold text-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]';

  const saveButton = onToggleSave && (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={saved ? `Remove from Saved: ${item.title}` : `Save for later: ${item.title}`}
      title={saved ? 'Saved — tap to remove' : 'Save for later'}
      onClick={() => onToggleSave(item)}
      className={`${actionButtonClass} ${saved ? 'border-[var(--accent)]/60 bg-[var(--accent)]/14' : ''}`}
    >
      <Bookmark className="h-3.5 w-3.5" fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />
      {saved ? 'Saved' : 'Save'}
    </button>
  );

  const forYouBadge = forYou && (
    <span className="inline-flex min-h-[36px] items-center rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-2.5 py-1.5 text-[12.5px] font-semibold text-[var(--accent)]">
      For you
    </span>
  );

  const githubActions = isGitHub && (
    <>
      <button
        type="button"
        aria-label={`Watch videos about ${item.title} on YouTube`}
        onClick={() =>
          window.open(
            `https://www.youtube.com/results?search_query=${encodeURIComponent(item.title)}`,
            '_blank',
            'noopener,noreferrer'
          )
        }
        className={actionButtonClass}
      >
        <Play className="h-3.5 w-3.5" aria-hidden="true" />
        Videos
      </button>
      {showInstallGuide && (
        <button
          type="button"
          aria-expanded={guideOpen}
          onClick={toggleGuide}
          className={actionButtonClass}
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          How to install
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${guideOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
      )}
    </>
  );

  const guidePanel = showInstallGuide && isGitHub && guideOpen && (
    <div
      className="relative z-10 mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 text-[13.5px] leading-[1.55] text-[var(--text-soft)]"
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
            >
              Downloads (Releases)
            </a>
            <a
              href={guide.readmeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[var(--accent)] underline"
            >
              Full guide on GitHub
            </a>
          </p>
        </>
      )}
    </div>
  );

  // Stretched-link pattern: the title link covers the card via ::after;
  // badge/buttons/guide sit above it (relative z-10) as siblings, so no
  // interactive element is nested inside another link.
  const cardClass =
    'animate-card-in group relative rounded-2xl border border-[var(--border)] bg-[var(--surface)] transition-colors duration-150 hover:border-[var(--accent)]/45 hover:bg-[var(--surface-hover)] focus-within:ring-2 focus-within:ring-[var(--accent)]';
  const stretchedLink = (
    <a
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={item.title}
      className="absolute inset-0 rounded-2xl focus-visible:outline-none"
    />
  );

  if (isHero) {
    const hasImage = Boolean(item.coverImage);
    return (
      <article
        style={{ animationDelay: `${delayMs}ms` }}
        className={`${cardClass} flex flex-col self-start p-3 md:col-span-2 ${
          hasImage ? '' : 'border-l-4 border-l-[var(--accent)]'
        }`}
      >
        {stretchedLink}
        {hasImage && (
          <StoryImage
            src={item.coverImage}
            alt={item.title}
            sourceLabel={item.sourceLabel}
            dotColor={sourceStyle.dotColor}
            variant="hero"
          />
        )}
        <div className={hasImage ? 'mt-2.5' : ''}>
          {metaLine}
          {title}
          {summary}
          {topics}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {stats}
            {forYouBadge}
            {hnBadge}
            {extraActions}
            {saveButton}
            <ExternalLink
              className="ml-auto h-3.5 w-3.5 shrink-0 text-[var(--muted)] transition-colors group-hover:text-[var(--accent)]"
              aria-hidden="true"
            />
          </div>
        </div>
      </article>
    );
  }

  // Compact row: text left, small thumbnail right (GitHub: owner avatar;
  // Mastodon: avatar inline by the author name, no placeholder column).
  return (
    <article
      style={{ animationDelay: `${delayMs}ms` }}
      className={`${cardClass} flex gap-3 self-start p-3`}
    >
      {stretchedLink}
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
          {forYouBadge}
          {hnBadge}
          {githubActions}
          {extraActions}
          {saveButton}
        </div>
        {guidePanel}
      </div>
      {isGitHub ? (
        <span className="shrink-0 pt-0.5">
          <AvatarThumb src={item.ownerAvatar} label={item.ownerLogin} />
        </span>
      ) : isMastodon ? null : (
        <StoryImage
          src={item.coverImage}
          alt={item.title}
          sourceLabel={item.sourceLabel}
          dotColor={sourceStyle.dotColor}
          variant="compact"
        />
      )}
    </article>
  );
}
