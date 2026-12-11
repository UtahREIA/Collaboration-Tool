"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Plus, X } from "lucide-react";
import { addDependency, removeDependency, type ActionResult } from "@/app/(app)/my-tasks/actions";
import type { TaskLite } from "@/lib/dependencies";
import type { Status } from "@/lib/types";

export default function TaskDependencies({
  taskId,
  taskStatus,
  blockedBy,
  blocking,
  candidates,
}: {
  taskId: string;
  taskStatus: Status;
  blockedBy: TaskLite[];
  blocking: TaskLite[];
  candidates: { id: string; title: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [selected, setSelected] = useState("");
  const [error, setError] = useState<string | null>(null);

  const blockerIds = new Set(blockedBy.map((b) => b.id));
  const options = candidates.filter((c) => c.id !== taskId && !blockerIds.has(c.id));
  const unfinished = blockedBy.filter((b) => b.status !== "done").length;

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

  return (
    <section aria-labelledby="deps-heading" className="card mt-6 max-w-lg p-4">
      <h2 id="deps-heading" className="text-lg font-semibold">Dependencies</h2>
      {taskStatus !== "done" && unfinished > 0 && (
        <p role="status" className="mt-2 rounded bg-amber-50 dark:bg-amber-950 px-2 py-1 text-sm text-amber-700 dark:text-amber-300">
          Blocked by {unfinished} unfinished task{unfinished === 1 ? "" : "s"}.
        </p>
      )}

      <h3 className="mt-3 text-sm font-medium">Blocked by</h3>
      {blockedBy.length === 0 ? (
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">Not blocked by any task.</p>
      ) : (
        <ul className="mt-1 space-y-1">
          {blockedBy.map((b) => (
            <li key={b.id} className="flex items-center gap-2 text-sm">
              <Link href={`/my-tasks/${b.id}`} className={`link ${b.status === "done" ? "text-stone-500 dark:text-stone-400 line-through" : ""}`}>
                {b.title}
              </Link>
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => removeDependency(taskId, b.id))}
                aria-label={`Remove blocker "${b.title}"`}
                className="ml-auto text-stone-500 hover:text-red-700"
              >
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex gap-2">
        <select
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          aria-label="Add a blocking task"
          className="input min-w-0 flex-1 text-sm"
        >
          <option value="">Select a task...</option>
          {options.map((c) => (
            <option key={c.id} value={c.id}>{c.title}</option>
          ))}
        </select>
        <button
          type="button"
          disabled={pending || !selected}
          onClick={() => run(() => addDependency(taskId, selected), () => setSelected(""))}
          className="btn-primary inline-flex items-center gap-1"
        >
          <Plus size={16} />Add
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">{error}</p>}

      <h3 className="mt-4 text-sm font-medium">Blocking</h3>
      {blocking.length === 0 ? (
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">Not blocking any task.</p>
      ) : (
        <ul className="mt-1 space-y-1">
          {blocking.map((b) => (
            <li key={b.id} className="text-sm">
              <Link href={`/my-tasks/${b.id}`} className="link">{b.title}</Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
