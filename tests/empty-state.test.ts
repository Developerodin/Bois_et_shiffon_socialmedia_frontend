import { Inbox } from "lucide-react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EmptyState } from "@/components/ui/empty-state";

const render = (props: object = {}) => renderToStaticMarkup(createElement(EmptyState, { icon: Inbox, title: "No posts yet", description: "They show here.", ...props }));

describe("EmptyState", () => {
  it("is a card with the card radius", () => {
    expect(render()).toContain("rounded-card");
    expect(render()).toContain("border-dashed");
  });
  it("bare: no card, a plain 20 px icon, the title and a muted line", () => {
    const html = render({ variant: "bare" });
    expect(html).not.toMatch(/rounded-|border/);
    expect(html).toMatch(/<svg[^>]*class="[^"]*size-5/);
    expect(html).toMatch(/<h2[^>]*class="[^"]*text-feature/);
    expect(html).toMatch(/<p class="[^"]*text-muted-foreground[^"]*text-body/);
  });
});
