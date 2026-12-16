#!/usr/bin/env node
// One-time Asana -> Task Manager migration.
//
// Reads every Asana project/task (open + completed), with descriptions, assignees,
// due dates, subtasks, comments, and attachment files, and writes them into the
// Task Manager's Supabase database. Idempotent: safe to re-run (upserts on asana_gid,
// and skips attachment files already uploaded). Resumable via a local checkpoint file.
//
// SECRETS NEVER LIVE IN THIS FILE. They are read from the environment / an env file:
//   NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL)   - Supabase project URL
//   SUPABASE_SERVICE_ROLE_KEY                    - service role key (vercel env pull)
//   ASANA_TOKEN                                  - Asana Personal Access Token
//   ASANA_WORKSPACE (optional)                   - workspace gid; else first workspace
//
// Usage (from repo root):
//   vercel env pull .env.local                 # brings in SUPABASE_* (gitignored)
//   # then add a line:  ASANA_TOKEN=xxxxxxxx    # to .env.local
//   node scripts/asana-migration/migrate.mjs --dry-run      # counts + mapping, no writes
//   node scripts/asana-migration/migrate.mjs                # real run
//
// See README.md in this folder for full steps.

import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

// ---------- args ----------
const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const envArg = args.find((a) => !a.startsWith("--"));

// ---------- env loading (merge file into process.env without overriding) ----------
function loadEnvFile(path) {
  if (!existsSync(path)) return;
  const text = readFileSync(path, "utf8");
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}
for (const f of [envArg, ".env.local", ".env.migration"].filter(Boolean)) loadEnvFile(f);

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ASANA_TOKEN = process.env.ASANA_TOKEN;
const ASANA_WORKSPACE = process.env.ASANA_WORKSPACE || null;

function die(msg) {
  console.error(`\n[FATAL] ${msg}\n`);
  process.exit(1);
}
if (!SUPABASE_URL) die("NEXT_PUBLIC_SUPABASE_URL is not set.");
if (!ASANA_TOKEN) die("ASANA_TOKEN is not set (create a Personal Access Token in Asana).");
if (!DRY_RUN && !SERVICE_KEY) die("SUPABASE_SERVICE_ROLE_KEY is not set (run: vercel env pull .env.local).");

const supa = DRY_RUN && !SERVICE_KEY ? null : createClient(SUPABASE_URL, SERVICE_KEY || "dry", { auth: { persistSession: false } });

// ---------- checkpoint ----------
const CKPT = "scripts/asana-migration/.progress.json";
const ckpt = existsSync(CKPT) ? JSON.parse(readFileSync(CKPT, "utf8")) : { doneProjects: [] };
const saveCkpt = () => writeFileSync(CKPT, JSON.stringify(ckpt, null, 2));

// ---------- counters / report ----------
const report = {
  projects: 0, tasks: 0, subtasks: 0, comments: 0,
  attachments: 0, attachmentsSkipped: 0, bytes: 0,
  unassigned: {},           // "Asana name <email>" -> count
  unassignedTasks: [],      // {asana_gid, title, assignee_email, assignee_name} for later reassignment
  errors: [],
};
const bump = (obj, key) => (obj[key] = (obj[key] || 0) + 1);

