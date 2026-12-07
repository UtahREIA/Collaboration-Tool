"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createTask } from "@/app/(app)/my-tasks/actions";

// Quick-add: a task in THIS project, assigned to the current user.
export default function AddProjectTask({ projectId, assigneeId }: { projectId: string; assigneeId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const title = String(new FormData(form).get("title")).trim();
    if (!title) {
      setError("Title is required.");
      return;
    }
    setError(null);
    start(async () => {
      try {
        const result = await createTask({ title, project_id: projectId, assignee_id: assigneeId });
        if ("error" in result) setError(result.error);
        else {
          form.reset();
          router.refresh(); // createTask only revalidates /my-tasks
        }
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 flex items-end gap-2">
      <label className="text-sm font-medium">
        New task title
        <input name="title" required className="mt-1 block rounded border border-slate-300 px-2 py-1 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100 dark:placeholder-slate-400" />
      </label>
      <button type="submit" disabled={pending} className="rounded bg-slate-900 dark:bg-slate-200 px-3 py-1 text-white dark:text-slate-900">Add task</button>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
    </form>
  );
}
