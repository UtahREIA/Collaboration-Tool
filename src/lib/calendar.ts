export type YM = { year: number; month: number }; // month 0-11
const pad = (n: number) => String(n).padStart(2, "0");
export function parseMonth(param: string | undefined, now: Date = new Date()): YM {
  const m = /^(\d{4})-(\d{2})$/.exec(param ?? "");
  if (m) {
    const mo = Number(m[2]) - 1;
    if (mo >= 0 && mo <= 11) return { year: Number(m[1]), month: mo };
  }
  return { year: now.getUTCFullYear(), month: now.getUTCMonth() };
}
export function ymLabel({ year, month }: YM): string {
  return new Date(Date.UTC(year, month, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}
export function ymParam({ year, month }: YM): string {
  return `${year}-${pad(month + 1)}`;
}
export function shiftMonth({ year, month }: YM, delta: number): YM {
  const d = new Date(Date.UTC(year, month + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
}
export function monthRange({ year, month }: YM): { start: string; end: string } {
  return { start: `${year}-${pad(month + 1)}-01`, end: new Date(Date.UTC(year, month + 1, 0)).toISOString().slice(0, 10) };
}
/** 6 rows x 7 days (Mon-first), each cell a YYYY-MM-DD string; includes leading/trailing days. */
export function monthMatrix({ year, month }: YM): string[][] {
  const first = new Date(Date.UTC(year, month, 1));
  const lead = (first.getUTCDay() + 6) % 7; // Mon=0
  const start = new Date(Date.UTC(year, month, 1 - lead));
  const weeks: string[][] = [];
  for (let w = 0; w < 6; w++) {
    const row: string[] = [];
    for (let d = 0; d < 7; d++) {
      const cur = new Date(start.getTime());
      cur.setUTCDate(start.getUTCDate() + w * 7 + d);
      row.push(cur.toISOString().slice(0, 10));
    }
    weeks.push(row);
  }
  return weeks;
}
