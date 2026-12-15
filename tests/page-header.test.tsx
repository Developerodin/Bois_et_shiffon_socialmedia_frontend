import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PageHeader } from "@/components/ui/page-header";

describe("PageHeader", () => {
  it("keeps the title for screen readers only, and its line off the page", () => {
    expect(renderToStaticMarkup(<PageHeader title="Posts">Line</PageHeader>)).toBe('<h1 class="sr-only">Posts</h1>');
    expect(renderToStaticMarkup(<PageHeader title="Posts" actions={<b />}>Line</PageHeader>)).not.toContain("Line");
  });
  it("shows both with show, with no crumbs or actions needed", () => {
    const html = renderToStaticMarkup(<PageHeader show title="Connections">Line</PageHeader>);
    expect(html).toContain('<h1 class="text-page text-foreground">Connections</h1>');
    expect(html).toContain("Line");
    expect(html.match(/<h1/g)).toHaveLength(1);
  });
});
