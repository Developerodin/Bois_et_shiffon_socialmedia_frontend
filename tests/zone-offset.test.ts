import { describe, expect, it } from "vitest";
import { countryName } from "@/lib/country-name";
import { offsetMinutes, offsetOf } from "@/lib/zoned-time";

describe("offsetMinutes", () => {
  it("reads the offset at the instant, DST included", () => {
    expect(offsetMinutes("Europe/Paris", new Date("2026-01-15T12:00:00Z"))).toBe(60);
    expect(offsetMinutes("Europe/Paris", new Date("2026-07-15T12:00:00Z"))).toBe(120);
    expect(offsetMinutes("Asia/Kolkata", new Date("2026-07-15T12:00:00Z"))).toBe(330);
    expect(offsetMinutes("America/St_Johns", new Date("2026-01-15T12:00:00Z"))).toBe(-210);
    expect(offsetMinutes("UTC", new Date("2026-01-15T12:00:00Z"))).toBe(0);
  });
  it("formats as UTC±HH:MM", () => {
    expect(offsetOf("America/St_Johns", new Date("2026-01-15T12:00:00Z"))).toBe("UTC-03:30");
    expect(offsetOf("Pacific/Kiritimati", new Date("2026-01-15T12:00:00Z"))).toBe("UTC+14:00");
    expect(offsetOf("UTC", new Date("2026-01-15T12:00:00Z"))).toBe("UTC+00:00");
  });
});

describe("countryName", () => {
  it("names a region in the language asked, else the code", () => {
    expect(countryName("IN", "en")).toBe("India");
    expect(countryName("FR", "en")).toBe("France");
    expect(countryName("not a code", "en")).toBe("not a code");
  });
});
