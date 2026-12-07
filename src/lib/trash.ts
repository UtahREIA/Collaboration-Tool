export const TRASH_RETENTION_DAYS = 30;

/** Whole days until a row archived at `archivedAt` is auto-purged, relative to `now`. >=0, floored at 0. */
export function daysUntilPurge(archivedAt: string | null, now: Date = new Date()): number {
  if (!archivedAt) return TRASH_RETENTION_DAYS;
  const purge = new Date(archivedAt).getTime() + TRASH_RETENTION_DAYS * 86400000;
  return Math.max(0, Math.ceil((purge - now.getTime()) / 86400000));
}
