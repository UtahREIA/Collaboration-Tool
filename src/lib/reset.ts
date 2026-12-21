// Pure builder (no server-only import) so it can be unit-tested under Node.
// The reset link is built server-side (it carries a Supabase recovery token_hash),
// so this builder takes the finished link rather than constructing it.
export function resetEmailContent(
  link: string,
  appUrl: string,
  fullName?: string | null,
): { subject: string; text: string; html: string } {
  const base = appUrl.replace(/\/$/, "");
  const name = (fullName ?? "").trim();
  const greeting = name ? `Hi ${name},` : "Hi,";
  const subject = "Reset your Blueprint password";
  const logo = `${base}/utah-reia-logo.png`;
  const html = `
  <div style="margin:0;padding:24px;background:#f5f5f4;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1c1917;">
    <div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e7e5e4;border-radius:12px;overflow:hidden;">
      <div style="padding:24px 24px 0;text-align:center;">
        <img src="${logo}" alt="Utah REIA" width="48" height="48" style="border-radius:10px;" />
      </div>
      <div style="padding:16px 32px 32px;">
        <h1 style="margin:16px 0 8px;font-size:20px;font-weight:700;text-align:center;">Reset your password</h1>
        <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#44403c;">
          ${greeting}
        </p>
        <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#44403c;">
          An admin asked us to send you a password reset for Blueprint, the Utah REIA workspace. Click the button below to choose a new password. You can open this link on any device &mdash; your phone, laptop, or tablet.
        </p>
        <div style="text-align:center;margin:24px 0;">
          <a href="${link}" style="display:inline-block;background:#d97706;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 28px;border-radius:8px;">Reset your password</a>
        </div>
        <p style="margin:0;font-size:13px;line-height:1.6;color:#78716c;text-align:center;">
          Or paste this link into your browser:<br>
          <a href="${link}" style="color:#d97706;word-break:break-all;">${link}</a>
        </p>
        <p style="margin:16px 0 0;font-size:13px;line-height:1.6;color:#78716c;text-align:center;">
          This link expires soon. If it stops working, ask an admin to send a new one.
        </p>
      </div>
      <div style="padding:16px 32px;border-top:1px solid #f5f5f4;background:#fafaf9;">
        <p style="margin:0;font-size:12px;line-height:1.5;color:#a8a29e;text-align:center;">
          Blueprint &middot; Utah REIA &middot; If you didn't expect this, you can safely ignore this email &mdash; your password won't change until you set a new one.
        </p>
      </div>
    </div>
  </div>`;
  const text = `Reset your password\n\n${greeting}\n\nAn admin asked us to send you a password reset for Blueprint, the Utah REIA workspace. Open this link on any device to choose a new password:\n\n${link}\n\nThis link expires soon. If it stops working, ask an admin to send a new one. If you didn't expect this, you can ignore this email — your password won't change until you set a new one.\n— Blueprint`;
  return { subject, text, html };
}
