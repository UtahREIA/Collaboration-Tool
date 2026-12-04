import type { Priority, Task } from "./types";

export const PRIORITIES: Priority[] = ["high", "medium", "low"];

export function priorityRank(p: Priority): number {
  return PRIORITIES.indexOf(p);
}

/** High -> Low, then due_date ascending. Null due dates sort last within their priority. */
export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const byPriority = priorityRank(a.priority) - priorityRank(b.priority);
    if (byPriority !== 0) return byPriority;
    if (a.due_date === b.due_date) return 0;
    if (a.due_date === null) return 1;
    if (b.due_date === null) return -1;
    return a.due_date < b.due_date ? -1 : 1; // YYYY-MM-DD compares lexically
  });
}

/** Non-empty priority groups in High, Medium, Low order, each sorted by due date. */
export function groupByPriority(tasks: Task[]): { priority: Priority; tasks: Task[] }[] {
  const sorted = sortTasks(tasks);
  return PRIORITIES.map((priority) => ({ priority, tasks: sorted.filter((t) => t.priority === priority) })).filter(
    (g) => g.tasks.length > 0,
  );
}
