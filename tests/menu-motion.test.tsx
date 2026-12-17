// @vitest-environment jsdom
import fs from "node:fs";
import { useRef } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { FilterSelect } from "@/components/ui/filter-select";

afterEach(cleanup);
const tick = () => act(() => new Promise<void>((r) => setTimeout(r, 20)));

/** "Peek" opens a part of the page that takes focus by itself, as a side peek does. */
function New() {
  const part = useRef<HTMLInputElement>(null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger>New</DropdownMenuTrigger>
        <DropdownMenuContent className="w-60">
          <DropdownMenuItem onSelect={() => void setTimeout(() => part.current?.focus())}>Peek</DropdownMenuItem>
          <DropdownMenuItem>Nothing</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <input ref={part} aria-label="Name" />
    </>
  );
}

describe("the shared menu's motion", () => {
  it("every menu has the class and grows from the side Radix placed it on", () => {
    render(<New />);
    fireEvent.keyDown(screen.getByText("New"), { key: "Enter" });
    const menu = screen.getByRole("menu");
    expect([...menu.classList]).toEqual(expect.arrayContaining(["menu-motion", "origin-[var(--radix-dropdown-menu-content-transform-origin)]", "w-60"]));
  });

  it("a filter's menu keeps it under its own classes", () => {
    render(<FilterSelect label="Status" value="" onChange={() => undefined} options={[{ value: "", label: "Any" }]} />);
    fireEvent.keyDown(screen.getByRole("button"), { key: "Enter" });
    expect([...screen.getByRole("menu").classList]).toContain("menu-motion");
  });

  it("focus goes back to the button, unless something the menu opened has it", async () => {
    render(<New />);
    const button = screen.getByText("New");
    fireEvent.keyDown(button, { key: "Enter" });
    fireEvent.click(screen.getByText("Nothing"));
    await tick();
    expect(document.activeElement).toBe(button);
    fireEvent.keyDown(button, { key: "Enter" });
    fireEvent.click(screen.getByText("Peek"));
    await tick();
    expect(document.activeElement).toBe(screen.getByLabelText("Name"));
  });

  it("closing never sets `animation: none`, which would leave a menu in the page", () => {
    const css = fs.readFileSync("app/globals.css", "utf8");
    const rules = css.match(/\.menu-motion[^{]*\{[^}]*\}/g)!;
    expect(rules.length).toBeGreaterThan(4);
    expect(rules.join()).not.toMatch(/animation(-name)?:\s*none/);
  });
});
