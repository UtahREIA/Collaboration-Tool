import { sendMail } from "@/lib/email";
import { handleSkillReport } from "./handler";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return handleSkillReport(req, { secret: process.env.SKILL_REPORT_SECRET, send: sendMail });
}
