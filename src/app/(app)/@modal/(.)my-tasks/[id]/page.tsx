import TaskDetail from "@/components/TaskDetail";
import TaskDrawer from "@/components/TaskDrawer";

export default async function InterceptedTask({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <TaskDrawer>
      <TaskDetail id={id} inModal />
    </TaskDrawer>
  );
}
