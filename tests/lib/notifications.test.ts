import { describe, it, expect } from "vitest";
import { describeNotification } from "@/lib/notifications";

describe("describeNotification", () => {
  it("describes assignment with body", () => {
    expect(describeNotification("assigned", "Ship it")).toBe("assigned you a task: Ship it");
  });
  it("describes mention without body", () => {
    expect(describeNotification("mentioned", null)).toBe("mentioned you");
  });
  it("describes due soon", () => {
    expect(describeNotification("due_soon", "X")).toContain("due soon");
  });
  it("falls back for unknown types", () => {
    expect(describeNotification("weird", "hi")).toBe("sent you a notification: hi");
  });
});
