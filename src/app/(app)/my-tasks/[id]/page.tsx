import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import { loadPickers } from "@/lib/task-form-data";
import TaskDialog from "@/components/TaskDialog";
import CommentThread from "@/components/CommentThread";
import Subtasks from "@/components/Subtasks";
import Attachments from "@/components/Attachments";
import { signedDownloadUrl } from "@/app/(app)/attachments/actions";
import TaskActivity from "@/components/TaskActivity";
import type { ActivityRow } from "@/lib/activity";
import type { SubtaskLite } from "@/lib/subtasks";
import type { Task } from "@/lib/types";

type CommentRow = {
  id: string;
  body: string;
  created_at: string;
  author: { full_name: string | null; email: string; avatar_url: string | null } | null;
};

export default async function EditTaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return null;
  const { data, error } = await supabase.from("tasks").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) notFound();
  const { people, projects } = await loadPickers(supabase, data as Task);
  const { data: rows, error: commentsError } = await supabase
    .from("task_comments")
    .select("id, body, created_at, author:profiles(full_name, email, avatar_url)")
    .eq("task_id", id)
    .order("created_at", { ascending: true })
    .returns<CommentRow[]>();
  if (commentsError) throw commentsError;
  const comments = (rows ?? []).map((c) => ({
    id: c.id,
    body: c.body,
    created_at: c.created_at,
    author_name: c.author?.full_name || c.author?.email || "Unknown",
    author_email: c.author?.email ?? null,
    author_avatar_url: c.author?.avatar_url ?? null,
  }));
  const { data: subs, error: subsError } = await supabase
    .from("tasks")
    .select("id, title, status, due_date")
    .eq("parent_task_id", id)
    .eq("archived", false)
    .order("created_at", { ascending: true });
  if (subsError) throw subsError;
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
  const canDelete = profile.role === "admin" || (data as Task).created_by === profile.id;
  return (
    <>
      <TaskDialog task={data as Task} people={people} projects={projects} defaultAssigneeId={profile.id} canDelete={canDelete} />
      <Subtasks parentId={id} parentProjectId={(data as Task).project_id} subtasks={(subs ?? []) as SubtaskLite[]} />
      <Attachments taskId={id} items={attachments} />
      <CommentThread taskId={id} comments={comments} />
      <TaskActivity rows={activity ?? []} />
    </>
  );
}
