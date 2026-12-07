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

describe("IdeaCard", () => {
  it("renders the compact card: signals, product with SKU, platforms and actions; details closed", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { IdeaCard } = await import("@/components/agents/drawer/idea-card");
    const o = {
      id: "i1", title: "Oil an oak bed before winter", summary: "Care steps.", angle: "3 steps", channels: ["INSTAGRAM_CAROUSEL"], decision: "HOLD" as const,
      reason: "Customers ask", score: 80, timing: "Evergreen", sources: [{ url: "javascript:alert(1)", title: "bad" }], status: "NEW" as const,
      createdAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
      products: [{ id: "p1", title: "Oak bed — 160", sku: "OB-160", imageUrl: "javascript:alert(1)", reason: "Solid oak" }],
      signals: [{ key: "product_fit" as const, because: "x" }, { key: "evergreen" as const, because: "y" }, { key: "needs_verification" as const, because: "z" }],
    };
    const noop = () => {};
    const html = renderToStaticMarkup(
      createElement(IdeaCard, { o, canSelect: true, selected: false, onToggle: noop, canDecide: true, canRead: false, busy: null, onAction: noop, translating: false, onTranslate: noop, onShowOriginal: noop, onOpenPost: noop }),
    );
    expect(html).toContain("Strong product fit");
    expect(html).toContain("Evergreen");
    expect(html).not.toContain("Needs verification"); // two chips collapsed; the rest in Details
    expect(html).toContain("Oak bed");
    expect(html).toContain("SKU OB-160");
    expect(html).toContain("found 3 d ago");
    expect(html).toContain("Shortlist");
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("javascript:"); // neither the bad thumbnail nor the bad source is rendered
  });
});

