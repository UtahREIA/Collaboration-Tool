import { describe, expect, test } from "vitest";
import { config } from "./middleware";

// Next anchors matcher sources as full-path regexes; mirror that here.
const re = new RegExp(`^${config.matcher[0]}$`);
const guarded = (path: string) => re.test(path);

describe("middleware matcher", () => {
  test("static assets with a literal dot extension skip the guard", () => {
    expect(guarded("/foo.png")).toBe(false);
    expect(guarded("/img/logo.svg")).toBe(false);
    expect(guarded("/_next/static/chunk.js")).toBe(false);
    expect(guarded("/favicon.ico")).toBe(false);
  });

  test("paths merely ending in extension letters (no dot) are still guarded", () => {
    expect(guarded("/projects/foopng")).toBe(true);
    expect(guarded("/projects/barsvg")).toBe(true);
    expect(guarded("/my-tasksico")).toBe(true);
  });

  test("normal app paths are guarded", () => {
    expect(guarded("/my-tasks")).toBe(true);
    expect(guarded("/projects/abc")).toBe(true);
  });

  test("API routes skip the guard (they self-authenticate; machines have no session)", () => {
    expect(guarded("/api/skill-report")).toBe(false);
    expect(guarded("/api/cron/recurring")).toBe(false);
    expect(guarded("/api/cron/reminders")).toBe(false);
    expect(guarded("/api/cron/purge")).toBe(false);
    expect(guarded("/api/notify")).toBe(false);
  });

  test("matcher source contains an escaped literal dot before the extension group", () => {
    expect(config.matcher[0]).toContain(".*\\.(?:svg|png");
  });
});
