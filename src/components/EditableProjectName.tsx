"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Pencil, X } from "lucide-react";
import { renameProject } from "@/app/(app)/projects/actions";

// The project title. For an admin or the project owner (canManage), a pencil
// reveals an inline rename field; the rename_project RPC enforces the same
// permission server-side. Shows the "Archived" badge when the project is
// inactive, matching the previous static heading.
export default function EditableProjectName({
  projectId,
  name,
  inactive,
  canManage,
}: {
  projectId: string;
  name: string;
  inactive: boolean;
  canManage: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function cancel() {
    setEditing(false);
    setValue(name);
    setError(null);
  }

  function save() {
    const clean = value.trim();
    if (!clean || clean === name) {
      cancel();
      return;
    }
    setError(null);
    start(async () => {
      try {
        const result = await renameProject(projectId, clean);
        if ("error" in result) {
          setError(result.error);
          return;
        }
        setEditing(false);
        router.refresh();
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  if (editing) {
    return (
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <input
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
              if (e.key === "Escape") cancel();
            }}
            disabled={pending}
            aria-label="Project name"
            className="input max-w-md text-xl font-semibold"
          />
          <button type="button" onClick={save} disabled={pending} className="btn-primary inline-flex items-center gap-1.5">
            <Check size={16} aria-hidden /> Save
          </button>
          <button type="button" onClick={cancel} disabled={pending} className="btn-secondary inline-flex items-center gap-1.5">
            <X size={16} aria-hidden /> Cancel
          </button>
        </div>
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      </div>
    );
  }

  return (
    <h1 className="group flex min-w-0 flex-wrap items-center gap-2 break-words text-2xl font-semibold">
      <span className="break-words">{name}</span>
      {inactive && (
        <span className="align-middle rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium text-stone-600 dark:bg-stone-700 dark:text-stone-300">
          Archived
        </span>
      )}
      {canManage && (
        <button
          type="button"
          onClick={() => {
            setValue(name);
            setEditing(true);
          }}
          aria-label="Rename project"
          className="shrink-0 rounded-md p-1 text-stone-400 opacity-0 transition hover:bg-stone-100 hover:text-stone-700 focus:opacity-100 group-hover:opacity-100 dark:hover:bg-stone-800 dark:hover:text-stone-200"
        >
          <Pencil size={16} aria-hidden />
        </button>
      )}
    </h1>
  );
}
