import { describe, expect, it } from "vitest";
import { NAV, activeIdFor, agentEntries, navFor, sidebarGroups } from "@/lib/nav";

describe("NAV", () => {
  it("lists the agents in order", () => {
    expect(NAV.filter((e) => e.group === "agent").map((e) => e.id)).toEqual([
      "pace", "wave", "beat", "surge", "drift", "spark", "echo", "hum",
    ]);
  });

  it("marks exactly the unbuilt agents as soon", () => {
    const soon = NAV.filter((e) => e.group === "agent" && e.soon).map((e) => e.id);
    expect(soon).toEqual(["beat", "spark", "echo", "hum"]);
  });

  it("carries no Figma sample content", () => {
    for (const e of NAV) {
      expect(`${e.label} ${e.blurb ?? ""}`).not.toMatch(/Bois|Bunting|Priyanshu/);
    }
  });
});

describe("navFor", () => {
  it("matches the overview exactly", () => {
    expect(navFor("/")).toMatchObject({ activeId: "overview", title: "Overview" });
  });
  it("matches a top-level page", () => {
    expect(navFor("/context")).toMatchObject({ activeId: "context", title: "Business context" });
  });
  it("resolves the agent log and a single agent", () => {
    expect(navFor("/agents")).toMatchObject({ title: "Agent log" });
    expect(navFor("/agents/spark")).toMatchObject({ activeId: "spark", title: "Spark" });
  });
  it("has no entry for the platform admin console, which has its own navigation", () => {
    expect(NAV.some((e) => e.href.startsWith("/admin"))).toBe(false);
  });
  it("does not call an unknown agent the Agent log", () => {
    expect(navFor("/agents/nope")).toEqual({ activeId: null, title: "Page not found" });
  });
  it("falls back to Overview for unknown paths", () => {
    expect(navFor("/totally/unknown")).toEqual({ activeId: null, title: "Overview" });
  });
  it("titles the Performance report page over Pace, and keeps the pages that left the sidebar titled", () => {
    expect(navFor("/ads")).toMatchObject({ activeId: "ads", title: "Performance report" });
    expect(NAV.find((e) => e.id === "ads")).toMatchObject({ href: "/ads", group: "page", feature: "ads", perm: ["ads.read"] });
    expect(navFor("/context").title).toBe("Business context");
    expect(navFor("/products").title).toBe("Products");
    expect(navFor("/connections").title).toBe("Connections");
    for (const id of ["context", "products", "connections", "website", "seo"]) expect(NAV.find((e) => e.id === id)?.group).toBe("page");
  });
  it("keeps the Growth reports page over Surge", () => {
    expect(navFor("/performance").activeId).toBe("performance");
  });
  it("ignores the query string", () => {
    expect(navFor("/performance?x=1").title).toBe("Growth reports");
  });
  it("keeps only Agent log and Settings in the account menu's list (owner, 2026-12-14: Wave and Surge reach the other two)", () => {
    expect(NAV.filter((e) => e.group === "more").map((e) => e.id)).toEqual(["agent-log", "settings"]);
  });

  it("opens the Content calendar from Wave and titles it, and keeps Social & Content's title", () => {
    expect(NAV.find((e) => e.id === "wave")?.href).toBe("/calendar");
    expect(NAV.find((e) => e.id === "social")).toMatchObject({ href: "/social", group: "page", perm: ["brand.read"] });
    expect(navFor("/social")).toMatchObject({ activeId: "social", title: "Social & Content" });
    expect(NAV.find((e) => e.id === "calendar")).toMatchObject({ href: "/calendar", group: "page", perm: ["brand.read"] });
    expect(navFor("/calendar")).toMatchObject({ activeId: "calendar", title: "Content calendar" });
  });
  it("titles the Competitors page over Drift, which links to it", () => {
    expect(NAV.find((e) => e.id === "drift")?.href).toBe("/competitors");
    expect(navFor("/competitors")).toMatchObject({ activeId: "competitors", title: "Competitors" });
  });
  it("declares that the Competitors page needs brand.read", () => {
    expect(NAV.find((e) => e.id === "competitors")?.perm).toEqual(["brand.read"]);
  });
});

const ids = (g: { entries: { id: string }[] }) => g.entries.map((e) => e.id);

