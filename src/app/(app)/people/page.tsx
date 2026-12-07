import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import Avatar from "@/components/Avatar";
import { InviteForm, PersonControls, InviteRowControls } from "./controls";

export default async function PeoplePage() {
  const supabase = await createClient();
  const me = await currentProfile(supabase);
  if (!me || me.role !== "admin" || !me.active) {
    return <p className="text-sm text-gray-600 dark:text-slate-300">Admins only.</p>;
  }

  const [{ data: people }, { data: invites }] = await Promise.all([
    supabase.from("people").select("id, full_name, email, role, active, avatar_url").order("full_name"),
    supabase.from("invites").select("email, created_at").order("created_at", { ascending: false }),
  ]);
  const known = new Set((people ?? []).map((p) => (p.email ?? "").toLowerCase()));
  const pending = (invites ?? []).filter((i) => !known.has(i.email.toLowerCase()));

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <h1 className="text-xl font-semibold">People</h1>

      <section>
        <h2 className="mb-2 font-medium">Invite someone</h2>
        <InviteForm />
      </section>

      <section>
        <h2 className="mb-2 font-medium">Team</h2>
        <ul className="divide-y dark:divide-slate-700 rounded border dark:border-slate-700">
          {(people ?? []).map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-4 p-3 text-sm">
              <div className="flex items-center gap-3">
                <Avatar url={p.avatar_url} name={p.full_name} email={p.email} size={32} />
                <div>
                <div className="font-medium">{p.full_name}{p.id === me.id && " (you)"}</div>
                <div className="text-gray-600 dark:text-slate-300">{p.email} · {p.role} · {p.active ? "active" : "inactive"}</div>
                </div>
              </div>
              <PersonControls id={p.id} role={p.role} active={p.active} isSelf={p.id === me.id} />
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-2 font-medium">Pending invites</h2>
        {pending.length === 0 ? <p className="text-sm text-gray-600 dark:text-slate-300">None.</p> : (
          <ul className="divide-y dark:divide-slate-700 rounded border dark:border-slate-700">
            {pending.map((i) => (
              <li key={i.email} className="flex items-center justify-between gap-4 p-3 text-sm">
                <div>
                  <div>{i.email}</div>
                  <div className="text-gray-600 dark:text-slate-300">Invited {new Date(i.created_at).toLocaleDateString()}</div>
                </div>
                <InviteRowControls email={i.email} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
