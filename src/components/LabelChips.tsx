import type { Label } from "@/lib/taskLabels";

export default function LabelChips({ labels }: { labels?: Label[] }) {
  if (!labels || labels.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {labels.map((l) => (
        <span
          key={l.id}
          className="rounded border px-1.5 py-0.5 text-[11px] leading-none"
          style={{ color: l.color, borderColor: l.color, backgroundColor: l.color + "1A" }}
        >
          {l.name}
        </span>
      ))}
    </span>
  );
}
