"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy } from "lucide-react";
import { duplicateProject } from "@/app/(app)/projects/actions";

// Clone this project as a template: creates a new project (owned by the caller)
// with the same description and section structure but no tasks, then opens it.
// Available to any signed-in viewer — it only creates a new project they own and
// never changes the source.
export default function DuplicateProjectButton({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onClick() {
    setError(null);
    start(async () => {
      try {
        const result = await duplicateProject(projectId);
        if ("error" in result) {
          setError(result.error);
          return;
        }
        router.push(`/projects/${result.id}`);
        router.refresh();
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  return (
    <div className="inline-flex flex-col items-end">
      <button
        type="button"
        disabled={pending}
        onClick={onClick}
        className="btn-secondary inline-flex items-center gap-1.5"
        aria-label="Duplicate project as a template"
      >
        <Copy size={16} aria-hidden />
        {pending ? "Duplicating…" : "Duplicate"}
      </button>
      {error && <p role="alert" className="mt-1 text-sm text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}
