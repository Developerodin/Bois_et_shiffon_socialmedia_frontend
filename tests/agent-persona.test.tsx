import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AgentMark } from "@/components/agents/agent-mark";
import { AGENT_META } from "@/components/workspace/workspace";
import { AGENT_PERSONA, NAV, personaLabel } from "@/lib/nav";

describe("agent personas", () => {
  it("covers every backend agent, each with a sidebar agent", () => {
    expect(Object.keys(AGENT_PERSONA).sort()).toEqual(Object.keys(AGENT_META).sort());
    for (const id of Object.values(AGENT_PERSONA)) expect(NAV.some((e) => e.group === "agent" && e.id === id)).toBe(true);
  });
  it("names the sidebar agent, and nothing for a key it doesn't know", () => {
    expect(personaLabel("research")).toBe("Wave");
    expect(personaLabel("seo")).toBe("Surge");
    expect(personaLabel("competitors")).toBe("Drift");
    expect(personaLabel("systems-check")).toBeNull();
    expect(personaLabel("constructor")).toBeNull();
  });
  it("draws the mark at 36 or 48 px, with no name of its own", () => {
    expect(renderToStaticMarkup(<AgentMark agent="wave" />)).toMatch(/size-9.*alt="".*wave\.svg/);
    expect(renderToStaticMarkup(<AgentMark agent="hum" size="lg" />)).toContain("size-12");
  });
});
