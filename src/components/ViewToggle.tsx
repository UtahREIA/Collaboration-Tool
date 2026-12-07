import Link from "next/link";

export type View = "list" | "board";

// Links that set ?view=, so the chosen view is shareable and survives reload.
export default function ViewToggle({ basePath, view }: { basePath: string; view: View }) {
  const items: { key: View; label: string }[] = [
    { key: "list", label: "List" },
    { key: "board", label: "Board" },
  ];
  return (
    <nav aria-label="Project view" className="flex gap-1">
      {items.map((i) => (
        <Link
          key={i.key}
          href={i.key === "list" ? basePath : `${basePath}?view=${i.key}`}
          aria-current={view === i.key ? "page" : undefined}
          className={`rounded border dark:border-slate-700 px-3 py-1 text-sm ${view === i.key ? "bg-slate-900 dark:bg-slate-200 text-white dark:text-slate-900" : ""}`}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
