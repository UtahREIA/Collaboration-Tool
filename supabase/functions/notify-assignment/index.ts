// Edge Function: send the assignment email via Resend, then record the outcome on notification_log.
// Called fire-and-forget by the DB trigger through pg_net. Secrets come from function env only:
//   RESEND_API_KEY, NOTIFY_SECRET, APP_URL, NOTIFY_FROM, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

export interface Config {
  resendApiKey: string;
  appUrl: string;
  supabaseUrl: string;
  serviceRoleKey: string;
  from: string;
  secret: string;
  fetch: typeof fetch;
}

interface Payload {
  log_id: string;
  task_id: string;
  email: string;
  title: string;
  priority: string;
  due_date: string | null;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Returns true if the row was updated. Never throws: a status-write problem must not change the outcome.
async function setStatus(cfg: Config, logId: string, status: "sent" | "failed", error?: string): Promise<boolean> {
  try {
    const r = await cfg.fetch(`${cfg.supabaseUrl}/rest/v1/notification_log?id=eq.${encodeURIComponent(logId)}`, {
    method: "PATCH",
    headers: {
      apikey: cfg.serviceRoleKey,
      Authorization: `Bearer ${cfg.serviceRoleKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ status, error: error ?? null }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

export async function handle(req: Request, cfg: Config): Promise<Response> {
  if (!cfg.secret || req.headers.get("x-notify-secret") !== cfg.secret) {
    return new Response("unauthorized", { status: 401 });
  }
  let p: Payload;
  try {
    p = await req.json();
  } catch {
    return new Response("bad json", { status: 400 });
  }
  if (!p.log_id || !p.email || !p.title) return new Response("missing fields", { status: 400 });

  const link = `${cfg.appUrl.replace(/\/$/, "")}/my-tasks`;
  const due = p.due_date ?? "no due date";
  const subject = `New task assigned: ${p.title}`;
  const text = `You were assigned "${p.title}".\nPriority: ${p.priority}\nDue: ${due}\nOpen it: ${link}`;
  const html =
    `<p>You were assigned <strong>${esc(p.title)}</strong>.</p>` +
    `<p>Priority: ${esc(p.priority)}<br>Due: ${esc(due)}</p>` +
    `<p><a href="${esc(link)}">${esc(link)}</a></p>`;

  // 1. Send. Only a failure HERE may mark the row 'failed'.
  let sendError: string | null = null;
  try {
    const r = await cfg.fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.resendApiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: cfg.from, to: [p.email], subject, html, text }),
    });
    if (!r.ok) sendError = `resend ${r.status}: ${(await r.text()).slice(0, 500)}`;
  } catch (e) {
    sendError = `send error: ${e instanceof Error ? e.message : String(e)}`;
  }
  if (sendError) {
    await setStatus(cfg, p.log_id, "failed", sendError);
    return new Response("send failed", { status: 502 });
  }

  // 2. Email is out. Record it; if the write fails we do NOT downgrade to 'failed' (a retry would duplicate).
  const recorded = await setStatus(cfg, p.log_id, "sent");
  return new Response(recorded ? "ok" : "sent, status not recorded", { status: recorded ? 200 : 500 });
}

// Runtime entrypoint (Deno only; skipped under Vitest/Node).
const D = (globalThis as { Deno?: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): void } }).Deno;
if (D && typeof D.serve === "function") {
  D.serve((req) =>
    handle(req, {
      resendApiKey: D.env.get("RESEND_API_KEY") ?? "",
      appUrl: D.env.get("APP_URL") ?? "",
      supabaseUrl: D.env.get("SUPABASE_URL") ?? "",
      serviceRoleKey: D.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      from: D.env.get("NOTIFY_FROM") ?? "Tasks <onboarding@resend.dev>",
      secret: D.env.get("NOTIFY_SECRET") ?? "",
      fetch,
    }),
  );
}
