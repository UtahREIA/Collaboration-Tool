import { describe, it, expect, vi } from "vitest";
import { handleSkillReport } from "../../src/app/api/skill-report/handler";

function req(body: unknown, auth: string | null = "Bearer s3cret") {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (auth !== null) headers.authorization = auth;
  return new Request("http://x/api/skill-report", {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const good = { subject: "Skill audit", markdown: "# Report\n<b>x</b> & y" };

describe("handleSkillReport", () => {
  it("sends the report on valid auth and body", async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const res = await handleSkillReport(req(good), { secret: "s3cret", send });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(send).toHaveBeenCalledTimes(1);
    const msg = send.mock.calls[0][0];
    expect(msg.to).toBe("info@utahreia.org");
    expect(msg.subject).toBe("Skill audit");
    expect(msg.text).toBe(good.markdown);
    expect(msg.html).toContain("&lt;b&gt;x&lt;/b&gt; &amp; y");
    expect(msg.html).not.toContain("<b>");
  });

  it("401 on wrong secret", async () => {
    const send = vi.fn();
    const res = await handleSkillReport(req(good, "Bearer nope"), { secret: "s3cret", send });
    expect(res.status).toBe(401);
    expect(send).not.toHaveBeenCalled();
  });

  it("401 on missing Authorization header", async () => {
    const send = vi.fn();
    const res = await handleSkillReport(req(good, null), { secret: "s3cret", send });
    expect(res.status).toBe(401);
    expect(send).not.toHaveBeenCalled();
  });

  it("401 when secret is unconfigured", async () => {
    const send = vi.fn();
    const res = await handleSkillReport(req(good, "Bearer undefined"), { secret: undefined, send });
    expect(res.status).toBe(401);
    expect(send).not.toHaveBeenCalled();
  });

  it("400 on missing or empty markdown", async () => {
    const send = vi.fn();
    expect((await handleSkillReport(req({ subject: "s" }), { secret: "s3cret", send })).status).toBe(400);
    expect((await handleSkillReport(req({ subject: "s", markdown: "" }), { secret: "s3cret", send })).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("400 on missing or empty subject", async () => {
    const send = vi.fn();
    expect((await handleSkillReport(req({ markdown: "m" }), { secret: "s3cret", send })).status).toBe(400);
    expect((await handleSkillReport(req({ subject: "", markdown: "m" }), { secret: "s3cret", send })).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("400 on invalid JSON", async () => {
    const send = vi.fn();
    const res = await handleSkillReport(req("{not json"), { secret: "s3cret", send });
    expect(res.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("502 when send rejects", async () => {
    const send = vi.fn().mockRejectedValue(new Error("smtp down"));
    const res = await handleSkillReport(req(good), { secret: "s3cret", send });
    expect(res.status).toBe(502);
  });
});
