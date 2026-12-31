"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import CloneTaskDialog from "./CloneTaskDialog";

// A trigger that opens the shared Clone dialog. "icon" suits a list row's action
// cluster; "button" suits the task detail footer. The dialog owns the clone
// itself, so this only toggles it open.
type Props = {
  taskId: string;
  taskTitle: string;
  variant?: "icon" | "button";
  className?: string;
};

export default function CloneTaskButton({ taskId, taskTitle, variant = "icon", className = "" }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {variant === "button" ? (
        <button type="button" onClick={() => setOpen(true)} className={`btn-secondary ${className}`}>
          Clone
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Clone task"
          title="Clone task"
          className={`rounded-sm p-1 text-stone-400 transition-colors hover:bg-stone-100 hover:text-amber-700 dark:hover:bg-stone-800 dark:hover:text-amber-400 ${className}`}
        >
          <Copy size={16} aria-hidden="true" />
        </button>
      )}
      {open && <CloneTaskDialog taskId={taskId} taskTitle={taskTitle} onClose={() => setOpen(false)} />}
    </>
  );
}
