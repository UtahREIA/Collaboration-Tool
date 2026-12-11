"use client";

import { useRouter, useSearchParams } from "next/navigation";
import type { SortKey } from "@/lib/listView";

const OPTIONS: { key: SortKey; label: string }[] = [
  { key: "due", label: "Due date" },
  { key: "assignee", label: "Assignee" },
  { key: "created", label: "Created" },
  { key: "created_by", label: "Created by" },
  { key: "completed", label: "Completed" },
  { key: "alpha", label: "Alphabetical" },
  { key: "priority", label: "Priority" },
];

// Sets ?sort=<key> while preserving every other param (quick filters, view, group).
export default function SortMenu({ basePath, current }: { basePath: string; current: SortKey }) {
  const router = useRouter();
  const sp = useSearchParams();

  function onChange(key: string) {
    const params = new URLSearchParams(sp.toString());
    params.set("sort", key);
    router.push(`${basePath}?${params.toString()}`);
  }

  return (
    <label className="mt-4 flex items-center gap-2 text-sm text-stone-600 dark:text-stone-300">
      Sort
      <select value={current} onChange={(e) => onChange(e.target.value)} className="btn-secondary">
        {OPTIONS.map((o) => (
          <option key={o.key} value={o.key}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
