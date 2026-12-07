import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Radix renders its dialog in a portal, which a static render leaves empty: plain elements stand in for it.
vi.mock("@/components/ui/dialog", () => {
  const pass = (tag: string) => {
    const Pass = ({ children }: { children?: ReactNode }) => createElement(tag, null, children);
    Pass.displayName = `Mock(${tag})`;
    return Pass;
  };
  return {
    Dialog: ({ open, children }: { open: boolean; children?: ReactNode }) => (open ? createElement("div", { role: "dialog" }, children) : null),
    DialogContent: pass("div"),
    DialogHeader: pass("div"),
    DialogFooter: pass("footer"),
    DialogTitle: pass("h2"),
    DialogDescription: pass("p"),
  };
});

const { ConfirmDialog } = await import("@/components/settings/shared");

const confirmButton = (confirmVariant?: "destructive" | "default") => {
  const html = renderToStaticMarkup(
    createElement(ConfirmDialog, {
      open: true, onOpenChange: () => {}, title: "Hand over?", description: "You stay an Admin.", confirmLabel: "Hand over",
      onConfirm: async () => {}, ...(confirmVariant ? { confirmVariant } : {}),
    }),
  );
  return [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].find((m) => m[1] === "Hand over")![0];
};

describe("ConfirmDialog confirmVariant", () => {
  it("is red by default, as every confirm is today", () => {
    expect(confirmButton()).toContain("bg-destructive");
    expect(confirmButton("destructive")).toContain("bg-destructive");
  });
  it("is ink with confirmVariant=default", () => {
    const b = confirmButton("default");
    expect(b).toContain("bg-primary");
    expect(b).not.toContain("bg-destructive");
  });
});
