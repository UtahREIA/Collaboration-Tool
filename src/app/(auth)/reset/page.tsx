"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import PasswordField from "@/components/PasswordField";

type Phase = "verifying" | "ready" | "invalid" | "done";

function ResetForm() {
  const router = useRouter();
  const tokenHash = useSearchParams().get("token_hash") ?? "";
  // One client instance so verifyOtp and updateUser share the same session.
  const supabase = useMemo(() => createClient(), []);

  const [phase, setPhase] = useState<Phase>("verifying");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Verify the recovery token on mount. token_hash is self-contained, so this works
  // on whatever device opened the link — no dependency on the browser that requested it.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!tokenHash) {
        if (!cancelled) setPhase("invalid");
        return;
      }
      const { error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
      if (cancelled) return;
      setPhase(error ? "invalid" : "ready");
    })();
    return () => {
      cancelled = true;
    };
  }, [tokenHash, supabase]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError("Password must be at least 8 characters.");
    if (password !== confirm) return setError("Passwords don't match.");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return setError(error.message);
    setPhase("done");
    setTimeout(() => {
      router.push("/");
      router.refresh();
    }, 1500);
  }

  return (
    <main className="card mx-auto mt-24 max-w-sm p-6">
      <h1 className="mb-4 text-2xl font-semibold">Reset password</h1>

      {phase === "verifying" && (
        <p role="status" className="text-sm text-gray-600 dark:text-stone-300">Checking your reset link…</p>
      )}

      {phase === "invalid" && (
        <div className="flex flex-col gap-3">
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            This reset link is invalid or has expired. Ask an admin to send you a new one.
          </p>
          <p className="text-sm">
            <Link href="/login" className="link">Back to log in</Link>
          </p>
        </div>
      )}

      {phase === "ready" && (
        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          <p className="mb-1 text-sm text-gray-600 dark:text-stone-300">Choose a new password for your account.</p>
          <PasswordField value={password} onChange={(e) => setPassword(e.target.value)} placeholder="New password (min 8 chars)" required minLength={8} autoComplete="new-password" id="new-password" />
          <PasswordField value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Confirm new password" required minLength={8} autoComplete="new-password" id="confirm-password" />
          {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
          <button type="submit" disabled={busy} className="btn-primary">Set new password</button>
        </form>
      )}

      {phase === "done" && (
        <p role="status" className="text-sm text-green-700 dark:text-green-400">Password updated. Taking you to the workspace…</p>
      )}
    </main>
  );
}

export default function ResetPage() {
  return (
    <Suspense fallback={null}>
      <ResetForm />
    </Suspense>
  );
}
