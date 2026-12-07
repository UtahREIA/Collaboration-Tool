"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import Avatar from "@/components/Avatar";
import { LocalTime } from "@/components/CommentThread";
import { markNotificationRead, markAllNotificationsRead } from "@/app/(app)/notifications/actions";

type Props = {
  id: string;
  taskId: string | null;
  read: boolean;
  actorName: string;
  actorEmail: string | null;
  actorAvatarUrl: string | null;
  message: string;
  createdAt: string;
};

export default function NotificationRow({ id, taskId, read, actorName, actorEmail, actorAvatarUrl, message, createdAt }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function open() {
    startTransition(async () => {
      try {
        if (!read) await markNotificationRead(id);
      } catch {
        // still navigate
      }
      router.push(taskId ? "/my-tasks/" + taskId : "/notifications");
    });
  }

  return (
    <button
      type="button"
      onClick={open}
      disabled={pending}
      className={`flex w-full items-start gap-3 rounded-md p-2 text-left hover:bg-stone-50 dark:hover:bg-stone-800 ${
        read ? "" : "bg-amber-50 dark:bg-stone-800/60"
      }`}
    >
      <Avatar url={actorAvatarUrl} name={actorName} email={actorEmail} size={32} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm">
          <strong>{actorName}</strong> {message}
        </span>
        <span className="block text-xs text-stone-500 dark:text-stone-400">
          <LocalTime iso={createdAt} />
        </span>
      </span>
      {!read && <span aria-label="Unread" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-amber-600" />}
    </button>
  );
}

export function MarkAllReadButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      className="btn-secondary"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          try {
            await markAllNotificationsRead();
          } catch {
            // ignore
          }
          router.refresh();
        })
      }
    >
      Mark all read
    </button>
  );
}
