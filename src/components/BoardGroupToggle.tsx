import Link from "next/link";

export type BoardGroup = "status" | "assignee" | "section";

// Links that set ?view=board&group=, so the grouping is shareable and survives reload.
export default function BoardGroupToggle({ basePath, group }: { basePath: string; group: BoardGroup }) {
  const items: { key: BoardGroup; label: string }[] = [
    { key: "status", label: "Status" },
    { key: "assignee", label: "Assignee" },
    { key: "section", label: "Section" },
  ];
  return (
    <nav aria-label="Group board by" className="flex flex-wrap items-center gap-1">
      <span className="mr-1 text-sm text-stone-600 dark:text-stone-300">Group by</span>
      {items.map((i) => (
        <Link
          key={i.key}
          href={`${basePath}?view=board&group=${i.key}`}
          aria-current={group === i.key ? "page" : undefined}
          className={`${group === i.key ? "btn-primary" : "btn-secondary"}`}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
