export type MentionablePerson = { id: string; full_name: string | null; email: string };

/** Returns the distinct people @-mentioned in `body` by first name or email local-part (case-insensitive). */
export function parseMentions(body: string, people: MentionablePerson[]): MentionablePerson[] {
  const tokens = new Set((body.match(/@([a-zA-Z0-9._-]+)/g) ?? []).map((t) => t.slice(1).toLowerCase()));
  if (tokens.size === 0) return [];
  const seen = new Set<string>();
  const out: MentionablePerson[] = [];
  for (const p of people) {
    const first = (p.full_name?.trim().split(/\s+/)[0] ?? "").toLowerCase();
    const local = p.email.split("@")[0].toLowerCase();
    if (((first && tokens.has(first)) || tokens.has(local)) && !seen.has(p.id)) {
      seen.add(p.id);
      out.push(p);
    }
  }
  return out;
}