// ---------- Asana REST (rate-limited, retrying) ----------
const ASANA = "https://app.asana.com/api/1.0";
const REQUEST_TIMEOUT_MS = 30000; // abort a stalled request instead of hanging forever
const MAX_ATTEMPTS = 6;           // bounded retries so one bad endpoint can't loop forever
async function asana(path, params) {
  const url = new URL(ASANA + path);
  if (params) for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, String(v));
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
      try {
        res = await fetch(url, { headers: { Authorization: `Bearer ${ASANA_TOKEN}` }, signal: ctrl.signal });
      } finally {
        clearTimeout(timer);
      }
    } catch (e) {
      // Network error or timeout abort: back off and retry, give up after MAX_ATTEMPTS.
      if (attempt >= MAX_ATTEMPTS) throw new Error(`Asana request failed after ${attempt} attempts on ${path}: ${e.message}`);
      const wait = Math.min(60, 2 ** attempt);
      process.stderr.write(`  (asana network error on ${path}: ${e.message}; waiting ${wait}s)\n`);
      await sleep(wait * 1000);
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      if (attempt >= MAX_ATTEMPTS) throw new Error(`Asana ${res.status} after ${attempt} attempts on ${path}`);
      const wait = Number(res.headers.get("retry-after")) || Math.min(60, 2 ** attempt);
      process.stderr.write(`  (asana ${res.status}; waiting ${wait}s)\n`);
      await sleep(wait * 1000);
      continue;
    }
    if (!res.ok) throw new Error(`Asana ${res.status} on ${path}: ${await res.text()}`);
    return res.json();
  }
}
// Paginate a collection endpoint, yielding every item.
async function* asanaAll(path, params) {
  let offset = null;
  do {
    const page = await asana(path, { limit: 100, ...params, offset });
    for (const item of page.data) yield item;
    offset = page.next_page?.offset || null;
  } while (offset);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- maps ----------
let profileByEmail = new Map();      // email -> profile uuid
let davidId = null, fallbackCommentAuthorId = null;

async function loadProfiles() {
  if (DRY_RUN && !supa) {
    // Dry-run without a key: hardcode the known emails so mapping stats still work.
    for (const e of [
      "amiekingsleysemenibika@gmail.com", "chrisb@ftlinvests.com", "davidigberichuks@gmail.com",
      "info@utahreia.org", "mirembenafiisa@gmail.com", "ngoniludziluba@gmail.com", "ucollins141@gmail.com",
    ]) profileByEmail.set(e, "dry-" + e);
    davidId = "dry-david"; fallbackCommentAuthorId = "dry-info";
    return;
  }
  const { data, error } = await supa.from("profiles").select("id, email");
  if (error) die("Could not read profiles: " + error.message);
  for (const p of data) profileByEmail.set((p.email || "").toLowerCase(), p.id);
  davidId = profileByEmail.get("davidigberichuks@gmail.com") || null;
  fallbackCommentAuthorId = profileByEmail.get("info@utahreia.org") || davidId;
  if (!davidId) die("David's profile (davidigberichuks@gmail.com) not found.");
}

function mapAssignee(assignee) {
  if (!assignee?.email) return null;
  const id = profileByEmail.get(assignee.email.toLowerCase());
  if (!id) bump(report.unassigned, `${assignee.name || "?"} <${assignee.email}>`);
  return id || null;
}

// ---------- Supabase upserts ----------
async function upsertProject(p) {
  const row = {
    name: p.name || "(untitled project)",
    description: p.notes || null,
    owner_id: mapAssignee(p.owner) || davidId,
    archived: !!p.archived,
    asana_gid: p.gid,
  };
  if (DRY_RUN) return "dry-proj-" + p.gid;
  const { data, error } = await supa.from("projects").upsert(row, { onConflict: "asana_gid" }).select("id").single();
  if (error) throw new Error(`project ${p.gid}: ${error.message}`);
  return data.id;
}

function composeDescription(task, sectionName) {
  let desc = (task.notes || "").trim();
  if (sectionName && sectionName !== "(no section)") {
    desc = desc ? `[Section: ${sectionName}]\n\n${desc}` : `[Section: ${sectionName}]`;
  }
  return desc || null;
}

async function upsertTask(task, projectUuid, parentUuid, projectArchived, sectionName) {
  const assigneeId = mapAssignee(task.assignee);
  if (task.assignee?.email && !assigneeId) {
    report.unassignedTasks.push({
      asana_gid: task.gid,
      title: task.name || "(untitled task)",
      assignee_email: task.assignee.email.toLowerCase(),
      assignee_name: task.assignee.name || null,
    });
  }
  const row = {
    title: task.name || "(untitled task)",
    description: composeDescription(task, sectionName),
    assignee_id: assigneeId,
    project_id: projectUuid,
    priority: "medium",
    status: task.completed ? "done" : "todo",
    due_date: task.due_on || (task.due_at ? task.due_at.slice(0, 10) : null),
    parent_task_id: parentUuid,
    created_by: davidId,
    created_at: task.created_at || undefined,
    completed_at: task.completed ? task.completed_at || null : null,
    archived: !!projectArchived,
    asana_gid: task.gid,
  };
  if (DRY_RUN) return "dry-task-" + task.gid;
  const { data, error } = await supa.from("tasks").upsert(row, { onConflict: "asana_gid" }).select("id").single();
  if (error) throw new Error(`task ${task.gid}: ${error.message}`);
  return data.id;
}

async function importComments(taskGid, taskUuid) {
  for await (const story of asanaAll(`/tasks/${taskGid}/stories`, {
    opt_fields: "text,type,created_at,created_by.name,created_by.email",
  })) {
    if (story.type !== "comment") continue;
    const text = (story.text || "").trim();
    if (!text) continue;
    const authorEmail = story.created_by?.email?.toLowerCase();
    const mapped = authorEmail ? profileByEmail.get(authorEmail) : null;
    const authorId = mapped || fallbackCommentAuthorId;
    const body = mapped
      ? text
      : `*Originally by ${story.created_by?.name || "someone"} on ${(story.created_at || "").slice(0, 10)} (Asana):*\n\n${text}`;
    report.comments++;
    if (DRY_RUN) continue;
    const { error } = await supa.from("task_comments").upsert(
      { task_id: taskUuid, author_id: authorId, body, created_at: story.created_at || undefined, asana_gid: story.gid },
      { onConflict: "asana_gid" },
    );
    if (error) throw new Error(`comment ${story.gid}: ${error.message}`);
  }
}

const MAX_BYTES = 25 * 1024 * 1024;
function safeName(name) {
  return (name || "file").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
}

async function importAttachments(taskGid, taskUuid) {
  for await (const att of asanaAll(`/tasks/${taskGid}/attachments`, {
    opt_fields: "name,resource_subtype,download_url,size,host,permanent_url,view_url,content_type",
  })) {
    // Already imported? (idempotent, avoids orphaned storage objects on re-run)
    if (!DRY_RUN) {
      const { data: existing } = await supa.from("task_attachments").select("id").eq("asana_gid", att.gid).maybeSingle();
      if (existing) continue;
    }
    let dl = att.download_url;
    if (!dl && att.resource_subtype === "asana") {
      const full = await asana(`/attachments/${att.gid}`, { opt_fields: "download_url,name,size,content_type,resource_subtype" });
      dl = full.data?.download_url;
    }
    const tooBig = att.size && att.size > MAX_BYTES;
    if (!dl || tooBig) {
      // External link or oversized: record as a comment so nothing is lost.
      report.attachmentsSkipped++;
      const why = tooBig ? "over 25 MB" : "external / no downloadable file";
      const link = att.view_url || att.permanent_url || "";
      if (!DRY_RUN) {
        await supa.from("task_comments").insert({
          task_id: taskUuid, author_id: fallbackCommentAuthorId,
          body: `*Attachment not copied (${why}):* ${att.name || "file"}${link ? `\n${link}` : ""}`,
        });
      }
      continue;
    }
    report.attachments++;
    if (DRY_RUN) continue;
    let fileRes;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 120000); // attachments can be large
      try { fileRes = await fetch(dl, { signal: ctrl.signal }); } finally { clearTimeout(timer); }
    } catch (e) {
      report.attachmentsSkipped++; report.attachments--; report.errors.push(`download ${att.gid}: ${e.message}`); continue;
    }
    if (!fileRes.ok) { report.attachmentsSkipped++; report.attachments--; continue; }
    const buf = Buffer.from(await fileRes.arrayBuffer());
    if (buf.length > MAX_BYTES) { report.attachmentsSkipped++; report.attachments--; continue; }
    const path = `${taskUuid}/${crypto.randomUUID()}-${safeName(att.name)}`;
    const ct = att.content_type || fileRes.headers.get("content-type") || "application/octet-stream";
    const up = await supa.storage.from("attachments").upload(path, buf, { contentType: ct, upsert: false });
    if (up.error) { report.errors.push(`upload ${att.gid}: ${up.error.message}`); report.attachments--; continue; }
    report.bytes += buf.length;
    const { error } = await supa.from("task_attachments").upsert(
      { task_id: taskUuid, uploaded_by: davidId, path, filename: (att.name || "file").slice(0, 200), size_bytes: buf.length, content_type: ct, asana_gid: att.gid },
      { onConflict: "asana_gid" },
    );
    if (error) throw new Error(`attachment row ${att.gid}: ${error.message}`);
  }
}

