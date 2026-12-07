export type SubtaskLite = { id: string; title: string; status: string; due_date: string | null };

export function progress(subtasks: { status: string }[]): { done: number; total: number } {
  const total = subtasks.length;
  const done = subtasks.filter((s) => s.status === "done").length;
  return { done, total };
}
