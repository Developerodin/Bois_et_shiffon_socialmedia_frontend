// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { discardFromBar, getUnsaved, saveFromBar } from "@/components/context/unsaved";
import { languagesApi } from "@/components/languages/languages";
import { LanguagesTab } from "@/components/settings/languages-tab";
import { LoadCacheContext } from "@/components/settings/shared";
import type { BrandLanguages } from "@/shared";

const NEVER: BrandLanguages = { workLanguage: null, contentLanguage: null };
const SAVED: BrandLanguages = { workLanguage: "en", contentLanguage: "fr" };

async function open(stored: BrandLanguages, canEdit = true) {
  vi.spyOn(languagesApi, "get").mockResolvedValue(stored);
  const save = vi.spyOn(languagesApi, "save").mockImplementation(async (_base, patch) => ({ ...stored, ...patch }) as BrandLanguages);
  const view = render(<LanguagesTab workspaceId="w" brandId="b" canEdit={canEdit} />);
  if (canEdit) await screen.findByLabelText(/^Team working language/);
  else await screen.findByText(/^Team working language/);
  return { save, view };
}
const work = () => screen.getByLabelText(/^Team working language/) as HTMLSelectElement;
const post = () => screen.getByLabelText(/^Post language/) as HTMLSelectElement;
const pick = (select: HTMLSelectElement, value: string) => fireEvent.change(select, { target: { value } });
const saveButton = () => screen.getByRole("button", { name: "Save languages" }) as HTMLButtonElement;
const cancel = () => screen.queryByRole("button", { name: "Cancel" });
/** What the unsaved bar and the leave question read. */
const guarded = () => getUnsaved().entries.map((e) => e.label);
const WHY = "Change a language to save.";

beforeEach(() => vi.restoreAllMocks());
afterEach(cleanup);

describe("Settings → Languages", () => {
  it("a business that never chose: the default pair can be saved, and nothing counts as unsaved", async () => {
    const { save } = await open(NEVER);
    expect([work().value, post().value]).toEqual(["en", "fr"]);
    expect(saveButton().disabled).toBe(false);
    expect(screen.queryByText(WHY)).toBeNull();
    expect(cancel()).toBeNull();
    expect(guarded()).toEqual([]);
    fireEvent.click(saveButton());
    await screen.findByText("Saved. Agents use these languages from their next run.");
    expect(save).toHaveBeenCalledWith("/api/v1/workspaces/w/brands/b", { workLanguage: "en", contentLanguage: "fr" });
    expect(saveButton().disabled).toBe(true);
    // The saved line took the reason's place: the button points at neither.
    expect(saveButton().hasAttribute("aria-describedby")).toBe(false);
  });

  it("only one language chosen before: the other shows its default, can be saved, and isn't an unsaved change", async () => {
    const { save } = await open({ workLanguage: "fr", contentLanguage: null });
    expect([work().value, post().value]).toEqual(["fr", "fr"]);
    expect(saveButton().disabled).toBe(false);
    expect(guarded()).toEqual([]);
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveButton().disabled).toBe(true));
    expect(save.mock.calls[0]![1]).toEqual({ workLanguage: "fr", contentLanguage: "fr" });
  });

  it.each([
    ["to something else: the choice stays, still unsaved", { workLanguage: "fr", contentLanguage: "fr" } as BrandLanguages, ["the languages"], false],
    ["to the very pair picked: nothing is left to save", { workLanguage: "en", contentLanguage: "en" } as BrandLanguages, [], true],
  ])("a refresh changes the saved pair while a choice is open, %s", async (_name, fresh, unsaved, off) => {
    let answer!: (v: BrandLanguages) => void;
    vi.spyOn(languagesApi, "get").mockReturnValue(new Promise((r) => (answer = r)));
    render(
      <LoadCacheContext.Provider value={new Map<string, unknown>([["languages:w:b", SAVED]])}>
        <LanguagesTab workspaceId="w" brandId="b" canEdit />
      </LoadCacheContext.Provider>,
    );
    pick(post(), "en");
    await act(async () => answer(fresh));
    expect([work().value, post().value]).toEqual(["en", "en"]);
    expect(guarded()).toEqual(unsaved);
    expect(saveButton().disabled).toBe(off);
  });

  it("nothing changed on a saved pair: Save is off and says why", async () => {
    await open(SAVED);
    expect(saveButton().disabled).toBe(true);
    expect(document.getElementById(saveButton().getAttribute("aria-describedby")!)!.textContent).toBe(WHY);
    expect(guarded()).toEqual([]);
  });

  it.each([["a saved pair", SAVED], ["a business that never chose", NEVER]])("picking a language and then the old one back isn't a change (%s)", async (_name, stored) => {
    await open(stored);
    pick(post(), "en");
    expect(guarded()).toEqual(["the languages"]);
    pick(post(), "fr");
    expect(guarded()).toEqual([]);
    expect(cancel()).toBeNull();
    expect(saveButton().disabled).toBe(stored === SAVED);
  });

  it("a change is guarded; Cancel puts the pair back and sends nothing", async () => {
    const { save } = await open(SAVED);
    pick(work(), "fr");
    expect(guarded()).toEqual(["the languages"]);
    expect(saveButton().disabled).toBe(false);
    fireEvent.click(cancel()!);
    expect(work().value).toBe("en");
    expect(guarded()).toEqual([]);
    expect(saveButton().disabled).toBe(true);
    expect(save).not.toHaveBeenCalled();
  });

  it("the bar's Save stores the pair once", async () => {
    const { save } = await open(SAVED);
    pick(work(), "fr");
    await act(async () => void (await saveFromBar()));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]![1]).toEqual({ workLanguage: "fr", contentLanguage: "fr" });
    expect(work().value).toBe("fr");
    expect(guarded()).toEqual([]);
  });

  it("a failed save keeps the choice unsaved and can be tried again", async () => {
    const { save } = await open(SAVED);
    save.mockRejectedValueOnce(new Error("down"));
    pick(post(), "en");
    fireEvent.click(saveButton());
    expect((await screen.findByRole("alert")).textContent).toBe("Couldn't save the languages. Try again.");
    expect(post().value).toBe("en");
    expect(guarded()).toEqual(["the languages"]);
    fireEvent.click(saveButton());
    await waitFor(() => expect(guarded()).toEqual([]));
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("the bar's Discard after a failed save puts the pair back and clears the message", async () => {
    const { save } = await open(SAVED);
    save.mockRejectedValueOnce(new Error("down"));
    pick(post(), "en");
    fireEvent.click(saveButton());
    await screen.findByRole("alert");
    act(() => discardFromBar());
    expect(post().value).toBe("fr");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText(WHY)).toBeTruthy();
    expect(guarded()).toEqual([]);
  });

  it.each([
    ["the saved pair", { workLanguage: "fr", contentLanguage: "en" } as BrandLanguages, "French", "English"],
    ["the default pair when never chosen, with no marker", NEVER, "English", "French"],
  ])("read-only: %s as text, no control, and who can change it", async (_name, stored, team, posts) => {
    const { view } = await open(stored, false);
    expect(screen.getByText(`Team working language: ${team}`)).toBeTruthy();
    expect(screen.getByText(`Post language: ${posts}`)).toBeTruthy();
    expect(screen.getByText("Ask someone who edits the business context to change these.")).toBeTruthy();
    expect(view.container.querySelectorAll("select, button, input")).toHaveLength(0);
    expect(guarded()).toEqual([]);
  });
});
