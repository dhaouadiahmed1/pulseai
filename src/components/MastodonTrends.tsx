import { Hash } from 'lucide-react';
import type { FeedItem, MastodonTag } from '../types';
import { formatCompactNumber } from '../utils/format';
import { FeedCard } from './FeedCard';

interface MastodonTagsRowProps {
  tags: MastodonTag[];
}

export function MastodonTagsRow({ tags }: MastodonTagsRowProps) {
  if (tags.length === 0) return null;

  return (
    <section aria-label="Trending tech hashtags on Mastodon" className="mb-5">
      <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--text)]">
        <Hash className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
        <span>Trending tech on Mastodon</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {tags.map((tag) => (
          <a
            key={tag.name}
            href={tag.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] whitespace-nowrap transition-colors hover:border-[var(--accent)]/50 hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <span>#{tag.name}</span>
            {tag.uses > 0 && (
              <span className="font-mono text-[10.5px] tabular-nums text-[var(--text-2)]">
                {formatCompactNumber(tag.uses)}
              </span>
            )}
          </a>
        ))}
      </div>
    </section>
  );
}

interface MastodonPostsSectionProps {
  posts: FeedItem[];
  nowMs: number;
  isSavedItem?: (item: FeedItem) => boolean;
  onToggleSave?: (item: FeedItem) => void;
}

export function MastodonPostsSection({ posts, nowMs, isSavedItem, onToggleSave }: MastodonPostsSectionProps) {
  if (posts.length === 0) return null;

  return (
    <section aria-label="Trending Mastodon posts" className="mt-8">
      <div className="mb-3 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-6">
        <h2 className="text-sm font-semibold text-[var(--text)]">
          Trending Posts on Mastodon
        </h2>
        <span className="font-mono text-[11px] tabular-nums text-[var(--text-2)]">
          {posts.length} post{posts.length === 1 ? '' : 's'}
        </span>
      </div>
      <div
        data-testid="mastodon-grid"
        className="grid grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-3"
      >
        {posts.map((post, idx) => (
          <FeedCard key={post.id} item={post} index={idx} nowMs={nowMs} saved={isSavedItem?.(post) ?? false} onToggleSave={onToggleSave} />
        ))}
      </div>
    </section>
  );
}
