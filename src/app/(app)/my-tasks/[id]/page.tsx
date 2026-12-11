import { Suspense } from "react";
import TaskDetail from "@/components/TaskDetail";
import TaskDetailSkeleton from "@/components/TaskDetailSkeleton";

export default async function EditTaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<TaskDetailSkeleton />}>
      <TaskDetail id={id} />
    </Suspense>
  );
}
