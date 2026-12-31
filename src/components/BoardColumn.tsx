"use client";

import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { setStatus } from "@/app/(app)/my-tasks/actions";
import { celebrate } from "@/lib/celebrate";
import { STATUS_OPTIONS } from "@/lib/status";
import type { Status, Task } from "@/lib/types";
import PriorityBadge from "./PriorityBadge";
import Avatar from "./Avatar";
import LabelChips from "./LabelChips";
import TaskCheckbox from "./TaskCheckbox";
import TaskStar from "./TaskStar";
import TaskContextMenu, { type MenuPerson, type MenuProject } from "./TaskContextMenu";
import CloneTaskDialog from "./CloneTaskDialog";
import type { Label } from "@/lib/taskLabels";

type Props = {
  columnLabel: string;
  tasks: Task[];
  assignees: Record<string, { name: string; avatar_url: string | null }>;
  labelsByTask?: Record<string, Label[]>;
  starredIds?: Set<string>;
  // All selectable people, for the right-click menu's assignee picker.
  people?: MenuPerson[];
  // All projects a task can be moved to, for the right-click menu's project picker.
  projects?: MenuProject[];
};

// A click anywhere on a card opens the task — except on its own controls
// (checkbox, star, the status select, the title link, labels). Those handle
// their own clicks, so we bail when the click originated inside one.
const INTERACTIVE = "a, button, select, input, label, [role='menuitem']";

export default function BoardColumn({ columnLabel, tasks, assignees, labelsByTask, starredIds, people, projects }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ taskId: string; x: number; y: number } | null>(null);
  // Clone lives above the menu: picking "Clone…" closes the menu and opens this
  // dialog, which must outlive the (now-unmounted) menu.
  const [clone, setClone] = useState<{ id: string; title: string } | null>(null);
  const headingId = `col-${useId()}`;
  const todayISO = new Date().toISOString().slice(0, 10);
  const menuTask = menu ? tasks.find((t) => t.id === menu.taskId) : undefined;

  function move(id: string, next: Status, was: Status) {
    setError(null);
    start(async () => {
      try {
        const result = await setStatus(id, next);
        if ("error" in result) setError(result.error);
        else {
          if (next === "done" && was !== "done") celebrate();
          router.refresh();
        }
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  function openTask(e: React.MouseEvent, id: string) {
    if ((e.target as HTMLElement).closest(INTERACTIVE)) return;
    router.push(`/my-tasks/${id}`);
  }

  return (
    <section aria-labelledby={headingId} className="flex max-h-full w-[17rem] shrink-0 flex-col rounded-lg border border-stone-200 bg-stone-100 p-3 dark:border-stone-700 dark:bg-stone-900/50">
      <h2 id={headingId} className="shrink-0 font-semibold">{columnLabel}</h2>
      {error && <p role="alert" className="shrink-0 text-sm text-red-700 dark:text-red-400">{error}</p>}
      <ul className="mt-2 min-h-0 space-y-2 overflow-y-auto">
        {tasks.map((t) => {
          const overdue = !!t.due_date && t.status !== "done" && t.due_date < todayISO;
          return (
            <li
              key={t.id}
              onClick={(e) => openTask(e, t.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                setMenu({ taskId: t.id, x: e.clientX, y: e.clientY });
              }}
              className="card cursor-pointer p-2 transition-shadow hover:shadow-md"
            >
              <div className="flex items-center gap-1.5">
                <TaskCheckbox taskId={t.id} status={t.status} size={16} />
                <TaskStar taskId={t.id} starred={!!starredIds?.has(t.id)} size={14} />
                <Link href={`/my-tasks/${t.id}`} className="link font-medium">{t.title}</Link>
              </div>
              <div className="mt-1 empty:hidden"><LabelChips labels={labelsByTask?.[t.id]} /></div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-stone-600 dark:text-stone-300">
                <PriorityBadge priority={t.priority} />
                {t.assignee_id ? (
                  <span className="flex items-center gap-1">
                    <Avatar url={assignees[t.assignee_id]?.avatar_url} name={assignees[t.assignee_id]?.name} size={20} />
                    {assignees[t.assignee_id]?.name ?? "Unknown"}
                  </span>
                ) : (
                  <span>Unassigned</span>
                )}
                {t.due_date && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ${
                      overdue
                        ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300"
                        : "bg-stone-200/70 text-stone-600 dark:bg-stone-800 dark:text-stone-300"
                    }`}
                  >
                    Due {t.due_date}
                  </span>
                )}
              </div>
              <select
                aria-label={`Move ${t.title}`}
                value={t.status}
                disabled={pending}
                onChange={(e) => move(t.id, e.target.value as Status, t.status)}
                className="input mt-1 !w-auto !px-1 !py-0.5 text-xs"
              >
                {STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </li>
          );
        })}
      </ul>
      {menu && menuTask && (
        <TaskContextMenu
          task={menuTask}
          people={people ?? []}
          projects={projects ?? []}
          at={{ x: menu.x, y: menu.y }}
          onClose={() => setMenu(null)}
          onClone={() => setClone({ id: menuTask.id, title: menuTask.title })}
        />
      )}
      {clone && (
        <CloneTaskDialog taskId={clone.id} taskTitle={clone.title} onClose={() => setClone(null)} />
      )}
    </section>
  );
}
