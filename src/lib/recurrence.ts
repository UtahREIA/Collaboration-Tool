/** Keep only valid isodow weekdays (1-7), deduped and sorted. */
export function sanitizeWeekdays(input: unknown): number[] {
  if (!Array.isArray(input)) return [];
  const set = new Set<number>();
  for (const v of input) {
    const n = Number(v);
    if (Number.isInteger(n) && n >= 1 && n <= 7) set.add(n);
  }
  return [...set].sort((a, b) => a - b);
}
export const RULES = ["none", "daily", "weekly", "monthly", "yearly", "custom"] as const;
export type Rule = (typeof RULES)[number];
export type CustomUnit = "day" | "week" | "month";

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function weekdayList(weekdays?: number[] | null): string {
  return sanitizeWeekdays(weekdays ?? [])
    .map((d) => DAY_NAMES[d - 1])
    .join(", ");
}

/** Human label for a recurrence setting, e.g. "Every 2 weeks on Mon, Wed". */
export function describeRecurrence(
  rule: Rule,
  interval_n?: number | null,
  interval_unit?: CustomUnit | null,
  weekdays?: number[] | null,
): string {
  switch (rule) {
    case "none":
      return "Does not repeat";
    case "daily":
      return "Daily";
    case "monthly":
      return "Monthly";
    case "yearly":
      return "Yearly";
    case "weekly": {
      const days = weekdayList(weekdays);
      return days ? `Weekly on ${days}` : "Weekly";
    }
    case "custom": {
      if (!interval_n || !interval_unit) return "Custom";
      const base = interval_n === 1 ? `Every ${interval_unit}` : `Every ${interval_n} ${interval_unit}s`;
      const days = interval_unit === "week" ? weekdayList(weekdays) : "";
      return days ? `${base} on ${days}` : base;
    }
  }
}
