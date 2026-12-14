import { describe, expect, it } from "vitest";
import { generateJoinCode, isValidJoinCode, normalizeJoinCode } from "./join-code";

describe("join codes", () => {
  it("generates WL-XXXXXX with unambiguous characters only", () => {
    for (let i = 0; i < 200; i++) {
      const code = generateJoinCode();
      expect(code).toMatch(/^WL-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
      expect(code).not.toMatch(/[01OI]/);
    }
  });
  it("normalizes typed variants", () => {
    expect(normalizeJoinCode("WL-7K4P9Q")).toBe("WL-7K4P9Q");
    expect(normalizeJoinCode("wl 7k4p9q")).toBe("WL-7K4P9Q");
    expect(normalizeJoinCode("7K4P9Q")).toBe("WL-7K4P9Q");
    expect(normalizeJoinCode("  wl-7k4-p9q ")).toBe("WL-7K4P9Q");
  });
  it("rejects wrong codes", () => {
    expect(normalizeJoinCode("")).toBeNull();
    expect(normalizeJoinCode("WL-123")).toBeNull();
    expect(normalizeJoinCode("WL-7K4P9QX")).toBeNull();
    expect(normalizeJoinCode("WL-0O1I23")).toBeNull(); // ambiguous chars never issued
    expect(isValidJoinCode("WL-ABCDEF")).toBe(true);
  });
});
