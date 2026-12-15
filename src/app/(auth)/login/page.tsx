"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import PasswordField from "@/components/PasswordField";

// Editorial flourish flanking the card on large screens. Decorative only.
function Flourish({ side }: { side: "left" | "right" }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute top-1/2 hidden -translate-y-1/2 text-amber-700/25 dark:text-amber-500/20 lg:block ${
        side === "left" ? "left-0" : "right-0 -scale-x-100"
      }`}
    >
      <svg width="240" height="460" viewBox="0 0 240 460" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="40" cy="150" r="96" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="40" cy="150" r="60" stroke="currentColor" strokeWidth="1" />
        <circle cx="40" cy="150" r="26" stroke="currentColor" strokeWidth="1" />
        <circle cx="150" cy="70" r="4.5" fill="currentColor" />
        <circle cx="196" cy="250" r="3" fill="currentColor" />
        <path d="M150 330h18M159 321v18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="120" cy="380" r="104" stroke="currentColor" strokeWidth="1.5" />
        <line x1="222" y1="24" x2="222" y2="436" stroke="currentColor" strokeWidth="1" strokeDasharray="2 7" />
      </svg>
    </div>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) return setError(error.message);
    router.push("/");
    router.refresh();
  }

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-12">
      {/* Background: soft amber glows + a faint dot texture. Decorative. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -left-40 -top-40 h-[26rem] w-[26rem] rounded-full bg-amber-500/20 blur-3xl dark:bg-amber-600/10" />
        <div className="absolute -bottom-48 -right-32 h-[32rem] w-[32rem] rounded-full bg-amber-700/15 blur-3xl dark:bg-amber-500/10" />
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: "radial-gradient(rgba(180,150,90,0.18) 1px, transparent 1px)",
            backgroundSize: "24px 24px",
          }}
        />
      </div>

      <Flourish side="left" />
      <Flourish side="right" />

      <div className="relative w-full max-w-sm">
        {/* Welcome header */}
        <div className="mb-8 flex flex-col items-center text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/utah-reia-logo.png"
            alt=""
            width={56}
            height={56}
            className="h-14 w-14 rounded-xl object-contain shadow-sm ring-1 ring-stone-200 dark:ring-stone-700"
          />
          <h1 className="font-display mt-4 text-3xl font-bold tracking-tight">Welcome to Utah REIA Task Manager</h1>
          <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">Your team&rsquo;s projects and tasks, all in one place.</p>
        </div>

        {/* Login card */}
        <div className="card p-6">
          <h2 className="mb-4 text-xl font-semibold">Log in</h2>
          <form onSubmit={onSubmit} className="flex flex-col gap-3">
            <input
              type="email"
              required
              placeholder="Email"
              aria-label="Email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input"
            />
            <PasswordField value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" required autoComplete="current-password" />
            {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
            <button type="submit" disabled={busy} className="btn-primary">Log in</button>
          </form>
          <p className="mt-4 text-sm">No account? <Link href="/signup" className="link">Sign up</Link></p>
        </div>
      </div>
    </main>
  );
}
