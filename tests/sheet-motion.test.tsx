// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

afterEach(cleanup);
const tick = () => act(() => new Promise<void>((r) => setTimeout(r, 20)));

describe("side sheets", () => {
  it.each([["left", "[--sheet-x:-100%]"], ["right", "[--sheet-x:100%]"], ["top", "[--sheet-y:-100%]"], ["bottom", "[--sheet-y:100%]"]] as const)("from the %s: its own edge, with the dim layer just before it", async (side, from) => {
    render(
      <Sheet>
        <SheetTrigger>Menu</SheetTrigger>
        <SheetContent side={side} aria-describedby={undefined}>
          <SheetTitle>Menu</SheetTitle>
        </SheetContent>
      </Sheet>,
    );
    fireEvent.click(screen.getByText("Menu"));
    const sheet = screen.getByRole("dialog");
    expect([...sheet.classList]).toEqual(expect.arrayContaining(["sheet-motion", from]));
    // The keyboard rule in globals.css finds the layer as the element before the sheet.
    expect([...sheet.previousElementSibling!.classList]).toEqual(expect.arrayContaining(["sheet-motion", "[--sheet-fade:0]"]));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await tick();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByText("Menu"));
  });
});
