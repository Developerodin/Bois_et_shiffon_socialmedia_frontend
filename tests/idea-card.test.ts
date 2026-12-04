import { describe, expect, it } from "vitest";
import { foundAgo } from "@/components/agents/drawer/drawer-lists";

const now = Date.parse("2026-12-04T12:00:00Z");

describe("foundAgo", () => {
  it("says today, then days, then weeks", () => {
    expect(foundAgo("2026-12-04T01:00:00Z", now)).toBe("found today");
    expect(foundAgo("2026-12-01T11:00:00Z", now)).toBe("found 3 d ago");
    expect(foundAgo("2026-10-30T12:00:00Z", now)).toBe("found 5 wk ago");
  });

  it("treats a date in the future as today and a bad date as nothing", () => {
    expect(foundAgo("2026-12-05T12:00:00Z", now)).toBe("found today");
    expect(foundAgo("not a date", now)).toBeNull();
  });
});
