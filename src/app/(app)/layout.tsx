import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

async function signOut() {
  "use server";
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Defense in depth: never render app pages without a validated session, even if middleware is bypassed.
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: role } = await supabase.rpc("my_role");
  const isAdmin = role === "admin";

  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between border-b px-6 py-3">
        <nav aria-label="Main" className="flex gap-4 text-sm font-medium">
          <Link href="/my-tasks" className="hover:underline">My Tasks</Link>
          <Link href="/projects" className="hover:underline">Projects</Link>
          {isAdmin && <Link href="/people" className="hover:underline">People</Link>}
          <Link href="/settings" className="hover:underline">Settings</Link>
        </nav>
        <form action={signOut}>
          <button type="submit" className="rounded border px-3 py-1 text-sm hover:bg-gray-100">Sign out</button>
        </form>
      </header>
      <main className="p-6">{children}</main>
    </div>
  );
}
