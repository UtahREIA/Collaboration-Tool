import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import Avatar from "@/components/Avatar";
import Sidebar from "@/components/Sidebar";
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
    <div className="flex min-h-screen">
      <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800">
        <div className="flex items-center gap-2 px-4 py-4">
          <span className="hero-gradient flex h-8 w-8 items-center justify-center rounded-lg font-bold">U</span>
          <span className="font-semibold">Utah REIA</span>
        </div>
        <Sidebar isAdmin={isAdmin} />
        <div className="mt-auto border-t border-slate-200 p-3 dark:border-slate-700">
          <Link href="/settings" className="mb-2 flex items-center gap-2 rounded-md p-2 hover:bg-slate-100 dark:hover:bg-slate-700">
            <Avatar url={profile.avatar_url} name={profile.full_name} email={profile.email} size={32} />
            <span className="truncate text-sm font-medium">{profile.full_name || profile.email}</span>
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <form action={signOut} className="flex-1">
              <button type="submit" className="btn-secondary w-full">Sign out</button>
            </form>
          </div>
        </div>
      </aside>
      <main className="flex-1 overflow-x-hidden p-6">{children}</main>
    </div>
  );
}
