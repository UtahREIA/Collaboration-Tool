import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

// Daily cron (see vercel.json). Generates due recurring-task instances.
// Auth: fail closed. Requires `Authorization: Bearer ${CRON_SECRET}`, compared in
// constant time. If CRON_SECRET is unset, or the header does not match, return 401.
export const dynamic = "force-dynamic";

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false; // fail closed when unconfigured
  const header = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  // Length-check first: timingSafeEqual throws on unequal-length buffers.
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  if (!authorized(req)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const runDate = new Date().toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("generate_due_recurrences", { run_date: runDate });

  if (error) {
    return new Response("Failed to generate recurring tasks", { status: 500 });
  }

  return Response.json({ generated: data ?? 0 });
}
