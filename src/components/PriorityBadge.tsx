import type { Priority } from "@/lib/types";

const STYLES: Record<Priority, { label: string; className: string }> = {
  high: { label: "High", className: "bg-red-100 text-red-800" },
  medium: { label: "Medium", className: "bg-amber-100 text-amber-800" },
  low: { label: "Low", className: "bg-slate-100 text-slate-700" },
};

export function priorityLabel(p: Priority): string {
  return STYLES[p].label;
}

export default function PriorityBadge({ priority }: { priority: Priority }) {
  const { label, className } = STYLES[priority];
  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${className}`}>{label}</span>;
}
