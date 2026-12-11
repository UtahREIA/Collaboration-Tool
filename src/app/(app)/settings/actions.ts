"use server";

import { revalidatePath } from "next/cache";
import { createClient as createStatelessClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { currentProfile } from "@/lib/auth";
import { validateAvatar } from "@/lib/avatar";
import { sendMail } from "@/lib/email";

export type ActionResult = { ok: true } | { error: string };

const SIGNED_OUT = "You are signed out.";
const INACTIVE = "Your account is inactive.";

export async function updateMyProfile(input: {
  full_name: string; pronouns: string; job_title: string; about: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile || !profile.auth_user_id) return { error: SIGNED_OUT };
  if (!profile.active) return { error: INACTIVE };
  const full_name = (input.full_name ?? "").trim();
  const pronouns = (input.pronouns ?? "").trim();
  const job_title = (input.job_title ?? "").trim();
  const about = (input.about ?? "").trim();
  if (!full_name) return { error: "Name is required." };
  if (full_name.length > 120) return { error: "Name must be 120 characters or less." };
  if (pronouns.length > 40) return { error: "Pronouns must be 40 characters or less." };
  if (job_title.length > 120) return { error: "Job title must be 120 characters or less." };
  if (about.length > 2000) return { error: "About must be 2000 characters or less." };
  const { data, error } = await supabase
    .from("profiles")
    .update({ full_name, pronouns, job_title, about })
    .eq("auth_user_id", profile.auth_user_id)
    .select("id");
  if (error || !data || data.length === 0) return { error: "Could not update your profile." };
  revalidatePath("/settings");
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function changePassword(
  currentPassword: string,
  newPassword: string,
  confirm: string,
): Promise<ActionResult> {
  if (typeof currentPassword !== "string" || currentPassword.length === 0) return { error: "Enter your current password." };
  if (typeof newPassword !== "string" || newPassword.length < 8) return { error: "New password must be at least 8 characters." };
  if (newPassword !== confirm) return { error: "New passwords do not match." };
  if (newPassword === currentPassword) return { error: "New password must be different from your current one." };

  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const email = userData?.user?.email;
  if (!email) return { error: SIGNED_OUT };

  const profile = await currentProfile(supabase);
  if (!profile) return { error: SIGNED_OUT };
  if (!profile.active) return { error: INACTIVE };

  // Re-authenticate: verify the CURRENT password before allowing a change, so a stolen/unattended
  // session can't take over the account. Done on a throwaway client with no session persistence,
  // so this verification never touches the caller's own session cookies.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return { error: "Sign-in is not configured." };
  const verifier = createStatelessClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: verifyErr } = await verifier.auth.signInWithPassword({ email, password: currentPassword });
  if (verifyErr) return { error: "Your current password is incorrect." };

  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) return { error: error.message };

  // Best-effort security notification; a send failure must not fail the password change.
  try {
    const when = new Date().toUTCString();
    await sendMail({
      to: email,
      subject: "Your Utah REIA Task Manager password was changed",
      text: `Your account password was changed on ${when}.\n\nIf you did not do this, your account may be compromised — reset your password right away and tell an admin.`,
      html: `<p>Your account password was changed on <strong>${when}</strong>.</p><p>If you did not do this, your account may be compromised — reset your password right away and tell an admin.</p>`,
    });
  } catch {
    // ignore: the change already succeeded
  }

  return { ok: true };
}

export async function uploadAvatar(formData: FormData): Promise<ActionResult> {
  const profile = await currentProfile(await createClient());
  if (!profile) return { error: SIGNED_OUT };
  if (!profile.active) return { error: INACTIVE };
  const file = formData.get("file") as File | null;
  const invalid = validateAvatar(file);
  if (invalid) return { error: invalid };
  const f = file as File;
  const path = profile.id;
  const bytes = new Uint8Array(await f.arrayBuffer());
  const admin = createAdminClient();
  const { error: upErr } = await admin.storage.from("avatars").upload(path, bytes, { contentType: f.type, upsert: true });
  if (upErr) return { error: "Upload failed. Try again." };
  const { data: pub } = admin.storage.from("avatars").getPublicUrl(path);
  const url = `${pub.publicUrl}?v=${Date.now()}`;
  const { error: updErr } = await admin.from("profiles").update({ avatar_url: url }).eq("id", profile.id);
  if (updErr) return { error: "Could not save your photo. Try again." };
  revalidatePath("/settings");
  revalidatePath("/", "layout");
  return { ok: true };
}