describe("sidebarGroups", () => {
  it("shows only the main list with no flags", () => {
    const g = sidebarGroups([]);
    expect(g.map((x) => x.id)).toEqual(["main"]);
    expect(g[0].label).toBeNull();
    expect(ids(g[0])).toEqual(["overview"]);
  });

  it("lists only the Overview in the main list, plus Automations and Blog where flagged, for every flag and role", () => {
    const flags = ["tasks", "automations", "blog", "inbox", "ads", "sales", "crm"] as const;
    for (const perms of [undefined, [], ["brand.read"], ["agents.read", "tasks.read", "inbox.read", "integrations.manage", "ads.read"]]) {
      expect(ids(sidebarGroups([...flags], perms)[0])).toEqual(["overview", "automations", "blog"]);
      expect(ids(sidebarGroups([], perms)[0])).toEqual(["overview"]);
    }
  });

  it("adds Create when one of its features is on", () => {
    const g = sidebarGroups(["reels"]);
    expect(g.map((x) => x.id)).toEqual(["main", "create"]);
    expect(g[1].label).toBe("Create");
    expect(ids(g[1])).toEqual(["reels"]);
  });

  it("adds Customers and Automations", () => {
    const g = sidebarGroups(["inbox", "automations"]);
    expect(g.map((x) => x.id)).toEqual(["main", "customers"]);
    expect(ids(g[0]).at(-1)).toBe("automations");
    expect(g[1].label).toBe("Customers");
    expect(ids(g[1])).toEqual(["inbox"]);
  });

  it("leaves out the Inbox for a role without inbox.read (a client reviewer)", () => {
    const g = sidebarGroups(["inbox"], ["brand.read", "analytics.read", "content.approve", "content.download"]);
    expect(g.map((x) => x.id)).toEqual(["main"]);
    expect(ids(sidebarGroups(["inbox"], ["brand.read", "inbox.read"])[1])).toEqual(["inbox"]);
  });

  it("lists Reviews under Customers with the reviews flag and inbox.read", () => {
    expect(ids(sidebarGroups(["reviews"], ["brand.read", "inbox.read"])[1])).toEqual(["reviews"]);
    expect(sidebarGroups(["reviews"], ["brand.read", "analytics.read"]).map((x) => x.id)).toEqual(["main"]);
    expect(sidebarGroups([], ["brand.read", "inbox.read"]).map((x) => x.id)).toEqual(["main"]);
    expect(navFor("/reviews").title).toBe("Reviews");
  });

  it("gates Studio on stories", () => {
    expect(ids(sidebarGroups(["stories"])[1])).toEqual(["studio"]);
  });

  it("flags every Create and Customers entry", () => {
    for (const e of NAV.filter((x) => x.group === "create" || x.group === "customers")) {
      expect(e.feature).toBeDefined();
    }
  });
});

describe("navFor, coming routes", () => {
  it("names the new routes", () => {
    expect(navFor("/studio").title).toBe("Studio");
    expect(navFor("/reels/abc")).toMatchObject({ activeId: "reels", title: "Reels" });
    expect(navFor("/inbox").title).toBe("Inbox");
    expect(navFor("/library").title).toBe("Brand & photos");
    expect(navFor("/photoshoot").title).toBe("Photoshoot");
    expect(navFor("/automations").title).toBe("Automations");
  });
});

describe("tasks nav", () => {
  it("turns the Beat slot into Projects & tasks only with the flag and tasks.read", () => {
    const beat = (f: Parameters<typeof agentEntries>[0], p?: string[]) => agentEntries(f, p).find((e) => e.id === "beat");
    expect(beat([])).toMatchObject({ href: "/agents/beat", soon: true });
    expect(beat(["tasks"], ["brand.read"])).toMatchObject({ href: "/agents/beat", soon: true });
    expect(beat(["tasks"], ["tasks.read"])).toMatchObject({ href: "/tasks", role: "Projects & tasks", soon: false });
  });

  it("keeps Website and Performance tasks out of the sidebar (Beat's page has the Area switch), and titles /tasks", () => {
    expect(ids(sidebarGroups(["tasks"], ["brand.read", "tasks.read"])[0])).not.toContain("website");
    expect(ids(sidebarGroups(["tasks"], ["brand.read", "tasks.read"])[0])).not.toContain("seo");
    expect(sidebarGroups(["tasks"], ["tasks.read"]).flatMap(ids)).not.toContain("tasks");
    expect(NAV.find((e) => e.id === "tasks")?.group).not.toBe("more");
    expect(navFor("/tasks").title).toBe("Projects & tasks");
    expect(NAV.find((e) => e.id === "seo")).toMatchObject({ label: "Performance tasks", href: "/tasks?area=seo&view=open" });
  });
  it("titles /projects and a project page Projects without listing it", () => {
    expect(navFor("/projects").title).toBe("Projects");
    expect(navFor("/projects/p1").title).toBe("Projects");
    expect(sidebarGroups(["tasks"], ["tasks.read"]).flatMap(ids)).not.toContain("projects");
  });
});

