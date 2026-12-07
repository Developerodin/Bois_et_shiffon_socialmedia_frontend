import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LoadedSection, type Load } from "@/components/settings/shared";
import { SettingsTab } from "@/components/settings/settings-frame";

// Called as functions (they use no hooks), so the render-prop children pass as a plain argument.
const render = (state: Load<string[]>) =>
  renderToStaticMarkup(
    LoadedSection<string[]>({
      id: "invitations",
      title: "Invitations",
      intro: "People you've asked to join.",
      className: "pb-0",
      state,
      onRetry: () => {},
      loadingLabel: "Loading invitations",
      empty: createElement("p", { "data-empty": "" }, "No invitations yet"),
      forbidden: createElement("p", { "data-forbidden": "" }, "You can't manage invitations"),
      children: (rows: string[]) => createElement("ul", { "data-list": "" }, rows.map((r) => createElement("li", { key: r }, r))),
    }),
  );
const inSection = (html: string, marker: string) => {
  const at = html.indexOf(marker);
  expect(at).toBeGreaterThan(-1);
  return at < html.indexOf("</section>");
};

const STATES: [string, Load<string[]>][] = [
  ["loading", { kind: "loading" }],
  ["ready", { kind: "ready", data: ["a@example.com", "b@example.com"] }],
  ["empty", { kind: "ready", data: [] }],
  ["forbidden", { kind: "forbidden" }],
  ["error", { kind: "error", message: "Couldn't load this." }],
];

describe("LoadedSection", () => {
  it.each(STATES)("%s: the section, its heading id and the intro are there, inside the card", (_, state) => {
    const html = render(state);
    expect(html).toMatch(/^<section aria-labelledby="invitations-h"/);
    expect(html).toContain('<h2 id="invitations-h"');
    expect(inSection(html, "People you&#x27;ve asked to join.")).toBe(true);
  });

  it("loading: the skeleton is in the card", () => {
    const html = render({ kind: "loading" });
    expect(inSection(html, 'aria-busy="true"')).toBe(true);
    expect(html).toContain("Loading invitations");
  });

  it("ready: the rows are in the card, with the list inset class", () => {
    const html = render({ kind: "ready", data: ["a@example.com"] });
    expect(inSection(html, "data-list")).toBe(true);
    expect(html).toMatch(/<div class="[^"]*pb-0[^"]*"><div class="flex flex-col gap-4">/);
  });

  it("empty, forbidden and error sit below the card, never in it", () => {
    expect(inSection(render({ kind: "ready", data: [] }), "data-empty")).toBe(false);
    expect(inSection(render({ kind: "forbidden" }), "data-forbidden")).toBe(false);
    const error = render({ kind: "error", message: "Couldn't load this." });
    expect(inSection(error, 'role="alert"')).toBe(false);
    expect(error).toContain("Try again");
    expect(render({ kind: "ready", data: [] })).not.toContain("pb-0");
  });

  it("without an intro, a ready list is the card's body as it is", () => {
    const html = renderToStaticMarkup(
      LoadedSection<string[]>({
        id: "roles", title: "Roles", state: { kind: "ready", data: ["Owner"] }, onRetry: () => {}, loadingLabel: "Loading roles",
        forbidden: null, children: () => createElement("ul", { "data-list": "" }),
      }),
    );
    expect(html).toContain('<div class="px-5 py-4"><ul data-list=""></ul></div>');
  });
});

describe("SettingsTab", () => {
  it("is the named settings container, with the intro first", () => {
    const html = renderToStaticMarkup(SettingsTab({ intro: "Configure your time zone.", children: createElement("section") }));
    expect(html).toBe('<div class="@container/settings flex min-w-0 flex-col gap-5"><p class="max-w-prose text-sm text-muted-foreground">Configure your time zone.</p><section></section></div>');
  });
});
