"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { FolderKanban, ChevronDown, Search } from "lucide-react";
import type { Project } from "@/lib/types";

type Sort = "name-asc" | "name-desc" | "newest" | "oldest";

export default function ProjectList({ projects }: { projects: Project[] }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("name-asc");
  const [showArchived, setShowArchived] = useState(false);

  // Archived projects are kept but hidden from the main list; surface them in a
  // separate, collapsed section so they can be found and reopened (unarchive
  // lives on the project page). Trashed projects were already excluded upstream.
  const active = useMemo(() => projects.filter((p) => p.active !== false), [projects]);
  const archived = useMemo(() => projects.filter((p) => p.active === false), [projects]);

  const shown = useMemo(() => {
    const term = query.trim().toLowerCase();
    const filtered = term
      ? active.filter(
          (p) =>
            p.name.toLowerCase().includes(term) || (p.description ?? "").toLowerCase().includes(term),
        )
      : active;
    const byName = (a: Project, b: Project) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    const byCreated = (a: Project, b: Project) => (a.created_at ?? "").localeCompare(b.created_at ?? "");
    const cmp: Record<Sort, (a: Project, b: Project) => number> = {
      "name-asc": byName,
      "name-desc": (a, b) => byName(b, a),
      newest: (a, b) => byCreated(b, a),
      oldest: byCreated,
    };
    return [...filtered].sort(cmp[sort]);
  }, [active, query, sort]);

  const archivedSorted = useMemo(
    () => [...archived].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })),
    [archived],
  );

  return (
    <>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-xs">
          <Search size={16} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects…"
            aria-label="Search projects"
            className="input pl-8"
          />
        </div>
        <div className="relative w-full sm:w-48">
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            aria-label="Sort projects"
            className="select"
          >
            <option value="name-asc">Name (A–Z)</option>
            <option value="name-desc">Name (Z–A)</option>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
          <ChevronDown size={16} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 dark:text-stone-400" />
        </div>
        <span className="text-sm text-stone-500 dark:text-stone-400 sm:ml-auto">
          {shown.length} of {active.length}
        </span>
      </div>

      {shown.length === 0 ? (
        <div className="card mt-4 flex flex-col items-center gap-2 p-8 text-center text-stone-600 dark:text-stone-300">
          <FolderKanban size={32} className="text-amber-600 dark:text-amber-400" />
          <p>{query ? `No projects match “${query}”.` : "No projects yet."}</p>
        </div>
      ) : (
        <ul className="card mt-4 divide-y divide-stone-200 dark:divide-stone-700">
          {shown.map((p) => (
            <li key={p.id} className="flex items-start gap-3 px-4 py-3">
              <FolderKanban size={20} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="min-w-0">
                <Link href={`/projects/${p.id}`} className="link font-medium">
                  {p.name}
                </Link>
                {p.description && <p className="text-sm text-stone-600 dark:text-stone-300">{p.description}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}

      {archivedSorted.length > 0 && (
        <div className="mt-6">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            aria-expanded={showArchived}
            className="flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-stone-900 dark:text-stone-300 dark:hover:text-stone-100"
          >
            <ChevronDown size={16} className={`transition-transform ${showArchived ? "" : "-rotate-90"}`} aria-hidden />
            Archived ({archivedSorted.length})
          </button>
          {showArchived && (
            <ul className="card mt-2 divide-y divide-stone-200 dark:divide-stone-700">
              {archivedSorted.map((p) => (
                <li key={p.id} className="flex items-start gap-3 px-4 py-3">
                  <FolderKanban size={20} className="mt-0.5 shrink-0 text-stone-400 dark:text-stone-500" />
                  <div className="min-w-0">
                    <Link href={`/projects/${p.id}`} className="link font-medium">
                      {p.name}
                    </Link>
                    {p.description && <p className="text-sm text-stone-600 dark:text-stone-300">{p.description}</p>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
