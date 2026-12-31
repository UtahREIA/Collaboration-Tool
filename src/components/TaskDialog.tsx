"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createTask, setStatus, trashTask, updateTask } from "@/app/(app)/my-tasks/actions";
import type { ActionResult } from "@/app/(app)/my-tasks/actions";
import CopyLinkButton from "@/components/CopyLinkButton";
import CloneTaskButton from "@/components/CloneTaskButton";
import { celebrate } from "@/lib/celebrate";
import type { Priority, Status, Task } from "@/lib/types";
import { RULES, sanitizeWeekdays, type CustomUnit, type Rule } from "@/lib/recurrence";

export type PersonOption = { id: string; full_name: string | null; email: string };
export type ProjectOption = { id: string; name: string };
export type LabelOption = { id: string; name: string; color: string };

const REPEAT_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const REPEAT_LABELS: Record<Rule, string> = { none: "None", daily: "Daily", weekly: "Weekly", monthly: "Monthly", yearly: "Yearly", custom: "Custom" };
const REPEAT_UNITS: { value: CustomUnit; label: string }[] = [
  { value: "day", label: "Days" },
  { value: "week", label: "Weeks" },
  { value: "month", label: "Months" },
];

export type SectionOption = { id: string; name: string };

type Props = {
  task?: Task; // present = edit mode
  people: PersonOption[];
  projects: ProjectOption[];
  defaultAssigneeId: string;
  canDelete?: boolean;
  allLabels?: LabelOption[]; // create mode only: inline label picker
  // Sections keyed by project id. The Section select shows the selected
  // project's sections (none loaded for a project => no Section select).
  sectionsByProject?: Record<string, SectionOption[]>;
  inModal?: boolean; // rendered inside the intercepting-route drawer
};

const field = "input mt-1";

