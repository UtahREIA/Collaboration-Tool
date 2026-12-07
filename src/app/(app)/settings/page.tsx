import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import { AvatarSection, ProfileSection, PasswordSection } from "./SettingsForm";

export default async function SettingsPage() {
  const profile = await currentProfile(await createClient());
  if (!profile) redirect("/login");
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-8">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <AvatarSection avatarUrl={profile.avatar_url} name={profile.full_name ?? profile.email} />
      <ProfileSection
        defaults={{
          full_name: profile.full_name ?? "",
          pronouns: profile.pronouns ?? "",
          job_title: profile.job_title ?? "",
          about: profile.about ?? "",
        }}
      />
      <PasswordSection />
    </div>
  );
}
