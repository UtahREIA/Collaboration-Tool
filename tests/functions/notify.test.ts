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
  resendApiKey: "test-key",
  appUrl: "https://app.example.test",
  supabaseUrl: "http://sb.test",
  serviceRoleKey: "svc",
  from: "Tasks <tasks@example.test>",
  secret: "s3cret",
};
const req = (body: unknown, secret = "s3cret") =>
  new Request("http://fn/", { method: "POST", headers: { "x-notify-secret": secret, "content-type": "application/json" }, body: JSON.stringify(body) });

type Mode = "ok" | "fail" | "throw";
function mockFetch(resend: Mode, status: Mode = "ok") {
  return vi.fn(async (u: string | URL | Request, _init?: RequestInit) => {
    const s = String(u);
    if (s.includes("api.resend.com")) {
      if (resend === "throw") throw new Error("network down");
      return resend === "ok"
        ? new Response(JSON.stringify({ id: "em_1" }), { status: 200 })
        : new Response(JSON.stringify({ message: "boom" }), { status: 500 });
    }
    if (status === "throw") throw new Error("db down");
    return status === "ok" ? new Response("[]", { status: 200 }) : new Response("nope", { status: 503 });
  });
}
const run = (f: ReturnType<typeof mockFetch>, body: unknown = payload) =>
  handle(req(body), { ...cfg, fetch: f as unknown as typeof fetch });
const calls = (f: ReturnType<typeof mockFetch>, needle: string) => f.mock.calls.filter((c) => String(c[0]).includes(needle));
const statusBodies = (f: ReturnType<typeof mockFetch>) =>
  calls(f, "/rest/v1/notification_log").map((c) => JSON.parse((c[1] as RequestInit).body as string));

describe("notify-assignment handler", () => {
  it("sends via Resend with title, priority, due date, /my-tasks link, then marks sent", async () => {
    const f = mockFetch("ok");
    const res = await run(f);
    expect(res.status).toBe(200);
    const resend = calls(f, "api.resend.com")[0];
    expect(((resend[1] as RequestInit).headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    const body = JSON.parse((resend[1] as RequestInit).body as string);
    expect(body.to).toEqual(["nia@test.local"]);
    expect(body.subject).toContain("Ship the thing");
    expect(body.text).toContain("Priority: high");
    expect(body.html).toContain("Priority: high");
    expect(body.text).toContain("Due: 2026-12-10");
    expect(body.html).toContain("https://app.example.test/my-tasks");
    expect(body.text).toContain("https://app.example.test/my-tasks");
    expect(body.html).not.toContain("/tasks/");
    const upd = calls(f, "/rest/v1/notification_log");
    expect(upd).toHaveLength(1);
    expect(String(upd[0][0])).toContain("id=eq.log-1");
    expect((upd[0][1] as RequestInit).method).toBe("PATCH");
    expect(statusBodies(f)).toEqual([{ status: "sent", error: null }]);
  });

  it("Resend returns 500: row marked failed with error, response 502", async () => {
    const f = mockFetch("fail");
    const res = await run(f);
    expect(res.status).toBe(502);
    const b = statusBodies(f);
    expect(b).toHaveLength(1);
    expect(b[0].status).toBe("failed");
    expect(b[0].error).toContain("boom");
  });

  it("Resend fetch throws: row marked failed, response 502", async () => {
    const f = mockFetch("throw");
    const res = await run(f);
    expect(res.status).toBe(502);
    expect(statusBodies(f)[0]).toMatchObject({ status: "failed", error: expect.stringContaining("network down") });
  });

  it("email sent but status PATCH returns non-2xx: never downgraded to failed, one send only", async () => {
    const f = mockFetch("ok", "fail");
    const res = await run(f);
    expect(res.status).toBe(500); // surfaced, so it is visible
    expect(calls(f, "api.resend.com")).toHaveLength(1);
    expect(statusBodies(f).map((b) => b.status)).toEqual(["sent"]);
  });

  it("email sent but status PATCH throws: never downgraded to failed, one send only", async () => {
    const f = mockFetch("ok", "throw");
    const res = await run(f);
    expect(res.status).toBe(500);
    expect(calls(f, "api.resend.com")).toHaveLength(1);
    expect(statusBodies(f).map((b) => b.status)).toEqual(["sent"]); // single attempt, no 'failed' write
  });

  it("rejects a wrong secret without sending", async () => {
    const f = mockFetch("ok");
    const res = await handle(req(payload, "nope"), { ...cfg, fetch: f as unknown as typeof fetch });
    expect(res.status).toBe(401);
    expect(f).not.toHaveBeenCalled();
  });
});
