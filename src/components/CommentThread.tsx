"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addComment, editComment, deleteComment, toggleReaction } from "@/app/(app)/my-tasks/actions";
import Avatar from "@/components/Avatar";

export type CommentView = {
  id: string;
  author_name: string;
  author_email?: string | null;
  author_avatar_url?: string | null;
  body: string;
  created_at: string;
  author_id?: string;
  can_edit?: boolean;
  reactions?: { emoji: string; count: number; mine: boolean }[];
};

const PRESET_EMOJIS = ["👍", "❤️", "🎉", "✅", "👀"];

// Server and first client render emit the ISO string; the viewer's local time is swapped in after mount,
// so SSR and hydration agree regardless of timezone.
export function LocalTime({ iso }: { iso: string }) {
  const [text, setText] = useState(iso);
  useEffect(() => {
    setText(new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }));
  }, [iso]);
  return (
    <time dateTime={iso} className="font-normal text-stone-500 dark:text-stone-400">
      {text}
    </time>
  );
}

export default function CommentThread({ taskId, comments }: { taskId: string; comments: CommentView[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);

  function run(id: string, fn: () => Promise<unknown>, after?: () => void) {
    setRowError(null);
    start(async () => {
      try {
        const result = (await fn()) as { error?: string } | undefined;
        if (result && typeof result === "object" && "error" in result && result.error) {
          setRowError({ id, message: result.error });
          return;
        }
        after?.();
        router.refresh();
      } catch {
        setRowError({ id, message: "Something went wrong. Please try again." });
      }
    });
  }

  function startEdit(c: CommentView) {
    setRowError(null);
    setEditingId(c.id);
    setDraft(c.body);
  }

  function saveEdit(id: string) {
    if (!draft.trim()) {
      setRowError({ id, message: "Comment can't be empty." });
      return;
    }
    run(id, () => editComment(taskId, id, draft), () => setEditingId(null));
  }

  function onDelete(id: string) {
    if (!confirm("Delete this comment?")) return;
    run(id, () => deleteComment(taskId, id));
  }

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
    <section aria-labelledby="comments-heading" className="card mt-6 max-w-lg p-4">
      <h2 id="comments-heading" className="text-lg font-semibold">Comments</h2>
      {comments.length === 0 ? (
        <p className="mt-2 text-sm text-stone-500 dark:text-stone-400">No comments yet.</p>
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
              {editingId === c.id ? (
                <div className="mt-1 space-y-2">
                  <textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    rows={3}
                    aria-label="Edit comment"
                    className="input"
                  />
                  <div className="flex gap-2">
                    <button type="button" onClick={() => saveEdit(c.id)} disabled={pending} className="btn-primary">
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      disabled={pending}
                      className="text-xs text-stone-600 underline dark:text-stone-300"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <p className="whitespace-pre-wrap">{c.body}</p>
              )}
              <div className="mt-1 flex flex-wrap items-center gap-1">
                {[
                  ...PRESET_EMOJIS,
                  ...(c.reactions ?? []).map((r) => r.emoji).filter((e) => !PRESET_EMOJIS.includes(e)),
                ].map((emoji) => {
                  const r = c.reactions?.find((x) => x.emoji === emoji);
                  const mine = !!r?.mine;
                  return (
                    <button
                      key={emoji}
                      type="button"
                      disabled={pending}
                      aria-pressed={mine}
                      onClick={() => run(c.id, () => toggleReaction(taskId, c.id, emoji))}
                      className={`rounded-full border px-2 py-0.5 text-xs disabled:opacity-50 ${
                        mine
                          ? "border-amber-500 bg-amber-100 text-amber-900 dark:border-amber-400 dark:bg-amber-900/40 dark:text-amber-100"
                          : "border-stone-300 text-stone-700 hover:bg-stone-100 dark:border-stone-600 dark:text-stone-200 dark:hover:bg-stone-800"
                      }`}
                    >
                      {emoji}
                      {r && r.count > 0 ? <span className="ml-1">{r.count}</span> : null}
                    </button>
                  );
                })}
                {c.can_edit && editingId !== c.id && (
                  <>
                    <button
                      type="button"
                      onClick={() => startEdit(c)}
                      disabled={pending}
                      className="ml-2 text-xs text-stone-600 underline dark:text-stone-300"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(c.id)}
                      disabled={pending}
                      className="text-xs text-red-700 underline dark:text-red-400"
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>
              {rowError?.id === c.id && (
                <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-400">{rowError.message}</p>
              )}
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
            className="input mt-1"
          />
        </label>
        <p className="text-xs text-stone-500 dark:text-stone-400">Mention a teammate with @firstname.</p>
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
        <button type="submit" disabled={pending || !body.trim()} className="btn-primary">
          Post comment
        </button>
      </form>
    </section>
  );
}
