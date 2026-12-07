// Pure builder (no server-only import) so it can be unit-tested under Node.
export function inviteEmailContent(email: string, appUrl: string): { subject: string; text: string; html: string; link: string } {
  const base = appUrl.replace(/\/$/, "");
  const link = `${base}/signup?email=${encodeURIComponent(email)}`;
  const subject = "You're invited to Utah REIA Tasks";
  const text = `You've been invited to Utah REIA's task tool.\nSet up your account: ${link}`;
  const html = `<p>You've been invited to <strong>Utah REIA Tasks</strong>.</p><p><a href="${link}">Set up your account</a></p>`;
  return { subject, text, html, link };
}
