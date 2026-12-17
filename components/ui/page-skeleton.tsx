import { Bar } from "@/components/ui/skeleton";

/** Shown the moment you click (loading.tsx), until the page's data arrives: a header, tiles and rows. */
export function PageSkeleton({ header = true }: { header?: boolean }) {
  return (
    <div role="status" className="flex flex-col gap-8">
      <span className="sr-only">Loading…</span>
      {header ? (
        <div className="flex flex-col gap-3">
          <Bar className="rounded-lg h-3 w-28" />
          <Bar className="rounded-lg h-8 w-64" />
          <Bar className="rounded-lg h-4 w-96 max-w-full" />
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Bar key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <div className="flex flex-col gap-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <Bar key={i} className="h-12 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
