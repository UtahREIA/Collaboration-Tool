import Link from "next/link";
import type { Status, Task } from "@/lib/types";
import PriorityBadge from "./PriorityBadge";
import Avatar from "./Avatar";

const STATUS_LABEL: Record<Status, string> = { todo: "To do", in_progress: "In progress", done: "Done" };

type Assignees = Record<string, { name: string; avatar_url: string | null }>;

export default function TaskRow({ task, assignees }: { task: Task; assignees?: Assignees }) {
  const a = task.assignee_id ? assignees?.[task.assignee_id] : undefined;
  return (
    <li className="flex items-center gap-3 border-b border-slate-200 py-3 last:border-b-0 dark:border-slate-700">
      <Link href={`/my-tasks/${task.id}`} className="link flex-1 font-medium">{task.title}</Link>
      <PriorityBadge priority={task.priority} />
      {assignees && (
        <span className="flex w-36 items-center gap-1 text-sm text-slate-600 dark:text-slate-300">
          {task.assignee_id ? (
            <>
              <Avatar url={a?.avatar_url} name={a?.name} size={24} />
              <span className="truncate">{a?.name ?? "Unknown"}</span>
            </>
          ) : (
            "Unassigned"
          )}
        </span>
      )}
      <span className="w-28 text-sm text-slate-600 dark:text-slate-300">{task.due_date ? `Due ${task.due_date}` : "No due date"}</span>
      <span className="w-24 text-sm text-slate-600 dark:text-slate-300">{STATUS_LABEL[task.status]}</span>
    </li>
  );
}
