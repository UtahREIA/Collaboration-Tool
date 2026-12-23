import { createMcpHandler, withMcpAuth } from "mcp-handler";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  ToolError,
  listPeople,
  listProjects,
  listTasks,
  searchTasks,
  getTask,
  createTask,
  updateTask,
  completeTask,
  addComment,
} from "@/lib/mcp/tasks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const statusEnum = z.enum(["todo", "in_progress", "done"]);
const priorityEnum = z.enum(["high", "medium", "low"]);

function ok(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

function fail(e: unknown) {
  // Only surface our own actionable messages; never leak internal errors (public repo).
  const message = e instanceof ToolError ? e.message : "The task manager could not complete this request. Please try again.";
  return { content: [{ type: "text" as const, text: `Error: ${message}` }], isError: true as const };
}

async function run(fn: () => Promise<unknown>) {
  try {
    return ok(await fn());
  } catch (e) {
    return fail(e);
  }
}

const baseHandler = createMcpHandler(
  (server) => {
    server.registerTool(
      "list_projects",
      {
        title: "List projects",
        description: "List all active projects with their id, name, description, and open_task_count (tasks that are not done and not trashed). Archived projects are excluded.",
        inputSchema: z.object({}),
      },
      async () => run(() => listProjects()),
    );

    server.registerTool(
      "list_people",
      {
        title: "List people",
        description: "List all active team members with their id, name, and email. Use this to resolve an assignee by name.",
        inputSchema: z.object({}),
      },
      async () => run(() => listPeople()),
    );

    server.registerTool(
      "list_tasks",
      {
        title: "List tasks",
        description:
          "List tasks with optional filters. Filter by project (name or id), section (name or id — scoped to the project when one is given, since section names repeat across projects), assignee (name, email, or id), status, priority, a due-date range, a completed-date range, or a title search. Set exclude_archived_projects to leave out tasks that belong to an archived project (default false — they are included). Returns up to `limit` tasks (default 50, max 200), newest first; page past 200 with `offset`. Each task includes assignee and assignee_email, project and section (the section within the project, if any), completed_by and completed_by_email (who marked it done — email is present for tasks completed in the app; older or imported completions may have the name only), estimated_minutes, recurring and recurrence_rule (the repeat cadence, if any), and its asana_gid (if imported from Asana). Archived (trashed) tasks are always excluded.",
        inputSchema: z.object({
          project: z.string().optional().describe("Project name or id"),
          section: z.string().optional().describe("Section name or id (scoped to the project when project is also given)"),
          assignee: z.string().optional().describe("Assignee name, email, or id"),
          status: statusEnum.optional(),
          priority: priorityEnum.optional(),
          due_before: z.string().optional().describe("Only tasks due on or before this date (YYYY-MM-DD)"),
          due_after: z.string().optional().describe("Only tasks due on or after this date (YYYY-MM-DD)"),
          completed_after: z.string().optional().describe("Only tasks completed on or after this date (YYYY-MM-DD)"),
          completed_before: z.string().optional().describe("Only tasks completed on or before this date (YYYY-MM-DD)"),
          exclude_archived_projects: z.boolean().optional().describe("Leave out tasks that belong to an archived project (default false)"),
          query: z.string().optional().describe("Case-insensitive match on the task title"),
          limit: z.number().int().min(1).max(200).optional(),
          offset: z.number().int().min(0).optional().describe("Skip this many results, to page past the 200 cap"),
        }),
      },
      async (args) => run(() => listTasks(args)),
    );

    server.registerTool(
      "search_tasks",
      {
        title: "Search tasks",
        description: "Full-text search across task titles and descriptions. Returns up to `limit` matches (default 50, max 200).",
        inputSchema: z.object({
          query: z.string().min(1).describe("Text to search for in task title or description"),
          limit: z.number().int().min(1).max(200).optional(),
          offset: z.number().int().min(0).optional().describe("Skip this many results, to page past the 200 cap"),
        }),
      },
      async ({ query, limit, offset }) => run(() => searchTasks(query, limit, offset)),
    );

    server.registerTool(
      "get_task",
      {
        title: "Get task",
        description: "Get one task by id, including its comments and subtasks.",
        inputSchema: z.object({ task_id: z.string().describe("The task's id (UUID)") }),
      },
      async ({ task_id }) => run(() => getTask(task_id)),
    );

    server.registerTool(
      "create_task",
      {
        title: "Create task",
        description:
          "Create a new task. Only `title` is required. `project` and `assignee` accept a name, email, or id and are resolved automatically. Pass `parent_task_id` to create it as a subtask of another task. Creating a task already `done` is allowed only for your own task: set `assignee` to yourself and pass `completed_by` as yourself.",
        inputSchema: z.object({
          title: z.string().min(1),
          description: z.string().optional(),
          project: z.string().optional().describe("Project name or id"),
          assignee: z.string().optional().describe("Assignee name, email, or id"),
          priority: priorityEnum.optional().describe("Defaults to medium"),
          status: statusEnum.optional().describe("Defaults to todo"),
          due_date: z.string().optional().describe("Due date (YYYY-MM-DD)"),
          estimated_minutes: z.number().int().min(0).optional().describe("Estimated time to complete, in minutes"),
          parent_task_id: z.string().optional().describe("Create this as a subtask of the given task id (UUID)"),
          completed_by: z
            .string()
            .optional()
            .describe("Required only when status is 'done': the person completing it (name, email, or id). Must be the task's assignee — you can only create a done task that is your own."),
        }),
      },
      async (args) => run(() => createTask(args)),
    );

    server.registerTool(
      "update_task",
      {
        title: "Update task",
        description:
          "Update fields on an existing task. Pass `task_id` plus only the fields to change. Pass null for project, assignee, due_date, or parent_task_id to clear them. Setting `status` to 'done' is allowed only for your own task: pass `completed_by` as yourself, and it must be the task's assignee. Reopening (status back to 'todo'/'in_progress') is always allowed and clears the completer.",
        inputSchema: z.object({
          task_id: z.string().describe("The task's id (UUID)"),
          title: z.string().optional(),
          description: z.string().optional(),
          project: z.string().nullable().optional().describe("Project name or id, or null to clear"),
          assignee: z.string().nullable().optional().describe("Assignee name, email, or id, or null to unassign"),
          priority: priorityEnum.optional(),
          status: statusEnum.optional(),
          due_date: z.string().nullable().optional().describe("YYYY-MM-DD, or null to clear"),
          estimated_minutes: z.number().int().min(0).nullable().optional().describe("Estimated minutes, or null to clear"),
          parent_task_id: z.string().nullable().optional().describe("Task id (UUID) to make this a subtask of, or null to detach"),
          completed_by: z
            .string()
            .optional()
            .describe("Required when setting status to 'done': the person completing it (name, email, or id). Must be the task's assignee — you can only complete your own task."),
        }),
      },
      async (args) => run(() => updateTask(args)),
    );

    server.registerTool(
      "complete_task",
      {
        title: "Complete task",
        description:
          "Mark a task as done. You can only complete your own task: pass `completed_by` as the person completing it, which must be the task's assignee. Completing someone else's task is not allowed through the connector — it is done in the app.",
        inputSchema: z.object({
          task_id: z.string().describe("The task's id (UUID)"),
          completed_by: z.string().describe("The person completing it (name, email, or id). Must be the task's assignee."),
        }),
      },
      async ({ task_id, completed_by }) => run(() => completeTask(task_id, completed_by)),
    );

    server.registerTool(
      "add_comment",
      {
        title: "Add comment",
        description: "Add a comment to a task.",
        inputSchema: z.object({
          task_id: z.string().describe("The task's id (UUID)"),
          body: z.string().min(1).describe("The comment text"),
        }),
      },
      async ({ task_id, body }) => run(() => addComment(task_id, body)),
    );
  },
  {
    serverInfo: { name: "utah-reia-task-manager", version: "1.0.0" },
    // Reject subscriptions/listen without opening an SSE stream. This server is
    // request/response only (it pushes no notifications), but MCP clients
    // otherwise open a long-lived subscription stream. On serverless that stream
    // is killed at maxDuration (60s), the client reconnects, and it loops
    // forever — spamming "Task timed out after 60 seconds" and burning a
    // function slot every minute. 0 stops the loop; tool calls are unaffected.
    maxSubscriptions: 0,
  },
);

// Single shared bearer token (the whole team uses one Claude account). The
// value lives in MCP_CONNECTOR_TOKEN (Vercel env only — never in the repo).
const expectedToken = process.env.MCP_CONNECTOR_TOKEN ?? "";

const verifyToken = async (_req: Request, bearerToken?: string): Promise<AuthInfo | undefined> => {
  if (!bearerToken || !expectedToken) return undefined;
  const a = Buffer.from(bearerToken);
  const b = Buffer.from(expectedToken);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return undefined;
  return { token: bearerToken, scopes: [], clientId: "utah-reia-task-manager" };
};

const handler = withMcpAuth(baseHandler, verifyToken, { required: true });

export { handler as GET, handler as POST };
