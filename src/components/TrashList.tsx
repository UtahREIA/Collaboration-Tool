"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { daysUntilPurge } from "@/lib/trash";
import TrashControls from "@/components/TrashControls";
import { destroyTasks, restoreTasks } from "@/app/(app)/my-tasks/actions";
import { destroyProjects, restoreProjects } from "@/app/(app)/projects/actions";

type Row = { id: string; label: string; archived_at: string | null };

// Trash list with multi-select: a Select all checkbox, a "Restore N" button
// that brings everything selected back, and a "Delete N forever" button that
// permanently removes them in one confirm. Per-row Restore / Delete forever
// stay for single items.
export default function TrashList({ kind, rows }: { kind: "task" | "project"; rows: Row[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);

  if (rows.length === 0) {
    return <p className="card mt-2 p-4 text-sm opacity-70">Trash is empty.</p>;
  }

  const allSelected = selected.size === rows.length;
  const noun = kind === "task" ? "task" : "project";

  function toggle(id: string) {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)));
  }

  function restoreSelected() {
    const ids = rows.map((r) => r.id).filter((id) => selected.has(id));
    if (ids.length === 0) return;
    setErr(null);
    start(async () => {
      try {
        const res = kind === "task" ? await restoreTasks(ids) : await restoreProjects(ids);
        if ("error" in res) setErr(res.error);
        else {
          setSelected(new Set());
          router.refresh();
        }
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Something went wrong");
      }
    });
  }

  function deleteSelected() {
    const ids = rows.map((r) => r.id).filter((id) => selected.has(id));
    if (ids.length === 0) return;
    if (!confirm(`Delete ${ids.length} ${ids.length === 1 ? noun : noun + "s"} forever? This cannot be undone.`)) return;
    setErr(null);
    start(async () => {
      try {
        const res = kind === "task" ? await destroyTasks(ids) : await destroyProjects(ids);
        if ("error" in res) setErr(res.error);
        else {
          setSelected(new Set());
          router.refresh();
        }
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Something went wrong");
      }
    });
  }

  return (
    <>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={allSelected}
            ref={(el) => {
              if (el) el.indeterminate = selected.size > 0 && !allSelected;
            }}
            onChange={toggleAll}
          />
          Select all
        </label>
        <button
          type="button"
          className="btn-secondary"
          disabled={pending || selected.size === 0}
          onClick={restoreSelected}
        >
          Restore{selected.size > 0 ? ` ${selected.size}` : ""}
        </button>
        <button
          type="button"
          className="inline-flex items-center justify-center rounded-lg bg-red-600 px-3 py-1.5 text-sm
                     font-medium text-white transition-colors hover:bg-red-700
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2
                     disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-red-500 dark:focus-visible:ring-offset-stone-900"
          disabled={pending || selected.size === 0}
          onClick={deleteSelected}
        >
          Delete {selected.size > 0 ? `${selected.size} ` : ""}forever
        </button>
        {err && (
          <span role="alert" className="text-xs text-red-600 dark:text-red-400">
            {err}
          </span>
        )}
      </div>

      <ul className="mt-2 flex flex-col gap-2">
        {rows.map((r) => (
          <li key={r.id} className="card flex flex-wrap items-center justify-between gap-3 p-3">
            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                aria-label={`Select ${r.label}`}
                checked={selected.has(r.id)}
                onChange={() => toggle(r.id)}
              />
              <div>
                <div className="font-medium">{r.label}</div>
                <div className="text-xs opacity-70">deletes in {daysUntilPurge(r.archived_at)}d</div>
              </div>
            </div>
            <TrashControls kind={kind} id={r.id} />
          </li>
        ))}
      </ul>
    </>
  );
}
