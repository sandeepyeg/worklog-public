import { LoadingRegion } from "@/components/page-header";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <LoadingRegion label="Loading reports">
      <div className="flex flex-wrap gap-2" aria-hidden>
        <Skeleton className="h-8 w-56" />
        <Skeleton className="ml-auto h-8 w-48" />
      </div>
      <div className="divide-y rounded-xl border" aria-hidden>
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="space-y-2 p-5">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}
