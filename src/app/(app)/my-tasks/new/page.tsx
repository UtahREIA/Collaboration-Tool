import NewTaskDetail from "@/components/NewTaskDetail";

// Full-page create form, rendered on a hard load or direct link to
// /my-tasks/new. Soft navigation from "New task" is intercepted by
// @modal/(.)my-tasks/new and opens as a drawer instead. Shares NewTaskDetail
// with that interceptor so both render the identical form.
export default function NewTaskPage() {
  return <NewTaskDetail />;
}
