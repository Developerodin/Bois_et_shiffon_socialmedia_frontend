// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

const m = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/components/settings/api", async (orig) => ({ ...(await orig<object>()), request: m.request }));
vi.mock("next/navigation", () => {
  const router = { push: () => {}, replace: () => {}, refresh: () => {} };
  return { usePathname: () => "/tasks", useSearchParams: () => new URLSearchParams(), useRouter: () => router };
});
vi.mock("@/components/shell/brand-zone", async (o) => ({ ...(await o<object>()), useBrandTimes: () => ({ fmt: () => "10:00", yours: () => null, zones: { brand: "UTC", viewer: "UTC" } }) }));
vi.mock("@/components/agents/plan-with-agents", () => ({ PlanWithAgents: ({ label, disabled }: { label: string; disabled?: boolean }) => <button disabled={disabled}>{label}</button> }));

import { ScoutOutputs } from "@/components/agents/drawer/scout-outputs";
import { ApiError } from "@/components/settings/api";
import { FeaturesProvider } from "@/components/shell/features";
import { Milestones } from "@/components/tasks/milestones";
import { ProjectHeader } from "@/components/tasks/project-header";
import { TaskBoard } from "@/components/tasks/task-board";
import { TaskView } from "@/components/tasks/task-view";
import { instantTask } from "@/components/tasks/task-views";
import { clearToasts, currentToasts } from "@/components/ui/toast";
import { IdeasPanel } from "@/components/workspace/content-panels";
import { useInstant } from "@/components/workspace/use-instant";
import { clearIdeasFilters, writeIdeasFilter } from "@/lib/ideas-filter";
import { NET_MESSAGE } from "@/lib/net";
import type { TaskDetailDto, WorkProjectDetailDto } from "@/shared";

type Answer = { resolve: (v: unknown) => void; reject: (e: unknown) => void };
type Call = Answer & { url: string; method: string; body: Record<string, unknown> };
/** Every write waits in `writes` until the test answers it; reads are answered from `reads`, or held when `held`. */
let writes: Call[];
let reads: (url: string) => unknown;
let held: { url: string; go: () => void }[] | null;
let base = "";
let n = 0;

beforeEach(() => {
  base = `/api/v1/workspaces/w/brands/i${++n}`;
  writes = [];
  held = null;
  reads = () => undefined;
  clearToasts();
  clearIdeasFilters();
  m.request.mockImplementation((url: string, init?: RequestInit) => new Promise((resolve, reject) => {
    if (init?.method && init.method !== "GET") return void writes.push({ url, method: init.method, body: JSON.parse(String(init.body ?? "{}")), resolve, reject });
    // What the server had when the read was sent, however late it answers.
    const d = structuredClone(reads(url));
    if (d === undefined) return;
    if (held) held.push({ url, go: () => resolve(d) });
    else resolve(d);
  }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  m.request.mockReset();
});

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 5))));
const answer = (c: Call, v: unknown) => act(async () => (c.resolve(v), await new Promise((r) => setTimeout(r, 5))));
const refuse = (c: Call, e: unknown) => act(async () => (c.reject(e), await new Promise((r) => setTimeout(r, 5))));
const release = () => act(async () => {
  const waiting = held ?? [];
  held = null;
  waiting.forEach((h) => h.go());
  await new Promise((r) => setTimeout(r, 5));
});
const conflict = (why: string) => new ApiError(409, why);
const offline = () => new ApiError(0, NET_MESSAGE.offline);

