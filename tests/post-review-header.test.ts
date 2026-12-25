import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { approvalPill } from "@/components/workspace/post-review/review-state";
import { BriefSection } from "@/components/workspace/post-review/brief-section";
import { SectionStrip } from "@/components/workspace/post-review/section-strip";

const release = (over: Partial<Parameters<typeof approvalPill>[1] & object> = {}) => ({ latestVersion: 3, approvalValid: false, decisions: [], ...over });

describe("the drawer header's approval pill", () => {
  it("says Approved only while the approval holds", () => {
    expect(approvalPill("APPROVED", release({ approvalValid: true }))?.text).toBe("Approved v3");
  });
  it("names the newer draft that needs approval, not the older approved one", () => {
    const r = release({ decisions: [{ verdict: "CHANGES_REQUESTED", version: 3 }, { verdict: "APPROVED", version: 2 }] });
    expect(approvalPill("DRAFT_REVIEW", r)).toEqual({ text: "v3 needs approval (v2 was approved)", tone: "warn" });
    expect(approvalPill("APPROVED", r)?.text).toBe("v3 needs approval (v2 was approved)");
  });
  it("says awaiting approval, or not approved, and nothing before a draft or once published", () => {
    expect(approvalPill("AWAITING_APPROVAL", release())?.text).toBe("Awaiting approval v3");
    expect(approvalPill("REJECTED", release())?.text).toBe("Not approved");
    expect(approvalPill("PUBLISHED", release({ approvalValid: true }))).toBeNull();
    expect(approvalPill("PLANNED", release({ latestVersion: null }))).toBeNull();
    expect(approvalPill("DRAFT_REVIEW", undefined)).toBeNull();
  });
});

describe("the brief in the drawer", () => {
  const brief = { goal: "Sales", audience: "Renters", keyMessage: "Fits small rooms", products: ["Oslo TV unit"], cta: "Shop now", visual: "Living room", questions: ["Which wall?"] };
  it("keeps goal, audience, message and products open and the rest under More", () => {
    const html = renderToStaticMarkup(createElement(BriefSection, { brief }));
    const more = html.indexOf("More from the brief");
    expect(more).toBeGreaterThan(0);
    for (const t of ["Sales", "Renters", "Fits small rooms", "Oslo TV unit"]) expect(html.indexOf(t)).toBeLessThan(more);
    for (const t of ["Shop now", "Living room", "Which wall?"]) expect(html.indexOf(t)).toBeGreaterThan(more);
  });
  it("shows no More (and no stray 0) when the brief has nothing else", () => {
    const html = renderToStaticMarkup(createElement(BriefSection, { brief: { keyMessage: "M", questions: [] } }));
    expect(html).not.toContain("More from the brief");
    expect(html).not.toMatch(/>0</);
  });
  it("keeps the two no-brief states", () => {
    expect(renderToStaticMarkup(createElement(BriefSection, { brief: { written: true } }))).toContain("written by hand in New post");
    expect(renderToStaticMarkup(createElement(BriefSection, { brief: { angle: "Small rooms." } }))).toContain("Angle: Small rooms. The Brief writer");
  });
  it("names the goal chosen in New post as New post does", () => {
    expect(renderToStaticMarkup(createElement(BriefSection, { brief: { angle: "newArrival" } }))).toContain("Angle: New arrival.");
  });
});

describe("the section strip", () => {
  it("is a labelled nav of buttons (no #hash links), the first one current", () => {
    const html = renderToStaticMarkup(createElement(SectionStrip, { sections: [{ id: "brief-h", label: "Brief" }, { id: "draft-h", label: "Content" }] }));
    expect(html).toContain('aria-label="Sections"');
    expect(html).not.toContain("href=");
    expect(html.match(/<button/g)).toHaveLength(2);
    expect(html).toMatch(/aria-current="true"[^>]*>Brief</);
  });
  it("wraps onto another row instead of scrolling sideways", () => {
    const html = renderToStaticMarkup(createElement(SectionStrip, { sections: [{ id: "brief-h", label: "Brief" }, { id: "draft-h", label: "Content" }] }));
    expect(html).not.toContain("overflow-x");
    expect(html).toContain("flex-wrap");
  });
  it("is left out with a single section", () => {
    expect(renderToStaticMarkup(createElement(SectionStrip, { sections: [{ id: "a", label: "A" }] }))).toBe("");
  });
});
