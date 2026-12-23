import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { TABLES } from "@/components/admin/page-words";
import { ResponsiveTable } from "@/components/ui/responsive-table";

it("Admin > Plans: cards until its container has 64 rem, so a 1280 px laptop never cuts off the buttons", () => {
  const html = renderToStaticMarkup(createElement(ResponsiveTable, { ...TABLES.plans, bare: true, rows: [TABLES.plans.head.map(() => "x")] }));
  expect(html).toContain("@5xl:block");
  expect(html).toContain("@5xl:hidden");
  expect(html).not.toContain("@4xl");
});
