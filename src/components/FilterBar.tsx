"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { TaskFilters } from "@/lib/taskFilters";

type Person = { id: string; full_name: string | null; email: string };
type Project = { id: string; name: string };

type LabelOpt = { id: string; name: string; color: string };

export default function FilterBar({
  filters,
  people,
  projects,
  labels,
}: {
  filters: TaskFilters;
  people: Person[];
  projects: Project[];
  labels: LabelOpt[];
}) {
  const router = useRouter();
  const [q, setQ] = useState(filters.q);
  const [status, setStatus] = useState(filters.status);
  const [priority, setPriority] = useState(filters.priority);
  const [assignee, setAssignee] = useState(filters.assignee);
  const [project, setProject] = useState(filters.project);
  const [label, setLabel] = useState(filters.label);

  function apply(e: React.FormEvent) {
    e.preventDefault();
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (status) p.set("status", status);
    if (priority) p.set("priority", priority);
    if (assignee) p.set("assignee", assignee);
    if (project) p.set("project", project);
    if (label) p.set("label", label);
    router.push("/search?" + p.toString());
  }

  function clear() {
    setQ(""); setStatus(""); setPriority(""); setAssignee(""); setProject(""); setLabel("");
    router.push("/search");
  }

  return (
    <form onSubmit={apply} role="search" className="mt-4 flex flex-wrap items-end gap-3">
      <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-sm">
        Search
        <input className="input" type="search" maxLength={100} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search task titles" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Status
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All</option>
          <option value="todo">To do</option>
          <option value="in_progress">In progress</option>
          <option value="done">Done</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Priority
        <select className="input" value={priority} onChange={(e) => setPriority(e.target.value)}>
          <option value="">All</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Assignee
        <select className="input" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
          <option value="">All</option>
          <option value="none">Unassigned</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>{p.full_name || p.email}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Project
        <select className="input" value={project} onChange={(e) => setProject(e.target.value)}>
          <option value="">All</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Label
        <select className="input" value={label} onChange={(e) => setLabel(e.target.value)}>
          <option value="">All</option>
          {labels.map((l) => (
            <option key={l.id} value={l.id}>{l.name}</option>
          ))}
        </select>
      </label>
      <div className="flex gap-2">
        <button type="submit" className="btn-primary">Apply</button>
        <button type="button" className="btn-secondary" onClick={clear}>Clear</button>
      </div>
    </form>
  );
}
