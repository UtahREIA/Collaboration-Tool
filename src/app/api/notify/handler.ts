import { timingSafeEqual } from "node:crypto";

export interface NotifyDeps {
  secret: string;
  appUrl: string;
  sendMail: (msg: { to: string; subject: string; html: string; text: string }) => Promise<void>;
  // returns true iff the row was updated; must be written to NEVER throw, but handler tolerates a throw.
  setStatus: (logId: string, status: "sent" | "failed", error?: string | null) => Promise<boolean>;
}

interface Payload {
  log_id: string; task_id: string; email: string; title: string; priority: string; due_date: string | null;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function secretOk(header: string | null, secret: string): boolean {
  if (!secret || header === null) return false; // fail closed on unset secret
  const a = Buffer.from(header);
  const b = Buffer.from(secret);
  if (a.length !== b.length) return false; // timingSafeEqual throws on unequal lengths
  return timingSafeEqual(a, b);
}

async function safeSetStatus(deps: NotifyDeps, logId: string, status: "sent" | "failed", error?: string | null): Promise<boolean> {
  try { return await deps.setStatus(logId, status, error ?? null); } catch { return false; }
}

export async function handleNotify(req: Request, deps: NotifyDeps): Promise<Response> {
  if (!deps.secret || !secretOk(req.headers.get("x-notify-secret"), deps.secret)) {
    return new Response("unauthorized", { status: 401 });
  }
  let p: Payload;
  try { p = await req.json(); } catch { return new Response("bad json", { status: 400 }); }
  if (!p.log_id || !p.email || !p.title) return new Response("missing fields", { status: 400 });

  const base = deps.appUrl.replace(/\/$/, "");
  const link = `${base}/my-tasks`;
  const logo = `${base}/logo.png`;
  const due = p.due_date ?? "no due date";
  const subject = `New task assigned: ${p.title}`;
  const text = `You were assigned "${p.title}".\nPriority: ${p.priority}\nDue: ${due}\nOpen it: ${link}`;
  const html = `
  <div style="margin:0;padding:24px;background:#f5f5f4;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1c1917;">
    <div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e7e5e4;border-radius:12px;overflow:hidden;">
      <div style="padding:24px 24px 0;text-align:center;">
        <img src="${logo}" alt="Blueprint" width="48" height="48" style="border-radius:10px;" />
      </div>
      <div style="padding:16px 32px 32px;">
        <h1 style="margin:16px 0 8px;font-size:20px;font-weight:700;text-align:center;">New task assigned</h1>
        <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#44403c;text-align:center;">
          You were assigned <strong>${esc(p.title)}</strong>.
        </p>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#44403c;text-align:center;">
          Priority: ${esc(p.priority)}<br>Due: ${esc(due)}
        </p>
        <div style="text-align:center;margin:24px 0;">
          <a href="${esc(link)}" style="display:inline-block;background:#d97706;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 28px;border-radius:8px;">Open your tasks</a>
        </div>
        <p style="margin:0;font-size:13px;line-height:1.6;color:#78716c;text-align:center;">
          Or paste this link into your browser:<br>
          <a href="${esc(link)}" style="color:#d97706;word-break:break-all;">${esc(link)}</a>
        </p>
      </div>
      <div style="padding:16px 32px;border-top:1px solid #f5f5f4;background:#fafaf9;">
        <p style="margin:0;font-size:12px;line-height:1.5;color:#a8a29e;text-align:center;">
          Blueprint &middot; Utah REIA
        </p>
      </div>
    </div>
  </div>`;

  // 1. Send. Only a failure HERE marks the row 'failed'.
  let sendError: string | null = null;
  try {
    await deps.sendMail({ to: p.email, subject, html, text });
  } catch (e) {
    sendError = `send error: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500);
  }
  if (sendError) {
    await safeSetStatus(deps, p.log_id, "failed", sendError);
    return new Response("send failed", { status: 502 });
  }

  // 2. Email is out. Record it; if the write fails we do NOT downgrade to 'failed' (retry would duplicate).
  const recorded = await safeSetStatus(deps, p.log_id, "sent");
  return new Response(recorded ? "ok" : "sent, status not recorded", { status: recorded ? 200 : 500 });
}
