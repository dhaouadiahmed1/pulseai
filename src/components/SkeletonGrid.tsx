export function SkeletonGrid({ count = 6 }: { count?: number }) {
  return (
    <div
      className="grid grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-3"
      aria-label="Loading feed"
      aria-busy="true"
    >
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className={`animate-skeleton flex gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-4 ${
            index === 0 ? 'flex-col md:col-span-2' : ''
          }`}
        >
          {index === 0 && (
            <div className="aspect-video max-h-72 w-full rounded-xl bg-[var(--surface-2)] sm:max-h-80" />
          )}
          <div className="min-w-0 flex-1">
            <div className="h-4 w-32 rounded bg-[var(--border)]" />
            <div className="mt-2.5 h-5 w-11/12 rounded bg-[var(--border)]" />
            <div className="mt-1.5 h-5 w-3/4 rounded bg-[var(--border)]" />
            <div className="mt-2.5 space-y-1.5">
              <div className="h-3.5 w-full rounded bg-[var(--surface-2)]" />
              <div className="h-3.5 w-5/6 rounded bg-[var(--surface-2)]" />
            </div>
          </div>
          {index !== 0 && (
            <div className="aspect-[4/3] w-[76px] shrink-0 rounded-lg bg-[var(--surface-2)] sm:w-20" />
          )}
        </div>
      ))}
    </div>
  );
}
