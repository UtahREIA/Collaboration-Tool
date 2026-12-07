"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { trashProject } from "@/app/(app)/projects/actions";

export default function ProjectDangerZone({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onDelete() {
    if (!confirm("Delete this project? It moves to Trash (its tasks are kept and detached) and is permanently removed after 30 days.")) return;
    setError(null);
    start(async () => {
      try {
        const result = await trashProject(projectId);
        if ("error" in result) {
          setError(result.error);
          return;
        }
        router.push("/projects");
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  return (
    <div className="mt-8">
      <button
        type="button"
        disabled={pending}
        onClick={onDelete}
        className="btn-secondary text-red-600 border-red-300 hover:bg-red-50 dark:text-red-400 dark:border-red-700 dark:hover:bg-red-950"
      >
        Delete project
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}
