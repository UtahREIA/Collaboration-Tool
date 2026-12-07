import { describe, it, expect } from "vitest";
import { validateAvatar } from "@/lib/avatar";

describe("validateAvatar", () => {
  it("rejects null and empty files", () => {
    expect(validateAvatar(null)).toMatch(/^Choose an image/);
    expect(validateAvatar({ size: 0, type: "image/png" })).toMatch(/^Choose an image/);
  });
  it("rejects unsupported types", () => {
    expect(validateAvatar({ size: 100, type: "text/plain" })).toBe("Use a PNG, JPG, WEBP, or GIF image.");
  });
  it("rejects files over 2 MB", () => {
    expect(validateAvatar({ size: 3 * 1024 * 1024, type: "image/png" })).toBe("Image must be 2 MB or smaller.");
  });
  it("accepts a valid image", () => {
    expect(validateAvatar({ size: 100 * 1024, type: "image/png" })).toBeNull();
  });
});
