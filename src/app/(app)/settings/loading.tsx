import { LoadingRegion } from "@/components/page-header";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <LoadingRegion label="Loading settings">
      <Skeleton className="h-12 w-full rounded-lg" aria-hidden />
      {Array.from({ length: 1 }, (_, card) => (
        <div key={card} className="space-y-4 rounded-xl border p-6" aria-hidden>
          <Skeleton className="h-5 w-32" />
          {Array.from({ length: 3 }, (_, row) => (
            <div key={row} className="grid gap-4 sm:grid-cols-3">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-4 w-40 sm:col-span-2" />
            </div>
          ))}
        </div>
      ))}
    </LoadingRegion>
  );
}
