import { Download } from "lucide-react";

// Downloads the full detailed report (one row per task) over the selected
// range from the admin-gated API, which streams it with a filename.
export default function ExportReportButton({ range }: { range: { start: string; end: string } }) {
  const qs = new URLSearchParams({ preset: "custom", from: range.start, to: range.end, format: "csv" });
  return (
    <a href={`/api/reports/tasks?${qs}`} className="btn-secondary inline-flex items-center gap-2">
      <Download size={16} aria-hidden="true" /> Export CSV
    </a>
  );
}
