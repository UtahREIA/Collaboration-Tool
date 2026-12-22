# Task Manager as a Claude connector (MCP)

The app exposes a Model Context Protocol (MCP) server at **`/api/mcp`**, so you
can add it to Claude as a custom connector and then create, edit, and pull
tasks by prompt — the same way the Asana connector works.

Everything runs inside this Next.js app on Vercel. No separate service.

## 1. Set two environment variables in Vercel

Project → Settings → Environment Variables (Production, and Preview if you
want it there too):

| Name | Required | Value |
| --- | --- | --- |
| `MCP_CONNECTOR_TOKEN` | yes | A long random secret. Claude sends it as a bearer token; the server rejects any request without it. |
| `MCP_ACTOR_PROFILE_ID` | no | The `profiles.id` that connector-created tasks and comments are attributed to (created_by / author). If unset, the first active admin is used. |

Generate a token (PowerShell):

```powershell
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Max 256 }))
```

Paste that value into `MCP_CONNECTOR_TOKEN` in Vercel. **Never commit it** — it
is a secret, like the other keys, and the repo is public. Redeploy after
setting it.

## 2. Add the connector in Claude

claude.ai → Settings → Connectors → **Add custom connector**:

- **URL:** `https://collaboration-tool-eight.vercel.app/api/mcp`
- **Authentication:** choose the **Request headers** option and add:
  - Header: `Authorization`
  - Value: `Bearer <the MCP_CONNECTOR_TOKEN value>`

Save. The whole team shares one Claude account, so this single token is all
that's needed — there is no per-person login.

> If the Claude UI does not offer a custom-headers field for this connector,
> tell the developer: the server currently uses a static bearer token. Adding
> the OAuth discovery flow is a small follow-up that makes the standard
> "Sign in" path work instead.

## 3. Use it

Prompt Claude naturally, e.g.:

- "List my open tasks in the Weekly Tasks project."
- "Create a high-priority task 'Call the title company' in Analytics Dashboard, due 2026-12-20, assigned to David."
- "Mark the 'UTM Tracking' task done and add a comment that it shipped."
- "What's overdue this week?"

## Tools exposed

Read: `list_projects`, `list_people`, `list_tasks` (filter by project, assignee,
status, priority, due-date range, **completed-date range**, title; page past the
200 cap with **`offset`**), `search_tasks` (also takes `offset`), `get_task` (with
comments + subtasks).

Write: `create_task`, `update_task` (both take **`parent_task_id`** to create or
re-parent a subtask), `complete_task`, `add_comment`.

Every task returned also carries **`asana_gid`** (its original Asana id, if it was
imported) and **`completed_by`** (who marked it done — the web app records the
signed-in user; connector completions are credited to the connector's actor
profile (`MCP_ACTOR_PROFILE_ID`). Still blank for completions made by other
automation that has no actor).

`project` and `assignee` accept a name, email, or id — the server resolves them,
and asks you to disambiguate if a name matches more than one. `parent_task_id` is
a task id (UUID) only; find it with `list_tasks` or `search_tasks`.

## Security notes

- Access is all-or-nothing on the bearer token: anyone with the token (i.e.
  the shared Claude account) can read and write every non-archived task. It is
  an internal team tool, not a per-user permission boundary.
- The server runs on the Supabase service-role key (server-side only) and
  surfaces only its own validation messages to Claude, never internal errors.
- Writes are attributed to `MCP_ACTOR_PROFILE_ID` (or the first admin).
- The endpoint is stateless and needs no Redis or extra infrastructure.
