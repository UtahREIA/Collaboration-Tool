import { describe, it, expect, vi } from "vitest";
import { handle } from "../../supabase/functions/notify-assignment/index";

const payload = {
  log_id: "log-1",
  task_id: "task-1",
  email: "nia@test.local",
  title: "Ship the thing",
  priority: "high",
  due_date: "2026-12-10",
};
const cfg = {
  appUrl: "https://app.example.test",
  supabaseUrl: "http://sb.test",
  serviceRoleKey: "svc",
  from: "Tasks <tasks@example.test>",
  secret: "s3cret",
};
const req = (body: unknown, secret = "s3cret") =>
  new Request("http://fn/", { method: "POST", headers: { "x-notify-secret": secret, "content-type": "application/json" }, body: JSON.stringify(body) });

type Mode = "ok" | "fail" | "throw";
type Msg = { from: string; to: string; subject: string; html: string; text: string };

// fetch serves ONLY the notification_log PATCH.
function mockFetch(status: Mode = "ok") {
  return vi.fn(async (_u: string | URL | Request, _init?: RequestInit) => {
    if (status === "throw") throw new Error("db down");
    return status === "ok" ? new Response("[]", { status: 200 }) : new Response("nope", { status: 503 });
  });
}
function mockSend(mode: "ok" | "throw") {
  return vi.fn(async (_msg: Msg) => {
    if (mode === "throw") throw new Error("network down");
  });
}
const run = (f: ReturnType<typeof mockFetch>, s: ReturnType<typeof mockSend>, body: unknown = payload) =>
  handle(req(body), { ...cfg, send: s, fetch: f as unknown as typeof fetch });
const calls = (f: ReturnType<typeof mockFetch>, needle: string) => f.mock.calls.filter((c) => String(c[0]).includes(needle));
const statusBodies = (f: ReturnType<typeof mockFetch>) =>
  calls(f, "/rest/v1/notification_log").map((c) => JSON.parse((c[1] as RequestInit).body as string));

describe("notify-assignment handler", () => {
  it("sends with title, priority, due date, /my-tasks link, then marks sent", async () => {
    const f = mockFetch("ok");
    const s = mockSend("ok");
    const res = await run(f, s);
    expect(res.status).toBe(200);
    expect(s).toHaveBeenCalledTimes(1);
    const m = s.mock.calls[0][0];
    expect(m.to).toBe("nia@test.local");
    expect(m.from).toBe("Tasks <tasks@example.test>");
    expect(m.subject).toContain("Ship the thing");
    expect(m.text).toContain("Priority: high");
    expect(m.text).toContain("Due: 2026-12-10");
    expect(m.text).toContain("https://app.example.test/my-tasks");
    expect(m.html).toContain("Priority: high");
    expect(m.html).toContain("https://app.example.test/my-tasks");
    expect(m.html).not.toContain("/tasks/");
    const upd = calls(f, "/rest/v1/notification_log");
    expect(upd).toHaveLength(1);
    expect(String(upd[0][0])).toContain("id=eq.log-1");
    expect((upd[0][1] as RequestInit).method).toBe("PATCH");
    expect(statusBodies(f)).toEqual([{ status: "sent", error: null }]);
  });

  it("send throws: row marked failed with error, response 502", async () => {
    const f = mockFetch("ok");
    const s = mockSend("throw");
    const res = await run(f, s);
    expect(res.status).toBe(502);
    const b = statusBodies(f);
    expect(b).toHaveLength(1);
    expect(b[0]).toMatchObject({ status: "failed", error: expect.stringContaining("network down") });
  });

  it("email sent but status PATCH returns non-2xx: never downgraded to failed, one send only", async () => {
    const f = mockFetch("fail");
    const s = mockSend("ok");
    const res = await run(f, s);
    expect(res.status).toBe(500); // surfaced, so it is visible
    expect(s).toHaveBeenCalledTimes(1);
    expect(statusBodies(f).map((b) => b.status)).toEqual(["sent"]);
  });

  it("email sent but status PATCH throws: never downgraded to failed, one send only", async () => {
    const f = mockFetch("throw");
    const s = mockSend("ok");
    const res = await run(f, s);
    expect(res.status).toBe(500);
    expect(s).toHaveBeenCalledTimes(1);
    expect(statusBodies(f).map((b) => b.status)).toEqual(["sent"]); // single attempt, no 'failed' write
  });

  it("rejects a wrong secret without sending", async () => {
    const f = mockFetch("ok");
    const s = mockSend("ok");
    const res = await handle(req(payload, "nope"), { ...cfg, send: s, fetch: f as unknown as typeof fetch });
    expect(res.status).toBe(401);
    expect(s).not.toHaveBeenCalled();
    expect(f).not.toHaveBeenCalled();
  });
});
