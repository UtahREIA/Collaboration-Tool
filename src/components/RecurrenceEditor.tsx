"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setRecurrence } from "@/app/(app)/my-tasks/actions";
import { RULES, sanitizeWeekdays, type Rule } from "@/lib/recurrence";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const LABELS: Record<Rule, string> = { none: "None", daily: "Daily", weekly: "Weekly", monthly: "Monthly", yearly: "Yearly", custom: "Custom" };

export default function RecurrenceEditor({
  taskId,
  current,
}: {
  taskId: string;
  current: { rule: string; weekdays: number[] | null; next_due: string | null } | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [rule, setRule] = useState<Rule>(
    current && (RULES as readonly string[]).includes(current.rule) ? (current.rule as Rule) : "none",
  );
  const [weekdays, setWeekdays] = useState<number[]>(sanitizeWeekdays(current?.weekdays ?? []));
  const [nextDue, setNextDue] = useState(current?.next_due ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function toggle(day: number) {
    setWeekdays((w) => (w.includes(day) ? w.filter((d) => d !== day) : sanitizeWeekdays([...w, day])));
  }

  function onSave() {
    setError(null);
    setSaved(false);
    start(async () => {
      try {
        const r = await setRecurrence(taskId, { rule, weekdays, next_due: nextDue || null });
        if ("error" in r) {
          setError(r.error);
          return;
        }
        setSaved(true);
        router.refresh();
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  return (
    <section aria-labelledby="repeat-heading" className="card mt-6 max-w-lg p-4">
      <h2 id="repeat-heading" className="text-lg font-semibold">Repeat</h2>
      <div className="mt-3 space-y-3">
        <select
          value={rule}
          onChange={(e) => setRule(e.target.value as Rule)}
          aria-label="Repeat rule"
          className="input text-sm"
        >
          {RULES.map((r) => (
            <option key={r} value={r}>{LABELS[r]}</option>
          ))}
        </select>
        {rule === "weekly" && (
          <div className="flex flex-wrap gap-3" role="group" aria-label="Repeat on weekdays">
            {DAYS.map((label, i) => (
              <label key={label} className="inline-flex items-center gap-1 text-sm">
                <input type="checkbox" checked={weekdays.includes(i + 1)} onChange={() => toggle(i + 1)} />
                {label}
              </label>
            ))}
          </div>
        )}
        {rule !== "none" && (
          <label className="block text-sm">
            Next on
            <input type="date" value={nextDue} onChange={(e) => setNextDue(e.target.value)} className="input mt-1" />
          </label>
        )}
      </div>
      <div className="mt-4 flex items-center gap-3">
        <button type="button" onClick={onSave} disabled={pending} className="btn-primary">
          {pending ? "Saving..." : "Save"}
        </button>
        {saved && <span role="status" className="text-sm text-green-700 dark:text-green-400">Saved.</span>}
        {error && <span role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</span>}
      </div>
      <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">Repeating tasks are generated automatically on the next date.</p>
    </section>
  );
}
