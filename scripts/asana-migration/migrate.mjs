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
// Deferral flags: skip the per-task comment and attachment calls for a fast,
// tasks-only pass. Both default off, so a normal run is unchanged. Comments and
// attachments can be backfilled afterwards (both writes are idempotent).
const SKIP_COMMENTS = args.includes("--skip-comments") || process.env.SKIP_COMMENTS === "1";
const SKIP_ATTACHMENTS = args.includes("--skip-attachments") || process.env.SKIP_ATTACHMENTS === "1";
// Optional: restrict to specific project gids, e.g. --only=1211903517827453,1208...
const ONLY = (((args.find((a) => a.startsWith("--only=")) || "").split("=")[1]) || process.env.MIGRATE_ONLY || "")
  .split(",").map((s) => s.trim()).filter(Boolean);
// How many top-level tasks to process at once. On a flaky link this overlaps
// stalled requests instead of blocking on each one. Tunable via env.
const CONCURRENCY = Math.max(1, Number(process.env.MIGRATE_CONCURRENCY || 8));
// Backfill mode: don't walk Asana projects. Instead iterate the already-migrated
// Blueprint tasks (by asana_gid) and fill in comments/attachments. Honours
// --skip-comments / --skip-attachments, so `--backfill --skip-attachments` is
// comments-only. Resumable via its own checkpoint.
const BACKFILL = args.includes("--backfill");
// Gap-fill mode (#2/#3/#4): walk the already-migrated Blueprint tasks and fill
// ONLY completed_at, completed_by, and priority from Asana, and only where
// Blueprint has a gap (no completer / no completion date / still-default
// medium priority). It never changes status, assignee, description, or an
// existing value — so it is safe to run after the cutover without reverting any
// work done in Blueprint. Resumable; honours --dry-run.
const FIELDS_BACKFILL = args.includes("--backfill-fields");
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
  withPriority: 0,          // tasks that got priority from a P1/P2/P3 tag (#4)
  withCompleter: 0,         // done tasks whose completer mapped to a member (#3)
  completerUnmapped: {},    // "name <email>" -> count (completer wasn't a member)
  unassigned: {},           // "Asana name <email>" -> count
  unassignedTasks: [],      // {asana_gid, title, assignee_email, assignee_name} for later reassignment
  errors: [],
};
const bump = (obj, key) => (obj[key] = (obj[key] || 0) + 1);

