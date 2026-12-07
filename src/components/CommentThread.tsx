"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addComment } from "@/app/(app)/my-tasks/actions";
import Avatar from "@/components/Avatar";

export type CommentView = {
  id: string;
  author_name: string;
  author_email?: string | null;
  author_avatar_url?: string | null;
  body: string;
  created_at: string;
};

// Server and first client render emit the ISO string; the viewer's local time is swapped in after mount,
// so SSR and hydration agree regardless of timezone.
export function LocalTime({ iso }: { iso: string }) {
  const [text, setText] = useState(iso);
  useEffect(() => {
    setText(new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }));
  }, [iso]);
  return (
    <time dateTime={iso} className="font-normal text-slate-500 dark:text-slate-400">
      {text}
    </time>
  );
}

export default function CommentThread({ taskId, comments }: { taskId: string; comments: CommentView[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    start(async () => {
      try {
        const result = await addComment(taskId, body);
        if ("error" in result) {
          setError(result.error);
          return;
        }
        setBody("");
        router.refresh();
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  return (
    <section aria-labelledby="comments-heading" className="mt-6 max-w-lg rounded border dark:border-slate-700 p-4">
      <h2 id="comments-heading" className="text-lg font-semibold">Comments</h2>
      {comments.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">No comments yet.</p>
      ) : (
        <ul className="mt-2 space-y-3">
          {comments.map((c) => (
            <li key={c.id} className="text-sm">
              <p className="flex items-center gap-2 font-medium">
                <Avatar url={c.author_avatar_url} name={c.author_name} email={c.author_email} size={24} />
                <span>
                  {c.author_name}{" "}
                  <LocalTime iso={c.created_at} />
                </span>
              </p>
              <p className="whitespace-pre-wrap">{c.body}</p>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={onSubmit} className="mt-4 space-y-2">
        <label className="block text-sm font-medium">
          Add a comment
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={3}
            className="mt-1 block w-full rounded border border-slate-300 px-2 py-1 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100 dark:placeholder-slate-400"
          />
        </label>
        <p className="text-xs text-slate-500 dark:text-slate-400">Mention a teammate with @firstname.</p>
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
        <button type="submit" disabled={pending || !body.trim()} className="rounded bg-slate-900 dark:bg-slate-200 px-3 py-1 text-white dark:text-slate-900 disabled:opacity-50">
          Post comment
        </button>
      </form>
    </section>
  );
}
