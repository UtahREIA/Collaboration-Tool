"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const PRESETS = [
  { key: "day", label: "Today" },
  { key: "week", label: "This Week" },
  { key: "month", label: "This Month" },
  { key: "year", label: "This Year" },
];

export default function ReportFilters({ preset, from, to }: { preset: string; from: string; to: string }) {
  const router = useRouter();
  const [f, setF] = useState(from);
  const [t, setT] = useState(to);
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            aria-pressed={preset === p.key}
            className={`btn-secondary${preset === p.key ? " nav-tab-active ring-2 ring-amber-400" : ""}`}
            onClick={() => router.push(`/reports?preset=${p.key}`)}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input type="date" className="input" aria-label="From date" value={f} onChange={(e) => setF(e.target.value)} />
        <input type="date" className="input" aria-label="To date" value={t} onChange={(e) => setT(e.target.value)} />
        <button
          type="button"
          className="btn-primary"
          onClick={() =>
            router.push(`/reports?preset=custom&from=${encodeURIComponent(f)}&to=${encodeURIComponent(t)}`)
          }
        >
          Apply
        </button>
      </div>
    </div>
  );
}
