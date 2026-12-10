"use client";

import { useRouter, useSearchParams } from "next/navigation";
import type { QuickKey } from "@/lib/listView";

const CHIPS: { key: QuickKey; label: string }[] = [
  { key: "incomplete", label: "Incomplete" },
  { key: "completed", label: "Completed" },
  { key: "mine", label: "Mine" },
  { key: "due_this_week", label: "Due this week" },
  { key: "due_next_week", label: "Due next week" },
];

// Chips toggle ?quick=<key> (repeatable) while preserving all other params (view, group, sort).
export default function ListFilter({ basePath, active }: { basePath: string; active: QuickKey[] }) {
  const router = useRouter();
  const sp = useSearchParams();

  function push(next: QuickKey[]) {
    const params = new URLSearchParams(sp.toString());
    params.delete("quick");
    for (const k of next) params.append("quick", k);
    const qs = params.toString();
    router.push(qs ? `${basePath}?${qs}` : basePath);
  }

  function toggle(key: QuickKey) {
    push(active.includes(key) ? active.filter((k) => k !== key) : [...active, key]);
  }

  return (
    <div role="group" aria-label="Quick filters" className="mt-4 flex flex-wrap items-center gap-1">
      {CHIPS.map((c) => {
        const on = active.includes(c.key);
        return (
          <button
            key={c.key}
            type="button"
            aria-pressed={on}
            onClick={() => toggle(c.key)}
            className={on ? "btn-primary" : "btn-secondary"}
          >
            {c.label}
          </button>
        );
      })}
      {active.length > 0 && (
        <button type="button" onClick={() => push([])} className="link ml-1 text-sm">
          Clear
        </button>
      )}
    </div>
  );
}
