import { describe, expect, it } from "vitest";
import { zoneSectionState } from "@/lib/zone-section";

describe("zoneSectionState", () => {
  it("is unknown, never dirty, when the zone couldn't be read", () => {
    expect(zoneSectionState({ known: false, stored: undefined, draft: "Europe/Paris" })).toMatchObject({ kind: "unknown", dirty: false });
  });
  it("is unset and clean with nothing saved and nothing picked", () => {
    expect(zoneSectionState({ known: true, stored: null, draft: null })).toEqual({ kind: "unset", saved: null, shown: "UTC", dirty: false, savedUsable: true });
  });
  it("is changed when a zone is picked with none saved", () => {
    expect(zoneSectionState({ known: true, stored: null, draft: "Asia/Kolkata" })).toMatchObject({ kind: "changed", shown: "Asia/Kolkata", dirty: true });
  });
  it("treats an old spelling as the saved zone", () => {
    expect(zoneSectionState({ known: true, stored: "Asia/Kolkata", draft: "Asia/Calcutta" })).toMatchObject({ kind: "saved", dirty: false });
    expect(zoneSectionState({ known: true, stored: "Asia/Calcutta", draft: null })).toMatchObject({ kind: "saved", saved: "Asia/Kolkata" });
  });
  it("is changed when the pick differs from the saved zone", () => {
    expect(zoneSectionState({ known: true, stored: "Asia/Kolkata", draft: "Europe/Paris" })).toMatchObject({ kind: "changed", saved: "Asia/Kolkata", shown: "Europe/Paris", dirty: true });
  });
  it("names a saved zone this browser can't use instead of calling it unset", () => {
    expect(zoneSectionState({ known: true, stored: "Mars/Olympus", draft: null })).toMatchObject({ kind: "saved", saved: "Mars/Olympus", savedUsable: false });
  });
});
