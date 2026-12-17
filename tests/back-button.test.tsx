// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BackButton } from "@/components/ui/back-button";

afterEach(cleanup);

it("is a link, a button or a picture of one, all with the same look", () => {
  const onClick = vi.fn();
  const { container } = render(<><BackButton href="/reels" label="Back to reels" /><BackButton onClick={onClick} label="Back to the list" /><BackButton label="Back to post" /></>);
  const link = screen.getByRole("link", { name: "Back to reels" });
  const button = screen.getByRole("button", { name: "Back to the list" });
  const picture = container.querySelector("span")!;
  expect(link.getAttribute("href")).toBe("/reels");
  fireEvent.click(button);
  expect(onClick).toHaveBeenCalledOnce();
  expect(picture.textContent).toBe("Back to post");
  expect(button.className).toBe(link.className);
  expect(picture.className).toBe(link.className);
});
