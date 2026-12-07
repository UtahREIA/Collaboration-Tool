import { handleNotify } from "./handler";
import { sendMail } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  return handleNotify(req, {
    secret: process.env.NOTIFY_SECRET ?? "",
    appUrl: process.env.APP_URL ?? "",
    sendMail,
    setStatus: async (logId, status, error) => {
      const admin = createAdminClient();
      const { error: e } = await admin
        .from("notification_log")
        .update({ status, error: error ?? null })
        .eq("id", logId);
      return !e;
    },
  });
}
