"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { restoreTask, destroyTask } from "@/app/(app)/my-tasks/actions";
import { restoreProject, destroyProject } from "@/app/(app)/projects/actions";

export default function TrashControls({ kind, id }: { kind: "task" | "project"; id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);

  function run(action: "restore" | "destroy") {
    if (action === "destroy" && !confirm("Delete forever? This cannot be undone.")) return;
    setErr(null);
    start(async () => {
      try {
        const fn =
          kind === "task"
            ? action === "restore" ? restoreTask : destroyTask
            : action === "restore" ? restoreProject : destroyProject;
        const res = await fn(id);
        if ("error" in res) setErr(res.error);
        else router.refresh();
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Something went wrong");
      }
    });
  }

  return (
    <div className="flex items-center gap-2">
      <button type="button" className="btn-secondary" disabled={pending} onClick={() => run("restore")}>
        Restore
      </button>
      <button
        type="button"
        className="btn-secondary text-red-600 dark:text-red-400"
        disabled={pending}
        onClick={() => run("destroy")}
      >
        Delete forever
      </button>
      {err && <span role="alert" className="text-xs text-red-600 dark:text-red-400">{err}</span>}
    </div>
  );
}
