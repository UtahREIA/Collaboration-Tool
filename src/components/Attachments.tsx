"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Paperclip, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { createAttachmentUpload, confirmAttachment, removeAttachment } from "@/app/(app)/attachments/actions";
import { formatBytes } from "@/lib/formatBytes";

type Item = { id: string; filename: string; size: number | null; url: string | null; canDelete: boolean };

export default function Attachments({ taskId, items }: { taskId: string; items: Item[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function attach() {
    const file = fileInputRef.current?.files?.[0];
    if (!file) return;
    start(async () => {
      setErr(null);
      try {
        const res = await createAttachmentUpload(taskId, file.name, file.size, file.type || "application/octet-stream");
        if ("error" in res) {
          setErr(res.error);
          return;
        }
        const supabase = createClient();
        const up = await supabase.storage.from("attachments").uploadToSignedUrl(res.path, res.token, file);
        if (up.error) {
          setErr("Upload failed.");
          return;
        }
        const saved = await confirmAttachment({
          taskId,
          path: res.path,
          filename: file.name,
          size: file.size,
          contentType: file.type || "application/octet-stream",
        });
        if ("error" in saved) {
          setErr(saved.error);
          return;
        }
        if (fileInputRef.current) fileInputRef.current.value = "";
        router.refresh();
      } catch {
        setErr("Something went wrong. Please try again.");
      }
    });
  }

  function remove(id: string) {
    start(async () => {
      setErr(null);
      try {
        const r = await removeAttachment(id);
        if (r && "error" in r && r.error) {
          setErr(r.error);
          return;
        }
        router.refresh();
      } catch {
        setErr("Something went wrong. Please try again.");
      }
    });
  }

  return (
    <section className="card mt-6 max-w-lg p-4">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <Paperclip className="h-4 w-4" aria-hidden /> Attachments
      </h2>
      {items.length === 0 ? (
        <p className="text-sm text-stone-500 dark:text-stone-400">No attachments yet.</p>
      ) : (
        <ul className="divide-y divide-stone-200 dark:divide-stone-700">
          {items.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <div className="flex min-w-0 items-baseline gap-2">
                {a.url ? (
                  <a href={a.url} target="_blank" rel="noopener" className="truncate font-medium hover:underline">
                    {a.filename}
                  </a>
                ) : (
                  <span className="truncate font-medium">{a.filename}</span>
                )}
                <span className="shrink-0 text-xs text-stone-500 dark:text-stone-400">{formatBytes(a.size)}</span>
              </div>
              {a.canDelete && (
                <button
                  type="button"
                  onClick={() => remove(a.id)}
                  disabled={pending}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden /> Delete
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input ref={fileInputRef} type="file" disabled={pending} className="min-w-0 max-w-full text-sm" />
        <button type="button" onClick={attach} disabled={pending} className="btn-secondary">
          Attach
        </button>
        {pending && <span className="text-xs text-stone-500 dark:text-stone-400">Uploading…</span>}
      </div>
      {err && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{err}</p>}
    </section>
  );
}
