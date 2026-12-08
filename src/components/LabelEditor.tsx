"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createLabel, setTaskLabels } from "@/app/(app)/labels/actions";

type Label = { id: string; name: string; color: string };

export default function LabelEditor({
  taskId,
  allLabels,
  selectedIds,
}: {
  taskId: string;
  allLabels: Label[];
  selectedIds: string[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set(selectedIds));
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState("#64748b");
  const [createError, setCreateError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();
  const [adding, startAdd] = useTransition();

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setMessage(null);
  }

  function save() {
    setMessage(null);
    startSave(async () => {
      try {
        const res = await setTaskLabels(taskId, [...selected]);
        if ("error" in res && res.error) {
          setMessage({ kind: "error", text: res.error });
          return;
        }
        setMessage({ kind: "ok", text: "Labels saved." });
        router.refresh();
      } catch {
        setMessage({ kind: "error", text: "Could not update labels." });
      }
    });
  }

  function add() {
    setCreateError(null);
    startAdd(async () => {
      try {
        const res = await createLabel(name, color);
        if ("error" in res && res.error) {
          setCreateError(res.error);
          return;
        }
        setName("");
        setColor("#64748b");
        router.refresh();
      } catch {
        setCreateError("Could not create the label.");
      }
    });
  }

  return (
    <section className="card mt-6 max-w-lg p-4">
      <h2 className="text-sm font-semibold mb-3">Labels</h2>
      {allLabels.length === 0 ? (
        <p className="text-sm text-stone-500 dark:text-stone-400">No labels yet. Create one below.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {allLabels.map((l) => {
            const on = selected.has(l.id);
            return (
              <button
                key={l.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(l.id)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                  on ? "ring-2 ring-offset-1 ring-offset-white dark:ring-offset-stone-900" : "opacity-70 hover:opacity-100"
                }`}
                style={{
                  backgroundColor: l.color + "22",
                  color: l.color,
                  borderColor: l.color,
                  ...(on ? { boxShadow: `0 0 0 2px ${l.color}` } : {}),
                }}
              >
                {on && <span aria-hidden>&#10003;</span>}
                {l.name}
              </button>
            );
          })}
        </div>
      )}
      <div className="mt-3 flex items-center gap-3">
        <button type="button" className="btn-primary" onClick={save} disabled={saving}>
          {saving ? "Saving..." : "Save labels"}
        </button>
        {message && (
          <span
            role={message.kind === "error" ? "alert" : "status"}
            className={`text-sm ${message.kind === "error" ? "text-red-600 dark:text-red-400" : "text-green-600 dark:text-green-400"}`}
          >
            {message.text}
          </span>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-stone-200 pt-3 dark:border-stone-700">
        <input
          className="input w-full sm:w-56"
          placeholder="New label name"
          aria-label="New label name"
          maxLength={40}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <input
          type="color"
          aria-label="Label color"
          className="h-9 w-10 cursor-pointer rounded border border-stone-300 bg-transparent p-0.5 dark:border-stone-600"
          value={color}
          onChange={(e) => setColor(e.target.value)}
        />
        <button type="button" className="btn-secondary" onClick={add} disabled={adding || !name.trim()}>
          {adding ? "Adding..." : "Add"}
        </button>
        {createError && (
          <span role="alert" className="text-sm text-red-600 dark:text-red-400">
            {createError}
          </span>
        )}
      </div>
    </section>
  );
}
