import { LoadingRegion } from "@/components/page-header";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <LoadingRegion label="Loading today's notes">
      <div className="space-y-2" aria-hidden>
        <Skeleton className="h-48 w-full rounded-2xl" />
        <div className="flex justify-end">
          <Skeleton className="h-8 w-24" />
        </div>
      </div>
      <div className="flex gap-2" aria-hidden>
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-8 w-20 rounded-md" />
        ))}
      </div>
      <ol className="space-y-6" aria-hidden>
        {Array.from({ length: 3 }, (_, i) => (
          <li key={i} className="flex gap-4">
            <Skeleton className="h-4 w-11 shrink-0" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          </li>
        ))}
      </ol>
    </LoadingRegion>
  );
}
