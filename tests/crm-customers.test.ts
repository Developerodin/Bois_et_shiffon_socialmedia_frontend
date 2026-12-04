import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ConversationRow } from "@/shared";
import { identityConflict } from "@/components/crm/api";
import { crmAccess, crmHref } from "@/components/crm/crm-link";
import { crmTabs, defaultCrmTab } from "@/components/crm/crm-tabs";
import { CustomerConversations, CustomerQuotes, draftOf, fieldsBody } from "@/components/crm/customers/customer-page";
import { CompaniesView, CompanyErase, companyBody, companyDraft, customersLabel, linkedCompany, websiteProblem } from "@/components/crm/customers/companies";
import { ERASE_COMPANY } from "@/components/crm/customers/customer-admin";
import { ownerOptions } from "@/components/crm/customers/people";
import { searchTerm } from "@/components/crm/customers/search";
import { ApiError } from "@/components/settings/api";
import { agentEntries } from "@/lib/nav";

const html = (el: ReturnType<typeof createElement>) => renderToStaticMarkup(el);

describe("the /crm tabs", () => {
  it("shows each tab by its key", () => {
    const tabs = (perms: string[]) => crmTabs(crmAccess(perms, []));
    expect(tabs(["brand.read", "crm.manage"])).toEqual(["customers", "pipeline", "quotes"]);
    expect(tabs(["brand.read", "crm.manage", "inbox.read"])).toEqual(["follow-ups", "customers", "pipeline", "quotes"]);
    expect(tabs(["brand.read", "inbox.read"])).toEqual(["follow-ups"]);
    expect(tabs(["brand.read", "crm.read"])).toEqual([]);
  });

  it("erases and exports only with crm.manage and members.manage in the workspace", () => {
    expect(crmAccess(["crm.manage"], ["members.manage"])).toEqual({ manage: true, inbox: false, admin: true, draft: false });
    expect(crmAccess(["crm.manage"], ["members.read"]).admin).toBe(false);
    expect(crmAccess(["inbox.read"], ["members.manage"]).admin).toBe(false);
  });

  it("opens Customers for crm.manage, whatever else the role holds", () => {
    expect(defaultCrmTab(["follow-ups", "customers", "pipeline", "quotes"])).toBe("customers");
    expect(defaultCrmTab(["follow-ups"])).toBe("follow-ups");
    expect(defaultCrmTab([])).toBeNull();
  });

  it("links between tabs with what to open", () => {
    expect(crmHref("customers", { customer: "c 1" })).toBe("/crm?tab=customers&customer=c+1");
    expect(crmHref("quotes")).toBe("/crm?tab=quotes");
  });
});

describe("Sales & CRM in the nav", () => {
  const spark = (perms: string[]) => agentEntries(["crm"], perms).find((e) => e.id === "spark");
  it("opens /crm for either key, and not without one", () => {
    expect(spark(["crm.manage"])).toMatchObject({ href: "/crm", soon: false });
    expect(spark(["inbox.read"])).toMatchObject({ href: "/crm", soon: false });
    expect(spark(["brand.read"])).toMatchObject({ href: "/agents/spark", soon: true });
  });
});

describe("customer search", () => {
  it("waits for 2 characters, not counting spaces at the ends", () => {
    expect(searchTerm("")).toBeNull();
    expect(searchTerm("j")).toBeNull();
    expect(searchTerm(" j ")).toBeNull();
    expect(searchTerm(" je ")).toBe("je");
    expect(searchTerm("Jeanne")).toBe("Jeanne");
  });
});

describe("a contact detail already on another customer", () => {
  it("names the customer who has it, when the server does", () => {
    const e = new ApiError(409, "Another customer already has this contact detail", "crm.identityTaken", { code: "crm.identityTaken", customerId: "c9", customerName: "Jeanne Martin" });
    expect(identityConflict(e)).toEqual({ message: "Another customer already has this contact detail", customerId: "c9", customerName: "Jeanne Martin" });
  });
  it("keeps the message alone when the server names nobody (a race on the unique index)", () => {
    expect(identityConflict(new ApiError(409, "Another customer already has this contact detail", "crm.identityTaken", {}))).toEqual({ message: "Another customer already has this contact detail", customerId: null, customerName: null });
  });
  it("is not any other error", () => {
    expect(identityConflict(new ApiError(409, "Changed", "crm.changed"))).toBeNull();
    expect(identityConflict(new Error("x"))).toBeNull();
  });
});

