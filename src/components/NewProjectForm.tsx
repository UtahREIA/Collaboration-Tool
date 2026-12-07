"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { createProject } from "@/app/(app)/projects/actions";

export default function NewProjectForm() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const name = String(new FormData(form).get("name"));
    setError(null);
    start(async () => {
      try {
        const result = await createProject({ name });
        if ("error" in result) setError(result.error);
        else form.reset();
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 flex items-end gap-2">
      <label className="text-sm font-medium">
        Project name
        <input name="name" required className="input mt-1" />
      </label>
      <button type="submit" disabled={pending} className="btn-primary inline-flex items-center gap-1"><Plus size={16} />Create project</button>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
    </form>
  );
}