describe("useInstant", () => {
  const defer = () => {
    let resolve!: () => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<void>((a, b) => ((resolve = a), (reject = b)));
    return { promise, resolve, reject };
  };
  const flush = () => act(async () => {});

  it("shows the value until the list has read the saved change", async () => {
    const save = defer(), read = defer();
    const { result } = renderHook(() => useInstant<string>());
    act(() => void result.current.run("a", "new", () => save.promise, () => read.promise));
    expect(result.current.shown.get("a")).toMatchObject({ value: "new", saving: true });
    save.resolve();
    await flush();
    expect(result.current.shown.get("a")).toMatchObject({ value: "new", saving: false });
    read.resolve();
    await flush();
    expect(result.current.shown.size).toBe(0);
  });

  it("puts back only the item that failed, and tells the caller why", async () => {
    const a = defer(), b = defer();
    const { result } = renderHook(() => useInstant<string>());
    let why: unknown;
    act(() => {
      void result.current.run("a", "A", () => a.promise).catch((e) => (why = e));
      void result.current.run("b", "B", () => b.promise);
    });
    a.reject(conflict("Changed"));
    await flush();
    expect(result.current.shown.has("a")).toBe(false);
    expect(result.current.shown.get("b")?.value).toBe("B");
    expect((why as Error).message).toBe("Changed");
    expect(currentToasts()).toHaveLength(0);
  });

  it("two changes to one item: the first one's read never takes the second away, and a failed second goes back to the first", async () => {
    const readA = defer(), saveB = defer();
    const { result } = renderHook(() => useInstant<string>());
    await act(async () => void (await result.current.run("a", "one", async () => {}, () => readA.promise)));
    act(() => void result.current.run("a", "two", () => saveB.promise).catch(() => {}));
    expect(result.current.shown.get("a")?.value).toBe("two");
    saveB.reject(offline());
    await flush();
    expect(result.current.shown.get("a")?.value).toBe("one");
    readA.resolve();
    await flush();
    expect(result.current.shown.size).toBe(0);
  });

  it("a failed second change goes back to the server's data when the first was read meanwhile", async () => {
    const readA = defer(), saveB = defer();
    const { result } = renderHook(() => useInstant<string>());
    await act(async () => void (await result.current.run("a", "one", async () => {}, () => readA.promise)));
    act(() => void result.current.run("a", "two", () => saveB.promise).catch(() => {}));
    readA.resolve();
    await flush();
    expect(result.current.shown.get("a")?.value).toBe("two");
    saveB.reject(offline());
    await flush();
    expect(result.current.shown.size).toBe(0);
  });

  it("takes no second change to an item while its first is being saved", async () => {
    const { result } = renderHook(() => useInstant<string>());
    let saved = () => {};
    let first!: Promise<unknown>;
    act(() => void (first = result.current.run("a", "one", () => new Promise<void>((r) => (saved = r)))));
    const second = vi.fn(async () => {});
    await act(async () => void (await expect(result.current.run("a", "two", second)).rejects.toThrow()));
    expect(second).not.toHaveBeenCalled();
    expect(result.current.shown.get("a")).toMatchObject({ value: "one", saving: true });
    await act(async () => (saved(), void (await first)));
    expect(result.current.shown.size).toBe(0);
  });

  it("says a failure in a toast when the person has left the view", async () => {
    const save = defer();
    const { result, unmount } = renderHook(() => useInstant<string>());
    act(() => void result.current.run("a", "A", () => save.promise).catch(() => {}));
    unmount();
    save.reject(offline());
    await flush();
    expect(currentToasts()).toMatchObject([{ tone: "warning", title: "Your last change wasn’t saved", detail: NET_MESSAGE.offline }]);
  });
});

const task = (over: Partial<TaskDetailDto> = {}) =>
  ({
    id: "t1", title: "Fix the menu", description: null, status: "IN_PROGRESS", priority: "NORMAL", areas: ["CONTENT"], owner: null, ownerRole: null, reviewer: null,
    dueOn: null, blockedReason: null, blockedOn: null, findingKind: null, findingClearedAt: null, url: null, project: null, post: null, actions: ["submitForReview", "markDone"],
    checklist: { done: 0, total: 0 }, checklistItems: [], attachments: [], files: [], viewerIsClient: false, clientVisible: false, ...over,
  }) as unknown as TaskDetailDto;

describe("which task actions show at once", () => {
  it("ticking off and reopening, and nothing that is an approval or that the server may refuse", () => {
    expect(instantTask(task({ blockedReason: "Waiting" }), "markDone")).toMatchObject({ status: "DONE", blockedReason: null });
    expect(instantTask(task({ status: "DONE", actions: ["reopen"] }), "reopen")).toMatchObject({ status: "TODO" });
    const reviewer = { id: "u2", name: "Asha", gone: false, client: false };
    expect(instantTask(task({ reviewer }), "markDone")).toBeNull();
    expect(instantTask(task({ status: "DONE", reviewer, actions: ["reopen"] }), "reopen")).toBeNull();
    expect(instantTask(task({ status: "DONE", findingKind: "SEO", actions: ["reopen"] }), "reopen")).toBeNull();
    expect(instantTask(task({ actions: [] }), "markDone")).toBeNull();
    for (const a of ["approve", "requestChanges", "submitForReview", "cancel", "start", "take", "checkedLive", "block", "unblock"] as const) expect(instantTask(task({ actions: [a] }), a)).toBeNull();
  });
});

