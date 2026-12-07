"use client";

import { Download } from "lucide-react";
import { toReportCsv, type CsvMember, type CsvTotals } from "@/lib/reportCsv";

export default function ExportReportButton({
  members,
  overall,
  range,
}: {
  members: CsvMember[];
  overall: CsvTotals;
  range: { start: string; end: string };
}) {
  function onClick() {
    const csv = toReportCsv(members, overall, range);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `utah-reia-report-${range.start}_to_${range.end}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }
  return (
    <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={onClick}>
      <Download size={16} aria-hidden="true" /> Export CSV
    </button>
  );
}
