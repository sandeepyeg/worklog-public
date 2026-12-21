import { LoadingRegion } from "@/components/page-header";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <LoadingRegion label="Loading history">
      <Skeleton className="h-32 w-full rounded-xl" aria-hidden />
      <div className="space-y-2" aria-hidden>
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-24 w-full rounded-xl" />
        ))}
      </div>
    </LoadingRegion>
  );
}
