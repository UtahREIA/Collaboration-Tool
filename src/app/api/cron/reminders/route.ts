import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendMail } from "@/lib/email";
import { buildDigests, digestText, type DueTask } from "@/lib/reminders";

// Daily cron (see vercel.json). Emails each person a digest of overdue / due-today tasks.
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

  const todayISO = new Date().toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("tasks")
    .select("id, title, due_date, assignee_id, assignee:profiles(email, full_name)")
    .eq("archived", false)
    .neq("status", "done")
    .lte("due_date", todayISO);

  if (error) {
    return new Response("Failed to build reminders", { status: 500 });
  }

  const digests = buildDigests((data ?? []) as unknown as DueTask[], todayISO);
  let sent = 0;
  for (const d of digests) {
    try {
      const { subject, text, html } = digestText(d, process.env.APP_URL ?? "");
      await sendMail({ to: d.email, subject, text, html });
      sent++;
    } catch {
      // best-effort: one failed send must not abort the rest
    }
  }

  return Response.json({ recipients: digests.length, sent });
}
