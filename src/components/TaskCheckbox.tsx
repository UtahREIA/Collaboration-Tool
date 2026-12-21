"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Circle, CheckCircle2 } from "lucide-react";
import { setStatus } from "@/app/(app)/my-tasks/actions";
import { celebrate } from "@/lib/celebrate";
import type { Status } from "@/lib/types";

export default function TaskCheckbox({ taskId, status, size = 20 }: { taskId: string; status: Status; size?: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const done = status === "done";
  function toggle() {
    start(async () => {
      try {
        const r = await setStatus(taskId, done ? "todo" : "done");
        if (!("error" in r)) {
          if (!done) celebrate(); // only when checking off, not when un-checking
          router.refresh();
        }
      } catch {
        /* ignore; row stays */
      }
    });
  }
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      aria-pressed={done}
      aria-label={done ? "Mark as not done" : "Mark as done"}
      className="shrink-0 text-stone-400 transition-colors hover:text-amber-600 disabled:opacity-50 dark:text-stone-500 dark:hover:text-amber-400"
    >
      {done ? <CheckCircle2 size={size} className="text-amber-600 dark:text-amber-400" /> : <Circle size={size} />}
    </button>
  );
}
