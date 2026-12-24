// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { channelIcon, channelLabel } from "@/lib/post-labels";

afterEach(cleanup);

const src = fs.readFileSync(path.join(process.cwd(), "components/workspace/content-panels.tsx"), "utf8");

/** The calendar's channel pills: SegmentedRadios with "All channels" ("") then one pill per channel, as content-panels builds them. */
const pills = (value: string, onChange: (v: string) => void) =>
  render(
    h(SegmentedRadios<string>, {
      label: "Channel",
      name: "ch",
      size: "sm",
      scrollable: true,
      value,
      onChange,
      options: [{ value: "", label: "All channels" }, ...["instagram", "PINTEREST_PIN"].map((ch) => ({ value: ch, label: channelLabel(ch), icon: channelIcon(ch) }))],
    }),
  );

describe("calendar channel pills", () => {
  it("picks one channel at a time, and All channels clears it", () => {
    const onChange = vi.fn();
    pills("", onChange);
    expect(screen.getByRole("radio", { name: "All channels" })).toHaveProperty("checked", true);
    fireEvent.click(screen.getByRole("radio", { name: channelLabel("PINTEREST_PIN") }));
    expect(onChange).toHaveBeenLastCalledWith("PINTEREST_PIN");
    cleanup();
    pills("PINTEREST_PIN", onChange);
    expect(screen.getByRole("radio", { name: channelLabel("PINTEREST_PIN") })).toHaveProperty("checked", true);
    fireEvent.click(screen.getByRole("radio", { name: "All channels" }));
    expect(onChange).toHaveBeenLastCalledWith("");
  });

  it("scrolls the row, not the page, so a chosen pill outside it shows", () => {
    const box = (left: number, right: number) => ({ left, right, width: right - left }) as DOMRect;
    const rect = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return this.tagName === "FIELDSET" ? box(0, 200) : this.textContent === channelLabel("PINTEREST_PIN") ? box(300, 400) : box(10, 60);
    });
    const { container } = pills("PINTEREST_PIN", () => {});
    expect(container.querySelector("fieldset")!.scrollLeft).toBe(250);
    cleanup();
    expect(pills("", () => {}).container.querySelector("fieldset")!.scrollLeft).toBe(0);
    rect.mockRestore();
  });

  it("shows each channel's mark, hidden from screen readers", () => {
    const { container } = pills("", () => {});
    expect(container.querySelectorAll("label svg[aria-hidden]")).toHaveLength(2);
  });

  it("are wired to the calendar's channel filter, and the Filters popover no longer offers a channel", () => {
    expect(src).toContain('<SegmentedRadios label="Channel"');
    expect(src).toContain("set({ channel: v || undefined })");
    expect(src).not.toContain('<FilterSelect label="Channel"');
  });

  it("offers one pill per network: Instagram (all formats), Facebook, Pinterest, Threads, LinkedIn, X, YouTube; no Meta group (owner 2026-12-14)", () => {
    expect(src).toContain('const PILL_CHANNELS = ["instagram", "facebook", "PINTEREST_PIN", "THREADS_POST", "LINKEDIN_POST", "X_POST", "YOUTUBE_VIDEO"] as const;');
    expect(src).toContain('const PILL_LABEL: Record<string, string> = { instagram: "Instagram", facebook: "Facebook" };');
  });
});
