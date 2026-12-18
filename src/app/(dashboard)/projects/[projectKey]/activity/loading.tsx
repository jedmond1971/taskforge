import { FeedSkeleton, HeaderSkeleton } from "@/components/ui/page-skeletons";

export default function Loading() {
  return (
    <div className="max-w-3xl space-y-6" aria-busy="true" aria-label="Loading activity">
      <HeaderSkeleton />
      <FeedSkeleton items={8} />
    </div>
  );
}
