import { describe, it, expect } from "vitest";
import { parseMentions } from "@/lib/mentions";

const p1 = { id: "1", full_name: "David C. Igberi", email: "info@utahreia.org" };
const p2 = { id: "2", full_name: "Harmonie", email: "harmonie@x.com" };
const people = [p1, p2];

describe("parseMentions", () => {
  it("matches by first name", () => expect(parseMentions("hey @David check this", people)).toEqual([p1]));
  it("matches by email local-part", () => expect(parseMentions("@info please", people)).toEqual([p1]));
  it("returns both in people order", () => expect(parseMentions("@harmonie and @david", people)).toEqual([p1, p2]));
  it("returns empty without mentions", () => expect(parseMentions("no mentions here", people)).toEqual([]));
  it("dedupes", () => expect(parseMentions("@david @david", people)).toEqual([p1]));
  it("ignores unknown", () => expect(parseMentions("@nobody", people)).toEqual([]));
});