// section name for the task within THIS project
function sectionFor(task, projectGid) {
  const m = (task.memberships || []).find((x) => x.project?.gid === projectGid);
  return m?.section?.name || null;
}

const TASK_FIELDS =
  "name,notes,completed,completed_at,due_on,due_at,created_at,assignee.name,assignee.email,num_subtasks,memberships.project,memberships.section.name";

async function processTask(task, projectUuid, parentUuid, projectGid, projectArchived, isSub) {
  const taskUuid = await upsertTask(task, projectUuid, parentUuid, projectArchived, sectionFor(task, projectGid));
  if (isSub) report.subtasks++; else report.tasks++;
  await importComments(task.gid, taskUuid);
  await importAttachments(task.gid, taskUuid);
  if (task.num_subtasks > 0) {
    for await (const sub of asanaAll(`/tasks/${task.gid}/subtasks`, { opt_fields: TASK_FIELDS })) {
      await processTask(sub, projectUuid, taskUuid, projectGid, projectArchived, true);
    }
  }
}

async function processProject(p) {
  if (ckpt.doneProjects.includes(p.gid)) {
    console.log(`= skip (done): ${p.name}`);
    return;
  }
  console.log(`\n>> ${p.name}${p.archived ? " [archived]" : ""} (${p.gid})`);
  const projectUuid = await upsertProject(p);
  report.projects++;
  let n = 0;
  for await (const task of asanaAll(`/projects/${p.gid}/tasks`, { opt_fields: TASK_FIELDS })) {
    await processTask(task, projectUuid, null, p.gid, p.archived, false);
    if (++n % 50 === 0) console.log(`   ...${n} top-level tasks`);
  }
  console.log(`   done: ${n} top-level tasks`);
  ckpt.doneProjects.push(p.gid);
  if (!DRY_RUN) saveCkpt();
}

