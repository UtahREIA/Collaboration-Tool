"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const PRESETS = [
  { key: "all", label: "All time" },
  { key: "day", label: "Today" },
  { key: "week", label: "This Week" },
  { key: "month", label: "This Month" },
  { key: "year", label: "This Year" },
];

// Period filter for the My Tasks "Completed" tab. Pushes ?tab=completed&preset=…
// so the chosen period is shareable and survives reload.
export default function MyTasksPeriodFilter({ preset, from, to }: { preset: string; from: string; to: string }) {
  const router = useRouter();
  const [f, setF] = useState(from);
  const [t, setT] = useState(to);
  const go = (qs: string) => router.push(`/my-tasks?tab=completed&${qs}`);
  return (
    <div className="mt-4 flex flex-wrap items-end gap-3">
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            aria-pressed={preset === p.key}
            className={`btn-secondary${preset === p.key ? " ring-2 ring-amber-400" : ""}`}
            onClick={() => go(`preset=${p.key}`)}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs font-medium text-stone-500 dark:text-stone-400">
          From
          <input type="date" className="input" aria-label="From date" value={f} onChange={(e) => setF(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-stone-500 dark:text-stone-400">
          To
          <input type="date" className="input" aria-label="To date" value={t} onChange={(e) => setT(e.target.value)} />
        </label>
        <button
          type="button"
          className={`btn-secondary${preset === "custom" ? " ring-2 ring-amber-400" : ""}`}
          onClick={() => go(`preset=custom&from=${encodeURIComponent(f)}&to=${encodeURIComponent(t)}`)}
        >
          Apply
        </button>
      </div>
    </div>
  );
}
