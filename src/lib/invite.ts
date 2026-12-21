// Pure builder (no server-only import) so it can be unit-tested under Node.
export function inviteEmailContent(email: string, appUrl: string): { subject: string; text: string; html: string; link: string } {
  const base = appUrl.replace(/\/$/, "");
  const link = `${base}/signup?email=${encodeURIComponent(email)}`;
  const subject = "You're invited to Blueprint";
  const logo = `${base}/utah-reia-logo.png`;
  const html = `
  <div style="margin:0;padding:24px;background:#f5f5f4;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1c1917;">
    <div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e7e5e4;border-radius:12px;overflow:hidden;">
      <div style="padding:24px 24px 0;text-align:center;">
        <img src="${logo}" alt="Utah REIA" width="48" height="48" style="border-radius:10px;" />
      </div>
      <div style="padding:16px 32px 32px;">
        <h1 style="margin:16px 0 8px;font-size:20px;font-weight:700;text-align:center;">You're invited to Blueprint</h1>
        <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#44403c;text-align:center;">
          You've been invited to join Blueprint, the Utah REIA team workspace &mdash; where we plan projects, assign tasks, and keep everything moving in one place.
        </p>
        <div style="text-align:center;margin:24px 0;">
          <a href="${link}" style="display:inline-block;background:#d97706;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 28px;border-radius:8px;">Accept your invitation</a>
        </div>
        <p style="margin:0;font-size:13px;line-height:1.6;color:#78716c;text-align:center;">
          Or paste this link into your browser:<br>
          <a href="${link}" style="color:#d97706;word-break:break-all;">${link}</a>
        </p>
      </div>
      <div style="padding:16px 32px;border-top:1px solid #f5f5f4;background:#fafaf9;">
        <p style="margin:0;font-size:12px;line-height:1.5;color:#a8a29e;text-align:center;">
          Blueprint &middot; Utah REIA &middot; If you weren't expecting this invitation, you can safely ignore this email.
        </p>
      </div>
    </div>
  </div>`;
  const text = `You're invited to Blueprint\n\nYou've been invited to join Blueprint, the Utah REIA team workspace, where we plan projects and assign tasks in one place.\n\nAccept your invitation:\n${link}\n\nIf you weren't expecting this, you can ignore this email.\n— Blueprint`;
  return { subject, text, html, link };
}
