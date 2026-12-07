import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import Avatar from "@/components/Avatar";
import NavLinks from "@/components/NavLinks";
import ThemeToggle from "@/components/ThemeToggle";

async function signOut() {
  "use server";
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Defense in depth: never render app pages without a validated session, even if middleware is bypassed.
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) redirect("/login");
  const isAdmin = profile.role === "admin";

  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3 dark:border-slate-700 dark:bg-slate-800">
        <NavLinks isAdmin={isAdmin} />
        <div className="flex items-center gap-4">
          <Link href="/settings" className="flex items-center gap-2 text-sm font-medium text-slate-700 transition-colors hover:text-indigo-600 dark:text-slate-200 dark:hover:text-indigo-300">
            <Avatar url={profile.avatar_url} name={profile.full_name} email={profile.email} size={28} />
            <span>{profile.full_name || profile.email}</span>
          </Link>
          <ThemeToggle />
          <form action={signOut}>
            <button type="submit" className="btn-secondary">Sign out</button>
          </form>
        </div>
      </header>
      <main className="p-6">{children}</main>
    </div>
  );
}
