"use client";

import Link from "next/link";
import { shiftMonth, ymParam, type YM } from "@/lib/calendar";

export default function CalendarNav({ ym }: { ym: YM }) {
  return (
    <div className="flex items-center gap-2">
      <Link href={`/calendar?month=${ymParam(shiftMonth(ym, -1))}`} className="btn-secondary">‹ Prev</Link>
      <Link href="/calendar" className="btn-secondary">Today</Link>
      <Link href={`/calendar?month=${ymParam(shiftMonth(ym, 1))}`} className="btn-secondary">Next ›</Link>
    </div>
  );
}
