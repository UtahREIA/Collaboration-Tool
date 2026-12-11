"use client";

import { Check, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { QuickKey } from "@/lib/listView";

const CHIPS: { key: QuickKey; label: string }[] = [
  { key: "incomplete", label: "Incomplete" },
  { key: "completed", label: "Completed" },
  { key: "mine", label: "Mine" },
  { key: "due_this_week", label: "Due this week" },
  { key: "due_next_week", label: "Due next week" },
];

// "Filter By:" dropdown — a multi-select checklist that toggles ?quick=<key>
// (repeatable, so filters still AND-combine) while preserving all other params.
export default function ListFilter({ basePath, active }: { basePath: string; active: QuickKey[] }) {
  const router = useRouter();
  const sp = useSearchParams();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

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

  const count = active.length;
  const summary =
    count === 0
      ? "All"
      : count === 1
        ? (CHIPS.find((c) => c.key === active[0])?.label ?? "1 selected")
        : `${count} selected`;

  return (
    <div ref={wrapRef} className="relative flex items-center gap-2 text-sm text-stone-600 dark:text-stone-300">
      <span className="font-medium">Filter By:</span>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="select flex min-w-[9rem] items-center justify-between gap-2 text-left"
      >
        <span className="truncate">{summary}</span>
        <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-stone-500 dark:text-stone-400" />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Filter tasks"
          aria-multiselectable="true"
          className="card absolute left-0 top-full z-20 mt-1 w-56 p-1 shadow-md"
        >
          {CHIPS.map((c) => {
            const on = active.includes(c.key);
            return (
              <button
                key={c.key}
                type="button"
                role="option"
                aria-selected={on}
                onClick={() => toggle(c.key)}
                className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm text-stone-700 transition-colors hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-700"
              >
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border ${
                    on
                      ? "border-amber-700 bg-amber-700 text-white dark:border-amber-600 dark:bg-amber-600"
                      : "border-stone-300 dark:border-stone-500"
                  }`}
                >
                  {on && <Check className="h-3 w-3" aria-hidden />}
                </span>
                {c.label}
              </button>
            );
          })}
          {count > 0 && (
            <button
              type="button"
              onClick={() => push([])}
              className="mt-1 w-full border-t border-stone-200 px-2 pt-2 pb-1 text-left text-sm text-amber-700 hover:underline dark:border-stone-700 dark:text-amber-400"
            >
              Clear all
            </button>
          )}
        </div>
      )}
    </div>
  );
}
