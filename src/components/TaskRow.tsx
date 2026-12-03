import Link from "next/link";
import type { Status, Task } from "@/lib/types";
import PriorityBadge from "./PriorityBadge";

const STATUS_LABEL: Record<Status, string> = { todo: "To do", in_progress: "In progress", done: "Done" };

export default function TaskRow({ task }: { task: Task }) {
  return (
    <li className="flex items-center gap-3 border-b border-slate-200 py-2">
      <Link href={`/my-tasks/${task.id}`} className="flex-1 font-medium hover:underline">{task.title}</Link>
      <PriorityBadge priority={task.priority} />
      <span className="w-28 text-sm text-slate-600">{task.due_date ? `Due ${task.due_date}` : "No due date"}</span>
      <span className="w-24 text-sm text-slate-600">{STATUS_LABEL[task.status]}</span>
    </li>
  );
}
