"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { setStatus } from "@/app/(app)/my-tasks/actions";
import { STATUS_OPTIONS } from "@/lib/status";
import type { Status, Task } from "@/lib/types";
import PriorityBadge from "./PriorityBadge";
import Avatar from "./Avatar";

type Props = { status: Status; tasks: Task[]; assignees: Record<string, { name: string; avatar_url: string | null }> };

export default function BoardColumn({ status, tasks, assignees }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const label = STATUS_OPTIONS.find((o) => o.value === status)!.label;

  function move(id: string, next: Status) {
    setError(null);
    start(async () => {
      try {
        const result = await setStatus(id, next);
        if ("error" in result) setError(result.error);
        else router.refresh();
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  return (
    <section aria-labelledby={`col-${status}`} className="flex-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3">
      <h2 id={`col-${status}`} className="font-semibold">{label}</h2>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      <ul className="mt-2 space-y-2">
        {tasks.map((t) => (
          <li key={t.id} className="rounded border dark:border-slate-700 bg-white dark:bg-slate-800 p-2">
            <Link href={`/my-tasks/${t.id}`} className="font-medium hover:underline">{t.title}</Link>
            <div className="mt-1 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <PriorityBadge priority={t.priority} />
              {t.assignee_id ? (
                <span className="flex items-center gap-1">
                  <Avatar url={assignees[t.assignee_id]?.avatar_url} name={assignees[t.assignee_id]?.name} size={20} />
                  {assignees[t.assignee_id]?.name ?? "Unknown"}
                </span>
              ) : (
                <span>Unassigned</span>
              )}
            </div>
            <select
              aria-label={`Move ${t.title}`}
              value={t.status}
              disabled={pending}
              onChange={(e) => move(t.id, e.target.value as Status)}
              className="mt-1 rounded border border-slate-300 px-1 py-0.5 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100 dark:placeholder-slate-400 text-xs"
            >
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </li>
        ))}
      </ul>
    </section>
  );
}
