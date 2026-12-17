"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

const INTERVAL_MS = 60000;

// Keeps the Reports table in sync with the database: re-fetches the server
// component every 60s (and on demand) so tasks appear as they are assigned or
// moved, without a full page reload. 60s (not 20s) keeps this heavy org-wide
// query from loading the database three times harder than it needs to.
export default function ReportAutoRefresh() {
  const router = useRouter();
  const [spinning, setSpinning] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date>(() => new Date());
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const refresh = () => {
    setSpinning(true);
    router.refresh();
    setUpdatedAt(new Date());
    // brief spin; router.refresh resolves without a promise we can await here
    setTimeout(() => setSpinning(false), 600);
  };

  useEffect(() => {
    timer.current = setInterval(() => {
      // Only poll while the tab is visible, to avoid pointless work.
      if (document.visibilityState === "visible") {
        router.refresh();
        setUpdatedAt(new Date());
      }
    }, INTERVAL_MS);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [router]);

  return (
    <button
      type="button"
      onClick={refresh}
      title="Auto-updates every 60s. Click to refresh now."
      className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 px-3 py-1.5 text-xs text-stone-600 transition-colors hover:border-amber-300 hover:text-amber-800 dark:border-stone-700 dark:text-stone-300 dark:hover:border-amber-500/60 dark:hover:text-amber-300"
    >
      <RefreshCw size={13} aria-hidden="true" className={spinning ? "animate-spin" : ""} />
      Live · updated {updatedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
    </button>
  );
}
