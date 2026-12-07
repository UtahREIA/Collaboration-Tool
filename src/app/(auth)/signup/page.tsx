"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import PasswordField from "@/components/PasswordField";

function SignupForm() {
  const router = useRouter();
  const initialEmail = useSearchParams().get("email") ?? "";
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { data, error } = await createClient().auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    });
    setBusy(false);
    if (error) return setError(error.message);
    if (data.session) {
      router.push("/");
      router.refresh();
    } else {
      setNotice("Check your email to confirm your account, then log in.");
    }
  }

  return (
    <main className="mx-auto mt-24 max-w-sm p-6">
      <h1 className="mb-4 text-2xl font-semibold">Sign up</h1>
      <p className="mb-4 text-sm text-gray-600 dark:text-slate-300">Use your @utahreia.org email, or the address you were invited with.</p>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <input type="text" placeholder="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="rounded border p-2 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100 dark:placeholder-slate-400" />
        <input type="email" required placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded border p-2 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100 dark:placeholder-slate-400" />
        <PasswordField value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (min 8 chars)" required minLength={8} autoComplete="new-password" />
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        {notice && <p role="status" className="text-sm text-green-700 dark:text-green-400">{notice}</p>}
        <button type="submit" disabled={busy} className="rounded bg-black dark:bg-slate-200 p-2 text-white dark:text-slate-900 disabled:opacity-50">Sign up</button>
      </form>
      <p className="mt-4 text-sm">Have an account? <Link href="/login" className="underline">Log in</Link></p>
    </main>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={null}>
      <SignupForm />
    </Suspense>
  );
}