describe("a customer's page", () => {
  it("sends cleared fields as null and the name trimmed", () => {
    expect(fieldsBody({ ...draftOf(), displayName: "  Jeanne ", role: " ", nextActionDue: "2026-12-01" })).toEqual({
      displayName: "Jeanne", role: null, language: null, companyId: null, ownerId: null, nextAction: null, nextActionDue: "2026-12-01",
    });
  });

  it("says who sees conversations when the role can't", () => {
    expect(html(createElement(CustomerConversations, { conversations: null, zones: { brand: "UTC", viewer: "UTC" } }))).toContain("Conversations are visible to the inbox team");
    const c: ConversationRow = {
      id: "v1", channel: "LOGGED", subject: "Sofa delivery", customer: null, ownerId: null, nextAction: null, nextActionDue: null,
      lastMessageAt: "2026-11-20T10:00:00Z", lastFromCustomer: true, waitingSince: null, closedAt: null, updatedAt: "2026-11-20T10:00:00Z", state: "NEEDS_REPLY", overdue: true,
    };
    const out = html(createElement(CustomerConversations, { conversations: [c], zones: { brand: "UTC", viewer: "UTC" } }));
    expect(out).toContain("Sofa delivery");
    expect(out).toContain("20 Nov 2026");
    // The brand's day, not UTC's: 10:00 UTC on 20 Nov is already 21 Nov at UTC+14.
    expect(html(createElement(CustomerConversations, { conversations: [c], zones: { brand: "Pacific/Kiritimati", viewer: "UTC" } }))).toContain("21 Nov 2026");
    expect(out).toContain("Needs reply");
    expect(out).toContain("Overdue");
    expect(out).not.toContain("visible to the inbox team");
  });

  it("links each quote to the Quotes tab", () => {
    const out = html(createElement(CustomerQuotes, { quotes: [{ id: "q1", number: "Q-0042", status: "SENT", total: "1872.00", currency: "EUR", updatedAt: "2026-11-24T10:00:00Z" }] }));
    expect(out).toContain('href="/crm?tab=quotes&amp;quote=q1"');
    expect(out).toContain("Invoice sent");
  });

  it("lists each person once as an owner, by name", () => {
    const owners = ownerOptions({
      viaWorkspace: [{ userId: "u2", name: null, role: "Owner" }, { userId: "u1", name: "Zoé", role: "Admin" }],
      people: [{ id: "g1", userId: "u2", name: "Anna", role: { id: "r1", name: "Manager" } }],
    });
    expect(owners).toEqual([{ id: "u2", name: "Anna" }, { id: "u1", name: "Zoé" }]);
  });
});

describe("a company", () => {
  const company = { id: "co1", name: "Studio Lin", website: null, ownerId: null, customers: 2, createdAt: "2026-11-20T10:00:00Z", updatedAt: "2026-11-20T10:00:00Z" };

  it("sends its fields trimmed, an empty website or owner as none", () => {
    expect(companyBody({ ...companyDraft(company), name: "  Studio Lin  ", website: "  " })).toEqual({ name: "Studio Lin", website: null, ownerId: null });
    expect(companyBody({ name: "Studio Lin", website: " https://lin.studio ", ownerId: "u1" })).toEqual({ name: "Studio Lin", website: "https://lin.studio", ownerId: "u1" });
  });

  it("takes only an http or https website, as the server does", () => {
    expect(websiteProblem("")).toBeNull();
    expect(websiteProblem("https://lin.studio")).toBeNull();
    expect(websiteProblem("http://lin.studio/about")).toBeNull();
    expect(websiteProblem("lin.studio")).toBe("A website starts with http:// or https://");
    expect(websiteProblem("ftp://lin.studio")).toBe("A website starts with http:// or https://");
  });

  it("counts its customers", () => {
    expect(customersLabel(0)).toBe("0 customers");
    expect(customersLabel(1)).toBe("1 customer");
    expect(customersLabel(1200)).toBe("1,200 customers");
  });

  const view = (companies: (typeof company)[], creating: boolean) =>
    html(
      createElement(CompaniesView, {
        w: "w",
        b: "b",
        companies,
        failed: false,
        onRetry() {},
        owners: [],
        admin: false,
        creating,
        linked: null,
        onLinked() {},
        onCancelCreate() {},
        onCreated() {},
        onSaved() {},
        onErased() {},
        onOpenCustomer() {},
      }),
    );

  it("offers New company on an empty list, and its form even when there are none yet", () => {
    expect(view([], false)).toContain("Add one with New company above");
    const form = view([], true);
    expect(form).toContain("New company");
    expect(form).toContain("Add company");
    expect(form).not.toContain("No companies yet");
    expect(view([company], true)).toContain("Studio Lin");
  });

  it("opens from a ?company= link only when it is in the list; else the list shows", () => {
    expect(crmHref("customers", { company: "co1" })).toBe("/crm?tab=customers&company=co1");
    expect(linkedCompany([company], "co1")).toBe("co1");
    expect(linkedCompany([company], "another-business")).toBeNull();
    expect(linkedCompany([company], null)).toBeNull();
    expect(linkedCompany(null, "co1")).toBeNull();
  });

  it("offers Erase only to owners and admins", () => {
    const erase = (admin: boolean) => html(createElement(CompanyErase, { w: "w", b: "b", company, admin, onErased() {} }));
    expect(erase(true)).toContain("Erase this company");
    expect(erase(false)).not.toContain("Erase this company");
    expect(erase(false)).toBe("");
  });

  it("says plainly what erasing it does to its customers and deals", () => {
    expect(ERASE_COMPANY).toContain("Its customers stay, without the company.");
    expect(ERASE_COMPANY).toContain("Its deals stay");
    expect(ERASE_COMPANY).toContain("can't be undone");
  });
});
