"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { createSection } from "@/app/(app)/projects/actions";

// Asana-style "add a column" on a project board grouped by Section. A board
// column IS a section, so adding a column creates a section (the same action
// as "Manage sections"). Shown only when grouped by section and the viewer can
// manage the project.
export default function AddBoardColumn({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function add() {
    const n = name.trim();
    if (!n) return;
    setError(null);
    start(async () => {
      try {
        const r = await createSection(projectId, n);
        if ("error" in r) {
          setError(r.error);
        } else {
          setName("");
          setOpen(false);
          router.refresh();
        }
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-[17rem] shrink-0 items-center gap-1 self-start rounded-lg border border-dashed border-stone-300 p-3 text-sm font-medium text-stone-600 transition-colors hover:border-amber-300 hover:text-amber-800 dark:border-stone-700 dark:text-stone-300 dark:hover:border-amber-500/60 dark:hover:text-amber-300"
      >
        <Plus size={16} aria-hidden /> Add column
      </button>
    );
  }

  return (
    <div className="w-[17rem] shrink-0 self-start rounded-lg border border-stone-200 bg-stone-100 p-3 dark:border-stone-700 dark:bg-stone-900/50">
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add();
          } else if (e.key === "Escape") {
            setOpen(false);
            setName("");
          }
        }}
        placeholder="Column (section) name"
        aria-label="New column name"
        className="input w-full text-sm"
      />
      <div className="mt-2 flex gap-2">
        <button type="button" className="btn-primary" disabled={pending || !name.trim()} onClick={add}>
          Add
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            setOpen(false);
            setName("");
          }}
        >
          Cancel
        </button>
      </div>
      {error && <p role="alert" className="mt-1 text-sm text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}
