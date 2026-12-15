import { Suspense } from "react";
import TaskDetail from "@/components/TaskDetail";
import TaskDetailSkeleton from "@/components/TaskDetailSkeleton";
import TaskDrawer from "@/components/TaskDrawer";

export default async function InterceptedTask({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <TaskDrawer>
      <Suspense fallback={<TaskDetailSkeleton />}>
        <TaskDetail id={id} inModal />
      </Suspense>
    </TaskDrawer>
  );
}
