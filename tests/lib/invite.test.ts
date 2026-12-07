import { describe, it, expect } from "vitest";
import { inviteEmailContent } from "@/lib/invite";

describe("inviteEmailContent", () => {
  it("builds the signup link and trims a trailing slash", () => {
    const c = inviteEmailContent("a@b.com", "https://app.example.com/");
    expect(c.link).toBe("https://app.example.com/signup?email=" + encodeURIComponent("a@b.com"));
  });
  it("encodes plus and uppercase emails", () => {
    const e = "Jo+Test@Example.com";
    const c = inviteEmailContent(e, "https://x.test");
    expect(c.link).toBe("https://x.test/signup?email=Jo%2BTest%40Example.com");
  });
  it("has a subject and puts the link in html and text", () => {
    const c = inviteEmailContent("a@b.com", "https://x.test");
    expect(c.subject).not.toBe("");
    expect(c.html).toContain(c.link);
    expect(c.text).toContain(c.link);
  });
});
