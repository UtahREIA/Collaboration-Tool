"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import { sendMail } from "@/lib/email";
import { inviteEmailContent } from "@/lib/invite";

export type ActionResult = { ok: true } | { error: string };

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

  const email = (rawEmail ?? "").trim().toLowerCase();
  if (!email) return { error: "Email is required." };
  if (!EMAIL_RE.test(email)) return { error: "Enter a valid email address." };

  const { data: existing, error: e1 } = await supabase.from("profiles").select("id").ilike("email", email).limit(1);
  if (e1) return { error: "Could not check existing members." };
  if (existing && existing.length > 0) return { error: "That person is already a member." };

  const { data: pending, error: e2 } = await supabase.from("invites").select("email").eq("email", email).limit(1);
  if (e2) return { error: "Could not check existing invites." };
  if (pending && pending.length > 0) return { error: "That email has already been invited." };

  const { error: insErr } = await supabase.from("invites").insert({ email, invited_by: id });
  if (insErr) return { error: "Could not save the invite." };
  revalidatePath("/people");

  try {
    await sendMail({ to: email, ...inviteEmailContent(email, process.env.APP_URL ?? "") });
  } catch {
    return { error: "Invite saved, but the email could not be sent. Share the signup link manually." };
  }
  return { ok: true };
}

export async function setRole(profileId: string, role: "admin" | "member"): Promise<ActionResult> {
  const gate = await requireAdmin();
  if ("error" in gate) return gate;
  if (role !== "admin" && role !== "member") return { error: "Invalid role." };
  if (profileId === gate.id) return { error: "You can't change your own role." };
  const { data, error } = await gate.supabase.from("profiles").update({ role }).eq("id", profileId).select("id");
  if (error) return { error: "Could not update the role." };
  if (!data || data.length === 0) return { error: "Person not found or you don't have permission." };
  revalidatePath("/people");
  return { ok: true };
}

export async function setActive(profileId: string, active: boolean): Promise<ActionResult> {
  const gate = await requireAdmin();
  if ("error" in gate) return gate;
  if (profileId === gate.id) return { error: "You can't deactivate yourself." };
  const { data, error } = await gate.supabase.from("profiles").update({ active }).eq("id", profileId).select("id");
  if (error) return { error: "Could not update the person." };
  if (!data || data.length === 0) return { error: "Person not found or you don't have permission." };
  revalidatePath("/people");
  return { ok: true };
}

export async function cancelInvite(rawEmail: string): Promise<ActionResult> {
  const gate = await requireAdmin();
  if ("error" in gate) return gate;
  const email = (rawEmail ?? "").trim().toLowerCase();
  const { data, error } = await gate.supabase.from("invites").delete().eq("email", email).select("email");
  if (error) return { error: "Could not cancel the invite." };
  if (!data || data.length === 0) return { error: "Invite not found." };
  revalidatePath("/people");
  return { ok: true };
}
