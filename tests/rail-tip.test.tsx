// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createPortal } from "react-dom";
import { afterEach, expect, it, vi } from "vitest";
import { useRailTip } from "@/components/shell/rail";

vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function Rail() {
  const { tipFor, tipNode } = useRailTip(true);
  return (
    <div {...tipFor("Ana")}>
      <button type="button">Account</button>
      {createPortal(<textarea aria-label="In a dialog" />, document.body)}
      {tipNode}
    </div>
  );
}

it("shows the name for the rail's own button, not for a dialog opened from it", () => {
  // jsdom knows no :focus-visible: every focus here is one by keyboard.
  const matches = Element.prototype.matches;
  vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, s: string) {
    return s === ":focus-visible" || matches.call(this, s);
  });
  render(<Rail />);
  fireEvent.focusIn(screen.getByLabelText("In a dialog"));
  fireEvent.pointerOver(screen.getByLabelText("In a dialog"));
  expect(screen.queryByRole("tooltip")).toBeNull();
  fireEvent.focusIn(screen.getByRole("button"));
  expect(screen.getByRole("tooltip").textContent).toBe("Ana");
});
