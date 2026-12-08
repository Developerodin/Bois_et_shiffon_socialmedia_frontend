// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rememberFocus } from "@/components/settings/return-focus";

/** A card with a heading and three rows, each with one control, as Members, Project access and Connections render. */
function page() {
  document.body.innerHTML = `
    <div id="settings-panel-members" tabindex="0">
      <section><h2 id="members-h">Members</h2>
        <ul>
          <li id="r1"><button id="b1">Remove A</button></li>
          <li id="r2"><button id="b2">Remove B</button></li>
          <li id="r3"><button id="b3" disabled>Off</button><select id="s3"></select></li>
        </ul>
      </section>
    </div>`;
  return (id: string) => document.getElementById(id)!;
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("rememberFocus", () => {
  it("after Cancel or Escape, focus goes back to the opener", () => {
    const $ = page();
    $("b2").focus();
    const restore = rememberFocus("settings-panel-members");
    document.body.focus();
    restore();
    vi.advanceTimersByTime(60);
    expect(document.activeElement).toBe($("b2"));
  });

  it("after a confirmed removal, focus goes to the next row's first enabled control, chosen before the row goes", () => {
    const $ = page();
    $("b2").focus();
    const restore = rememberFocus("settings-panel-members");
    restore({ removed: "members-h" });
    $("r2").remove(); // the reload takes the row away before the dialog has finished closing
    vi.advanceTimersByTime(60);
    expect(document.activeElement).toBe($("s3"));
  });

  it("the last row removed: the row before it", () => {
    const $ = page();
    $("s3").focus();
    const restore = rememberFocus("settings-panel-members");
    restore({ removed: "members-h" });
    $("r3").remove();
    vi.advanceTimersByTime(60);
    expect(document.activeElement).toBe($("b2"));
  });

  it("the only row removed: the section's heading, made focusable", () => {
    const $ = page();
    $("r2").remove();
    $("r3").remove();
    $("b1").focus();
    const restore = rememberFocus("settings-panel-members");
    restore({ removed: "members-h" });
    $("r1").remove();
    vi.advanceTimersByTime(60);
    expect(document.activeElement).toBe($("members-h"));
    expect($("members-h").getAttribute("tabindex")).toBe("-1");
  });
});
