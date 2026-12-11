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

export default async function TaskDetail({ id, inModal }: { id: string; inModal?: boolean }) {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return null;
  const { data, error } = await supabase.from("tasks").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) notFound();
  const { people, projects } = await loadPickers(supabase, data as Task);
  const { data: rows, error: commentsError } = await supabase
    .from("task_comments")
    .select("id, body, created_at, author_id, author:profiles(full_name, email, avatar_url)")
    .eq("task_id", id)
    .order("created_at", { ascending: true })
    .returns<CommentRow[]>();
  if (commentsError) throw commentsError;
  const commentIds = (rows ?? []).map((c) => c.id);
  const { data: reacts, error: reactsError } = commentIds.length
    ? await supabase.from("comment_reactions").select("comment_id, emoji, profile_id").in("comment_id", commentIds)
    : { data: [], error: null };
  if (reactsError) throw reactsError;
  const comments = (rows ?? []).map((c) => {
    const byEmoji = new Map<string, { emoji: string; count: number; mine: boolean }>();
    for (const r of (reacts ?? []).filter((x) => x.comment_id === c.id)) {
      const cur = byEmoji.get(r.emoji) ?? { emoji: r.emoji, count: 0, mine: false };
      cur.count += 1;
      if (r.profile_id === profile.id) cur.mine = true;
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
      can_edit: profile.role === "admin" || c.author_id === profile.id,
      reactions: [...byEmoji.values()],
    };
  });
  const { data: subs, error: subsError } = await supabase
    .from("tasks")
    .select("id, title, status, due_date")
    .eq("parent_task_id", id)
    .eq("archived", false)
    .order("created_at", { ascending: true });
  if (subsError) throw subsError;
  const { blockedBy, blocking } = await loadDependencies(supabase, id);
  const projectId = (data as Task).project_id;
  let candidates: { id: string; title: string }[] = [];
  if (projectId) {
    const { data: cand, error: candError } = await supabase
      .from("tasks")
      .select("id, title")
      .eq("project_id", projectId)
      .eq("archived", false)
      .neq("id", id)
      .order("title");
    if (candError) throw candError;
    candidates = (cand ?? []) as { id: string; title: string }[];
  }
  const { data: activity, error: activityError } = await supabase
    .from("task_activity")
    .select("id, action, detail, created_at, actor:profiles(full_name, email, avatar_url)")
    .eq("task_id", id)
    .order("created_at", { ascending: false })
    .returns<ActivityRow[]>();
  if (activityError) throw activityError;
  const { data: atts, error: attsError } = await supabase
    .from("task_attachments")
    .select("id, filename, size_bytes, content_type, path, uploaded_by, created_at")
    .eq("task_id", id)
    .order("created_at", { ascending: false });
  if (attsError) throw attsError;
  const attachments = await Promise.all(
    (atts ?? []).map(async (a) => ({
      id: a.id as string,
      filename: a.filename as string,
      size: a.size_bytes as number | null,
      url: await signedDownloadUrl(a.path as string),
      canDelete: profile.role === "admin" || a.uploaded_by === profile.id,
    })),
  );
  const { data: rec, error: recError } = await supabase
    .from("task_recurrence")
    .select("rule, weekdays, next_due, interval_n, interval_unit")
    .eq("task_id", id)
    .maybeSingle();
  if (recError) throw recError;
  const { data: allLabels, error: labelsError } = await supabase.from("labels").select("id, name, color").order("name");
  if (labelsError) throw labelsError;
  const { data: taskLabelRows, error: taskLabelsError } = await supabase.from("task_labels").select("label_id").eq("task_id", id);
  if (taskLabelsError) throw taskLabelsError;
  const selectedLabelIds = (taskLabelRows ?? []).map((r) => r.label_id as string);
  const canDelete = profile.role === "admin" || (data as Task).created_by === profile.id;
  return (
    <>
      <TaskDialog task={data as Task} people={people} projects={projects} defaultAssigneeId={profile.id} canDelete={canDelete} inModal={inModal} />
      <Subtasks parentId={id} parentProjectId={(data as Task).project_id} subtasks={(subs ?? []) as SubtaskLite[]} />
      <TaskDependencies taskId={id} taskStatus={(data as Task).status} blockedBy={blockedBy} blocking={blocking} candidates={candidates} />
      <LabelEditor taskId={id} allLabels={allLabels ?? []} selectedIds={selectedLabelIds} />
      <Attachments taskId={id} items={attachments} />
      <RecurrenceEditor taskId={id} current={rec ?? null} />
      <CommentThread taskId={id} comments={comments} />
      <TaskActivity rows={activity ?? []} />
    </>
  );
}
