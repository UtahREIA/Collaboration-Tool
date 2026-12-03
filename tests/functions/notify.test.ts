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
};
const req = (body: unknown, secret = "s3cret") =>
  new Request("http://fn/", { method: "POST", headers: { "x-notify-secret": secret, "content-type": "application/json" }, body: JSON.stringify(body) });

function mockFetch(resendOk: boolean) {
  return vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    const s = String(u);
    if (s.includes("api.resend.com")) {
      return resendOk
        ? new Response(JSON.stringify({ id: "em_1" }), { status: 200 })
        : new Response(JSON.stringify({ message: "boom" }), { status: 500 });
    }
    return new Response("[]", { status: 200 });
  });
}

describe("notify-assignment handler", () => {
  it("sends via Resend with title, priority, due date, APP_URL link, then marks sent", async () => {
    const f = mockFetch(true);
    const res = await handle(req(payload), { ...cfg, secret: "s3cret", fetch: f as unknown as typeof fetch });
    expect(res.status).toBe(200);
    const resend = f.mock.calls.find((c) => String(c[0]).includes("api.resend.com"))!;
    expect((resend[1]!.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    const body = JSON.parse(resend[1]!.body as string);
    expect(body.to).toEqual(["nia@test.local"]);
    const text = body.subject + body.html + body.text;
    expect(text).toContain("Ship the thing");
    expect(text).toContain("high");
    expect(text).toContain("2026-12-10");
    expect(body.html).toContain("https://app.example.test/tasks/task-1");
    const upd = f.mock.calls.find((c) => String(c[0]).includes("/rest/v1/notification_log"))!;
    expect(String(upd[0])).toContain("id=eq.log-1");
    expect(upd[1]!.method).toBe("PATCH");
    expect(JSON.parse(upd[1]!.body as string)).toMatchObject({ status: "sent" });
  });

  it("marks failed with error when Resend fails", async () => {
    const f = mockFetch(false);
    const res = await handle(req(payload), { ...cfg, secret: "s3cret", fetch: f as unknown as typeof fetch });
    expect(res.status).toBe(502);
    const upd = f.mock.calls.find((c) => String(c[0]).includes("/rest/v1/notification_log"))!;
    const b = JSON.parse(upd[1]!.body as string);
    expect(b.status).toBe("failed");
    expect(b.error).toContain("boom");
  });

  it("marks failed when fetch itself throws", async () => {
    const f = vi.fn(async (u: string | URL | Request) => {
      if (String(u).includes("api.resend.com")) throw new Error("network down");
      return new Response("[]", { status: 200 });
    });
    await handle(req(payload), { ...cfg, secret: "s3cret", fetch: f as unknown as typeof fetch });
    const upd = f.mock.calls.find((c) => String(c[0]).includes("/rest/v1/notification_log"))!;
    expect(JSON.parse(upd[1]!.body as string)).toMatchObject({ status: "failed", error: expect.stringContaining("network down") });
  });

  it("rejects a wrong secret without sending", async () => {
    const f = mockFetch(true);
    const res = await handle(req(payload, "nope"), { ...cfg, secret: "s3cret", fetch: f as unknown as typeof fetch });
    expect(res.status).toBe(401);
    expect(f).not.toHaveBeenCalled();
  });
});
