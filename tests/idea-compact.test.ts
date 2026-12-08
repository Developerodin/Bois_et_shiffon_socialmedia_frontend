import { FileText } from "lucide-react";
import { describe, expect, it } from "vitest";
import { compactDate, compactMarks, parseIdeasView } from "@/components/agents/drawer/drawer-lists";
import { channelIcon } from "@/lib/post-labels";

const now = Date.parse("2026-12-08T12:00:00Z");

describe("parseIdeasView (Cards / Lines, scout-ideas.view.v1)", () => {
  it("reads lines, and anything else as cards", () => {
    expect(parseIdeasView("lines")).toBe("lines");
    expect(parseIdeasView("cards")).toBe("cards");
    expect(parseIdeasView(null)).toBe("cards");
    expect(parseIdeasView("LINES")).toBe("cards");
  });
});

describe("compactMarks", () => {
  it("gives Instagram's formats one mark, in the channels' order, with the channels in words", () => {
    const m = compactMarks(["INSTAGRAM_POST", "INSTAGRAM_REEL", "FACEBOOK_POST", "INSTAGRAM_STORY"], 4);
    expect(m.marks.map((x) => x.channel)).toEqual(["INSTAGRAM_POST", "FACEBOOK_POST"]);
    expect(m.marks[0]!.icon).toBe(channelIcon("INSTAGRAM_POST"));
    expect(m.more).toBe(0);
    expect(m.label).toBe("Instagram post, Instagram Reel, Facebook, Instagram story");
  });

  it("cuts at the most marks with +n, and an unknown channel gets the plain document mark", () => {
    const m = compactMarks(["INSTAGRAM_POST", "FACEBOOK_POST", "PINTEREST_PIN", "THREADS_POST", "LINKEDIN_POST"], 2);
    expect(m.marks).toHaveLength(2);
    expect(m.more).toBe(3);
    const odd = compactMarks(["SOMETHING_NEW"], 4);
    expect(odd.marks[0]!.icon).toBe(FileText);
    expect(odd.label).toBe("SOMETHING_NEW");
  });
});

describe("compactDate", () => {
  const o = { evidenceAt: "2026-12-05T10:00:00Z", createdAt: "2026-11-01T10:00:00Z", validUntil: null, snoozedUntil: null };

  it("says the found age", () => {
    expect(compactDate(o, "review", now, "UTC", "en-GB")).toEqual(["found 3 d ago"]);
  });

  it("adds the window's last day in the brand's zone (validUntil is the start of the day after)", () => {
    expect(compactDate({ ...o, validUntil: "2026-12-15T00:00:00Z" }, "review", now, "UTC", "en-GB")).toEqual(["found 3 d ago", "until 14 Dec"]);
    // Paris: the day after starts at 23:00 UTC the evening before.
    expect(compactDate({ ...o, validUntil: "2026-12-14T23:00:00Z" }, "review", now, "Europe/Paris", "en-GB")).toEqual(["found 3 d ago", "until 14 Dec"]);
    expect(compactDate({ ...o, validUntil: "2026-12-01T00:00:00Z" }, "history", now, "UTC", "en-GB")).toEqual(["found 3 d ago", "ended 30 Nov"]);
  });

  it("adds the snooze date on Snoozed only", () => {
    const s = { ...o, snoozedUntil: "2026-12-10T09:00:00Z" };
    expect(compactDate(s, "snoozed", now, "UTC", "en-GB")).toEqual(["found 3 d ago", "back 10 Dec"]);
    expect(compactDate(s, "review", now, "UTC", "en-GB")).toEqual(["found 3 d ago"]);
  });
});

