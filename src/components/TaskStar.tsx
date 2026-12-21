"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { toggleTaskStar } from "@/app/(app)/my-tasks/actions";

// Personal pin on a task. Optimistic toggle, mirrors ProjectStarPin's star.
export default function TaskStar({ taskId, starred, size = 16 }: { taskId: string; starred: boolean; size?: number }) {
  const router = useRouter();
  const [on, setOn] = useState(starred);
  const [pending, start] = useTransition();

  function toggle() {
    const next = !on;
    setOn(next); // optimistic
    start(async () => {
      const r = await toggleTaskStar(taskId, next);
      if ("error" in r) setOn(!next); // revert on failure
      router.refresh();
    });
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      aria-pressed={on}
      aria-label={on ? "Unpin this task" : "Pin this task"}
      title={on ? "Pinned (personal) — click to unpin" : "Pin this task (personal)"}
      className="shrink-0 rounded-sm p-1 text-stone-400 transition-colors hover:text-amber-600 disabled:opacity-50 dark:text-stone-500 dark:hover:text-amber-400"
    >
      <Star size={size} className={on ? "fill-amber-500 text-amber-500" : ""} aria-hidden="true" />
    </button>
  );
}
