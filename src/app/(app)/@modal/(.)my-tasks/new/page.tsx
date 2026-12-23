import { Suspense } from "react";
import NewTaskDetail from "@/components/NewTaskDetail";
import TaskDetailSkeleton from "@/components/TaskDetailSkeleton";
import TaskDrawer from "@/components/TaskDrawer";

// Intercepts soft navigation to /my-tasks/new so "New task" opens the same
// slide-in drawer as editing a task: the drawer and its skeleton paint
// instantly over the current page while the form's data loads, instead of a
// full navigation to a standalone page that waited on the whole round-trip.
// This static "new" interceptor takes precedence over the sibling
// (.)my-tasks/[id] interceptor, so "new" is never treated as a task id.
export default function InterceptedNewTask() {
  return (
    <TaskDrawer>
      <Suspense fallback={<TaskDetailSkeleton />}>
        <NewTaskDetail inModal />
      </Suspense>
    </TaskDrawer>
  );
}
