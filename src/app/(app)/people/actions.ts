"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { currentProfile } from "@/lib/auth";
import { sendMail } from "@/lib/email";
import { inviteEmailContent } from "@/lib/invite";
import { resetEmailContent } from "@/lib/reset";

export type ActionResult = { ok: true } | { error: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Admin = { supabase: Awaited<ReturnType<typeof createClient>>; id: string };

// Server-side admin gate used by every action (UI hiding is not enforcement).
async function requireAdmin(): Promise<Admin | { error: string }> {
  const supabase = await createClient();
  let profile;
  try {
    profile = await currentProfile(supabase);
  } catch {
    return { error: "Could not verify your account." };
  }
  if (!profile) return { error: "You are signed out. Please sign in again." };
  if (profile.role !== "admin" || !profile.active) return { error: "Admins only" };
  return { supabase, id: profile.id };
}

export async function invitePerson(rawEmail: string): Promise<ActionResult> {
  const gate = await requireAdmin();
  if ("error" in gate) return gate;
  const { supabase, id } = gate;

  if (typeof rawEmail !== "string") return { error: "Invalid email" };
  const email = rawEmail.trim().toLowerCase();
  if (!email) return { error: "Email is required." };
  if (!EMAIL_RE.test(email)) return { error: "Enter a valid email address." };

  const { data: existing, error: e1 } = await supabase.from("profiles").select("id").eq("email", email).limit(1);
  if (e1) return { error: "Could not check existing members." };
  if (existing && existing.length > 0) return { error: "That person is already a member." };

  const { data: pending, error: e2 } = await supabase.from("invites").select("email").eq("email", email).limit(1);
  if (e2) return { error: "Could not check existing invites." };
  if (!pending || pending.length === 0) {
    const { error: insErr } = await supabase.from("invites").insert({ email, invited_by: id });
    if (insErr) return { error: "Could not save the invite." };
    revalidatePath("/people");
  }

  const SEND_FAILED = "Invite saved, but the email couldn't be sent. Share the signup link manually.";
  const appUrl = (process.env.APP_URL ?? "").trim();
  if (!appUrl) return { error: SEND_FAILED };
  try {
    await sendMail({ to: email, ...inviteEmailContent(email, appUrl) });
  } catch {
    return { error: SEND_FAILED };
  }
  return { ok: true };
}

/**
 * Admin-triggered password reset. Generates a Supabase recovery token server-side
 * (service role) and emails the member a branded link to our own /reset page.
 * The token travels in the link — no PKCE verifier is stored in any browser — so the
 * link opens and works on ANY device (laptop, phone, tablet), which is the requirement.
 */
export async function sendPasswordReset(profileId: string): Promise<ActionResult> {
  const gate = await requireAdmin();
  if ("error" in gate) return gate;
  if (typeof profileId !== "string" || !UUID_RE.test(profileId)) return { error: "Invalid id" };

  const { data: profile, error: pErr } = await gate.supabase
    .from("profiles")
    .select("email, full_name")
    .eq("id", profileId)
    .maybeSingle();
  if (pErr) return { error: "Could not look up that member." };
  if (!profile?.email) return { error: "Member not found." };

  const appUrl = (process.env.APP_URL ?? "").trim();
  if (!appUrl) return { error: "Reset link couldn't be built: APP_URL is not set." };
  const base = appUrl.replace(/\/$/, "");

  const admin = createAdminClient();
  const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
    type: "recovery",
    email: profile.email,
  });
  if (linkErr || !linkData?.properties?.hashed_token) {
    // Most common cause: the person was invited but hasn't signed up yet (no auth user).
    return { error: "Couldn't create a reset link. If this person hasn't finished signing up, send them an invite instead." };
  }

  const link = `${base}/reset?token_hash=${encodeURIComponent(linkData.properties.hashed_token)}`;
  try {
    await sendMail({ to: profile.email, ...resetEmailContent(link, base, profile.full_name) });
  } catch {
    return { error: "Reset link created, but the email couldn't be sent. Try again in a moment." };
  }
  return { ok: true };
}

export async function setRole(profileId: string, role: "admin" | "member"): Promise<ActionResult> {
  const gate = await requireAdmin();
  if ("error" in gate) return gate;
  if (role !== "admin" && role !== "member") return { error: "Invalid role." };
  if (typeof profileId !== "string" || !UUID_RE.test(profileId)) return { error: "Invalid id" };
  if (profileId.toLowerCase() === gate.id.toLowerCase()) return { error: "You can't change your own role." };
  const { data, error } = await gate.supabase.from("profiles").update({ role }).eq("id", profileId).select("id");
  if (error) return { error: "Could not update the role." };
  if (!data || data.length === 0) return { error: "Person not found or you don't have permission." };
  revalidatePath("/people");
  return { ok: true };
}

export async function setActive(profileId: string, active: boolean): Promise<ActionResult> {
  const gate = await requireAdmin();
  if ("error" in gate) return gate;
  if (typeof profileId !== "string" || !UUID_RE.test(profileId)) return { error: "Invalid id" };
  if (profileId.toLowerCase() === gate.id.toLowerCase()) return { error: "You can't deactivate yourself." };
  const { data, error } = await gate.supabase.from("profiles").update({ active }).eq("id", profileId).select("id");
  if (error) return { error: "Could not update the person." };
  if (!data || data.length === 0) return { error: "Person not found or you don't have permission." };
  revalidatePath("/people");
  return { ok: true };
}

export async function cancelInvite(rawEmail: string): Promise<ActionResult> {
  const gate = await requireAdmin();
  if ("error" in gate) return gate;
  if (typeof rawEmail !== "string") return { error: "Invalid email" };
  const email = rawEmail.trim().toLowerCase();
  const { data, error } = await gate.supabase.from("invites").delete().eq("email", email).select("email");
  if (error) return { error: "Could not cancel the invite." };
  if (!data || data.length === 0) return { error: "Invite not found." };
  revalidatePath("/people");
  return { ok: true };
}
