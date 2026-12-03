import type { SupabaseClient } from "@supabase/supabase-js";
import type { Profile } from "./types";

/** Returns the signed-in caller's profile row, or null if signed out / no profile. */
export async function currentProfile(client: SupabaseClient): Promise<Profile | null> {
  const { data: userData } = await client.auth.getUser();
  const user = userData?.user;
  if (!user) return null;
  const { data, error } = await client
    .from("profiles")
    .select("*")
    .eq("auth_user_id", user.id)
    .maybeSingle();
  if (error) throw error;
  return (data as Profile | null) ?? null;
}
