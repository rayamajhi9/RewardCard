import { describe, expect, it } from "vitest";
import { zonedToUtc } from "./time";

// CSV import reads dates in the shop's time zone (Phase 3 gate: near local midnight).
describe("zonedToUtc", () => {
  it("Kathmandu is UTC+5:45", () => {
    expect(zonedToUtc("2026-12-16", "00:10", "Asia/Kathmandu").toISOString()).toBe("2026-12-15T18:25:00.000Z");
    expect(zonedToUtc("2026-12-15", "23:50", "Asia/Kathmandu").toISOString()).toBe("2026-12-15T18:05:00.000Z");
  });
  it("Tokyo is UTC+9", () => {
    expect(zonedToUtc("2026-12-16", "00:10", "Asia/Tokyo").toISOString()).toBe("2026-12-15T15:10:00.000Z");
  });
  it("follows daylight saving where it applies", () => {
    expect(zonedToUtc("2026-07-01", "00:10", "Europe/London").toISOString()).toBe("2026-06-30T23:10:00.000Z");
    expect(zonedToUtc("2026-12-01", "00:10", "Europe/London").toISOString()).toBe("2026-12-01T00:10:00.000Z");
  });
  it("treats a missing time as midnight and refuses nonsense", () => {
    expect(zonedToUtc("2026-12-16", "", "Asia/Tokyo").toISOString()).toBe("2026-12-15T15:00:00.000Z");
    expect(() => zonedToUtc("16/12/2026", "", "Asia/Tokyo")).toThrow();
  });
});
