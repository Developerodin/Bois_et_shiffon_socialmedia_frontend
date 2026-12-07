import { describe, expect, it } from "vitest";
import { zoneName, zoneOptions } from "@/lib/zone-options";

describe("zone options", () => {
  it("names a zone by its city and Intl's long name", () => {
    expect(zoneName("Europe/Paris")).toBe("Paris (Central European Time)");
    expect(zoneName("America/New_York")).toBe("New York (Eastern Time)");
  });
  it("offers a zone saved by its old name under today's, once, sorted by name", () => {
    const all = zoneOptions("Asia/Calcutta");
    expect(all.filter((z) => z.id === "Asia/Kolkata")).toHaveLength(1);
    expect(all.some((z) => z.id === "Asia/Calcutta")).toBe(false);
    expect(all.map((z) => z.label)).toEqual([...all.map((z) => z.label)].sort((a, b) => a.localeCompare(b)));
  });
});
