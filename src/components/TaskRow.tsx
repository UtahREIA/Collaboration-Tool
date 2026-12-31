import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { Status, Task } from "@/lib/types";
import PriorityBadge from "./PriorityBadge";
import Avatar from "./Avatar";
import TaskCheckbox from "./TaskCheckbox";
import TaskStar from "./TaskStar";
import LabelChips from "./LabelChips";
import CopyLinkButton from "./CopyLinkButton";
import CloneTaskButton from "./CloneTaskButton";
import type { Label } from "@/lib/taskLabels";

const STATUS_LABEL: Record<Status, string> = { todo: "To do", in_progress: "In progress", done: "Done" };

type Assignees = Record<string, { name: string; avatar_url: string | null }>;

export default function TaskRow({ task, assignees, labels, starred }: { task: Task; assignees?: Assignees; labels?: Label[]; starred?: boolean }) {
  const a = task.assignee_id ? assignees?.[task.assignee_id] : undefined;
  const done = task.status === "done";
  const todayISO = new Date().toISOString().slice(0, 10);
  const overdue = !!task.due_date && !done && task.due_date < todayISO;
  return (
    <li className="flex flex-col gap-2 rounded-md border-b border-stone-200 px-2 py-3 last:border-b-0 hover:bg-stone-50 dark:border-stone-700 dark:hover:bg-stone-800 sm:flex-row sm:items-center sm:gap-3">
      <div className="flex min-w-0 items-start gap-3 sm:flex-1 sm:items-center">
        <Link href={`/my-tasks/${task.id}`} aria-label="Open details" className="text-stone-400 hover:text-stone-700 dark:hover:text-stone-200">
          <ChevronRight size={16} />
        </Link>
        <TaskCheckbox taskId={task.id} status={task.status} />
        <TaskStar taskId={task.id} starred={!!starred} />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <Link
            href={`/my-tasks/${task.id}`}
            className={`link font-medium ${done ? "text-stone-500 line-through dark:text-stone-400" : ""}`}
          >
            {task.title}
          </Link>
          <LabelChips labels={labels} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-8 sm:shrink-0 sm:pl-0">
        <PriorityBadge priority={task.priority} />
        {assignees && (
          <span className="flex items-center gap-1 text-sm text-stone-600 dark:text-stone-300 sm:w-36">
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
        <span
          className={`rounded-full px-2 py-0.5 text-xs ${
            overdue
              ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300"
              : "text-stone-600 dark:text-stone-300"
          }`}
        >
          {task.due_date ? `Due ${task.due_date}` : "No due date"}
        </span>
        <span className="text-sm text-stone-600 dark:text-stone-300 sm:w-24">{STATUS_LABEL[task.status]}</span>
        <CloneTaskButton taskId={task.id} taskTitle={task.title} />
        <CopyLinkButton taskId={task.id} />
      </div>
    </li>
  );
}
