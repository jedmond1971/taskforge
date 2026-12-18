import { ListPageSkeleton } from "@/components/ui/page-skeletons";

export default function Loading() {
  return <ListPageSkeleton label="notifications" filters={2} avatar className="max-w-3xl" />;
}
