import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import { loadPickers } from "@/lib/task-form-data";
import TaskDialog from "@/components/TaskDialog";
import CommentThread from "@/components/CommentThread";
import Subtasks from "@/components/Subtasks";
import LabelEditor from "@/components/LabelEditor";
import TaskDependencies from "@/components/TaskDependencies";
import { loadDependencies } from "@/lib/dependencies";
import Attachments from "@/components/Attachments";
import { signedDownloadUrl } from "@/app/(app)/attachments/actions";
import RecurrenceEditor from "@/components/RecurrenceEditor";
import TaskActivity from "@/components/TaskActivity";
import type { ActivityRow } from "@/lib/activity";
import type { SubtaskLite } from "@/lib/subtasks";
import type { Task } from "@/lib/types";

type CommentRow = {
  id: string;
  body: string;
  created_at: string;
  author_id: string | null;
  author: { full_name: string | null; email: string; avatar_url: string | null } | null;
};

// task.id is a uuid column; a non-uuid id (e.g. the "new" sub-path) makes
// Postgres reject the lookup with 22P02 and 500 the route. Treat anything
// that isn't a uuid as a missing task so it renders a clean 404 instead.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function TaskDetail({ id, inModal }: { id: string; inModal?: boolean }) {
  if (!UUID_RE.test(id)) notFound();
  const supabase = await createClient();

  // profile and the task row gate everything else — fetch them together.
  const [profile, taskRes] = await Promise.all([
    currentProfile(supabase),
    supabase.from("tasks").select("*").eq("id", id).maybeSingle(),
  ]);
  if (!profile) return null;
  if (taskRes.error) throw taskRes.error;
  if (!taskRes.data) notFound();
  const task = taskRes.data as Task;
  const projectId = task.project_id;

  // Comments, their reactions, and the shaped view — one dependent chain.
  async function loadComments() {
    const { data: rows, error } = await supabase
      .from("task_comments")
      .select("id, body, created_at, author_id, author:profiles(full_name, email, avatar_url)")
      .eq("task_id", id)
      .order("created_at", { ascending: true })
      .returns<CommentRow[]>();
    if (error) throw error;
    const commentIds = (rows ?? []).map((c) => c.id);
    const { data: reacts, error: reactsError } = commentIds.length
      ? await supabase.from("comment_reactions").select("comment_id, emoji, profile_id").in("comment_id", commentIds)
      : { data: [], error: null };
    if (reactsError) throw reactsError;
    return (rows ?? []).map((c) => {
      const byEmoji = new Map<string, { emoji: string; count: number; mine: boolean }>();
      for (const r of (reacts ?? []).filter((x) => x.comment_id === c.id)) {
        const cur = byEmoji.get(r.emoji) ?? { emoji: r.emoji, count: 0, mine: false };
        cur.count += 1;
        if (r.profile_id === profile!.id) cur.mine = true;
        byEmoji.set(r.emoji, cur);
      }
      return {
        id: c.id,
        body: c.body,
        created_at: c.created_at,
        author_name: c.author?.full_name || c.author?.email || "Unknown",
        author_email: c.author?.email ?? null,
        author_avatar_url: c.author?.avatar_url ?? null,
        author_id: c.author_id ?? undefined,
        can_edit: profile!.role === "admin" || c.author_id === profile!.id,
        reactions: [...byEmoji.values()],
      };
    });
  }

  async function loadSubtasks(): Promise<SubtaskLite[]> {
    const { data, error } = await supabase
      .from("tasks")
      .select("id, title, status, due_date")
      .eq("parent_task_id", id)
      .eq("archived", false)
      .order("created_at", { ascending: true });
    if (error) throw error;
    return (data ?? []) as SubtaskLite[];
  }

  async function loadCandidates(): Promise<{ id: string; title: string }[]> {
    if (!projectId) return [];
    const { data, error } = await supabase
      .from("tasks")
      .select("id, title")
      .eq("project_id", projectId)
      .eq("archived", false)
      .neq("id", id)
      .order("title");
    if (error) throw error;
    return (data ?? []) as { id: string; title: string }[];
  }

  async function loadActivity(): Promise<ActivityRow[]> {
    const { data, error } = await supabase
      .from("task_activity")
      .select("id, action, detail, created_at, actor:profiles(full_name, email, avatar_url)")
      .eq("task_id", id)
      .order("created_at", { ascending: false })
      .returns<ActivityRow[]>();
    if (error) throw error;
    return data ?? [];
  }

  async function loadAttachments() {
    const { data: atts, error } = await supabase
      .from("task_attachments")
      .select("id, filename, size_bytes, content_type, path, uploaded_by, created_at")
      .eq("task_id", id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return Promise.all(
      (atts ?? []).map(async (a) => ({
        id: a.id as string,
        filename: a.filename as string,
        size: a.size_bytes as number | null,
        url: await signedDownloadUrl(a.path as string),
        canDelete: profile!.role === "admin" || a.uploaded_by === profile!.id,
      })),
    );
  }

  async function loadRecurrence() {
    const { data, error } = await supabase
      .from("task_recurrence")
      .select("rule, weekdays, next_due, interval_n, interval_unit")
      .eq("task_id", id)
      .maybeSingle();
    if (error) throw error;
    return data ?? null;
  }

  // The task's project's sections, so the dialog can offer a Section select.
  async function loadSections(): Promise<{ id: string; name: string }[]> {
    if (!projectId) return [];
    const { data, error } = await supabase
      .from("sections")
      .select("id, name")
      .eq("project_id", projectId)
      .order("position");
    if (error) throw error;
    return (data ?? []) as { id: string; name: string }[];
  }

  async function loadLabels() {
    const [allRes, selRes] = await Promise.all([
      supabase.from("labels").select("id, name, color").order("name"),
      supabase.from("task_labels").select("label_id").eq("task_id", id),
    ]);
    if (allRes.error) throw allRes.error;
    if (selRes.error) throw selRes.error;
    return {
      allLabels: allRes.data ?? [],
      selectedLabelIds: (selRes.data ?? []).map((r) => r.label_id as string),
    };
  }

  // Everything below depends only on the task row / profile already loaded,
  // so run it all concurrently instead of one query at a time.
  const [pickers, comments, subtasks, deps, candidates, activity, attachments, rec, labels, sections] = await Promise.all([
    loadPickers(supabase, task),
    loadComments(),
    loadSubtasks(),
    loadDependencies(supabase, id),
    loadCandidates(),
    loadActivity(),
    loadAttachments(),
    loadRecurrence(),
    loadLabels(),
    loadSections(),
  ]);

  const { people, projects } = pickers;
  const sectionsByProject = projectId ? { [projectId]: sections } : {};
  const { blockedBy, blocking } = deps;
  const { allLabels, selectedLabelIds } = labels;
  const canDelete = profile.role === "admin" || task.created_by === profile.id;

  return (
    <>
      <TaskDialog task={task} people={people} projects={projects} defaultAssigneeId={profile.id} canDelete={canDelete} sectionsByProject={sectionsByProject} inModal={inModal} />
      <Subtasks parentId={id} parentProjectId={task.project_id} subtasks={subtasks} />
      <TaskDependencies taskId={id} taskStatus={task.status} blockedBy={blockedBy} blocking={blocking} candidates={candidates} />
      <LabelEditor taskId={id} allLabels={allLabels} selectedIds={selectedLabelIds} />
      <Attachments taskId={id} items={attachments} />
      <RecurrenceEditor taskId={id} current={rec} />
      <CommentThread taskId={id} comments={comments} />
      <TaskActivity rows={activity} />
    </>
  );
}
