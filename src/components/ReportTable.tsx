"use client";

import { useEffect, useState, useCallback } from "react";
import { X, Loader2 } from "lucide-react";
import type { MemberRow, Bucket } from "@/lib/reports";
import type { CsvDetailRow } from "@/lib/reportCsv";

const BUCKET_LABEL: Record<Bucket, string> = { completed: "Completed", inProgress: "In Progress", open: "Open" };

type Drawer = { member: MemberRow; bucket: Bucket } | null;

export default function ReportTable({
  members,
  range,
}: {
  members: MemberRow[];
  range: { start: string; end: string };
}) {
  const [drawer, setDrawer] = useState<Drawer>(null);
  const [rows, setRows] = useState<CsvDetailRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const close = useCallback(() => setDrawer(null), []);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawer, close]);

  useEffect(() => {
    if (!drawer) {
      setRows(null);
      setErr(null);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    setErr(null);
    const qs = new URLSearchParams({
      preset: "custom",
      from: range.start,
      to: range.end,
      assignee: drawer.member.id,
      status: drawer.bucket,
    });
    fetch(`/api/reports/tasks?${qs}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then((d: { rows: CsvDetailRow[] }) => setRows(d.rows))
      .catch((e) => {
        if (e.name !== "AbortError") setErr("Could not load tasks.");
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [drawer, range.start, range.end]);

  const cell = (member: MemberRow, bucket: Bucket, value: number) =>
    value > 0 ? (
      <button
        type="button"
        onClick={() => setDrawer({ member, bucket })}
        className="font-medium text-amber-700 underline-offset-2 hover:underline dark:text-amber-400"
        aria-label={`View ${member.name}'s ${BUCKET_LABEL[bucket]} tasks`}
      >
        {value}
      </button>
    ) : (
      <span className="text-stone-400 dark:text-stone-500">0</span>
    );

  return (
    <>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-stone-200 text-left dark:border-stone-700">
              <th className="p-3">Member</th>
              <th className="p-3">Completed</th>
              <th className="p-3">In Progress</th>
              <th className="p-3">Open</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id} className="border-b border-stone-100 last:border-0 dark:border-stone-800">
                <td className="p-3">{m.name}</td>
                <td className="p-3">{cell(m, "completed", m.completed)}</td>
                <td className="p-3">{cell(m, "inProgress", m.inProgress)}</td>
                <td className="p-3">{cell(m, "open", m.open)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {drawer && (
        <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label="Task details">
          <button type="button" aria-label="Close" className="absolute inset-0 bg-black/30" onClick={close} />
          <div className="relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-xl dark:bg-stone-900">
            <div className="flex items-start justify-between gap-3 border-b border-stone-200 p-4 dark:border-stone-700">
              <div>
                <h2 className="text-lg font-semibold">{drawer.member.name}</h2>
                <p className="text-sm text-stone-500 dark:text-stone-400">
                  {BUCKET_LABEL[drawer.bucket]}
                  {drawer.bucket === "completed" ? ` · ${range.start} to ${range.end}` : " · current"}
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
              {loading && (
                <div className="flex items-center gap-2 text-sm text-stone-500 dark:text-stone-400">
                  <Loader2 size={16} className="animate-spin" /> Loading…
                </div>
              )}
              {err && <p className="text-sm text-red-600 dark:text-red-400">{err}</p>}
              {rows && rows.length === 0 && (
                <p className="text-sm text-stone-500 dark:text-stone-400">No tasks.</p>
              )}
              {rows && rows.length > 0 && (
                <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                  {rows.map((t, i) => (
                    <li key={i} className="py-2.5">
                      <p className="font-medium">{t.task}</p>
                      <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                        {t.project || "No project"}
                        {t.completed_date && ` · completed ${t.completed_date}`}
                        {!t.completed_date && t.due_date && ` · due ${t.due_date}`}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
