import { describe, expect, it } from "vitest";
import { formatDate } from "@/components/settings/shared";
import { bothTimes } from "@/lib/zoned-time";

// The brand in Honolulu, the viewer in Tokyo: 22:00Z is still the 3rd in Honolulu, already the 4th in Tokyo.
const Z = { brand: "Pacific/Honolulu", viewer: "Asia/Tokyo" };
const at = "2026-12-03T22:00:00.000Z";

describe("settings formatDate", () => {
  it("shows the brand's day, not the viewer's", () => {
    expect(formatDate(at, Z)).toBe(bothTimes(at, Z, "date"));
    expect(formatDate(at, Z)).not.toBe(formatDate(at, { brand: Z.viewer, viewer: Z.brand }));
  });

  it("a malformed time reads as a dash", () => {
    expect(formatDate("not a date", Z)).toBe("—");
  });
});
