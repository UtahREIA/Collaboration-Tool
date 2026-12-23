import TaskDetailSkeleton from "@/components/TaskDetailSkeleton";

// Shown instantly while NewTaskPage loads its pickers (people, projects,
// labels, sections) from Supabase. Without this, a slow server made clicking
// "New task" look frozen — nothing appeared until the round-trip finished.
// The skeleton matches TaskDialog's `card max-w-lg p-4` shape.
export default function Loading() {
  return <TaskDetailSkeleton />;
}