describe("IdeaCard with the lifecycle (Scout's drawer)", () => {
  const base = {
    id: "i1", title: "Oak care", summary: "Care steps.", angle: "", channels: ["INSTAGRAM_POST"], decision: "RECOMMEND" as const,
    reason: "Asked often", score: 50, timing: null, sources: [], createdAt: "2026-12-01T00:00:00Z",
  };
  const noop = () => {};
  async function html(o: Record<string, unknown>, over: Record<string, unknown> = {}) {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { IdeaCard } = await import("@/components/agents/drawer/idea-card");
    return renderToStaticMarkup(
      createElement(IdeaCard, { o: { ...base, ...o } as never, canSelect: true, selected: false, onToggle: noop, canDecide: true, canRead: false, busy: null, onAction: noop, lifecycle: true, translating: false, onTranslate: noop, onShowOriginal: noop, onOpenPost: noop, fmt: () => "Tue 9 Dec, 09:00", zone: "UTC", ...over }),
    );
  }

  it("offers Shortlist, Snooze and Dismiss on an idea to review, and nothing to decide without content.create", async () => {
    const h = await html({ status: "NEW" });
    expect(h).toContain(">Shortlist<");
    expect(h).toContain("Snooze");
    expect(h).toContain(">Dismiss<");
    expect(h).toContain("More for Oak care"); // Archive lives in More
    const reader = await html({ status: "NEW" }, { canDecide: false });
    expect(reader).not.toContain(">Shortlist<");
    expect(reader).not.toContain("Snooze");
  });

  it("labels an idea asking for a re-check, with Keep as is", async () => {
    const h = await html({ status: "NEEDS_REFRESH" });
    expect(h).toContain("Needs a re-check");
    expect(h).toContain("Keep as is");
  });

  it("says when a snooze ends, in the brand's zone", async () => {
    const h = await html({ status: "SNOOZED", snoozedUntil: new Date(Date.now() + 2 * 86_400_000).toISOString() });
    expect(h).toContain("Back in To review Tue 9 Dec, 09:00");
    expect(h).toContain("Snooze again");
    expect(h).toContain("Back to review");
  });

  it("offers only Dismiss once the window passed, and opens a planned idea's own post", async () => {
    const h = await html({ status: "SHORTLISTED", validUntil: "2020-01-01T00:00:00Z" });
    expect(h).toContain("Window passed");
    expect(h).not.toContain("Back to review");
    expect(h).toContain(">Dismiss<");
    const planned = await html({ status: "PLANNED", postIds: ["p9"] });
    expect(planned).toContain("Open post");
    expect(planned).not.toContain('type="checkbox"');
  });

  it("says a dismissed idea's window has passed and offers no way back, only Archive", async () => {
    const h = await html({ status: "DISMISSED", validUntil: "2020-01-01T00:00:00Z" });
    expect(h).toContain("Its window has passed.");
    expect(h).not.toContain("Back to review");
    expect(h).not.toContain(">Shortlist<");
    expect(h).toContain('data-idea-actions="archive"');
  });

  it("renders with its Snooze menu opened by the list's Z key, and lists what the keys may do", async () => {
    const h = await html({ status: "NEW" }, { tabIndex: 0, snoozeMenuOpen: true, onSnoozeMenuClosed: noop });
    expect(h).toContain('data-idea-actions="shortlist snooze dismiss archive"');
    expect(h).toContain('aria-expanded="true"'); // the Snooze button's menu is open
    expect(await html({ status: "PLANNED" })).toContain('data-idea-actions=""');
  });

  it("is focusable for the list's keys when given a tabIndex", async () => {
    expect(await html({ status: "NEW" }, { tabIndex: 0 })).toContain('tabindex="0"');
  });

  it("skips re-rendering for a polled copy of the same idea, not for a changed one", async () => {
    const { sameCard } = await import("@/components/agents/drawer/idea-card");
    const props = { o: { ...base, status: "NEW", updatedAt: "a" }, busy: null, selected: false } as never;
    expect(sameCard(props, { ...(props as object), o: { ...base, status: "NEW", updatedAt: "a" } } as never)).toBe(true);
    expect(sameCard(props, { ...(props as object), o: { ...base, status: "SHORTLISTED", updatedAt: "b" } } as never)).toBe(false);
    expect(sameCard(props, { ...(props as object), selected: true } as never)).toBe(false);
  });

  it("re-renders when the signals or products it shows change, whatever the row's updatedAt", async () => {
    const { sameCard } = await import("@/components/agents/drawer/idea-card");
    const product = { id: "p1", title: "Oak table", sku: null, imageUrl: null, reason: null };
    const o = { ...base, status: "NEW", updatedAt: "a", signals: [{ key: "evergreen", because: "x" }], products: [product] };
    const props = { o, busy: null, selected: false } as never;
    const same = (over: object) => sameCard(props, { ...(props as object), o: { ...o, ...over } } as never);
    expect(same({ signals: [{ key: "evergreen", because: "y" }], products: [{ ...product }] })).toBe(true);
    expect(same({ signals: [{ key: "needs_verification", because: "x" }] })).toBe(false);
    expect(same({ products: [{ ...product, title: "Oak table, large" }] })).toBe(false);
    expect(same({ products: [{ ...product, id: "p2" }] })).toBe(false);
  });
});

describe("channel marks on the idea card", () => {
  it("shows one mark per network on top, Instagram's formats once", async () => {
    const { channelMarks } = await import("@/lib/post-labels");
    const { InstagramMark, FacebookMark, PinterestMark } = await import("@/components/icons/brand-marks");
    expect(channelMarks(["INSTAGRAM_CAROUSEL", "INSTAGRAM_POST", "FACEBOOK_POST", "PINTEREST_PIN"])).toEqual([InstagramMark, FacebookMark, PinterestMark]);
    expect(channelMarks([])).toEqual([]);
  });

  it("renders the marks hidden from screen readers; the chips keep the names", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { IdeaCard } = await import("@/components/agents/drawer/idea-card");
    const o = {
      id: "i2", title: "Care", summary: "Steps.", angle: "", channels: ["INSTAGRAM_CAROUSEL", "FACEBOOK_POST"], decision: "RECOMMEND" as const,
      reason: "", score: 50, timing: null, sources: [], status: "NEW" as const, createdAt: new Date().toISOString(), products: [], signals: [],
    };
    const html = renderToStaticMarkup(createElement(IdeaCard, { o, onDecide: () => {} } as never));
    const marks = html.match(/data-idea-marks="true">([^]*?)<\/span>/)?.[1] ?? "";
    expect(marks.match(/<svg /g)).toHaveLength(2);
    expect(html).toContain('<span aria-hidden="true" class="flex items-center gap-1" data-idea-marks="true">');
    expect(html).toContain("Instagram carousel");
    expect(html).toContain("Facebook");
  });
});
