import type { SupabaseClient } from "@supabase/supabase-js";
import type { Profile } from "./types";

/** Returns the signed-in caller's profile row, or null if signed out / no profile. */
export async function currentProfile(client: SupabaseClient): Promise<Profile | null> {
  // getClaims() verifies the JWT locally against the project's asymmetric signing
  // key (no network round-trip to the auth server, unlike getUser()) and is
  // cryptographically trustworthy. `sub` is the auth user id. This runs on every
  // server render, so avoiding the round-trip here is a real latency win.
  const { data: claimsData } = await client.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) return null;
  const { data, error } = await client
    .from("profiles")
    .select("*")
    .eq("auth_user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return (data as Profile | null) ?? null;
}
