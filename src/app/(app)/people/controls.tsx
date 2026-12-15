"use client";

import { useState, useTransition } from "react";
import { invitePerson, setRole, setActive, cancelInvite, sendPasswordReset, type ActionResult } from "./actions";

function useRun() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  function run(fn: () => Promise<ActionResult>, okText?: string) {
    setMsg(null);
    start(async () => {
      try {
        const r = await fn();
        if ("error" in r) setMsg({ kind: "error", text: r.error });
        else if (okText) setMsg({ kind: "ok", text: okText });
      } catch {
        setMsg({ kind: "error", text: "Something went wrong. Please try again." });
      }
    });
  }
  return { pending, msg, run };
}

export function InviteForm() {
  const [email, setEmail] = useState("");
  const { pending, msg, run } = useRun();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const r = await invitePerson(email);
          if ("ok" in r) setEmail("");
          return r;
        }, "Invite sent.");
      }}
      className="flex flex-col gap-2"
    >
      <div className="flex gap-2">
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Personal email" aria-label="Invite email" className="input min-w-0 flex-1 text-sm sm:w-72 sm:flex-none" />
        <button type="submit" disabled={pending} className="btn-primary shrink-0">Invite</button>
      </div>
      {msg && <p role={msg.kind === "error" ? "alert" : "status"} className={`text-sm ${msg.kind === "error" ? "text-red-600 dark:text-red-400" : "text-green-700 dark:text-green-400"}`}>{msg.text}</p>}
    </form>
  );
}

export function PersonControls({ id, role, active, isSelf }: { id: string; role: string; active: boolean; isSelf: boolean }) {
  const { pending, msg, run } = useRun();
  return (
    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
      <button type="button" disabled={isSelf || pending} title={isSelf ? "You can't change your own role" : undefined}
        onClick={() => run(() => setRole(id, role === "admin" ? "member" : "admin"))}
        className="btn-secondary !px-2 !py-1 text-xs">
        Make {role === "admin" ? "member" : "admin"}
      </button>
      <button type="button" disabled={isSelf || pending} title={isSelf ? "You can't deactivate yourself" : undefined}
        onClick={() => run(() => setActive(id, !active))}
        className="btn-secondary !px-2 !py-1 text-xs">
        {active ? "Deactivate" : "Reactivate"}
      </button>
      <button type="button" disabled={pending}
        title="Email this person a link to reset their password (works on any device)"
        onClick={() => run(() => sendPasswordReset(id), "Reset link sent.")}
        className="btn-secondary !px-2 !py-1 text-xs">
        Send reset link
      </button>
      {msg && <span role={msg.kind === "error" ? "alert" : "status"} className={`text-xs ${msg.kind === "error" ? "text-red-600 dark:text-red-400" : "text-green-700 dark:text-green-400"}`}>{msg.text}</span>}
    </div>
  );
}

export function InviteRowControls({ email }: { email: string }) {
  const { pending, msg, run } = useRun();
  return (
    <div className="flex items-center gap-2">
      <button type="button" disabled={pending} onClick={() => run(() => cancelInvite(email))} className="btn-secondary !px-2 !py-1 text-xs">Cancel</button>
      {msg && <span role="alert" className="text-xs text-red-600 dark:text-red-400">{msg.text}</span>}
    </div>
  );
}
