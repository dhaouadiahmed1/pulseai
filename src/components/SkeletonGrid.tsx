export function SkeletonGrid({ count = 6 }: { count?: number }) {
  return (
    <div
      className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
      aria-label="Loading feed"
      aria-busy="true"
    >
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="animate-skeleton flex flex-col justify-between rounded-2xl border border-[#1E2836] bg-[#121821] p-4 sm:p-5"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="h-5 w-24 rounded-md bg-[#1E2836]" />
              <div className="h-4 w-12 rounded bg-[#1E2836]" />
            </div>
            <div className="mt-3.5 h-5 w-11/12 rounded bg-[#1E2836]" />
            <div className="mt-2 h-5 w-3/4 rounded bg-[#1E2836]" />
            <div className="mt-3 space-y-2">
              <div className="h-3.5 w-full rounded bg-[#1A2330]" />
              <div className="h-3.5 w-5/6 rounded bg-[#1A2330]" />
            </div>
          </div>
          <div className="mt-5 flex items-center justify-between border-t border-[#1E2836]/80 pt-3">
            <div className="flex items-center gap-3">
              <div className="h-4 w-12 rounded bg-[#1E2836]" />
              <div className="h-4 w-12 rounded bg-[#1E2836]" />
            </div>
            <div className="h-4 w-4 rounded bg-[#1E2836]" />
          </div>
        </div>
      ))}
    </div>
  );
}
