import type { Status } from "@/lib/types";

// Board column order: To Do -> In Progress -> Done.
export const STATUS_OPTIONS: { value: Status; label: string }[] = [
  { value: "todo", label: "To Do" },
  { value: "in_progress", label: "In Progress" },
  { value: "done", label: "Done" },
];
