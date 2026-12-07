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

  const link = `${deps.appUrl.replace(/\/$/, "")}/my-tasks`;
  const due = p.due_date ?? "no due date";
  const subject = `New task assigned: ${p.title}`;
  const text = `You were assigned "${p.title}".\nPriority: ${p.priority}\nDue: ${due}\nOpen it: ${link}`;
  const html =
    `<p>You were assigned <strong>${esc(p.title)}</strong>.</p>` +
    `<p>Priority: ${esc(p.priority)}<br>Due: ${esc(due)}</p>` +
    `<p><a href="${esc(link)}">${esc(link)}</a></p>`;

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
