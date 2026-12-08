import { timingSafeEqual } from "node:crypto";

export type SkillReportDeps = {
  secret: string | undefined;
  send: (msg: { to: string; subject: string; html: string; text: string }) => Promise<void>;
};

const REPORT_TO = "info@utahreia.org";

function authorized(req: Request, secret: string | undefined): boolean {
  if (!secret) return false; // fail closed when unconfigured
  const header = req.headers.get("authorization") ?? "";
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  // Length-check first: timingSafeEqual throws on unequal-length buffers.
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export async function handleSkillReport(req: Request, deps: SkillReportDeps): Promise<Response> {
  if (!authorized(req, deps.secret)) {
    return new Response("Unauthorized", { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { subject, markdown } = (body ?? {}) as { subject?: unknown; markdown?: unknown };
  if (typeof subject !== "string" || !subject.trim() || typeof markdown !== "string" || !markdown.trim()) {
    return Response.json({ error: "subject and markdown are required" }, { status: 400 });
  }

  try {
    await deps.send({
      to: REPORT_TO,
      subject,
      text: markdown,
      html: `<pre style="white-space:pre-wrap;font-family:monospace">${escapeHtml(markdown)}</pre>`,
    });
  } catch {
    return Response.json({ error: "Failed to send" }, { status: 502 });
  }

  return Response.json({ ok: true });
}
