"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createTask, setStatus, type ActionResult } from "@/app/(app)/my-tasks/actions";
import { progress, type SubtaskLite } from "@/lib/subtasks";

export default function Subtasks({
  parentId,
  parentProjectId,
  subtasks,
}: {
  parentId: string;
  parentProjectId: string | null;
  subtasks: SubtaskLite[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { done, total } = progress(subtasks);

  function run(fn: () => Promise<ActionResult>, onOk?: () => void) {
    setError(null);
    start(async () => {
      try {
        const r = await fn();
        if ("error" in r) {
          setError(r.error);
          return;
        }
        onOk?.();
        router.refresh();
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  function onAdd(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const t = title.trim();
    if (!t) return;
    run(
      () => createTask({ title: t, parent_task_id: parentId, project_id: parentProjectId }),
      () => setTitle(""),
    );
  }

  return (
    <section aria-labelledby="subtasks-heading" className="mt-6 max-w-lg rounded border dark:border-slate-700 p-4">
      <div className="flex items-center gap-2">
        <h2 id="subtasks-heading" className="text-lg font-semibold">Subtasks</h2>
        <span className="rounded bg-slate-100 dark:bg-slate-700 px-2 py-0.5 text-xs text-slate-700 dark:text-slate-200" aria-label={`${done} of ${total} done`}>
          {done}/{total}
        </span>
      </div>
      {subtasks.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">No subtasks yet.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {subtasks.map((s) => {
            const isDone = s.status === "done";
            return (
              <li key={s.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={isDone}
                  disabled={pending}
                  onChange={(e) => run(() => setStatus(s.id, e.target.checked ? "done" : "todo"))}
                  aria-label={`Mark "${s.title}" ${isDone ? "not done" : "done"}`}
                />
                <Link href={`/my-tasks/${s.id}`} className={`hover:underline ${isDone ? "text-slate-500 dark:text-slate-400 line-through" : ""}`}>
                  {s.title}
                </Link>
                {s.due_date && <span className="ml-auto text-xs text-slate-500 dark:text-slate-400">{s.due_date}</span>}
              </li>
            );
          })}
        </ul>
      )}
      <form onSubmit={onAdd} className="mt-4 flex gap-2">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add a subtask"
          aria-label="New subtask title"
          className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100 dark:placeholder-slate-400 text-sm"
        />
        <button type="submit" disabled={pending || !title.trim()} className="rounded bg-slate-900 dark:bg-slate-200 px-3 py-1 text-sm text-white dark:text-slate-900 disabled:opacity-50">
          Add
        </button>
      </form>
      {error && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">{error}</p>}
    </section>
  );
}
