// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { AssistantProvider, useAssistant } from "@/components/shell/assistant-state";

/** Owner 2026-12-14: the docked chat can be hidden behind a floating button, and the choice is remembered. */
function Probe() {
  const { hidden, setHidden } = useAssistant();
  return h("button", { onClick: () => setHidden(!hidden) }, hidden ? "hidden" : "shown");
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("assistant hidden state", () => {
  it("starts shown, remembers hiding, and forgets it when shown again", () => {
    render(h(AssistantProvider, null, h(Probe)));
    const b = screen.getByRole("button");
    expect(b.textContent).toBe("shown");
    act(() => b.click());
    expect(b.textContent).toBe("hidden");
    expect(localStorage.getItem("bc.assistant.hidden")).toBe("1");
    act(() => b.click());
    expect(localStorage.getItem("bc.assistant.hidden")).toBeNull();
  });

  it("reads the remembered choice on the next load", () => {
    localStorage.setItem("bc.assistant.hidden", "1");
    render(h(AssistantProvider, null, h(Probe)));
    expect(screen.getByRole("button").textContent).toBe("hidden");
  });
});
