import { describe, it, expect } from "vitest";
import { initials } from "@/lib/initials";

describe("initials", () => {
  it("uses first and last name initials", () => {
    expect(initials("David C. Igberi")).toBe("DI");
  });
  it("uses first two letters of a single name", () => {
    expect(initials("Harmonie")).toBe("HA");
  });
  it("falls back to the email local part", () => {
    expect(initials(null, "info@utahreia.org")).toBe("IN");
  });
  it("returns ? when nothing is available", () => {
    expect(initials(null, null)).toBe("?");
  });
  it("falls back when the name is blank", () => {
    expect(initials("  ")).toBe("?");
  });
});
