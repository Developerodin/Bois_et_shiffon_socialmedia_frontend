// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/components/settings/api";
import { ConfirmDialog } from "@/components/settings/shared";

/** A list whose rows open the confirm from code, as the Settings tabs do. */
function List({ returnFocus, onConfirm = async () => {}, dropRow = false }: { returnFocus?: { fallbackId: string; removed?: string }; onConfirm?: () => Promise<void>; dropRow?: boolean }) {
  const [rows, setRows] = useState(["A", "B", "C"]);
  const [asking, setAsking] = useState<string | null>(null);
  return (
    <div id="panel" tabIndex={0}>
      <h2 id="list-h">List</h2>
      <ul>
        {rows.map((r) => (
          <li key={r}>
            <button onClick={() => setAsking(r)}>Remove {r}</button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={asking !== null}
        onOpenChange={(open) => !open && setAsking(null)}
        title="Remove it?"
        description="Gone for good."
        confirmLabel="Remove"
        returnFocus={returnFocus}
        onConfirm={async () => {
          await onConfirm();
          if (dropRow) setTimeout(() => setRows((all) => all.filter((r) => r !== asking)), 10); // the reload behind it
        }}
      />
    </div>
  );
}
const ask = async (name: string) => {
  const opener = screen.getByRole("button", { name });
  opener.focus();
  fireEvent.click(opener);
  await screen.findByRole("dialog");
  return opener;
};
const button = (name: string) => screen.getByRole("button", { name });

afterEach(cleanup);

describe("ConfirmDialog returnFocus", () => {
  it("Cancel and Escape give the focus back to the button that opened it", async () => {
    render(<List returnFocus={{ fallbackId: "panel" }} />);
    let opener = await ask("Remove B");
    fireEvent.click(button("Cancel"));
    await waitFor(() => expect(document.activeElement).toBe(opener));
    opener = await ask("Remove C");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("after a confirmed removal: the next row's control, else the row before, else the heading", async () => {
    render(<List returnFocus={{ fallbackId: "panel", removed: "list-h" }} dropRow />);
    for (const [row, next] of [["B", "Remove C"], ["C", "Remove A"], ["A", null]] as const) {
      await ask(`Remove ${row}`);
      fireEvent.click(button("Remove"));
      await waitFor(() => expect(screen.queryByText(`Remove ${row}`)).toBeNull());
      await waitFor(() => expect(document.activeElement).toBe(next ? button(next) : document.getElementById("list-h")));
    }
  });

  it("a failed action keeps the dialog; closing it then goes back to the opener, not a neighbour", async () => {
    render(<List returnFocus={{ fallbackId: "panel", removed: "list-h" }} onConfirm={vi.fn().mockRejectedValue(new ApiError(409, "No"))} />);
    const opener = await ask("Remove B");
    fireEvent.click(button("Remove"));
    await screen.findByText("No");
    fireEvent.click(button("Cancel"));
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("without it, nothing changes: the focus isn't moved", async () => {
    render(<List />);
    await ask("Remove B");
    fireEvent.click(button("Cancel"));
    await new Promise((r) => setTimeout(r, 120));
    expect(document.activeElement).toBe(document.body);
  });
});
