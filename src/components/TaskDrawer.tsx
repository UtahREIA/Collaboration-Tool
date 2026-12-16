"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";

const FOCUSABLE =
  'a[href], area[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function TaskDrawer({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const panel = panelRef.current;
    // Remember what had focus so we can restore it when the drawer closes.
    const previouslyFocused = document.activeElement as HTMLElement | null;

    function focusable(): HTMLElement[] {
      if (!panel) return [];
      return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
    }

    // Move focus into the dialog so keyboard and screen-reader users start inside it.
    panel?.focus({ preventScroll: true });

    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        const t = e.target;
        // Let Escape clear/blur a field first instead of closing the whole drawer.
        if (
          t instanceof HTMLInputElement ||
          t instanceof HTMLTextAreaElement ||
          t instanceof HTMLSelectElement ||
          (t instanceof HTMLElement && t.isContentEditable)
        )
          return;
        router.back();
        return;
      }
      if (e.key !== "Tab") return;
      // Trap Tab within the dialog.
      const items = focusable();
      if (items.length === 0) {
        e.preventDefault();
        panel?.focus({ preventScroll: true });
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const outside = active === panel || !panel?.contains(active);
      if (e.shiftKey) {
        if (active === first || outside) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || outside) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      // Return focus to the element that opened the drawer.
      previouslyFocused?.focus?.();
    };
  }, [router]);

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/40" onClick={() => router.back()} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Task details"
        tabIndex={-1}
        className="absolute inset-y-0 right-0 w-full max-w-xl overflow-y-auto bg-white p-6 shadow-xl focus:outline-none dark:bg-stone-900"
      >
        <button
          type="button"
          onClick={() => router.back()}
          aria-label="Close"
          className="app-canvas absolute right-4 top-4 rounded-full border border-amber-200/70 p-1.5 text-stone-600 shadow-sm transition-colors hover:border-amber-300 hover:text-amber-800 dark:border-stone-700 dark:text-stone-300 dark:hover:border-amber-500/60 dark:hover:text-amber-300"
        >
          <X size={18} />
        </button>
        {children}
      </div>
    </div>
  );
}
