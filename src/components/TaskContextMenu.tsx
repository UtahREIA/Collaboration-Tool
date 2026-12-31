"use client";

import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setStatus, updateTask, trashTask } from "@/app/(app)/my-tasks/actions";
import { celebrate } from "@/lib/celebrate";
import { STATUS_OPTIONS } from "@/lib/status";
import { PRIORITIES } from "@/lib/priority";
import type { Priority, Status, Task } from "@/lib/types";

export type MenuPerson = { id: string; name: string };
export type MenuProject = { id: string; name: string };

const MENU_W = 240;
const PRIORITY_LABEL: Record<Priority, string> = { high: "High", medium: "Medium", low: "Low" };

// Right-click menu for a board card: quick status / priority / assignee / due
// date changes plus Open, Copy link and Delete — without opening the task.
// Positioned at the cursor and clamped to the viewport; closes on Escape, an
// outside click, or after a mutating action.
export default function TaskContextMenu({
  task,
  people,
  projects,
  at,
  onClose,
  onClone,
}: {
  task: Task;
  people: MenuPerson[];
  projects?: MenuProject[];
  at: { x: number; y: number };
  onClose: () => void;
  onClone: () => void;
}) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [pos, setPos] = useState(at);

  // Clamp into the viewport once we know the menu's real size.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    setPos({
      x: Math.min(at.x, window.innerWidth - width - 8),
      y: Math.min(at.y, window.innerHeight - height - 8),
    });
  }, [at.x, at.y]);

  // Close on Escape or an outside pointer press.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    function onDown(e: PointerEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown, true);
    };
  }, [onClose]);

  function run(fn: () => Promise<{ ok: true } | { error: string }>, after?: () => void) {
    setError(null);
    start(async () => {
      try {
        const r = await fn();
        if ("error" in r) {
          setError(r.error);
        } else {
          after?.();
          router.refresh();
          onClose();
        }
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  const section = "px-3 pt-2 text-[11px] font-semibold uppercase tracking-wide text-stone-400 dark:text-stone-500";
  const item =
    "flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-stone-100 disabled:opacity-50 dark:hover:bg-stone-800";
  const chip = (active: boolean) =>
    `rounded px-2 py-0.5 text-xs ${
      active
        ? "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200"
        : "bg-stone-100 text-stone-600 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:hover:bg-stone-700"
    }`;

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={`Actions for ${task.title}`}
      style={{ left: pos.x, top: pos.y, width: MENU_W }}
      className="fixed z-[80] overflow-hidden rounded-lg border border-stone-200 bg-white py-1 shadow-xl dark:border-stone-700 dark:bg-stone-900"
      onClick={(e) => e.stopPropagation()}
    >
      <button type="button" role="menuitem" className={`${item} font-medium`} disabled={pending} onClick={() => { router.push(`/my-tasks/${task.id}`); onClose(); }}>
        Open
      </button>

      <div className="my-1 border-t border-stone-200 dark:border-stone-700" />

      <div className={section}>Status</div>
      <div className="flex flex-wrap gap-1 px-3 py-1">
        {STATUS_OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            role="menuitem"
            disabled={pending}
            className={chip(task.status === o.value)}
            onClick={() => {
              if (task.status === o.value) return onClose();
              run(() => setStatus(task.id, o.value as Status), () => {
                if (o.value === "done" && task.status !== "done") celebrate();
              });
            }}
          >
            {o.label}
          </button>
        ))}
      </div>

      <div className={section}>Priority</div>
      <div className="flex flex-wrap gap-1 px-3 py-1">
        {PRIORITIES.map((p) => (
          <button
            key={p}
            type="button"
            role="menuitem"
            disabled={pending}
            className={chip(task.priority === p)}
            onClick={() => (task.priority === p ? onClose() : run(() => updateTask(task.id, { priority: p })))}
          >
            {PRIORITY_LABEL[p]}
          </button>
        ))}
      </div>

      <div className={section}>Assignee</div>
      <div className="px-3 py-1">
        <select
          aria-label="Assignee"
          disabled={pending}
          value={task.assignee_id ?? ""}
          onChange={(e) => run(() => updateTask(task.id, { assignee_id: e.target.value || null }))}
          className="input w-full !py-1 text-sm"
        >
          <option value="">Unassigned</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </div>

      {projects && projects.length > 0 && (
        <>
          <div className={section}>Project</div>
          <div className="px-3 py-1">
            <select
              aria-label="Project"
              disabled={pending}
              value={task.project_id ?? ""}
              onChange={(e) => {
                const next = e.target.value || null;
                if (next === (task.project_id ?? null)) return onClose();
                // Sections belong to a project, so clear the section when the
                // task moves — the old section no longer applies.
                run(() => updateTask(task.id, { project_id: next, section_id: null }));
              }}
              className="input w-full !py-1 text-sm"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
        </>
      )}

      <div className={section}>Due date</div>
      <div className="flex items-center gap-2 px-3 py-1">
        <input
          type="date"
          aria-label="Due date"
          disabled={pending}
          defaultValue={task.due_date ?? ""}
          onChange={(e) => run(() => updateTask(task.id, { due_date: e.target.value || null }))}
          className="input w-full !py-1 text-sm"
        />
        {task.due_date && (
          <button type="button" className="text-xs text-stone-500 hover:text-red-600 dark:hover:text-red-400" disabled={pending} onClick={() => run(() => updateTask(task.id, { due_date: null }))}>
            Clear
          </button>
        )}
      </div>

      <div className="my-1 border-t border-stone-200 dark:border-stone-700" />

      <button
        type="button"
        role="menuitem"
        className={item}
        disabled={pending}
        onClick={() => { onClose(); onClone(); }}
      >
        Clone…
      </button>
      <button
        type="button"
        role="menuitem"
        className={item}
        disabled={pending}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(`${window.location.origin}/my-tasks/${task.id}`);
          } catch {
            /* clipboard may be blocked; ignore */
          }
          onClose();
        }}
      >
        Copy link
      </button>
      <button
        type="button"
        role="menuitem"
        className={`${item} text-red-700 dark:text-red-400`}
        disabled={pending}
        onClick={() => {
          if (!confirm(`Delete "${task.title}"? It moves to Trash.`)) return;
          run(() => trashTask(task.id));
        }}
      >
        Delete
      </button>

      {error && <p role="alert" className="px-3 py-1 text-xs text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}
