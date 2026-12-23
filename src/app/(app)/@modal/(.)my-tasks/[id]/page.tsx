import { Suspense } from "react";
import TaskDetail from "@/components/TaskDetail";
import TaskDetailSkeleton from "@/components/TaskDetailSkeleton";
import TaskDrawer from "@/components/TaskDrawer";

export default async function InterceptedTask({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // "/my-tasks/new" is the create-task page, not a task detail. The children
  // slot renders new/page.tsx (static beats [id]), but this modal slot only
  // has an [id] interceptor, so "new" would land here and TaskDetail would
  // query a task with id "new" — an invalid uuid that 500s the whole route.
  // Render nothing so the create page shows through.
  if (id === "new") return null;
  return (
    <TaskDrawer>
      <Suspense fallback={<TaskDetailSkeleton />}>
        <TaskDetail id={id} inModal />
      </Suspense>
    </TaskDrawer>
  );
}
