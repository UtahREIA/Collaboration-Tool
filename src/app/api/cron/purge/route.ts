import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

// Daily cron (see vercel.json). Permanently deletes tasks/projects that have been in Trash > 30 days.
// Auth: fail closed. Requires `Authorization: Bearer ${CRON_SECRET}`, compared in constant time.
export const dynamic = "force-dynamic";

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false; // fail closed when unconfigured
  const header = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  if (!authorized(req)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const cutoff = new Date(Date.now() - 30 * 864e5).toISOString();
  const admin = createAdminClient();
  const t = await admin.from("tasks").delete().eq("archived", true).lt("archived_at", cutoff).select("id");
  const p = await admin.from("projects").delete().eq("archived", true).lt("archived_at", cutoff).select("id");

  if (t.error) console.error("purge tasks failed:", t.error.code);
  if (p.error) console.error("purge projects failed:", p.error.code);
  if (t.error && p.error) {
    return new Response("Purge failed", { status: 500 });
  }
  return Response.json({
    tasks: t.data?.length ?? 0,
    projects: p.data?.length ?? 0,
    ...(t.error || p.error ? { partial: true } : {}),
  });
}
