import { describe, it, expect, vi, type Mock } from "vitest";
import { handleNotify } from "../../src/app/api/notify/handler";

const payload = {
  log_id: "log-1", task_id: "task-1", email: "nia@test.local",
  title: "Ship the thing", priority: "high", due_date: "2026-12-10",
};

function req(body: unknown, secret = "s3cret") {
  return new Request("http://fn/api/notify", {
    method: "POST",
    headers: { "x-notify-secret": secret, "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

type Send = Mock<(msg: { to: string; subject: string; html: string; text: string }) => Promise<void>>;
type SetStatus = Mock<(logId: string, status: "sent" | "failed", error?: string | null) => Promise<boolean>>;

function deps(over: { sendMail?: Send; setStatus?: SetStatus } = {}) {
  return {
    secret: "s3cret",
    appUrl: "https://app.test/",
    sendMail: (over.sendMail ?? vi.fn().mockResolvedValue(undefined)) as Send,
    setStatus: (over.setStatus ?? vi.fn().mockResolvedValue(true)) as SetStatus,
  };
}

describe("handleNotify", () => {
  it("sends then marks sent", async () => {
    const d = deps();
    const res = await handleNotify(req(payload), d);
    expect(res.status).toBe(200);
    expect(d.sendMail).toHaveBeenCalledTimes(1);
    const m = d.sendMail.mock.calls[0][0];
    expect(m.to).toBe("nia@test.local");
    expect(m.subject).toContain("Ship the thing");
    expect(m.text).toContain("Priority: high");
    expect(m.text).toContain("Due: 2026-12-10");
    expect(m.text).toContain("https://app.test/my-tasks");
    expect(m.html).toContain("Priority: high");
    expect(m.html).toContain("https://app.test/my-tasks");
    expect(m.html).not.toContain("/tasks/");
    expect(d.setStatus).toHaveBeenCalledTimes(1);
    expect(d.setStatus).toHaveBeenCalledWith("log-1", "sent", null);
  });

  it("send throws -> failed + 502", async () => {
    const d = deps({ sendMail: vi.fn().mockRejectedValue(new Error("smtp boom")) });
    const res = await handleNotify(req(payload), d);
    expect(res.status).toBe(502);
    expect(d.setStatus).toHaveBeenCalledTimes(1);
    expect(d.setStatus).toHaveBeenCalledWith("log-1", "failed", expect.stringContaining("smtp boom"));
  });

  it("sent but setStatus returns false -> 500, never downgraded, one send", async () => {
    const d = deps({ setStatus: vi.fn().mockResolvedValue(false) });
    const res = await handleNotify(req(payload), d);
    expect(res.status).toBe(500);
    expect(d.sendMail).toHaveBeenCalledTimes(1);
    expect(d.setStatus.mock.calls.map((c) => c[1])).toEqual(["sent"]);
  });

  it("sent but setStatus throws -> 500, never downgraded, one send", async () => {
    const d = deps({ setStatus: vi.fn().mockRejectedValue(new Error("db down")) });
    const res = await handleNotify(req(payload), d);
    expect(res.status).toBe(500);
    expect(d.sendMail).toHaveBeenCalledTimes(1);
    expect(d.setStatus.mock.calls.some((c) => c[1] === "failed")).toBe(false);
  });

  it("wrong secret -> 401, nothing called", async () => {
    const d = deps();
    const res = await handleNotify(req(payload, "nope"), d);
    expect(res.status).toBe(401);
    expect(d.sendMail).not.toHaveBeenCalled();
    expect(d.setStatus).not.toHaveBeenCalled();
  });

  it("empty server secret never matches an empty header -> 401", async () => {
    const d = deps();
    d.secret = "";
    const res = await handleNotify(req(payload, ""), d);
    expect(res.status).toBe(401);
    expect(d.sendMail).not.toHaveBeenCalled();
    expect(d.setStatus).not.toHaveBeenCalled();
  });

  it("bad json -> 400 and missing fields -> 400, no send", async () => {
    const d = deps();
    expect((await handleNotify(req("{not json"), d)).status).toBe(400);
    expect((await handleNotify(req({ ...payload, email: "" }), d)).status).toBe(400);
    expect(d.sendMail).not.toHaveBeenCalled();
    expect(d.setStatus).not.toHaveBeenCalled();
  });
});
