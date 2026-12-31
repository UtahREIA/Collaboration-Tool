"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cloneTask } from "@/app/(app)/my-tasks/actions";
import { CLONE_DEFAULTS, type CloneOptions } from "@/lib/clone";

// Asana-style "Duplicate task" dialog: an editable name plus a checklist of
// what to carry over. Opens controlled (rendered = open); the caller owns the
// trigger and unmounts it via onClose. Shared by the board menu, list rows and
// the task detail page so Clone behaves the same everywhere.

type Toggle = keyof Omit<CloneOptions, "name">;

const INCLUDE: { key: Toggle; label: string }[] = [
  { key: "description", label: "Description" },
  { key: "assignee", label: "Assignee" },
  { key: "subtasks", label: "Subtasks" },
  { key: "attachments", label: "Attachments" },
  { key: "tags", label: "Tags" },
  { key: "project", label: "Project" },
  { key: "dueDate", label: "Due date" },
  { key: "dependencies", label: "Dependencies" },
  { key: "parent", label: "Parent task" },
];

export default function CloneTaskDialog({
  taskId,
  taskTitle,
  onClose,
  onCloned,
}: {
  taskId: string;
  taskTitle: string;
  onClose: () => void;
  onCloned?: (newId: string) => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(`${taskTitle} (copy)`);
  const [include, setInclude] = useState<Omit<CloneOptions, "name">>({ ...CLONE_DEFAULTS });
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  // Preselect the name so the user can retype immediately, like Asana.
  useEffect(() => {
    nameRef.current?.select();
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  function toggle(key: Toggle) {
    setInclude((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const title = name.trim();
    if (!title) {
      setError("Name is required.");
      return;
    }
    setError(null);
    start(async () => {
      try {
        const result = await cloneTask(taskId, { name: title, ...include });
        if ("error" in result) {
          setError(result.error);
          return;
        }
        onCloned?.(result.id);
        router.refresh();
        onClose();
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="clone-dialog-title"
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div className="card w-full max-w-md p-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2">
          <h2 id="clone-dialog-title" className="text-lg font-semibold">Clone task</h2>
          <button type="button" aria-label="Close" className="text-stone-400 hover:text-stone-700 dark:hover:text-stone-200" onClick={onClose}>
            &times;
          </button>
        </div>
        <form onSubmit={onSubmit} className="mt-3 space-y-3">
          <label className="block text-sm font-medium">
            Task name
            <input
              ref={nameRef}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="input mt-1"
              autoFocus
            />
          </label>
          <fieldset>
            <legend className="text-sm font-medium">Include</legend>
            <div className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1.5">
              {INCLUDE.map(({ key, label }) => (
                <label key={key} className="inline-flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={include[key]} onChange={() => toggle(key)} disabled={pending} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={pending} className="btn-primary">
              {pending ? "Cloning…" : "Create copy"}
            </button>
            <button type="button" onClick={onClose} disabled={pending} className="btn-secondary">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}
