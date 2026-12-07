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
export const RULES = ["none", "daily", "weekly", "monthly"] as const;
export type Rule = (typeof RULES)[number];
