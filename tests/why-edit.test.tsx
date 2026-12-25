import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { WhyEdit } from "@/components/workspace/post-editor/why-edit";

const said = (verdict: string, note: string | null) => renderToStaticMarkup(<WhyEdit latest={{ review: { verdict, note }, check: null } as never} />).replace(/<[^>]+>/g, "|");

/** The server leaves out a note the reader may not see, so the page can't say that none was written. */
it("a decision without a note says what was decided, nothing about a note", () => {
  expect(said("CHANGES_REQUESTED", "Louder")).toContain("Louder");
  expect(said("CHANGES_REQUESTED", null)).toContain("This version needs changes before it can go out.");
  expect(said("REJECTED", null)).toContain("This version won’t go out as it is.");
  expect(said("CHANGES_REQUESTED", null) + said("REJECTED", null)).not.toMatch(/note/i);
});
