"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore } from "lucide-react";
import { setProjectActive } from "@/app/(app)/projects/actions";

// Archive (deactivate) / unarchive toggle. Archiving hides the project from the
// active lists and the connector's list_projects but keeps it and its tasks —
// it is reversible here and is NOT the same as Delete (Trash). Shown only to an
// admin or the project owner; the server RPC enforces the same check.
export default function ArchiveProjectButton({ projectId, active }: { projectId: string; active: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onToggle() {
    if (active && !confirm("Archive this project? It will be hidden from the projects list and from the connector until you unarchive it. Its tasks are kept.")) return;
    setError(null);
    start(async () => {
      try {
        const result = await setProjectActive(projectId, !active);
        if ("error" in result) {
          setError(result.error);
          return;
        }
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
        onClick={onToggle}
        className="btn-secondary inline-flex items-center gap-1.5"
        aria-label={active ? "Archive project" : "Unarchive project"}
      >
        {active ? <Archive size={16} aria-hidden /> : <ArchiveRestore size={16} aria-hidden />}
        {active ? "Archive" : "Unarchive"}
      </button>
      {error && <p role="alert" className="mt-1 text-sm text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}
