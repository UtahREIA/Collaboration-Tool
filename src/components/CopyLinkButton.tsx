"use client";

import { useState } from "react";
import { Link2, Check } from "lucide-react";

// Copies a shareable, canonical link to the task detail page. Any signed-in
// teammate who opens it lands straight on the task (subject to row-level
// permissions), instead of searching for it.
type Props = {
  taskId: string;
  variant?: "icon" | "button";
  className?: string;
};

export default function CopyLinkButton({ taskId, variant = "icon", className = "" }: Props) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    // Build from the live origin so the link is correct in every environment
    // (preview, production) without relying on a client-exposed base URL.
    const url = `${window.location.origin}/my-tasks/${taskId}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Clipboard API unavailable (older browser / insecure context): fall back
      // to a prompt the user can copy from manually.
      window.prompt("Copy this task link:", url);
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  const status = (
    <span role="status" aria-live="polite" className="sr-only">
      {copied ? "Task link copied to clipboard" : ""}
    </span>
  );

  if (variant === "button") {
    return (
      <>
        <button
          type="button"
          onClick={copy}
          className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-sm font-semibold shadow-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-stone-900 ${
            copied
              ? "border-amber-700 bg-amber-700 text-white dark:border-amber-500 dark:bg-amber-600"
              : "border-amber-700 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-500/70 dark:bg-amber-950 dark:text-amber-300 dark:hover:bg-amber-900"
          } ${className}`}
          aria-label="Copy a shareable link to this task"
        >
          {copied ? <Check size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />}
          {copied ? "Copied!" : "Copy link"}
        </button>
        {status}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={copy}
        aria-label="Copy task link"
        title="Copy task link"
        className={`rounded-sm p-1 text-stone-400 transition-colors hover:bg-stone-100 hover:text-amber-700 dark:hover:bg-stone-800 dark:hover:text-amber-400 ${className}`}
      >
        {copied ? <Check size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />}
      </button>
      {status}
    </>
  );
}
