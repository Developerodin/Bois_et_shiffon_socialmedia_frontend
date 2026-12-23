import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { blockingFindings, NeedsAttention, oneAtATime, personOnly, REWRITE_WAIT_MS } from "@/components/workspace/needs-attention";
import { QualityCheck } from "@/components/workspace/quality-check";
import type { CheckResult } from "@/shared";

/** Owner answer 4: after the Creator's two automatic rewrites a blocked post shows its findings and a Rewrite button. */
const results: CheckResult[] = [
  { check: "Brand voice", status: "pass", note: "Fine" },
  { check: "Product link", status: "blocker", note: "The link https://x.fr/products/b is the page of B", fix: "Link A's page instead." },
  { check: "Product accuracy", status: "blocker", note: "Claims FSC" }, // an older check: no fix
  { check: "Needs confirmation", status: "warn", note: "Livré en 48 h", fix: "Confirm it." },
];
const props = { base: "/api/v1/workspaces/w/brands/b", itemId: "i1", version: 3, results, canRewrite: true, canEdit: true, onEdit: () => {}, onChanged: () => {} };
const html = (over: object = {}) => renderToStaticMarkup(createElement(NeedsAttention, { ...props, ...over }));

describe("blockingFindings", () => {
  it("keeps the blockers only", () => {
    expect(blockingFindings(results).map((r) => r.check)).toEqual(["Product link", "Product accuracy"]);
  });
});

describe("oneAtATime (the Rewrite button's double click)", () => {
  it("a second call while the first is going sends nothing more", async () => {
    let finish!: () => void;
    const fn = vi.fn(() => new Promise<void>((r) => (finish = r)));
    const send = oneAtATime(fn);
    const a = send();
    const b = send();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(b).toBe(a);
    finish();
    await a;
  });
  it("after it ends, the next call sends again (a retry after an error)", async () => {
    const fn = vi.fn(async () => {});
    const send = oneAtATime(fn);
    await send();
    await send();
    expect(fn).toHaveBeenCalledTimes(2);
  });
  it("a failed call frees the guard too", async () => {
    const fn = vi.fn().mockRejectedValueOnce(new Error("409")).mockResolvedValueOnce(undefined);
    const send = oneAtATime(fn as () => Promise<void>);
    await expect(send()).rejects.toThrow("409");
    await send();
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

describe("NeedsAttention", () => {
  it("names the problem, each blocker and its suggested fix, and offers Rewrite and an edit", () => {
    const out = html();
    expect(out).toContain("Needs attention");
    expect(out).toContain("rewrote this post twice");
    expect(out).toContain("Product link");
    expect(out).toContain("Suggested fix:</span> Link A&#x27;s page instead.");
    expect(out).toContain("Claims FSC");
    expect(out).not.toContain("Livré en 48 h"); // a warning isn't what blocks it
    expect(out).toMatch(/Rewrite<\/button>/);
    expect(out).toContain("Fix it yourself");
  });
  it("without content.create: no Rewrite, no edit, and says so", () => {
    const out = html({ canRewrite: false, canEdit: false });
    expect(out).not.toMatch(/Rewrite<\/button>/);
    expect(out).not.toContain("Fix it yourself");
    expect(out).toContain("Your role can’t change this post");
  });
});

describe("QualityCheck shows a problem's suggested fix", () => {
  it("under the note, for warnings and blockers that have one", () => {
    const out = renderToStaticMarkup(createElement(QualityCheck, { check: { overall: "BLOCKER", results } }));
    expect(out).toContain("Link A&#x27;s page instead.");
    expect(out).toContain("Confirm it.");
    expect(out.match(/Suggested fix:/g)).toHaveLength(2);
  });
});

describe("the post's status says it needs attention", () => {
  const src = fs.readFileSync(path.join(process.cwd(), "components/workspace/content-panels.tsx"), "utf8");
  it("labels a capped post Needs attention and shows the panel instead of the usual next step", () => {
    expect(fs.readFileSync(path.join(process.cwd(), "lib/post-status.ts"), "utf8")).toContain('i.needsAttention ? "Needs attention" : "Needs fixes"');
    expect(src).toMatch(/item\.needsAttention && item\.status === "DRAFT_REVIEW"[\s\S]{0,80}<NeedsAttention/);
    expect(src).toContain('canRewrite={perms.includes("content.create")}');
  });
  it("offers no Creator run for blockers only a person can fix (the Creator would skip them)", () => {
    expect(src).toMatch(/personOnly\(l\.check\.results\)\)\s*return \{ text: "The quality check found problems only a person can fix[^}]*edit: "Fix it yourself" \}/);
  });
});

describe("Rewrite only when a new draft can help", () => {
  const personal: CheckResult[] = [{ check: "Product identity", status: "blocker", note: "Not the workflow's product", person: true }];
  it("hides Rewrite when every blocker is a person's to fix, and says so", () => {
    expect(personOnly(personal)).toBe(true);
    expect(html({ results: personal })).not.toContain(">Rewrite<");
    expect(html({ results: personal })).toContain("Only a person can fix these");
    expect(html({ results: personal })).toContain("Fix it yourself");
  });
  it("shows Rewrite when any blocker is the text's", () => {
    expect(personOnly([...personal, ...results])).toBe(false);
    expect(html({ results: [...personal, ...results] })).toContain("Rewrite");
  });
});

describe("a rewrite that never lands", () => {
  it("gives the buttons back after the wait, pointing at the Agents feed", () => {
    const src = fs.readFileSync(path.join(__dirname, "../components/workspace/needs-attention.tsx"), "utf8");
    expect(REWRITE_WAIT_MS).toBe(180_000);
    expect(src).toMatch(/setTimeout\([\s\S]*setStarted\(false\)[\s\S]*setError\(late\)[\s\S]*REWRITE_WAIT_MS/);
    expect(src).toMatch(/late: "[^"]*Agents feed/);
  });
});

describe("the panel's sentences", () => {
  it("keeps a space between the two sentences", () => {
    expect(html()).toContain("by itself. Read what to fix");
  });
});