// ---------- Asana REST (rate-limited, retrying) ----------
const ASANA = "https://app.asana.com/api/1.0";
const REQUEST_TIMEOUT_MS = Number(process.env.MIGRATE_TIMEOUT_MS || 15000); // abort a stalled request instead of hanging forever
const MAX_ATTEMPTS = 6;           // bounded retries so one bad endpoint can't loop forever
async function asana(path, params) {
  const url = new URL(ASANA + path);
  if (params) for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, String(v));
  for (let attempt = 0; ; attempt++) {
    let res, bodyText;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
    try {
      res = await fetch(url, { headers: { Authorization: `Bearer ${ASANA_TOKEN}` }, signal: ctrl.signal });
      // Read the whole body while the abort timer is still armed. A flaky link can
      // deliver headers (fetch resolves) then stall mid-body; reading it here means
      // that stall aborts and retries instead of hanging the process forever.
      bodyText = await res.text();
    } catch (e) {
      // Network error or timeout abort: back off and retry, give up after MAX_ATTEMPTS.
      if (attempt >= MAX_ATTEMPTS) throw new Error(`Asana request failed after ${attempt} attempts on ${path}: ${e.message}`);
      const wait = Math.min(60, 2 ** attempt);
      process.stderr.write(`  (asana network error on ${path}: ${e.message}; waiting ${wait}s)\n`);
      await sleep(wait * 1000);
      continue;
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 429 || res.status >= 500) {
      if (attempt >= MAX_ATTEMPTS) throw new Error(`Asana ${res.status} after ${attempt} attempts on ${path}`);
      const wait = Number(res.headers.get("retry-after")) || Math.min(60, 2 ** attempt);
      process.stderr.write(`  (asana ${res.status}; waiting ${wait}s)\n`);
      await sleep(wait * 1000);
      continue;
    }
    if (!res.ok) throw new Error(`Asana ${res.status} on ${path}: ${bodyText}`);
    return JSON.parse(bodyText);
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
let davidId = null, fallbackCommentAuthorId = null, kingsleyId = null;

async function loadProfiles() {
  if (DRY_RUN && !supa) {
    // Dry-run without a key: hardcode the known emails so mapping stats still work.
    for (const e of [
      "amiekingsleysemenibika@gmail.com", "chrisb@ftlinvests.com", "davidigberichuks@gmail.com",
      "info@utahreia.org", "mirembenafiisa@gmail.com", "ngoniludziluba@gmail.com", "ucollins141@gmail.com",
    ]) profileByEmail.set(e, "dry-" + e);
    davidId = "dry-david"; fallbackCommentAuthorId = "dry-info"; kingsleyId = "dry-amiekingsleysemenibika@gmail.com";
    return;
  }
  const { data, error } = await supa.from("profiles").select("id, email");
  if (error) die("Could not read profiles: " + error.message);
  for (const p of data) profileByEmail.set((p.email || "").toLowerCase(), p.id);
  davidId = profileByEmail.get("davidigberichuks@gmail.com") || null;
  fallbackCommentAuthorId = profileByEmail.get("info@utahreia.org") || davidId;
  kingsleyId = profileByEmail.get("amiekingsleysemenibika@gmail.com") || null; // #15 target
  if (!davidId) die("David's profile (davidigberichuks@gmail.com) not found.");
  if (!kingsleyId) console.log("   (warning: Kingsley's profile not found — Bernabe's tasks will come over unassigned)");
}

function mapAssignee(assignee) {
  if (!assignee) return null;
  if (isBernabe(assignee)) return kingsleyId || null; // #15 Bernabe -> Kingsley
  if (!assignee.email) return null;
  const id = profileByEmail.get(assignee.email.toLowerCase());
  if (!id) bump(report.unassigned, `${assignee.name || "?"} <${assignee.email}>`);
  return id || null;
}

// #15 Bernabe isn't a Blueprint member, so anything he owned or completed in
// Asana is attributed to Kingsley Semenibika instead of coming over unassigned.
const isBernabe = (p) => !!p && (/bernabe/i.test(p.name || "") || /bernabe/i.test(p.email || ""));

// #3 Completer: who marked the task done in Asana (completed_by). Mapped to a
// member by email exactly like the assignee; if the completer isn't a member
// (or Asana returns no email) we leave it null rather than mis-crediting.
function mapCompleter(task) {
  if (!task.completed) return null;
  const cb = task.completed_by;
  if (isBernabe(cb)) { if (kingsleyId) report.withCompleter++; return kingsleyId || null; } // #15
  const email = cb?.email?.toLowerCase();
  if (!email) {
    if (cb?.name) bump(report.completerUnmapped, `${cb.name} <no email>`);
    return null;
  }
  const id = profileByEmail.get(email);
  if (!id) bump(report.completerUnmapped, `${cb?.name || "?"} <${email}>`);
  else report.withCompleter++;
  return id || null;
}

// #4 Priority from Asana tags (Asana has no priority field; the team tags tasks
// P1/P2/P3). Chris's mapping: P1 Rock=high, P2 Scorecard=medium, P3 Later=low,
// no P-tag=low. Applied on import; tasks created in Blueprint keep the app's
// own default (medium).
function priorityFromTags(task) {
  for (const t of task.tags || []) {
    const n = (t?.name || "").trim();
    if (/^p1\b/i.test(n)) { report.withPriority++; return "high"; }
    if (/^p2\b/i.test(n)) { report.withPriority++; return "medium"; }
    if (/^p3\b/i.test(n)) { report.withPriority++; return "low"; }
  }
  return "low"; // no P-tag -> low (Chris)
}

// ---------- existing Blueprint projects (reuse, never duplicate) ----------
const norm = (s) => (s || "").trim().toLowerCase();
let projectByGid = new Map();   // asana_gid -> project uuid (already-linked projects)
let manualByName = new Map();   // normalized name -> { id, name } for projects with no asana_gid
const adoptedIds = new Set();   // manual projects already claimed in this run

// Explicit aliases: Asana project name -> existing Blueprint project name, for a
// bucket Chris pre-made under a slightly different name. Keys/values are matched
// case-insensitively (trimmed).
const PROJECT_ALIASES = {
  "meeting 2026": "Meetings 2026", // Chris's pre-made bucket (confirmed 2026-12-17)
};

async function loadExistingProjects() {
  if (DRY_RUN && !supa) return;
  const { data, error } = await supa.from("projects").select("id, name, asana_gid");
  if (error) die("Could not read existing projects: " + error.message);
  for (const p of data) {
    if (p.asana_gid) projectByGid.set(p.asana_gid, p.id);
    else manualByName.set(norm(p.name), { id: p.id, name: p.name });
  }
}

// ---------- Supabase upserts ----------
async function upsertProject(p) {
  if (!DRY_RUN) {
    // a) already linked to this Asana project: reuse it, leave its fields untouched.
    const linked = projectByGid.get(p.gid);
    if (linked) return linked;
    // b) adopt a manually-created Blueprint project with a matching name (no gid yet):
    //    stamp the asana_gid onto it and keep Chris's name/description/owner as-is.
    const aliasTarget = PROJECT_ALIASES[norm(p.name)];
    const key = aliasTarget ? norm(aliasTarget) : norm(p.name);
    const manual = manualByName.get(key);
    if (manual && !adoptedIds.has(manual.id)) {
      const { error } = await supa.from("projects").update({ asana_gid: p.gid }).eq("id", manual.id);
      if (error) throw new Error(`adopt project ${p.gid} -> "${manual.name}": ${error.message}`);
      adoptedIds.add(manual.id);
      projectByGid.set(p.gid, manual.id);
      manualByName.delete(key);
      console.log(`   (adopted existing project "${manual.name}")`);
      return manual.id;
    }
  }
  // c) create a new project.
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
  projectByGid.set(p.gid, data.id);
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
    priority: priorityFromTags(task), // #4 from P1/P2/P3 tags (no tag -> low)
    status: task.completed ? "done" : "todo",
    due_date: task.due_on || (task.due_at ? task.due_at.slice(0, 10) : null),
    parent_task_id: parentUuid,
    created_by: davidId,
    created_at: task.created_at || undefined,
    completed_at: task.completed ? task.completed_at || null : null,
    // #3: real completer, mapped to a member (null when unknown / not a member).
    // The 0025 trigger keeps this explicit value (it only fills a null one from
    // the auth session, and the import runs service-role with no session).
    completed_by: mapCompleter(task),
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

// App attachments are capped at 25 MB, but a one-off rescue of oversized
// Asana-hosted files can raise this via MIGRATE_MAX_BYTES (the attachments
// bucket's own file_size_limit must also allow it).
const MAX_BYTES = Number(process.env.MIGRATE_MAX_BYTES) || 25 * 1024 * 1024;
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
    let buf, ct;
    try {
      const ctrl = new AbortController();
      // Large files on a slow link need a generous ceiling; override with
      // MIGRATE_DOWNLOAD_TIMEOUT_MS for the oversized-attachment rescue.
      const timer = setTimeout(() => ctrl.abort(), Number(process.env.MIGRATE_DOWNLOAD_TIMEOUT_MS) || 120000);
      try {
        const fileRes = await fetch(dl, { signal: ctrl.signal });
        if (!fileRes.ok) { report.attachmentsSkipped++; report.attachments--; continue; }
        // Read the body while the abort timer is still armed, so a stalled
        // download aborts and retries instead of hanging the worker forever.
        buf = Buffer.from(await fileRes.arrayBuffer());
        ct = att.content_type || fileRes.headers.get("content-type") || "application/octet-stream";
      } finally { clearTimeout(timer); }
    } catch (e) {
      report.attachmentsSkipped++; report.attachments--; report.errors.push(`download ${att.gid}: ${e.message}`); continue;
    }
    if (buf.length > MAX_BYTES) { report.attachmentsSkipped++; report.attachments--; continue; }
    const path = `${taskUuid}/${crypto.randomUUID()}-${safeName(att.name)}`;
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
  "name,notes,completed,completed_at,completed_by.name,completed_by.email,due_on,due_at,created_at,assignee.name,assignee.email,tags.name,num_subtasks,memberships.project,memberships.section.name";

async function processTask(task, projectUuid, parentUuid, projectGid, projectArchived, isSub) {
  const taskUuid = await upsertTask(task, projectUuid, parentUuid, projectArchived, sectionFor(task, projectGid));
  if (isSub) report.subtasks++; else report.tasks++;
  if (!SKIP_COMMENTS) await importComments(task.gid, taskUuid);
  if (!SKIP_ATTACHMENTS) await importAttachments(task.gid, taskUuid);
  if (task.num_subtasks > 0) {
    // Collect subtasks first too, for the same pagination-token reason as above.
    const subs = [];
    for await (const sub of asanaAll(`/tasks/${task.gid}/subtasks`, { opt_fields: TASK_FIELDS })) subs.push(sub);
    for (const sub of subs) {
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
  // Collect the whole task list FIRST (fast, uninterrupted pagination), then process.
  // Processing a task makes many slow calls (subtasks, comments, attachment uploads);
  // doing that between page fetches held Asana's pagination token long enough to expire.
  const tasks = [];
  for await (const task of asanaAll(`/projects/${p.gid}/tasks`, { opt_fields: TASK_FIELDS })) tasks.push(task);
  console.log(`   ${tasks.length} top-level tasks to import`);
  let n = 0, failed = 0, idx = 0;
  const worker = async () => {
    while (idx < tasks.length) {
      const task = tasks[idx++];
      try {
        await processTask(task, projectUuid, null, p.gid, p.archived, false);
      } catch (e) {
        // A single task's dropped fetch no longer aborts the whole project.
        // Record it and move on; the project is left un-done so a re-run retries it.
        failed++;
        report.errors.push(`project ${p.gid} (${p.name}): task ${task.gid}: ${e.message}`);
        console.log(`   !! task ${task.gid} failed (continuing): ${String(e.message).slice(0, 80)}`);
      }
      if (++n % 50 === 0) console.log(`   ...${n}/${tasks.length} top-level tasks`);
    }
  };
  // Run several tasks at once so a stalled connection overlaps with live work.
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, tasks.length) }, worker));
  console.log(`   done: ${n} top-level tasks${failed ? `  (${failed} failed — project left for re-run)` : ""}`);
  if (failed === 0) {
    ckpt.doneProjects.push(p.gid);
    if (!DRY_RUN) saveCkpt();
  }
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

// Load every already-migrated Blueprint task (id + asana_gid), paging past the row cap.
async function fetchAllBlueprintTasks() {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supa
      .from("tasks")
      .select("id, asana_gid")
      .not("asana_gid", "is", null)
      .eq("archived", false)
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(`load tasks: ${error.message}`);
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

// Backfill comments/attachments onto existing tasks (no Asana project walk).
async function backfillExtras() {
  // Per-mode checkpoint so a comments-only and an attachments-only run don't
  // share state (a task "done" for comments must still be processed for attachments).
  const mode = SKIP_COMMENTS ? "attachments" : SKIP_ATTACHMENTS ? "comments" : "extras";
  // Targeted rescue: process only these Blueprint task ids and IGNORE the shared
  // checkpoint (those ids are already marked done there from the full run), and
  // never write back to it.
  const onlyIds = (process.env.MIGRATE_ONLY_TASK_IDS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const targeted = onlyIds.length > 0;
  const CKPT_BF = targeted ? null : `scripts/asana-migration/.backfill-${mode}.json`;
  const done = new Set(CKPT_BF && existsSync(CKPT_BF) ? JSON.parse(readFileSync(CKPT_BF, "utf8")).doneTaskIds || [] : []);
  const saveBf = () => { if (CKPT_BF) writeFileSync(CKPT_BF, JSON.stringify({ doneTaskIds: [...done] }, null, 2)); };

  let all = await fetchAllBlueprintTasks();
  if (targeted) {
    const want = new Set(onlyIds);
    all = all.filter((t) => want.has(t.id));
    console.log(`--targeted: restricted to ${all.length} task(s)`);
  }
  const todo = all.filter((t) => !done.has(t.id));
  const what = [!SKIP_COMMENTS && "comments", !SKIP_ATTACHMENTS && "attachments"].filter(Boolean).join(" + ") || "nothing";
  console.log(`backfill ${what}: ${todo.length} tasks (of ${all.length}; ${done.size} already done)  concurrency ${CONCURRENCY}\n`);

  let n = 0, failed = 0, idx = 0;
  const worker = async () => {
    while (idx < todo.length) {
      const t = todo[idx++];
      try {
        if (!SKIP_COMMENTS) await importComments(t.asana_gid, t.id);
        if (!SKIP_ATTACHMENTS) await importAttachments(t.asana_gid, t.id);
        done.add(t.id);
      } catch (e) {
        failed++;
        report.errors.push(`backfill task ${t.asana_gid}: ${e.message}`);
        console.log(`   !! task ${t.asana_gid} failed (continuing): ${String(e.message).slice(0, 80)}`);
      }
      if (++n % 100 === 0) {
        console.log(`   ...${n}/${todo.length} tasks  (comments ${report.comments}, attachments ${report.attachments})`);
        saveBf();
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, todo.length) }, worker));
  saveBf();
  console.log(`\nbackfill done: ${n} tasks processed, ${failed} failed`);
}

// Gap-fill completed_at / completed_by / priority onto existing tasks from
// Asana, without reverting any Blueprint-side change. Keyed by asana_gid.
async function backfillFields() {
  // This mode reads current Blueprint values even in --dry-run, so it needs the
  // service key regardless (unlike the Asana-only dry run).
  if (!supa) die("backfill-fields needs SUPABASE_SERVICE_ROLE_KEY even for --dry-run (run: vercel env pull .env.local).");
  // Load current values so we only fill gaps, never overwrite.
  const all = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supa
      .from("tasks")
      .select("id, asana_gid, status, priority, completed_at, completed_by")
      .not("asana_gid", "is", null)
      .order("id")
      .range(from, from + 999);
    if (error) die(`load tasks: ${error.message}`);
    all.push(...data);
    if (data.length < 1000) break;
  }
  const CKPT_BF = "scripts/asana-migration/.backfill-fields.json";
  const done = new Set(existsSync(CKPT_BF) ? JSON.parse(readFileSync(CKPT_BF, "utf8")).doneTaskIds || [] : []);
  const saveBf = () => writeFileSync(CKPT_BF, JSON.stringify({ doneTaskIds: [...done] }, null, 2));
  const todo = all.filter((t) => !done.has(t.id));
  console.log(`backfill-fields: ${todo.length} tasks (of ${all.length}; ${done.size} done)  concurrency ${CONCURRENCY}${DRY_RUN ? "  (DRY RUN)" : ""}\n`);

  let n = 0, changed = 0, failed = 0, idx = 0;
  const worker = async () => {
    while (idx < todo.length) {
      const t = todo[idx++];
      try {
        const res = await asana(`/tasks/${t.asana_gid}`, { opt_fields: TASK_FIELDS });
        const a = res.data;
        const patch = {};
        // #2 completion date: fill only when the task is done on both sides and
        // Blueprint has no date yet (don't touch Blueprint-side completions).
        if (t.status === "done" && a.completed && a.completed_at && !t.completed_at) patch.completed_at = a.completed_at;
        // #3 completer: fill only when Blueprint has none (never overwrite an
        // app-stamped completer).
        if (t.status === "done" && !t.completed_by) {
          const who = mapCompleter(a);
          if (who) patch.completed_by = who;
        }
        // #4 priority from tags: fix only the un-curated import default (medium);
        // a Blueprint-side high/low edit is kept. "no tag" resolves to low.
        if (t.priority === "medium") {
          const pr = priorityFromTags(a);
          if (pr !== "medium") patch.priority = pr;
        }

        if (Object.keys(patch).length > 0) {
          changed++;
          if (!DRY_RUN) {
            const { error } = await supa.from("tasks").update(patch).eq("id", t.id);
            if (error) throw new Error(error.message);
          }
        }
        done.add(t.id);
      } catch (e) {
        failed++;
        report.errors.push(`backfill-fields ${t.asana_gid}: ${e.message}`);
        console.log(`   !! task ${t.asana_gid} failed (continuing): ${String(e.message).slice(0, 80)}`);
      }
      if (++n % 100 === 0) { console.log(`   ...${n}/${todo.length}  (${changed} would change)`); if (!DRY_RUN) saveBf(); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, todo.length) }, worker));
  if (!DRY_RUN) saveBf();
  console.log(`\nbackfill-fields done: ${n} tasks, ${changed} ${DRY_RUN ? "would change" : "changed"}, ${failed} failed`);
  console.log(`  completer mapped: ${report.withCompleter}   priority from tags: ${report.withPriority}`);
  const cu = Object.entries(report.completerUnmapped).sort((a, b) => b[1] - a[1]);
  if (cu.length) { console.log(`  completer not a member:`); for (const [who, c] of cu) console.log(`    ${c}  ${who}`); }
}