describe("IdeaCard in Lines (compact)", () => {
  const base = {
    id: "i1", title: "Oak care in winter", summary: "Care steps.", angle: "", channels: ["INSTAGRAM_POST", "INSTAGRAM_REEL", "FACEBOOK_POST"], decision: "RECOMMEND" as const,
    reason: "Asked often", score: 50, timing: null, sources: [], createdAt: "2026-12-01T00:00:00Z", evidenceAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
    products: [{ id: "p1", title: "Oak bed", sku: "OB", imageUrl: "https://example.com/big.jpg", reason: null }],
  };
  const noop = () => {};
  async function html(o: Record<string, unknown>, over: Record<string, unknown> = {}) {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { IdeaCard } = await import("@/components/agents/drawer/idea-card");
    return renderToStaticMarkup(
      createElement(IdeaCard, { o: { ...base, ...o } as never, canSelect: true, selected: false, onToggle: noop, canDecide: true, canRead: true, busy: null, onAction: noop, lifecycle: true, translating: false, onTranslate: noop, onShowOriginal: noop, onOpenPost: noop, zone: "UTC", tabIndex: 0, compact: true, ...over }),
    );
  }

  it("renders one line: marks, title, date and two labelled buttons, no product picture, with the list's data attributes", async () => {
    const h = await html({ status: "NEW" });
    expect(h).toContain('data-idea-id="i1"');
    expect(h).toContain('data-idea-actions="shortlist snooze dismiss archive"');
    // The line's button is named title first, then its dates and platforms.
    expect(h).toContain('aria-label="Oak care in winter, found 3 d ago, platforms: Instagram post, Instagram Reel, Facebook"');
    expect((h.match(/<svg/g) ?? []).length).toBe(4); // 2 marks (Instagram once) + the 2 button icons
    expect(h).toContain("Oak care in winter");
    expect(h).toContain("found 3 d ago");
    expect(h).toContain('aria-label="Shortlist Oak care in winter"');
    expect(h).toContain('aria-label="Dismiss Oak care in winter"');
    expect(h).toContain('data-idea-expand="true"');
    expect(h).toContain('aria-expanded="false"');
    expect(h).not.toContain("<img");
    expect(h).not.toContain("Care steps.");
    expect(h).not.toContain("Oak bed");
  });

  it("says when a snooze ends on Snoozed, not for an ended snooze back in To review", async () => {
    const day = 86_400_000;
    const back = new Date(Date.now() + 2 * day).toISOString();
    const snoozed = await html({ status: "SNOOZED", snoozedUntil: back });
    expect(snoozed).toMatch(/found 3 d ago · back \d+ \w+/);
    const ended = await html({ status: "SNOOZED", snoozedUntil: new Date(Date.now() - day).toISOString() });
    expect(ended).toContain("found 3 d ago");
    expect(ended).not.toContain("back ");
  });

  it("shows the status words for planned and held ideas instead of buttons", async () => {
    const planned = await html({ status: "PLANNED" });
    expect(planned).toContain(">Planned<");
    expect(planned).not.toContain('aria-label="Shortlist');
    const held = await html({ status: "SHORTLISTED", inWorkflow: true });
    expect(held).toContain("Waiting in a workflow");
  });

  it("re-renders when Lines turns on or off (compact is compared like every prop)", async () => {
    const { sameCard } = await import("@/components/agents/drawer/idea-card");
    const props = { o: { ...base, status: "NEW", updatedAt: "a" }, busy: null, selected: false, compact: false } as never;
    expect(sameCard(props, { ...(props as object) } as never)).toBe(true);
    expect(sameCard(props, { ...(props as object), compact: true } as never)).toBe(false);
    // Review mode's props: the mode and review's own action handler.
    expect(sameCard({ ...(props as object), mode: "review" } as never, { ...(props as object), mode: "review" } as never)).toBe(true);
    expect(sameCard(props, { ...(props as object), mode: "review" } as never)).toBe(false);
    expect(sameCard({ ...(props as object), onAction: () => {} } as never, { ...(props as object), onAction: () => {} } as never)).toBe(false);
  });
});

describe("PlatformQuickChips", () => {
  it("renders one pressed-or-not toggle per option, named with its count; Unassigned as text", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { PlatformQuickChips } = await import("@/components/filters/platform-filter");
    const { platformOptions } = await import("@/lib/platform-filter");
    const options = platformOptions({ platforms: [{ key: "instagram", count: 34 }, { key: "pinterest", count: 1 }], unassigned: 2 }, ["pinterest"]);
    const h = renderToStaticMarkup(createElement(PlatformQuickChips, { options, selected: ["pinterest"], onChange: () => {} }));
    expect(h).toContain('aria-pressed="false" aria-label="Instagram, 34 ideas"');
    expect(h).toContain('aria-pressed="true" aria-label="Pinterest, 1 idea"');
    expect(h).toContain('aria-label="Unassigned, 2 ideas"');
    expect(h).toContain("<span>Unassigned</span>");
    expect(renderToStaticMarkup(createElement(PlatformQuickChips, { options: platformOptions({ platforms: [{ key: "instagram", count: 3 }], unassigned: 0 }, []), selected: [], onChange: () => {} }))).not.toContain("Unassigned");
  });
});
