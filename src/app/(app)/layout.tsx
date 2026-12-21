import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import AppShell from "@/components/AppShell";
import Celebration from "@/components/Celebration";

async function signOut() {
  "use server";
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export default async function AppLayout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  // Defense in depth: never render app pages without a validated session, even if middleware is bypassed.
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) redirect("/login");
  const isAdmin = profile.role === "admin";
  const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);

  const [{ data: projectRows }, { data: starRows }] = await Promise.all([
    supabase.from("projects").select("id,name,pinned").eq("archived", false).order("pinned", { ascending: false }).order("name"),
    supabase.from("project_stars").select("project_id"), // team-wide stars: any star shows for everyone
  ]);
  const starIds = new Set((starRows ?? []).map((s) => s.project_id));
  const projects = (projectRows ?? []).map((p) => ({ id: p.id, name: p.name, pinned: !!p.pinned, starred: starIds.has(p.id) }));

  return (
    <>
    <AppShell
      isAdmin={isAdmin}
      projects={projects}
      unread={count ?? 0}
      profile={{ full_name: profile.full_name, email: profile.email, avatar_url: profile.avatar_url }}
      signOut={signOut}
    >
      {children}
    </AppShell>
    {modal}
    <Celebration />
    </>
  );
}