async function main() {
  console.log(`\nAsana -> Task Manager migration  ${DRY_RUN ? "(DRY RUN: no writes)" : "(LIVE)"}`);
  if (!BACKFILL && (SKIP_COMMENTS || SKIP_ATTACHMENTS)) console.log(`fast pass: skipping ${[SKIP_COMMENTS && "comments", SKIP_ATTACHMENTS && "attachments"].filter(Boolean).join(" + ")} (backfill later)`);
  await loadProfiles();

  if (FIELDS_BACKFILL) {
    console.log(`FIELDS BACKFILL mode (#2 completed_at, #3 completed_by, #4 priority-from-tags) — gap-fill only, never reverts.\n`);
    await backfillFields();
    if (report.errors.length) {
      console.log(`\nERRORS (${report.errors.length}):`);
      for (const e of report.errors.slice(0, 50)) console.log("  - " + e);
    }
    console.log("\nDone. Re-run anytime to resume (idempotent).");
    return;
  }

  if (BACKFILL) {
    console.log(`BACKFILL mode: comments/attachments onto existing tasks  (timeout ${REQUEST_TIMEOUT_MS}ms)`);
    await backfillExtras();
    console.log("\n==================  BACKFILL SUMMARY  ==================");
    console.log(`Comments:            ${report.comments}`);
    console.log(`Attachments copied:  ${report.attachments}  (${(report.bytes / 1048576).toFixed(1)} MB)`);
    console.log(`Attachments noted:   ${report.attachmentsSkipped}  (external or >25MB)`);
    if (report.errors.length) {
      console.log(`\nERRORS (${report.errors.length}):`);
      for (const e of report.errors.slice(0, 50)) console.log("  - " + e);
    }
    console.log("\nDone. Re-run anytime to resume/repair (idempotent).");
    return;
  }

  await loadExistingProjects();

  let wsGid = ASANA_WORKSPACE;
  if (!wsGid) {
    const ws = await asana("/workspaces", { opt_fields: "name" });
    wsGid = ws.data[0]?.gid;
    console.log(`workspace: ${ws.data[0]?.name} (${wsGid})`);
  }
  let projects = await listProjects(wsGid);
  if (ONLY.length) {
    projects = projects.filter((p) => ONLY.includes(p.gid));
    console.log(`--only: restricted to ${projects.length} project(s): ${ONLY.join(", ")}`);
  }
  console.log(`found ${projects.length} projects  (concurrency ${CONCURRENCY}, timeout ${REQUEST_TIMEOUT_MS}ms)\n`);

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
  console.log(`Priority from tags:  ${report.withPriority}  (#4 — tasks tagged P1/P2/P3; untagged default to low)`);
  console.log(`Completer set (#3):  ${report.withCompleter}  (done tasks credited to a member)`);
  const cu = Object.entries(report.completerUnmapped).sort((a, b) => b[1] - a[1]);
  if (cu.length) {
    console.log(`\nCOMPLETER NOT A MEMBER (left blank, not mis-credited):`);
    for (const [who, count] of cu) console.log(`  ${count.toString().padStart(5)}  ${who}`);
  }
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
