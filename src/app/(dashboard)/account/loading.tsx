import { PanelsSkeleton } from "@/components/ui/page-skeletons";

// Renders inside the Account layout, below its header and tabs.
export default function Loading() {
  return <PanelsSkeleton panels={1} />;
}