async function listProjects(wsGid) {
  const out = [];
  for (const archived of [false, true]) {
    for await (const p of asanaAll(`/workspaces/${wsGid}/projects`, {
      archived, opt_fields: "name,archived,notes,owner.name,owner.email,created_at",
    })) out.push(p);
  }
  return out;
}

async function main() {
  console.log(`\nAsana -> Task Manager migration  ${DRY_RUN ? "(DRY RUN: no writes)" : "(LIVE)"}`);
  await loadProfiles();

  let wsGid = ASANA_WORKSPACE;
  if (!wsGid) {
    const ws = await asana("/workspaces", { opt_fields: "name" });
    wsGid = ws.data[0]?.gid;
    console.log(`workspace: ${ws.data[0]?.name} (${wsGid})`);
  }
  const projects = await listProjects(wsGid);
  console.log(`found ${projects.length} projects\n`);

  for (const p of projects) {
    try {
      await processProject(p);
    } catch (e) {
      console.error(`   !! project ${p.name} failed: ${e.message}`);
      report.errors.push(`project ${p.gid} (${p.name}): ${e.message}`);
    }
  }

  // ---------- final report ----------
  console.log("\n==================  SUMMARY  ==================");
  console.log(`Projects:            ${report.projects}`);
  console.log(`Top-level tasks:     ${report.tasks}`);
  console.log(`Subtasks:            ${report.subtasks}`);
  console.log(`Comments:            ${report.comments}`);
  console.log(`Attachments copied:  ${report.attachments}  (${(report.bytes / 1048576).toFixed(1)} MB)`);
  console.log(`Attachments noted:   ${report.attachmentsSkipped}  (external or >25MB)`);
  const un = Object.entries(report.unassigned).sort((a, b) => b[1] - a[1]);
  console.log(`\nUNASSIGNED (no matching member; left unassigned in the Task Manager):`);
  if (un.length === 0) console.log("  (none)");
  for (const [who, count] of un) console.log(`  ${count.toString().padStart(5)}  ${who}`);
  if (report.errors.length) {
    console.log(`\nERRORS (${report.errors.length}):`);
    for (const e of report.errors.slice(0, 50)) console.log("  - " + e);
  }
  // Dump the per-task unassigned list so a member's tasks (e.g. Harmonie's) can be
  // reassigned precisely once they accept their invite.
  const OUT = "scripts/asana-migration/unassigned-tasks.json";
  writeFileSync(OUT, JSON.stringify(report.unassignedTasks, null, 2));
  console.log(`\nWrote ${report.unassignedTasks.length} unassigned-task records to ${OUT}`);
  const byEmail = {};
  for (const t of report.unassignedTasks) byEmail[t.assignee_email] = (byEmail[t.assignee_email] || 0) + 1;
  for (const [email, n] of Object.entries(byEmail)) console.log(`   ${n.toString().padStart(5)}  ${email}`);
  console.log("\nDone. Re-run anytime to resume/repair (idempotent).");
  if (!DRY_RUN) {
    console.log("\nTo reassign Harmonie's tasks after she accepts, ask Claude to run (via the");
    console.log("migration's asana_gid keys) an update keyed to harmonie@ftlinvests.com from that JSON.");
  }
}

main().catch((e) => die(e.stack || e.message));
