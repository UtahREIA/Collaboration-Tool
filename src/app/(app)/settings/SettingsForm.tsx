"use client";

import { useState, useTransition } from "react";
import PasswordField from "@/components/PasswordField";
import { updateMyProfile, changePassword, uploadAvatar, type ActionResult } from "./actions";

function useRun() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  function run(fn: () => Promise<ActionResult>, okText: string) {
    setMsg(null);
    start(async () => {
      try {
        const r = await fn();
        if ("error" in r) setMsg({ kind: "error", text: r.error });
        else setMsg({ kind: "ok", text: okText });
      } catch {
        setMsg({ kind: "error", text: "Something went wrong. Please try again." });
      }
    });
  }
  return { pending, msg, run };
}

function Msg({ msg }: { msg: { kind: "error" | "ok"; text: string } | null }) {
  if (!msg) return null;
  return <p role={msg.kind === "error" ? "alert" : "status"} className={`text-sm ${msg.kind === "error" ? "text-red-600 dark:text-red-400" : "text-green-700 dark:text-green-400"}`}>{msg.text}</p>;
}

export function AvatarSection({ avatarUrl, name }: { avatarUrl: string | null; name: string }) {
  const { pending, msg, run } = useRun();
  const initial = (name.trim()[0] ?? "?").toUpperCase();
  return (
    <section className="flex flex-col gap-3 rounded border dark:border-slate-700 p-4">
      <h2 className="font-medium">Headshot</h2>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const fd = new FormData(form);
          run(async () => {
            const r = await uploadAvatar(fd);
            if ("ok" in r) form.reset();
            return r;
          }, "Photo updated.");
        }}
      >
        <div className="flex items-center gap-4">
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatarUrl} alt="Your headshot" className="h-20 w-20 rounded-full border dark:border-slate-700 object-cover" />
          ) : (
            <div aria-label="No headshot" className="flex h-20 w-20 items-center justify-center rounded-full border dark:border-slate-700 bg-gray-100 dark:bg-slate-700 text-2xl text-gray-500 dark:text-slate-400">{initial}</div>
          )}
          <input type="file" name="file" accept="image/png,image/jpeg,image/webp,image/gif" aria-label="Headshot file" className="text-sm" />
        </div>
        <div>
          <button type="submit" disabled={pending} className="rounded bg-black dark:bg-slate-200 px-3 py-2 text-sm text-white dark:text-slate-900 disabled:opacity-50">Upload</button>
        </div>
        <Msg msg={msg} />
      </form>
    </section>
  );
}

export function ProfileSection({ defaults }: { defaults: { full_name: string; pronouns: string; job_title: string; about: string } }) {
  const [v, setV] = useState(defaults);
  const { pending, msg, run } = useRun();
  return (
    <section className="flex flex-col gap-3 rounded border dark:border-slate-700 p-4">
      <h2 className="font-medium">Profile</h2>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => updateMyProfile(v), "Profile saved.");
        }}
      >
        <label className="flex flex-col gap-1 text-sm">Name
          <input required value={v.full_name} onChange={(e) => setV({ ...v, full_name: e.target.value })} className="rounded border p-2 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100 dark:placeholder-slate-400" />
        </label>
        <label className="flex flex-col gap-1 text-sm">Pronouns
          <input value={v.pronouns} onChange={(e) => setV({ ...v, pronouns: e.target.value })} className="rounded border p-2 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100 dark:placeholder-slate-400" />
        </label>
        <label className="flex flex-col gap-1 text-sm">Job title
          <input value={v.job_title} onChange={(e) => setV({ ...v, job_title: e.target.value })} className="rounded border p-2 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100 dark:placeholder-slate-400" />
        </label>
        <label className="flex flex-col gap-1 text-sm">About
          <textarea rows={4} value={v.about} onChange={(e) => setV({ ...v, about: e.target.value })} className="rounded border p-2 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100 dark:placeholder-slate-400" />
        </label>
        <div>
          <button type="submit" disabled={pending} className="rounded bg-black dark:bg-slate-200 px-3 py-2 text-sm text-white dark:text-slate-900 disabled:opacity-50">Save</button>
        </div>
        <Msg msg={msg} />
      </form>
    </section>
  );
}

export function PasswordSection() {
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const { pending, msg, run } = useRun();
  return (
    <section className="flex flex-col gap-3 rounded border dark:border-slate-700 p-4">
      <h2 className="font-medium">Change password</h2>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            const r = await changePassword(pw, confirm);
            if ("ok" in r) { setPw(""); setConfirm(""); }
            return r;
          }, "Password changed.");
        }}
      >
        <PasswordField id="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New password" required minLength={8} autoComplete="new-password" />
        <PasswordField id="confirm-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Confirm new password" required minLength={8} autoComplete="new-password" />
        <div>
          <button type="submit" disabled={pending} className="rounded bg-black dark:bg-slate-200 px-3 py-2 text-sm text-white dark:text-slate-900 disabled:opacity-50">Change password</button>
        </div>
        <Msg msg={msg} />
      </form>
    </section>
  );
}
