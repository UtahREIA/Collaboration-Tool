"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createTask, setStatus, trashTask, updateTask } from "@/app/(app)/my-tasks/actions";
import type { ActionResult } from "@/app/(app)/my-tasks/actions";
import type { Priority, Status, Task } from "@/lib/types";

export type PersonOption = { id: string; full_name: string | null; email: string };
export type ProjectOption = { id: string; name: string };

type Props = {
  task?: Task; // present = edit mode
  people: PersonOption[];
  projects: ProjectOption[];
  defaultAssigneeId: string;
  canDelete?: boolean;
};

const field = "input mt-1";

export default function TaskDialog({ task, people, projects, defaultAssigneeId, canDelete }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run(fn: () => Promise<ActionResult>) {
    setError(null);
    start(async () => {
      try {
        const result = await fn();
        if ("error" in result) {
          setError(result.error);
          return;
        }
        router.push("/my-tasks");
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const title = String(f.get("title")).trim();
    if (!title) {
      setError("Title is required.");
      return;
    }
    const input = {
      title,
      description: String(f.get("description") ?? ""),
      assignee_id: String(f.get("assignee_id")) || null,
      project_id: String(f.get("project_id")) || null,
      priority: f.get("priority") as Priority,
      status: f.get("status") as Status,
      due_date: String(f.get("due_date")) || null,
    };
    run(() => (task ? updateTask(task.id, input) : createTask(input)));
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="task-dialog-title" className="card max-w-lg p-4">
      <h1 id="task-dialog-title" className="text-xl font-semibold">{task ? "Edit task" : "New task"}</h1>
      <form onSubmit={onSubmit} className="mt-4 space-y-3">
        <label className="block text-sm font-medium">
          Title
          <input name="title" required defaultValue={task?.title ?? ""} className={field} />
        </label>
        <label className="block text-sm font-medium">
          Description
          <textarea name="description" rows={3} defaultValue={task?.description ?? ""} className={field} />
        </label>
        <label className="block text-sm font-medium">
          Assignee
          <select name="assignee_id" defaultValue={task ? (task.assignee_id ?? "") : defaultAssigneeId} className={field}>
            <option value="">Unassigned</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>{p.full_name || p.email}</option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Priority
          <select name="priority" defaultValue={task?.priority ?? "medium"} className={field}>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </label>
        <label className="block text-sm font-medium">
          Status
          <select name="status" defaultValue={task?.status ?? "todo"} className={field}>
            <option value="todo">To do</option>
            <option value="in_progress">In progress</option>
            <option value="done">Done</option>
          </select>
        </label>
        <label className="block text-sm font-medium">
          Due date
          <input type="date" name="due_date" defaultValue={task?.due_date ?? ""} className={field} />
        </label>
        <label className="block text-sm font-medium">
          Project
          <select name="project_id" defaultValue={task?.project_id ?? ""} className={field}>
            <option value="">No project</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={pending} className="btn-primary">Save</button>
          {task && (
            <>
              <button type="button" disabled={pending} onClick={() => run(() => setStatus(task.id, "done"))} className="btn-secondary">
                Mark done
              </button>
              {canDelete && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    if (!confirm("Delete this task? It moves to Trash and is permanently removed after 30 days.")) return;
                    run(() => trashTask(task.id));
                  }}
                  className="btn-secondary text-red-600 border-red-300 hover:bg-red-50 dark:text-red-400 dark:border-red-700 dark:hover:bg-red-950"
                >
                  Delete
                </button>
              )}
            </>
          )}
          <button type="button" onClick={() => router.push("/my-tasks")} className="btn-secondary">Cancel</button>
        </div>
      </form>
    </div>
  );
}