describe("the board", () => {
  let server: TaskDetailDto[];
  const column = (name: string) => within(screen.getByRole("region", { name }));
  const move = (title: string, to: string) => fireEvent.change(screen.getByLabelText(`Move “${title}” to`), { target: { value: to } });
  const show = async () => {
    reads = (url) => (url.includes("view=open") ? { tasks: server.filter((t) => t.status !== "DONE"), nextCursor: null } : url.includes("view=done") ? { tasks: server.filter((t) => t.status === "DONE"), nextCursor: null } : undefined);
    render(<TaskBoard base={base} area="" />);
    await settle();
  };
  beforeEach(() => {
    server = [task(), task({ id: "t2", title: "Write the post" })];
  });

  it("moves the card and both counts at once, and an answer with the old state doesn't put it back", async () => {
    await show();
    held = [];
    fireEvent(document, new Event("visibilitychange")); // a poll goes out before the change is saved
    move("Fix the menu", "DONE");
    expect(column("Done").getByText("Fix the menu")).toBeTruthy();
    expect(column("Done").getByText("(1)")).toBeTruthy();
    expect(column("In progress").getByText("(1)")).toBeTruthy();
    expect(writes).toMatchObject([{ method: "POST", body: { action: "markDone" } }]);
    server[0] = task({ status: "DONE", actions: ["reopen"] });
    await answer(writes[0]!, { task: server[0] });
    expect(column("Done").getByText("Fix the menu")).toBeTruthy(); // saved, not read again yet
    await release(); // the old poll, then the fresh reads
    expect(screen.getAllByText("Fix the menu")).toHaveLength(1);
    expect(column("Done").getByText("Fix the menu")).toBeTruthy();
    expect((screen.getByLabelText("Move “Fix the menu” to") as HTMLSelectElement).disabled).toBe(false);
  });

  it("puts back only the refused card, says why, and reads the newer state", async () => {
    await show();
    move("Fix the menu", "DONE");
    move("Write the post", "DONE");
    expect(column("Done").getByText("(2)")).toBeTruthy();
    server[0] = task({ status: "IN_REVIEW", actions: [] });
    await refuse(writes[0]!, conflict("Only an open task can be finished."));
    expect(screen.getByRole("alert").textContent).toContain("Only an open task can be finished.");
    expect(column("In review").getByText("Fix the menu")).toBeTruthy();
    expect(column("Done").getByText("Write the post")).toBeTruthy();
  });

  it("offline: the card goes back with the reason", async () => {
    await show();
    move("Fix the menu", "DONE");
    await refuse(writes[0]!, offline());
    expect(column("In progress").getByText("Fix the menu")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("offline");
  });

  it("a start still waits for the server", async () => {
    server = [task({ status: "TODO", actions: ["start"] })];
    await show();
    move("Fix the menu", "IN_PROGRESS");
    expect(column("To do").getByText("Fix the menu")).toBeTruthy();
  });
});

describe("one task", () => {
  let server: TaskDetailDto;
  const show = async () => {
    reads = (url) => (url.endsWith("/tasks/t1") ? { task: server } : url.endsWith("/tasks/people") ? { people: [], roles: [] } : undefined);
    render(<TaskView base={base} id="t1" perms={["tasks.manage"]} userId="u1" />);
    await settle();
  };
  const line = (id: string, text: string, doneAt: string | null = null) => ({ id, text, doneAt, position: Number(id.slice(1)) }) as unknown as TaskDetailDto["checklistItems"][number];
  const box = (name: string) => screen.getByRole("checkbox", { name }) as HTMLInputElement;
  const badge = (text: string) => screen.queryAllByText(text, { selector: "span" });

  it("shows Done at once, locks the buttons until it is saved, and goes back when refused", async () => {
    server = task();
    await show();
    fireEvent.click(screen.getByRole("button", { name: "Mark done" }));
    expect(badge("Done").length).toBeGreaterThan(0);
    expect((screen.getByRole("button", { name: "Mark done" }) as HTMLButtonElement).disabled).toBe(true);
    server = task({ status: "IN_REVIEW", actions: [] });
    await refuse(writes[0]!, conflict("Only an open task can be finished."));
    expect(badge("Done")).toHaveLength(0);
    expect(badge("In review").length).toBeGreaterThan(0); // the newer state
    expect(screen.getByText("Only an open task can be finished.")).toBeTruthy();
  });

  it("an approval waits: nothing says Done before the server does", async () => {
    server = task({ status: "IN_REVIEW", reviewer: { id: "u1", name: "Me", gone: false, client: false }, actions: ["approve"] });
    await show();
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Approve" }).at(-1)!);
    expect(writes).toMatchObject([{ body: { action: "approve" } }]);
    expect(badge("Done")).toHaveLength(0);
  });

  it("ticks lines at once and one by one, with the count; an older read never unticks a newer tick", async () => {
    server = task({ checklistItems: [line("c1", "Copy"), line("c2", "Photo")], checklist: { done: 0, total: 2 } });
    await show();
    fireEvent.click(box("Copy"));
    expect(box("Copy").checked).toBe(true);
    expect(screen.getByText("Checklist (1 of 2)")).toBeTruthy();
    fireEvent.click(box("Photo"));
    expect(screen.getByText("Checklist (2 of 2)")).toBeTruthy();
    held = [];
    server = { ...server, checklistItems: [line("c1", "Copy", "2026-12-23"), line("c2", "Photo")] };
    await answer(writes[0]!, { item: server.checklistItems[0] });
    server = { ...server, checklistItems: [line("c1", "Copy", "2026-12-23"), line("c2", "Photo", "2026-12-23")] };
    await answer(writes[1]!, { item: server.checklistItems[1] });
    const [first, second] = held;
    held = null;
    await act(async () => (second!.go(), await new Promise((r) => setTimeout(r, 5))));
    await act(async () => (first!.go(), await new Promise((r) => setTimeout(r, 5)))); // the older read lands last
    expect(box("Copy").checked).toBe(true);
    expect(box("Photo").checked).toBe(true);
  });

  it("a refused tick goes back alone, with the reason", async () => {
    server = task({ checklistItems: [line("c1", "Copy"), line("c2", "Photo")], checklist: { done: 0, total: 2 } });
    await show();
    fireEvent.click(box("Copy"));
    fireEvent.click(box("Photo"));
    await refuse(writes[0]!, offline());
    expect(box("Copy").checked).toBe(false);
    expect(box("Photo").checked).toBe(true);
    expect(screen.getByRole("alert").textContent).toBe(NET_MESSAGE.offline);
  });
});

describe("a project", () => {
  it("a milestone's tick shows at once, and goes back when refused", async () => {
    const changed = vi.fn(async () => {});
    render(<Milestones base={base} projectId="p" milestones={[{ id: "m1", title: "Launch", dueOn: "2026-12-30", doneAt: null, position: 0 }] as never} canEdit onChanged={changed} />);
    const box = screen.getByRole("checkbox", { name: /Launch/ }) as HTMLInputElement;
    fireEvent.click(box);
    expect(box.checked).toBe(true);
    await refuse(writes[0]!, conflict("The project is archived."));
    expect(box.checked).toBe(false);
    expect(screen.getByRole("alert").textContent).toBe("The project is archived.");
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("dates and Done show at once; archiving and sharing wait for the server", async () => {
    const project = { id: "p", name: "Launch", description: null, status: "ACTIVE", owner: null, startsOn: null, dueOn: "2026-12-30", campaignId: null, campaign: null, clientVisible: false, progress: { done: 0, total: 0 }, taskCounts: {} } as unknown as WorkProjectDetailDto;
    const saved = vi.fn();
    render(<ProjectHeader base={base} project={project} canManage canAdmin onSaved={saved} />);
    const status = screen.getByLabelText("Status") as HTMLSelectElement;
    const due = screen.getByLabelText("Due") as HTMLInputElement;
    fireEvent.change(due, { target: { value: "2026-12-31" } });
    expect(due.value).toBe("2026-12-31");
    await refuse(writes[0]!, new ApiError(400, "The due day is before the start."));
    expect(due.value).toBe("2026-12-30");
    expect(screen.getByRole("alert").textContent).toBe("The due day is before the start.");
    fireEvent.change(status, { target: { value: "DONE" } });
    expect(status.value).toBe("DONE");
    await answer(writes[1]!, { project: { ...project, status: "DONE" } });
    expect(saved).toHaveBeenCalledTimes(1);
    fireEvent.change(status, { target: { value: "ARCHIVED" } });
    expect(status.value).toBe("ACTIVE");
    await answer(writes[2]!, { project });
    fireEvent.click(screen.getByRole("switch"));
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
  });
});

describe("ideas", () => {
  const idea = (id: string, title: string, status: string) => ({ id, title, summary: "s", angle: "", reason: "r", channels: [], sources: [], products: [], signals: [], status, decision: "RECOMMEND", createdAt: "2026-12-01T00:00:00Z", validUntil: null, snoozedUntil: null, inWorkflow: false });
  let server: ReturnType<typeof idea>[];
  const card = (title: string) => within(screen.getByText(title).closest("li")!);
  const on = (el: ReactElement, features: string[]) => render(<FeaturesProvider features={features as never}>{el}</FeaturesProvider>);
  const facets = { platforms: [], unassigned: 0, shortlisted: 0, shortlistedFree: 0, ideas: 2, tabs: { review: 2, shortlisted: 0, snoozed: 0, planned: 0, history: 0 }, stale: 0 };
  beforeEach(() => {
    server = [idea("i1", "Oak care", "NEW"), idea("i2", "Linen", "NEW")];
    reads = (url) => (url.includes("/opportunities") ? { opportunities: server, nextCursor: null, total: server.length, facets } : undefined);
  });

  for (const features of [["scout-ideas"], []]) {
    it(`the Ideas panel's All: an idea that stays in the list shows its new status at once (flag ${features.length ? "on" : "off"})`, async () => {
      writeIdeasFilter(base, { status: "all", platforms: [] }, "panel");
      on(<IdeasPanel base={base} perms={["content.create"]} onRunScout={() => {}} />, features);
      await settle();
      fireEvent.click(card("Oak care").getByRole("button", { name: "Shortlist" }));
      fireEvent.click(card("Linen").getByRole("button", { name: "Shortlist" }));
      expect(card("Oak care").getByText("Shortlisted")).toBeTruthy();
      expect(card("Linen").getByText("Shortlisted")).toBeTruthy();
      expect(card("Oak care").queryByRole("button", { name: "Shortlist" })).toBeNull();
      expect(writes).toHaveLength(2);
      // The first is refused, with a newer state; the second is saved.
      server = [idea("i1", "Oak care", "DISMISSED"), idea("i2", "Linen", "SHORTLISTED")];
      await refuse(writes[0]!, conflict("Changed since you saw it"));
      expect(card("Oak care").queryByText("Shortlisted")).toBeNull();
      expect(screen.getByRole("alert").textContent).toBe("Changed since you saw it");
      await answer(writes[1]!, { changed: [] });
      expect(card("Linen").getByText("Shortlisted")).toBeTruthy();
      await act(async () => void (await new Promise((r) => setTimeout(r, 750)))); // one read for the burst
      expect(card("Oak care").getByText("Dismissed")).toBeTruthy();
      expect(card("Linen").getByText("Shortlisted")).toBeTruthy();
    });
  }

  it("the Ideas panel's total drops with a card that leaves, and comes back with it", async () => {
    on(<IdeasPanel base={base} perms={["content.create"]} onRunScout={() => {}} />, ["scout-ideas"]);
    await settle();
    fireEvent.click(card("Oak care").getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText("Oak care")).toBeNull();
    expect(screen.getByText("1 idea")).toBeTruthy();
    await refuse(writes[0]!, offline());
    expect(screen.getByText("Oak care")).toBeTruthy();
    expect(screen.getByText("2 ideas")).toBeTruthy();
  });

  it("Scout's list before the redesign: the card, its tab and the counts change at once; Plan goes by the server", async () => {
    on(<ScoutOutputs base={base} workspaceId="w" brandId="b" agent={null} perms={["content.create", "agents.run"]} onOpenPost={() => {}} onRan={() => {}} />, []);
    await settle();
    fireEvent.click(card("Oak care").getByRole("button", { name: "Shortlist" }));
    expect(screen.queryByText("Oak care")).toBeNull(); // out of To review
    expect(screen.getByText(/1 to review · 1 shortlisted/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Plan/ })).toBeNull();
    fireEvent.click(card("Linen").getByRole("button", { name: "Dismiss" }));
    await refuse(writes[1]!, new ApiError(403, "Your role can't change ideas."));
    expect(screen.getByText("Linen")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe("Your role can't change ideas.");
    expect(screen.getByText(/1 to review · 1 shortlisted/)).toBeTruthy();
    server = [idea("i1", "Oak care", "SHORTLISTED"), idea("i2", "Linen", "NEW")];
    await answer(writes[0]!, { changed: [] });
    expect(screen.getByText(/1 to review · 1 shortlisted/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Plan/ })).toBeTruthy();
  });
});
