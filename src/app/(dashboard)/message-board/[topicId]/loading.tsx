import { FeedSkeleton, HeaderSkeleton } from "@/components/ui/page-skeletons";

export default function Loading() {
  return (
    <div className="max-w-3xl space-y-6" aria-busy="true" aria-label="Loading topic">
      <HeaderSkeleton />
      <FeedSkeleton items={5} />
    </div>
  );
}
