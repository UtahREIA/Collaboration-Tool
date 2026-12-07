import Avatar from "@/components/Avatar";
import { LocalTime } from "@/components/CommentThread";
import { describeActivity, who, type ActivityRow } from "@/lib/activity";

export default function TaskActivity({ rows }: { rows: ActivityRow[] }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-sm font-semibold text-stone-900 dark:text-stone-100">Activity</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-stone-500 dark:text-stone-400">No activity yet.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-2 text-sm text-stone-700 dark:text-stone-200">
              <Avatar url={r.actor?.avatar_url} name={r.actor?.full_name} email={r.actor?.email} size={24} />
              <span>
                <strong>{who(r)}</strong> {describeActivity(r)}
              </span>
              <span className="ml-auto text-xs">
                <LocalTime iso={r.created_at} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
