import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import { describeNotification } from "@/lib/notifications";
import NotificationRow, { MarkAllReadButton } from "@/components/NotificationRow";

type Actor = { full_name: string | null; email: string; avatar_url: string | null } | null;

export default async function NotificationsPage() {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return null;

  const { data } = await supabase
    .from("notifications")
    .select("id, type, body, task_id, read_at, created_at, actor:profiles!notifications_actor_id_fkey(full_name, email, avatar_url)")
    .order("created_at", { ascending: false })
    .limit(50);
  const rows = data ?? [];

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Notifications</h1>
        {rows.length > 0 && <MarkAllReadButton />}
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-stone-500 dark:text-stone-400">No notifications.</p>
      ) : (
        <div className="flex flex-col gap-1">
          {rows.map((n) => {
            const actor = n.actor as unknown as Actor;
            return (
              <NotificationRow
                key={n.id}
                id={n.id}
                taskId={n.task_id}
                read={!!n.read_at}
                actorName={actor?.full_name || actor?.email || "Someone"}
                actorEmail={actor?.email ?? null}
                actorAvatarUrl={actor?.avatar_url ?? null}
                message={describeNotification(n.type, n.body)}
                createdAt={n.created_at}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
