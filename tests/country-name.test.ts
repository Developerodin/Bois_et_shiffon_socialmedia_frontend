import { describe, expect, it } from "vitest";
import { countryName } from "@/lib/country-name";

describe("countryName", () => {
  it("names a region in the language asked, else the code", () => {
    expect(countryName("IN", "en")).toBe("India");
    expect(countryName("FR", "en")).toBe("France");
    expect(countryName("not a code", "en")).toBe("not a code");
  });
});
