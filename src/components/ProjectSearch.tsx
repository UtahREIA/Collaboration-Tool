"use client";

import { Search, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";

// Debounced title search. Sets ?q=<text> (preserving view/group/quick/sort) so the
// server re-renders the filtered board/list. Local state is the source of truth while
// typing; the URL is updated after a short idle to avoid a navigation per keystroke.
export default function ProjectSearch({ basePath }: { basePath: string }) {
  const router = useRouter();
  const sp = useSearchParams();
  const [value, setValue] = useState(sp.get("q") ?? "");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function push(next: string) {
    const params = new URLSearchParams(sp.toString());
    if (next) params.set("q", next);
    else params.delete("q");
    router.replace(`${basePath}?${params.toString()}`);
  }

  function onChange(v: string) {
    setValue(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => push(v.trim()), 250);
  }

  function clear() {
    if (timer.current) clearTimeout(timer.current);
    setValue("");
    push("");
  }

  return (
    <div className="relative flex items-center">
      <Search aria-hidden className="pointer-events-none absolute left-2 h-4 w-4 text-stone-500 dark:text-stone-400" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search tasks…"
        aria-label="Search tasks in this project"
        className="input w-44 pl-8 pr-8 text-sm"
      />
      {value && (
        <button
          type="button"
          onClick={clear}
          aria-label="Clear search"
          className="absolute right-2 text-stone-500 hover:text-stone-700 dark:text-stone-400 dark:hover:text-stone-200"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
