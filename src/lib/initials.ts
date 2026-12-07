/** 1–2 letter initials from a name, falling back to the email's local part, then "?". */
export function initials(name?: string | null, email?: string | null): string {
  const src = (name && name.trim()) || (email ? email.split("@")[0] : "") || "";
  const parts = src.split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
