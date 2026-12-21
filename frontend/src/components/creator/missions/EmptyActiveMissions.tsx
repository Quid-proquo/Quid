import { EmptyState } from "@/components/ui/empty-state";
import { Plus } from "lucide-react";

export default function EmptyActiveMissions() {
  return (
    <EmptyState
      title="No Active Missions"
      description="You have no active missions at the moment. Click below to create a mission."
      action={{
        label: "Add New Mission",
        href: "/creator/missions/new",
        icon: Plus,
      }}
    />
  );
}
