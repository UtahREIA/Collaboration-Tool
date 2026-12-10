import { describe, it, expect } from "vitest";
import { resetEmailContent } from "@/lib/reset";

describe("resetEmailContent", () => {
  const link = "https://app.example.com/reset?token_hash=abc123";

  it("puts the reset link in both html and text", () => {
    const c = resetEmailContent(link, "https://app.example.com");
    expect(c.html).toContain(link);
    expect(c.text).toContain(link);
  });

  it("has a non-empty subject", () => {
    const c = resetEmailContent(link, "https://app.example.com");
    expect(c.subject).not.toBe("");
  });

  it("greets by name when given, generically when not", () => {
    expect(resetEmailContent(link, "https://x.test", "Dana").text).toContain("Hi Dana,");
    expect(resetEmailContent(link, "https://x.test", null).text).toContain("Hi,");
    expect(resetEmailContent(link, "https://x.test", "   ").text).toContain("Hi,");
  });

  it("trims a trailing slash off appUrl when building the logo URL", () => {
    const c = resetEmailContent(link, "https://app.example.com/");
    expect(c.html).toContain("https://app.example.com/utah-reia-logo.png");
    expect(c.html).not.toContain("example.com//utah-reia-logo.png");
  });
});
