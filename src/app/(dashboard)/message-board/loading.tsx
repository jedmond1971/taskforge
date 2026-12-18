import { ListPageSkeleton } from "@/components/ui/page-skeletons";

export default function Loading() {
  return <ListPageSkeleton label="topics" avatar withAction className="max-w-4xl" />;
}