describe("agent slots", () => {
  const slot = (id: string, f: Parameters<typeof agentEntries>[0], p?: string[]) => agentEntries(f, p).find((e) => e.id === id);

  it("has no Pulse (Finance) slot, with or without the sales flag and crm.read (owner, 2026-12-14)", () => {
    expect(slot("pulse", ["sales"], ["crm.read"])).toBeUndefined();
    expect(slot("pulse", ["sales"], undefined)).toBeUndefined();
    expect(NAV.some((e) => e.id === "pulse" || e.role === "Finance")).toBe(false);
  });

  it("shows Pace, to the Performance report, only with the ads flag and ads.read", () => {
    expect(slot("pace", ["ads"], ["ads.read"])).toMatchObject({ href: "/ads", role: "Performance report", label: "Pace" });
    expect(slot("pace", ["ads"], ["ads.read"])?.soon).toBeFalsy();
    expect(slot("pace", ["ads"], undefined)).toMatchObject({ href: "/ads" });
    expect(slot("pace", ["ads"], ["brand.read"])).toBeUndefined();
    expect(slot("pace", [], ["ads.read"])).toBeUndefined();
    // Only Pace is ever left out: the other agents are listed for everyone.
    expect(agentEntries([], []).map((e) => e.id)).toEqual(["wave", "beat", "surge", "drift", "spark", "echo", "hum"]);
  });

  it("calls Wave the Content calendar and Surge the Growth report", () => {
    expect(slot("wave", [], [])).toMatchObject({ role: "Content calendar", href: "/calendar" });
    expect(slot("surge", [], [])).toMatchObject({ role: "Growth report", href: "/performance" });
  });

  it("turns Spark into /crm with the crm flag and either crm.manage or inbox.read", () => {
    expect(slot("spark", ["crm"], ["crm.manage"])).toMatchObject({ href: "/crm", soon: false });
    expect(slot("spark", ["crm"], ["inbox.read"])).toMatchObject({ href: "/crm", soon: false });
    expect(slot("spark", ["crm"], ["brand.read"])).toMatchObject({ href: "/agents/spark", soon: true });
  });

  it("turns Hum into Settings' Members tab with members.read in the workspace, no flag needed", () => {
    const hum = (perms: string[] | undefined, workspacePerms: string[] | undefined) =>
      agentEntries([], perms, workspacePerms).find((e) => e.id === "hum");
    expect(hum(["brand.read"], ["members.read"])).toMatchObject({ href: "/settings?tab=members", role: "Admin & access", soon: false });
    // No business picked: no business permissions, but the workspace's members.read still opens Members.
    expect(hum([], ["members.read"])).toMatchObject({ href: "/settings?tab=members", soon: false });
    expect(hum(["members.read"], ["brand.read"])).toMatchObject({ href: "/agents/hum", soon: true });
    expect(hum(undefined, undefined)).toMatchObject({ href: "/settings?tab=members", soon: false });
  });

  it("keeps Echo coming soon: there is no web inbox page", () => {
    expect(slot("echo", ["inbox"], ["inbox.read"])).toMatchObject({ soon: true });
  });

  it("resolves /settings and /performance to their pages in navFor, ignoring the tab query", () => {
    expect(navFor("/settings").activeId).toBe("settings");
    expect(navFor("/performance?tab=sales").activeId).toBe("performance");
  });
});

describe("activeIdFor", () => {
  const ALL_FLAGS = ["tasks", "crm", "sales", "inbox", "ads"] as const;
  const ALL_PERMS = ["tasks.read", "crm.manage", "crm.read", "inbox.read", "members.read", "ads.read"];
  const at = (href: string, live: ReadonlySet<string>) => {
    const u = new URL(href, "http://x");
    return activeIdFor(u.pathname, u.searchParams, live);
  };

  it("selects every live agent that points at a page, a tab or a panel on its own href", () => {
    const entries = agentEntries([...ALL_FLAGS], ALL_PERMS, ALL_PERMS);
    const live = new Set(entries.filter((e) => !e.soon).map((e) => e.id));
    const pointing = entries.filter((e) => !e.soon && !e.href.startsWith("/agents/"));
    expect(pointing.map((e) => e.id).sort()).toEqual(["beat", "drift", "hum", "pace", "spark", "surge", "wave"]);
    for (const e of pointing) expect(at(e.href, live), e.href).toBe(e.id);
  });

  it("selects Wave on the Content calendar page, and no longer on the Overview's old ?panel=content", () => {
    expect(at("/calendar", new Set())).toBe("wave");
    expect(at("/calendar?post=p1&cf_need=week", new Set())).toBe("wave");
    expect(at("/social", new Set())).toBe("wave");
    expect(at("/calendar?cf_channel=meta", new Set())).toBe("wave");
    expect(at("/?panel=content", new Set())).toBe("overview");
  });

  it("selects Drift on the Competitors page, and no longer on the Overview's old ?panel=competitors", () => {
    expect(at("/competitors", new Set())).toBe("drift");
    expect(at("/competitors/c1?view=catalogue", new Set())).toBe("drift");
    expect(at("/?panel=competitors", new Set())).toBe("overview");
  });

  it("selects Pace on /ads, Surge on every /performance tab, and Beat on every /tasks area", () => {
    const live = new Set(["pace", "beat", "surge"]);
    expect(at("/ads?tab=ads&campaign=META.1", live)).toBe("pace");
    for (const tab of ["", "?tab=search", "?tab=sales", "?tab=posts", "?tab=website"]) expect(at(`/performance${tab}`, live)).toBe("surge");
    for (const q of ["", "?area=website&view=open", "?area=seo&view=open"]) expect(at(`/tasks${q}`, live)).toBe("beat");
  });

  it("selects Surge on the Sales tab, and falls back to the page while Hum is not live", () => {
    expect(at("/performance?tab=sales", new Set(["pulse"]))).toBe("surge");
    expect(at("/settings?tab=members", new Set())).toBe("settings");
  });
});
