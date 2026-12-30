"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, CalendarClock, CalendarDays, Inbox, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Priority, Status } from "@/lib/types";
import PriorityBadge from "@/components/PriorityBadge";

export type StatTask = {
  id: string;
  title: string;
  due_date: string | null;
  status: Status;
  priority: Priority;
  project: string | null;
};

export type BucketKey = "overdue" | "today" | "upcoming" | "noDate";
export type Bucket = { key: BucketKey; tasks: StatTask[] };

const STATUS_LABEL: Record<Status, string> = { todo: "To do", in_progress: "In progress", done: "Done" };

const META: Record<BucketKey, { label: string; Icon: LucideIcon; alert: boolean }> = {
  overdue: { label: "Overdue", Icon: AlertCircle, alert: true },
  today: { label: "Due today", Icon: CalendarClock, alert: false },
  upcoming: { label: "Upcoming", Icon: CalendarDays, alert: false },
  noDate: { label: "No date", Icon: Inbox, alert: false },
};

// The four Home summary cards. Each is a button that opens a right-side drawer
// listing the tasks in that bucket, mirroring the Reports "click a number"
// drawer. All data is passed in from the server — the drawer does no fetching.
export default function DashboardStatCards({ buckets }: { buckets: Bucket[] }) {
  const [open, setOpen] = useState<BucketKey | null>(null);
  const close = useCallback(() => setOpen(null), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  const byKey = Object.fromEntries(buckets.map((b) => [b.key, b.tasks])) as Record<BucketKey, StatTask[]>;
  const current = open ? byKey[open] ?? [] : [];

  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {buckets.map(({ key, tasks }) => {
          const { label, Icon, alert } = META[key];
          const danger = alert && tasks.length > 0;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setOpen(key)}
              aria-label={`View ${label} tasks`}
              className="card p-4 text-left transition-colors hover:bg-stone-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 dark:hover:bg-stone-800 dark:focus-visible:ring-offset-stone-900"
            >
              <Icon size={20} className={danger ? "text-red-600 dark:text-red-400" : "text-amber-600 dark:text-amber-400"} aria-hidden />
              <div className={`mt-2 text-2xl font-semibold ${danger ? "text-red-600 dark:text-red-400" : ""}`}>{tasks.length}</div>
              <div className="text-sm text-stone-600 dark:text-stone-300">{label}</div>
            </button>
          );
        })}
      </div>

      {open && (
        <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label={`${META[open].label} tasks`}>
          <button type="button" aria-label="Close" className="absolute inset-0 bg-black/30" onClick={close} />
          <div className="relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-xl dark:bg-stone-900">
            <div className="flex items-start justify-between gap-3 border-b border-stone-200 p-4 dark:border-stone-700">
              <div>
                <h2 className="text-lg font-semibold">{META[open].label}</h2>
                <p className="text-sm text-stone-500 dark:text-stone-400">
                  {current.length} {current.length === 1 ? "task" : "tasks"}
                </p>
              </div>
              <button
                type="button"
                onClick={close}
                className="rounded-md p-1 text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {current.length === 0 ? (
                <p className="text-sm text-stone-500 dark:text-stone-400">No tasks.</p>
              ) : (
                <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                  {current.map((t) => {
                    const overdue = !!t.due_date && t.status !== "done" && open === "overdue";
                    return (
                      <li key={t.id} className="py-2.5">
                        <Link href={`/my-tasks/${t.id}`} onClick={close} className="link font-medium">
                          {t.title}
                        </Link>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
                          <PriorityBadge priority={t.priority} />
                          <span className={overdue ? "text-red-600 dark:text-red-400" : ""}>
                            {t.due_date ? `Due ${t.due_date}` : "No due date"}
                          </span>
                          <span>· {STATUS_LABEL[t.status]}</span>
                          <span>· {t.project || "No project"}</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
