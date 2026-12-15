import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AnalyticsDataNotice } from "@/components/social/analytics/analytics-states";
import { LiveNotice, Notice } from "@/components/ui/notice";

/** AnalyticsDataNotice's markup, recorded before it became a wrapper over Notice (settings redesign 1b): it must not change. */
const ANALYTICS_INFO =
  "<div role=\"note\" class=\"flex flex-wrap items-start gap-3 rounded-inset border px-4 py-3 text-sm border-border bg-muted\"><svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-info mt-0.5 size-4 shrink-0 text-muted-foreground\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"10\"></circle><path d=\"M12 16v-4\"></path><path d=\"M12 8h.01\"></path></svg><div class=\"min-w-[min(100%,16rem)] flex-1\"><p class=\"font-medium\">Some numbers didn&#x27;t arrive in time</p><div class=\"mt-0.5 text-muted-foreground text-pretty\">They show as — for now.</div></div></div>";
const ANALYTICS_WARNING =
  "<div role=\"note\" class=\"flex flex-wrap items-start gap-3 rounded-inset border px-4 py-3 text-sm border-warning/40 bg-warning/10\"><svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-triangle-alert lucide-alert-triangle mt-0.5 size-4 shrink-0 text-warning-ink\" aria-hidden=\"true\"><path d=\"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3\"></path><path d=\"M12 9v4\"></path><path d=\"M12 17h.01\"></path></svg><div class=\"min-w-[min(100%,16rem)] flex-1\"><p class=\"font-medium\">Numbers are missing</p><div class=\"mt-0.5 text-muted-foreground text-pretty\">Reconnect.</div></div><div class=\"shrink-0\"><button>Fix</button></div></div>";

// Called as functions (they use no hooks), so `children` passes as a plain prop.
const html = (props: Parameters<typeof Notice>[0]) => renderToStaticMarkup(Notice(props));

describe("AnalyticsDataNotice over Notice", () => {
  it("info renders exactly as before", () => {
    expect(renderToStaticMarkup(AnalyticsDataNotice({ title: "Some numbers didn't arrive in time", children: "They show as — for now." }))).toBe(ANALYTICS_INFO);
  });
  it("warning with an action renders exactly as before", () => {
    expect(
      renderToStaticMarkup(AnalyticsDataNotice({ tone: "warning", title: "Numbers are missing", action: createElement("button", null, "Fix"), children: "Reconnect." })),
    ).toBe(ANALYTICS_WARNING);
  });
});

describe("Notice", () => {
  it("info and warning are notes, ok a status, error an alert", () => {
    expect(html({ tone: "info", children: "a" })).toMatch(/^<div role="note"/);
    expect(html({ tone: "warning", children: "a" })).toMatch(/^<div role="note"/);
    expect(html({ tone: "ok", children: "a" })).toMatch(/^<div role="status"/);
    expect(html({ tone: "error", children: "a" })).toMatch(/^<div role="alert"/);
  });
  it("shows an icon with every tone, so colour is never the only cue", () => {
    for (const tone of ["info", "warning", "ok", "error"] as const) expect(html({ tone, children: "a" })).toContain("aria-hidden=\"true\"");
  });
  it("without a title, the text is the message itself (not muted)", () => {
    const out = html({ tone: "ok", children: "Marc Leroy is now Admin." });
    expect(out).not.toContain("font-medium");
    expect(out).not.toContain("text-muted-foreground text-pretty");
    expect(out).toContain("Marc Leroy is now Admin.");
  });
  it("a bare message shrinks beside its icon instead of keeping 16rem (no icon on a line of its own in a phone card)", () => {
    expect(html({ tone: "ok", children: "a" })).toContain('class="min-w-0 flex-1"');
    expect(html({ tone: "ok", title: "t", children: "a" })).toContain("min-w-[min(100%,16rem)] flex-1");
  });
  it("offers Dismiss only when it can be dismissed", () => {
    expect(html({ tone: "ok", children: "a" })).not.toContain("Dismiss");
    expect(html({ tone: "ok", children: "a", onDismiss: () => {} })).toContain("aria-label=\"Dismiss\"");
  });
});

describe("LiveNotice (a result line that comes and goes)", () => {
  const live = (props: Parameters<typeof LiveNotice>[0]) => renderToStaticMarkup(LiveNotice(props));
  it("keeps both live regions mounted with nothing to say", () => {
    const out = live({ note: null });
    expect(out).toBe('<span role="status" class="sr-only"></span><span role="alert" class="sr-only"></span>');
  });
  it("announces an ok line politely, and the box itself is no second live region", () => {
    const out = live({ note: { ok: true, text: "Marc Leroy is now Admin." } });
    expect(out).toContain('<span role="status" class="sr-only">Marc Leroy is now Admin.</span><span role="alert" class="sr-only"></span>');
    expect(out.match(/role="/g)).toHaveLength(2);
  });
  it("announces an error assertively", () => {
    expect(live({ note: { ok: false, text: "Couldn't change the role." } })).toContain('<span role="alert" class="sr-only">Couldn&#x27;t change the role.</span>');
  });
  it("reads only the text, not what is shown under it (a share link)", () => {
    const out = live({ note: { ok: true, text: "Share this link:" }, children: createElement("input", { readOnly: true, value: "https://x/invite/SECRET" }) });
    expect(out).toContain('<span role="status" class="sr-only">Share this link:</span>');
    expect(out.indexOf("SECRET")).toBeGreaterThan(out.indexOf("</span><span"));
    expect(out).toContain("SECRET");
  });
  it("offers Dismiss when given", () => {
    expect(live({ note: { ok: true, text: "a" }, onDismiss: () => {} })).toContain('aria-label="Dismiss"');
  });
});

describe("Notice without its own role", () => {
  it("announce={false} drops the role (a parent announces)", () => {
    expect(html({ tone: "error", children: "a", announce: false })).toMatch(/^<div class=/);
  });
});
