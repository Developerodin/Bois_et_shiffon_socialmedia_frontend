import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AgentPage from "@/app/(shell)/agents/[agent]/page";

const page = async (agent: string) => renderToStaticMarkup(await AgentPage({ params: Promise.resolve({ agent }) }));

describe("an agent's coming-soon page", () => {
  for (const [agent, name] of [["beat", "Beat"], ["spark", "Spark"], ["hum", "Hum"]]) {
    it(`${agent}: one visible h1, and an ask box that is off and says why`, async () => {
      const html = await page(agent);
      expect(html.match(/<h1/g)).toHaveLength(1);
      expect(html).toMatch(new RegExp(`<h1 class="text-page[^>]*>${name}</h1>`));
      expect(html).toMatch(/<textarea(?=[^>]* disabled="")(?=[^>]*aria-describedby="agent-soon-why")/);
      expect(html).toMatch(/<button(?=[^>]* disabled="")(?=[^>]*aria-describedby="agent-soon-why")/);
      expect(html).toContain('<p id="agent-soon-why"');
      expect(html).not.toContain("<form");
    });
  }
  it("stays on the server: no client code to fetch or send with", () => {
    for (const f of ["app/(shell)/agents/[agent]/page.tsx", "components/agents/agent-coming-soon.tsx"]) expect(readFileSync(f, "utf8")).not.toMatch(/"use client"|use-job|ChatPane|onSubmit/);
  });
});
