import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

let cached: Transporter | null = null;
function transporter(): Transporter {
  if (cached) return cached;
  const host = process.env.SMTP_HOST || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || "465");
  const user = process.env.SMTP_USER ?? "";
  const pass = process.env.SMTP_PASS ?? "";
  if (!user || !pass) throw new Error("SMTP not configured: set SMTP_USER and SMTP_PASS");
  cached = nodemailer.createTransport({
    host, port, secure: port === 465, // 465 implicit TLS; 587 STARTTLS
    auth: { user, pass },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000, // never let a hung socket pin the function
  });
  return cached;
}

export async function sendMail(msg: { to: string; subject: string; html: string; text: string; from?: string }): Promise<void> {
  const from = msg.from || process.env.NOTIFY_FROM;
  if (!from) throw new Error("NOTIFY_FROM is not set");
  await transporter().sendMail({
    from,
    to: msg.to,
    subject: msg.subject.replace(/[\r\n]+/g, " "), // header-injection guard
    text: msg.text,
    html: msg.html,
  });
}
