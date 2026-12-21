// One-off rescue: copy oversized Asana attachments into Supabase Storage.
//
// Runs server-side (reliable connectivity) because the local machine's link
// to asanausercontent.com is too unstable for large downloads.
//
// Request body: { asanaToken: string, taskId: string }  (one Blueprint task per call)
// The Asana token is passed in the body (never baked into the deployed code).
// SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY come from the function runtime env.
//
// For the given task it:
//   1. looks up the task's asana_gid,
//   2. lists the task's Asana attachments,
//   3. for each asana-hosted attachment not already imported (by asana_gid),
//      downloads it and uploads to the `attachments` bucket,
//   4. inserts a task_attachments row,
//   5. deletes the obsolete "Attachment not copied (over 25 MB)" comment.

import { createClient } from "jsr:@supabase/supabase-js@2";

const HARD_CAP = 500 * 1024 * 1024; // skip anything absurdly large

function json(obj: unknown, status = 200): Response {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  let body: { asanaToken?: string; taskId?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid JSON body" }, 400);
  }
  const { asanaToken, taskId } = body;
  if (!asanaToken || !taskId) {
    return json({ error: "asanaToken and taskId are required" }, 400);
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const report = {
    taskId,
    asana_gid: null as string | null,
    copied: 0,
    bytes: 0,
    skipped: [] as Array<{ gid: string; name?: string; why: string }>,
    errors: [] as string[],
  };

  try {
    const { data: task, error: tErr } = await supabase
      .from("tasks")
      .select("id, asana_gid")
      .eq("id", taskId)
      .maybeSingle();
    if (tErr) throw new Error(`task lookup: ${tErr.message}`);
    if (!task) return json({ ...report, error: "task not found" }, 404);
    if (!task.asana_gid) return json({ ...report, error: "task has no asana_gid" }, 422);
    report.asana_gid = task.asana_gid;

    const auth = { Authorization: `Bearer ${asanaToken}` };
    const listUrl =
      `https://app.asana.com/api/1.0/tasks/${task.asana_gid}/attachments` +
      `?opt_fields=name,resource_subtype,download_url,size,content_type&limit=100`;
    const listRes = await fetch(listUrl, { headers: auth });
    if (!listRes.ok) throw new Error(`asana attachment list ${listRes.status}`);
    const atts = (await listRes.json()).data ?? [];

    // Pull the task's "over 25 MB not copied" comments once; match by name in JS
    // (avoids LIKE-wildcard issues with arbitrary file names).
    const { data: notes } = await supabase
      .from("task_comments")
      .select("id, body")
      .eq("task_id", task.id)
      .like("body", "%over 25 MB%");

    for (const a of atts) {
      const name: string = a.name ?? "file";
      // Already imported?
      const { data: existing } = await supabase
        .from("task_attachments")
        .select("id")
        .eq("asana_gid", a.gid)
        .maybeSingle();
      if (existing) {
        report.skipped.push({ gid: a.gid, name, why: "already imported" });
        continue;
      }

      // Only asana-hosted files are rescuable; external links (Loom, etc.) are not.
      if (a.resource_subtype && a.resource_subtype !== "asana") {
        report.skipped.push({ gid: a.gid, name, why: `external (${a.resource_subtype})` });
        continue;
      }

      let dl: string | undefined = a.download_url;
      if (!dl) {
        const full = await fetch(
          `https://app.asana.com/api/1.0/attachments/${a.gid}?opt_fields=download_url,name,size,content_type`,
          { headers: auth },
        );
        if (full.ok) dl = (await full.json()).data?.download_url;
      }
      if (!dl) {
        report.skipped.push({ gid: a.gid, name, why: "no download_url" });
        continue;
      }
      if (a.size && a.size > HARD_CAP) {
        report.skipped.push({ gid: a.gid, name, why: `exceeds hard cap (${a.size})` });
        continue;
      }

      try {
        const fileRes = await fetch(dl);
        if (!fileRes.ok) {
          report.errors.push(`download ${a.gid} (${name}): HTTP ${fileRes.status}`);
          continue;
        }
        const buf = new Uint8Array(await fileRes.arrayBuffer());
        const ct = a.content_type || fileRes.headers.get("content-type") ||
          "application/octet-stream";
        const safe = name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80) || "file";
        const path = `${task.id}/${crypto.randomUUID()}-${safe}`;

        const up = await supabase.storage.from("attachments").upload(path, buf, {
          contentType: ct,
          upsert: false,
        });
        if (up.error) {
          report.errors.push(`upload ${a.gid} (${name}): ${up.error.message}`);
          continue;
        }

        const { error: insErr } = await supabase.from("task_attachments").insert({
          task_id: task.id,
          uploaded_by: null,
          path,
          filename: name.slice(0, 200),
          size_bytes: buf.length,
          content_type: ct,
          asana_gid: a.gid,
        });
        if (insErr) {
          report.errors.push(`row ${a.gid} (${name}): ${insErr.message}`);
          continue;
        }

        report.copied++;
        report.bytes += buf.length;

        // Remove the obsolete "not copied (over 25 MB)" comment for this file.
        const stale = (notes ?? [])
          .filter((n: { id: string; body: string }) => n.body.includes(name))
          .map((n: { id: string }) => n.id);
        if (stale.length) {
          await supabase.from("task_comments").delete().in("id", stale);
        }
      } catch (e) {
        report.errors.push(`${a.gid} (${name}): ${(e as Error).message}`);
      }
    }

    return json(report);
  } catch (e) {
    return json({ ...report, error: (e as Error).message }, 500);
  }
});
