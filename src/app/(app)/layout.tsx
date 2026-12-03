import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

async function signOut() {
  "use server";
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between border-b px-6 py-3">
        <nav aria-label="Main" className="flex gap-4 text-sm font-medium">
          <Link href="/my-tasks" className="hover:underline">My Tasks</Link>
          <Link href="/projects" className="hover:underline">Projects</Link>
        </nav>
        <form action={signOut}>
          <button type="submit" className="rounded border px-3 py-1 text-sm hover:bg-gray-100">Sign out</button>
        </form>
      </header>
      <main className="p-6">{children}</main>
    </div>
  );
}