export default function TaskDialog({ task, people, projects, defaultAssigneeId, canDelete, allLabels, sectionsByProject, inModal }: Props) {
  const router = useRouter();

  // Dismiss on Cancel: from the drawer, return to the page it opened over
  // (project page, board, My Tasks); as a standalone page, go to My Tasks.
  function dismiss() {
    if (inModal) router.back();
    else router.push("/my-tasks");
  }
  // Dismiss after a successful change: refresh the underlying page first so its
  // list reflects the edit, then close the drawer.
  function dismissAfterChange() {
    if (inModal) {
      router.refresh();
      router.back();
    } else {
      router.push("/my-tasks");
    }
  }
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Project + section are controlled so the Section select tracks the chosen
  // project. section_id is preserved even when no Section select is shown
  // (e.g. the project's sections weren't loaded), so editing never clears it.
  const [projectId, setProjectId] = useState<string>(task?.project_id ?? "");
  const [sectionId, setSectionId] = useState<string>(task?.section_id ?? "");
  const sectionOptions = (sectionsByProject?.[projectId] ?? []);
  // Create-mode only: labels to link and subtasks to create with the new task.
  const [selectedLabels, setSelectedLabels] = useState<Set<string>>(new Set());
  const [subtasks, setSubtasks] = useState<string[]>([]);
  const [subtaskDraft, setSubtaskDraft] = useState("");
  const [repeatRule, setRepeatRule] = useState<Rule>("none");
  const [repeatWeekdays, setRepeatWeekdays] = useState<number[]>([]);
  const [repeatNextDue, setRepeatNextDue] = useState("");
  const [repeatIntervalN, setRepeatIntervalN] = useState(1);
  const [repeatIntervalUnit, setRepeatIntervalUnit] = useState<CustomUnit>("day");
  // Weekday picker: weekly, or custom "every 1 week". Every N>1 weeks has no weekday support.
  const showRepeatWeekdays =
    repeatRule === "weekly" || (repeatRule === "custom" && repeatIntervalUnit === "week" && repeatIntervalN === 1);

  function toggleLabel(id: string) {
    setSelectedLabels((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function addSubtask() {
    const t = subtaskDraft.trim();
    if (!t) return;
    setSubtasks((prev) => [...prev, t]);
    setSubtaskDraft("");
  }
  function toggleWeekday(day: number) {
    setRepeatWeekdays((w) => (w.includes(day) ? w.filter((d) => d !== day) : sanitizeWeekdays([...w, day])));
  }

  function run(fn: () => Promise<ActionResult>) {
    setError(null);
    start(async () => {
      try {
        const result = await fn();
        if ("error" in result) {
          setError(result.error);
          return;
        }
        dismissAfterChange();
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
      project_id: projectId || null,
      priority: f.get("priority") as Priority,
      status: f.get("status") as Status,
      due_date: String(f.get("due_date")) || null,
      estimated_minutes: f.get("estimated_minutes") ? Number(f.get("estimated_minutes")) : null,
      // A section only belongs to its project; if no project is selected the
      // task can't be in a section.
      section_id: projectId ? (sectionId || null) : null,
    };
    if (task) {
      run(() => updateTask(task.id, input));
      return;
    }
    // Create mode: validate the repeat, create the task with its labels/subtasks/repeat,
    // then open the new task so attachments and comments are ready.
    if (repeatRule !== "none" && !repeatNextDue) {
      setError("Pick the next date for the repeat.");
      return;
    }
    setError(null);
    start(async () => {
      try {
        const result = await createTask(input, {
          labelIds: [...selectedLabels],
          subtasks,
          recurrence:
            repeatRule !== "none"
              ? {
                  rule: repeatRule,
                  weekdays: showRepeatWeekdays ? repeatWeekdays : [],
                  next_due: repeatNextDue || null,
                  ...(repeatRule === "custom" ? { interval_n: repeatIntervalN, interval_unit: repeatIntervalUnit } : {}),
                }
              : undefined,
        });
        if ("error" in result) {
          setError(result.error);
          return;
        }
        router.push(`/my-tasks/${result.id}`);
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="task-dialog-title" className="card max-w-lg p-4">
      <div className="flex items-center justify-between gap-2">
        <h1 id="task-dialog-title" className="text-xl font-semibold">{task ? "Edit task" : "New task"}</h1>
        {task && <CopyLinkButton taskId={task.id} variant="button" />}
      </div>
      <form onSubmit={onSubmit} className="mt-4 space-y-3">
        <label className="block text-sm font-medium">
          Title
          <input name="title" required defaultValue={task?.title ?? ""} className={field} />
        </label>
        <label className="block text-sm font-medium">
          Description
          <textarea name="description" rows={8} defaultValue={task?.description ?? ""} className={`${field} min-h-40 resize-y`} />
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
          Estimated time (minutes)
          <input
            type="number"
            name="estimated_minutes"
            min={0}
            step={5}
            inputMode="numeric"
            placeholder="e.g. 30"
            defaultValue={task?.estimated_minutes ?? ""}
            className={field}
          />
        </label>
        <label className="block text-sm font-medium">
          Project
          <select
            name="project_id"
            value={projectId}
            onChange={(e) => {
              setProjectId(e.target.value);
              setSectionId(""); // a section belongs to one project; reset on change
            }}
            className={field}
          >
            <option value="">No project</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        {sectionOptions.length > 0 && (
          <label className="block text-sm font-medium">
            Section
            <select name="section_id" value={sectionId} onChange={(e) => setSectionId(e.target.value)} className={field}>
              <option value="">No section</option>
              {sectionOptions.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>
        )}
        {!task && allLabels && allLabels.length > 0 && (
          <div>
            <span className="block text-sm font-medium">Labels</span>
            <div className="mt-1 flex flex-wrap gap-2">
              {allLabels.map((l) => {
                const on = selectedLabels.has(l.id);
                return (
                  <button
                    key={l.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleLabel(l.id)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                      on ? "" : "opacity-70 hover:opacity-100"
                    }`}
                    style={{
                      backgroundColor: l.color + "22",
                      color: l.color,
                      borderColor: l.color,
                      ...(on ? { boxShadow: `0 0 0 2px ${l.color}` } : {}),
                    }}
                  >
                    {on && <span aria-hidden>&#10003;</span>}
                    {l.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {!task && (
          <div>
            <span className="block text-sm font-medium">Subtasks</span>
            {subtasks.length > 0 && (
              <ul className="mt-1 space-y-1">
                {subtasks.map((t, i) => (
                  <li key={i} className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{t}</span>
                    <button
                      type="button"
                      className="text-xs text-red-600 hover:underline dark:text-red-400"
                      onClick={() => setSubtasks((prev) => prev.filter((_, j) => j !== i))}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-1 flex gap-2">
              <input
                value={subtaskDraft}
                onChange={(e) => setSubtaskDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addSubtask();
                  }
                }}
                placeholder="Add a subtask"
                aria-label="New subtask title"
                className="input min-w-0 flex-1 text-sm"
              />
              <button type="button" className="btn-secondary" onClick={addSubtask} disabled={!subtaskDraft.trim()}>
                Add
              </button>
            </div>
          </div>
        )}
        {!task && (
          <div>
            <span className="block text-sm font-medium">Repeat</span>
            <div className="mt-1 space-y-3">
              <select
                value={repeatRule}
                onChange={(e) => setRepeatRule(e.target.value as Rule)}
                aria-label="Repeat rule"
                className="input text-sm"
              >
                {RULES.map((r) => (
                  <option key={r} value={r}>{REPEAT_LABELS[r]}</option>
                ))}
              </select>
              {repeatRule === "custom" && (
                <div className="flex items-center gap-2 text-sm">
                  <span>Every</span>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={repeatIntervalN}
                    onChange={(e) =>
                      setRepeatIntervalN(Math.min(365, Math.max(1, Math.floor(Number(e.target.value)) || 1)))
                    }
                    aria-label="Repeat interval"
                    className="input w-20"
                  />
                  <select
                    value={repeatIntervalUnit}
                    onChange={(e) => setRepeatIntervalUnit(e.target.value as CustomUnit)}
                    aria-label="Repeat interval unit"
                    className="input w-28 text-sm"
                  >
                    {REPEAT_UNITS.map((u) => (
                      <option key={u.value} value={u.value}>{u.label}</option>
                    ))}
                  </select>
                </div>
              )}
              {showRepeatWeekdays && (
                <div className="flex flex-wrap gap-3" role="group" aria-label="Repeat on weekdays">
                  {REPEAT_DAYS.map((label, i) => (
                    <label key={label} className="inline-flex items-center gap-1 text-sm">
                      <input
                        type="checkbox"
                        checked={repeatWeekdays.includes(i + 1)}
                        onChange={() => toggleWeekday(i + 1)}
                      />
                      {label}
                    </label>
                  ))}
                </div>
              )}
              {repeatRule !== "none" && (
                <label className="block text-sm">
                  Next on
                  <input
                    type="date"
                    value={repeatNextDue}
                    onChange={(e) => setRepeatNextDue(e.target.value)}
                    className="input mt-1"
                  />
                </label>
              )}
            </div>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={pending} className="btn-primary">Save</button>
          {task && (
            <>
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  run(async () => {
                    const r = await setStatus(task.id, "done");
                    if (!("error" in r) && task.status !== "done") celebrate();
                    return r;
                  })
                }
                className="btn-secondary"
              >
                Mark done
              </button>
              <CloneTaskButton taskId={task.id} taskTitle={task.title} variant="button" />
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
          <button type="button" onClick={dismiss} className="btn-secondary">Cancel</button>
        </div>
      </form>
    </div>
  );
}
