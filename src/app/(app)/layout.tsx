import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import Avatar from "@/components/Avatar";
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
      <header className="flex items-center justify-between border-b dark:border-slate-700 px-6 py-3">
        <nav aria-label="Main" className="flex gap-4 text-sm font-medium">
          <Link href="/" className="hover:underline">Home</Link>
          <Link href="/my-tasks" className="hover:underline">My Tasks</Link>
          <Link href="/projects" className="hover:underline">Projects</Link>
          {isAdmin && <Link href="/people" className="hover:underline">People</Link>}
          <Link href="/settings" className="hover:underline">Settings</Link>
        </nav>
        <div className="flex items-center gap-4">
          <Link href="/settings" className="flex items-center gap-2 text-sm hover:underline">
            <Avatar url={profile.avatar_url} name={profile.full_name} email={profile.email} size={28} />
            <span>{profile.full_name || profile.email}</span>
          </Link>
          <ThemeToggle />
          <form action={signOut}>
            <button type="submit" className="rounded border dark:border-slate-700 px-3 py-1 text-sm hover:bg-gray-100 dark:hover:bg-slate-700">Sign out</button>
          </form>
        </div>
      </header>
      <main className="p-6">{children}</main>
    </div>
  );
}
