"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowUp, ArrowDown, Pencil, Trash2, Plus } from "lucide-react";
import { createSection, renameSection, deleteSection, moveSection } from "@/app/(app)/projects/actions";
import type { Section } from "@/lib/types";

// Admin/owner-only panel to add, rename, reorder and delete a project's
// sections. Deleting a section un-sections its tasks (it never deletes tasks).
export default function SectionsManager({ projectId, sections }: { projectId: string; sections: Section[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  function run(fn: () => Promise<{ ok: true } | { error: string }>, after?: () => void) {
    setError(null);
    start(async () => {
      try {
        const r = await fn();
        if ("error" in r) setError(r.error);
        else {
          after?.();
          router.refresh();
        }
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  return (
    <details className="card mt-4 p-4">
      <summary className="cursor-pointer text-sm font-medium">Manage sections ({sections.length})</summary>
      <div className="mt-3 space-y-2">
        {sections.length === 0 && (
          <p className="text-sm text-stone-600 dark:text-stone-300">No sections yet. Add one below.</p>
        )}
        <ul className="space-y-1">
          {sections.map((s, i) => (
            <li key={s.id} className="flex items-center gap-2">
              {editingId === s.id ? (
                <>
                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    aria-label="Section name"
                    className="input min-w-0 flex-1 text-sm"
                  />
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={pending || !editName.trim()}
                    onClick={() => run(() => renameSection(projectId, s.id, editName), () => setEditingId(null))}
                  >
                    Save
                  </button>
                  <button type="button" className="btn-secondary" onClick={() => setEditingId(null)}>Cancel</button>
                </>
              ) : (
                <>
                  <span className="min-w-0 flex-1 truncate text-sm">{s.name}</span>
                  <button
                    type="button"
                    aria-label={`Move ${s.name} up`}
                    title="Move up"
                    className="btn-secondary px-2"
                    disabled={pending || i === 0}
                    onClick={() => run(() => moveSection(projectId, s.id, -1))}
                  >
                    <ArrowUp className="h-4 w-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${s.name} down`}
                    title="Move down"
                    className="btn-secondary px-2"
                    disabled={pending || i === sections.length - 1}
                    onClick={() => run(() => moveSection(projectId, s.id, 1))}
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label={`Rename ${s.name}`}
                    title="Rename"
                    className="btn-secondary px-2"
                    onClick={() => {
                      setEditingId(s.id);
                      setEditName(s.name);
                    }}
                  >
                    <Pencil className="h-4 w-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${s.name}`}
                    title="Delete section"
                    className="btn-secondary px-2 text-red-600 dark:text-red-400"
                    disabled={pending}
                    onClick={() => {
                      if (!confirm(`Delete section "${s.name}"? Its tasks stay in the project with no section.`)) return;
                      run(() => deleteSection(projectId, s.id));
                    }}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
        <div className="flex items-end gap-2 pt-1">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (draft.trim()) run(() => createSection(projectId, draft), () => setDraft(""));
              }
            }}
            placeholder="New section name"
            aria-label="New section name"
            className="input min-w-0 flex-1 text-sm"
          />
          <button
            type="button"
            className="btn-primary inline-flex items-center gap-1"
            disabled={pending || !draft.trim()}
            onClick={() => run(() => createSection(projectId, draft), () => setDraft(""))}
          >
            <Plus className="h-4 w-4" aria-hidden /> Add
          </button>
        </div>
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      </div>
    </details>
  );
}
