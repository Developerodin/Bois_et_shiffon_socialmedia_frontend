"use client";

import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import { Bar, LoadingArea } from "@/components/ui/skeleton";
import { LoadedSection } from "@/components/settings/shared";
import { useFeatureOn } from "@/components/shell/features";
import { SettingsTab } from "@/components/settings/settings-frame";
import { cn } from "@/lib/utils";

/**
 * What Settings shows while it loads: per tab, its real cards and known words, with grey bars where its data goes. The
 * route (loading.tsx), the board's permissions and the tab's own load all draw the same one, so nothing moves between
 * them. `edit`: the viewer may change things here. Until the permissions arrive it is taken as yes, so for a read-only
 * person the editing parts' place closes when they do.
 */
type Edit = { edit?: boolean };

/** The words known before the data, shared by each tab and its skeleton. */
export const SECTIONS = {
  project: {
    id: "project",
    title: "Project access",
    description: "People working on this project, the invitations waiting, and who reaches it through the workspace.",
    className: "pb-0",
    loadingLabel: "Loading project access",
  },
  members: {
    id: "members",
    title: "Members",
    description: "Everyone in this workspace and their workspace role. The primary owner created the workspace; only they can hand that over.",
    className: "pb-0",
    loadingLabel: "Loading members",
  },
  roles: { id: "roles", title: "Roles", loadingLabel: "Loading roles" },
  invitations: {
    id: "invitations",
    title: "Invitations",
    // In every state, the empty list and a failed load included (owner A5); in the body, so Invite stays on the title line.
    intro: "People you've asked to join the workspace or one of its projects. Pending links can be resent or revoked at any time. To invite someone to one project only, use Project access.",
    className: "pb-0",
    loadingLabel: "Loading invitations",
  },
  connections: {
    id: "connections",
    title: "Connected accounts",
    description: "This brand's own channel accounts. Tokens are stored encrypted and never shown.",
    quiet: true,
    className: "-mx-1 mt-2",
    loadingLabel: "Loading connections",
  },
  languages: {
    id: "languages",
    title: "Languages",
    description: "For this business and everyone on its team. Ideas or documents already written stay as they are; use Translate on them to read them in another language.",
    loadingLabel: "Loading languages",
  },
};
export const ROLES_MANAGE = "People who manage the workspace can change any built-in role except Owner and Admin. Custom roles let you build your own.";
/** The page's line for Time & scheduling (owner, 2026-12-07). PageHeader doesn't show its context line, so the tab shows it. */
export const TIME_INTRO = "Configure your business time zone and the default posting schedule used by your AI agents.";
/** The two Time cards side by side: when, and why, is in TimeZoneTab. */
export const TIME_COLUMNS = "xl:@4xl/time:grid-cols-2 xl:@4xl/time:items-start";
export const ZONE = { id: "time-zone", title: "Business time zone", className: "pt-1" };
export const ZONE_LINE = "Used for the calendar, new posts and agent planning.";
export const SCHEDULE = { id: "posting-schedule", title: "Default posting schedule", className: "pt-1" };
export const SCHEDULE_LINE = "When the Planner dates the posts it plans.";
export const NOTIFICATIONS = { id: "my-notifications", title: "Notifications", description: "Only for you, in every business you work on.", className: "flex flex-col gap-3" };
export const HELP = { id: "help", title: "Help", description: "Something not working? Send our team a message." };

export function ProjectRules() {
  return (
    <ul className="max-w-prose list-disc pl-5 text-sm text-muted-foreground">
      <li>Project access: someone added here sees only this project, with the project role you pick.</li>
      <li>Workspace membership alone shows no project: a Member sees only the projects they are added to.</li>
      <li>Workspace owners and admins reach every project through their workspace role.</li>
    </ul>
  );
}

/** A line of text: `w` is the bar's width, `h` the line's height. */
export const Line = ({ w, h = "h-5" }: { w: string; h?: string }) => (
  <div className={cn("flex min-w-0 items-center", h)}>
    <Bar className={cn(h === "h-4" && "h-2.5", w)} />
  </div>
);

/** A button, menu or field: its outline, with a bar for its words. */
export const Control = ({ className, w = "w-12" }: { className?: string; w?: string }) => (
  <div className={cn("flex h-9 items-center justify-center rounded-control border border-border px-3 pointer-coarse:min-h-11", className)}>
    <Bar className={cn("h-2.5 shrink", w)} />
  </div>
);
export const Field = ({ className, w = "w-24" }: { className?: string; w?: string }) => <Control className={cn("justify-start", className)} w={w} />;

export const Badge = ({ w = "w-16" }: { w?: string }) => <Bar className={cn("h-[22px]", w)} />;

/** A name over a smaller line. */
export const Two = ({ a = "w-40", b = "w-28" }: { a?: string; b?: string }) => (
  <div className="min-w-0">
    <Line w={a} />
    <Line w={b} h="h-4" />
  </div>
);

/** A label (and its hint) over a field. */
export const Labelled = ({ w, hint, className, children }: { w: string; hint?: boolean; className?: string; children: ReactNode }) => (
  <div className={cn("flex flex-col gap-1.5", className)}>
    <Line w={w} />
    {hint ? <Line w="w-72" h="h-4" /> : null}
    {children}
  </div>
);

/** SaveRow. */
const SaveBars = () => (
  <div className="mt-4 flex flex-wrap items-center gap-3">
    <Control className="w-36" w="w-20" />
    <Line w="w-40" h="h-4" />
  </div>
);

/** A list's length isn't known: three rows. */
export const ROWS = [0, 1, 2];

/**
 * ResponsiveTable's two forms as Settings uses it (bare, a table from @3xl): a head and columns, or each row's title over
 * its label / value pairs. The last cell is the actions, whose head is for screen readers only.
 */
function TableBars({ cols, rowClass, cells }: { cols: string; rowClass: string; cells: ReactNode[] }) {
  const last = cells.length - 1;
  return (
    <div className="-mx-5">
      <div className={cn("hidden border-b border-border @3xl/settings:grid", cols)}>
        {cells.map((_, i) => (
          <div key={i} className="px-5 py-3">
            {i < last ? <Line w="w-14" h="h-4" /> : null}
          </div>
        ))}
      </div>
      <div className="divide-y divide-border">
        {ROWS.map((r) => (
          <div key={r} className={cn("grid grid-cols-3 content-start gap-x-4 gap-y-2.5 px-5 py-4 @3xl/settings:gap-0 @3xl/settings:p-0", cols, rowClass)}>
            {cells.map((cell, i) => (
              <div
                key={i}
                className={cn("min-w-0 @3xl/settings:col-span-1 @3xl/settings:block @3xl/settings:px-5 @3xl/settings:py-3", i === 0 && "col-span-full", i === last && "hidden")}
              >
                {i ? (
                  <div className="mb-0.5 @3xl/settings:hidden">
                    <Line w="w-12" h="h-4" />
                  </div>
                ) : null}
                {cell}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function ProjectBars({ edit = true }: Edit) {
  return (
    <>
      {edit ? (
        <div className="flex max-w-3xl flex-col gap-2 pb-4 @2xl/settings:flex-row @2xl/settings:items-end">
          <Labelled w="w-28" className="flex-1">
            <Field w="w-32" />
          </Labelled>
          <Labelled w="w-20">
            <Field className="@2xl/settings:w-32" w="w-14" />
          </Labelled>
          <Control className="@2xl/settings:w-40" w="w-24" />
        </div>
      ) : null}
      <div className="flex flex-col gap-4">
        <ProjectRules />
        {edit ? null : <Line w="w-96" />}
        <div className="flex flex-wrap items-center gap-2">
          <Field className="h-8 max-w-md flex-1 basis-56" />
          <Control className="h-8 w-24" />
        </div>
        <div className="-mx-5">
          <div className="px-5 pb-2 pt-5">
            <Line w="w-24" h="h-[18px]" />
          </div>
          <div className="divide-y divide-border">
            {ROWS.map((r) => (
              // The real rows (measured 2026-12-08): 73 px side by side, 105–121 px stacked.
              <div key={r} className="flex min-h-28 flex-col gap-3 px-5 py-4 @2xl/settings:min-h-[73px] @2xl/settings:flex-row @2xl/settings:items-center @2xl/settings:justify-between">
                <Two b="w-48" />
                {edit ? <Field className="w-36" w="w-14" /> : <Line w="w-16" />}
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function MembersBars({ edit = true }: Edit) {
  return (
    <div className="flex flex-col gap-4">
      {edit ? null : <Line w="w-80" />}
      <div className="flex flex-wrap items-center gap-2">
        <Field className="h-8 flex-1 basis-56" />
        <Control className="h-8 w-24" />
        <Control className="h-8 w-28" w="w-14" />
      </div>
      <Line w="w-20" h="h-4" />
      <TableBars
        cols="@3xl/settings:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_12rem_minmax(0,1.5fr)_6rem]"
        // The real rows (measured 2026-12-08): 69 px in the table, about 157 px as cards.
        rowClass="min-h-40 @3xl/settings:min-h-[69px]"
        cells={[
          <div key="who" className="flex items-center gap-3">
            <Bar className="size-8 rounded-full" />
            <Two />
          </div>,
          <Badge key="status" />,
          edit ? <Field key="role" w="w-14" /> : <Line key="role" w="w-16" />,
          <Two key="active" a="w-24" b="w-20" />,
          edit ? <Bar key="actions" className="ml-auto mt-2.5 size-4" /> : null,
        ]}
      />
    </div>
  );
}

function InvitationsBars() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {/* The six status pills, about as wide as the real ones, so the search field wraps where it will. */}
        <div className="flex min-w-0 max-w-full gap-1 overflow-hidden rounded-control bg-background p-1">
          {["w-9", "w-16", "w-18", "w-16", "w-16", "w-18"].map((w, i) => (
            <div key={i} className="flex h-6 shrink-0 items-center px-3 pointer-coarse:min-h-11">
              <Bar className={cn("h-2.5", w)} />
            </div>
          ))}
        </div>
        <Field className="h-8 flex-1 basis-56" />
      </div>
      <TableBars
        cols="@3xl/settings:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1.5fr)_12rem]"
        // The real rows (measured 2026-12-07): 75 px side by side, about 128 px stacked.
        rowClass="min-h-32 @3xl/settings:min-h-[75px]"
        cells={[
          <Two key="who" a="w-48" b="w-32" />,
          <Badge key="status" />,
          <Two key="sent" a="w-20" b="w-16" />,
          <Line key="ends" w="w-20" />,
          <div key="actions" className="flex justify-end gap-2">
            <Control className="h-8 w-17" w="w-10" />
            <Control className="h-8 w-17" w="w-10" />
          </div>,
        ]}
      />
    </div>
  );
}

function RolesBars({ edit = true }: Edit) {
  return (
    <div className="flex flex-col gap-3">
      <Line w="w-28" />
      <div className="grid gap-3 @3xl/settings:grid-cols-2">
        {ROWS.map((r) => (
          <div key={r} className="flex min-w-0 flex-col gap-3 rounded-xl border border-border p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-x-3">
                  <Bar className="h-3.5 w-20" />
                  <Badge />
                </div>
                <div className="mt-1">
                  <Line w="w-56" />
                </div>
              </div>
              <Line w={edit ? "w-20" : "w-12"} h="h-4" />
            </div>
            <Line w="w-40" />
            <Line w="w-24" h="h-8 pointer-coarse:min-h-11" />
          </div>
        ))}
      </div>
    </div>
  );
}

function ConnectionsBars({ edit = true }: Edit) {
  return (
    <div className="flex flex-col gap-6">
      {[0, 1].map((group) => (
        <div key={group} data-card className="rounded-card border border-card-line bg-card p-5 sm:p-6 lg:p-8">
          <Line w="w-28" h="h-[26px]" />
          <div className="mt-1">
            <Line w="w-80" h="h-[21px]" />
          </div>
          <div className="-mb-5 mt-1 divide-y divide-border">
            {ROWS.map((r) => (
              <div key={r} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-5">
                <div className="flex min-w-0 flex-1 basis-80 gap-3">
                  <Bar className="mt-1 size-4" />
                  <div className="min-w-0 flex-1">
                    <Line w="w-32" h="h-[22px]" />
                    <div className="mt-1">
                      <Line w="w-96" h="h-[21px]" />
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Badge w="w-24" />
                  {edit ? <Control className="h-11 w-28" w="w-14" /> : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function LanguagesBars({ edit = true }: Edit) {
  if (!edit) {
    return (
      <div className="flex flex-col gap-1.5">
        <Line w="w-56" />
        <Line w="w-44" />
        <div className="mt-2.5">
          <Line w="w-96" />
        </div>
      </div>
    );
  }
  return (
    <div className="max-w-xl">
      <div className="flex flex-col gap-4">
        <Labelled w="w-44" hint>
          <Field className="sm:max-w-xs" w="w-16" />
        </Labelled>
        <Labelled w="w-28" hint>
          <Field className="sm:max-w-xs" w="w-16" />
        </Labelled>
      </div>
      <SaveBars />
    </div>
  );
}

/** The bars in the card of each tab that is one LoadedSection. */
export const BARS = {
  project: ProjectBars,
  members: MembersBars,
  roles: RolesBars,
  invitations: InvitationsBars,
  connections: ConnectionsBars,
  languages: LanguagesBars,
};

function ZoneCardSkeleton({ edit = true }: Edit) {
  return (
    <PageSection {...ZONE} actions={<Badge />}>
      <p className="mb-3 text-sm text-muted-foreground">{ZONE_LINE}</p>
      <LoadingArea label="Loading the time zone">
        <div className="@container">
          <div className="grid items-start gap-4 @3xl:grid-cols-2">
            {edit ? (
              <Labelled w="w-28">
                <Field className="h-11" w="w-40" />
              </Labelled>
            ) : null}
            <div className="flex flex-col gap-0.5 rounded-xl bg-muted/60 p-3">
              <Line w="w-32" h="h-6" />
              <Line w="w-24" h="h-4" />
              <Line w="w-40" h="h-6" />
              {/* As long as the clock line of a zone with daylight saving, which takes two lines in a narrow column. */}
              <p className="text-sm">
                <Bar>UTC+01:00 · Clocks change to UTC+02:00 on Sun, 28 Mar 2027</Bar>
              </p>
            </div>
          </div>
        </div>
        {edit ? <SaveBars /> : null}
      </LoadingArea>
    </PageSection>
  );
}

export function ScheduleCardSkeleton({ edit = true }: Edit) {
  return (
    <PageSection {...SCHEDULE} actions={<Badge w="w-28" />}>
      <p className="mb-3 text-sm text-muted-foreground">{SCHEDULE_LINE}</p>
      <LoadingArea label="Loading the posting schedule">
        {edit ? (
          <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
            <Labelled w="w-24" className="min-w-0">
              <div className="flex flex-wrap gap-2">
                {Array.from({ length: 7 }, (_, i) => (
                  <Control key={i} className="h-11 w-13" w="w-6" />
                ))}
              </div>
            </Labelled>
            <Labelled w="w-24">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Field className="h-11 w-24" w="w-10" />
                <Line w="w-32" />
              </div>
            </Labelled>
          </div>
        ) : null}
        <div className="mt-3 flex flex-col gap-1 rounded-xl bg-muted/60 p-3">
          <Line w="w-72" />
          <Line w="w-44" h="h-7" />
        </div>
        {edit ? <SaveBars /> : null}
      </LoadingArea>
    </PageSection>
  );
}

export function TimeSkeleton({ edit }: Edit) {
  return (
    <SettingsTab intro={TIME_INTRO}>
      <div className="@container/time flex flex-col gap-5">
        <div className={cn("grid gap-5", TIME_COLUMNS)}>
          <ZoneCardSkeleton edit={edit} />
          <ScheduleCardSkeleton edit={edit} />
        </div>
      </div>
    </SettingsTab>
  );
}

/** One of My account's switches: its box and its words. */
export const SwitchBars = () => (
  <div className="flex h-5 items-center gap-2.5 pointer-coarse:min-h-11">
    <Bar className="size-4" />
    <Bar className="w-60 shrink" />
  </div>
);

/** With connections to manage (`edit`, as above) there is the failure switch; the digest flag adds its own. */
function AccountSkeleton() {
  const digest = useFeatureOn("digest");
  return (
    <SettingsTab>
      <PageSection {...NOTIFICATIONS}>
        <LoadingArea label="Loading your settings" className="flex flex-col gap-3">
          <SwitchBars />
          {digest ? <SwitchBars /> : null}
        </LoadingArea>
      </PageSection>
      <PageSection {...HELP} actions={<Control className="w-36" w="w-24" />} />
    </SettingsTab>
  );
}

/** A LoadedSection tab before it is known what the viewer may do: `more` holds the place of the header parts that depend on it. */
function card(tab: keyof typeof BARS, more?: { description?: ReactNode; actions?: ReactNode }) {
  const Bars = BARS[tab];
  return (
    <SettingsTab>
      <LoadedSection {...SECTIONS[tab]} {...more} state={{ kind: "loading" }} skeleton={<Bars />} onRetry={() => {}} forbidden={null}>
        {() => null}
      </LoadedSection>
    </SettingsTab>
  );
}

export const TAB_SKELETONS = {
  project: () => card("project"),
  members: () => card("members"),
  roles: () => card("roles", { description: <Bar>{ROLES_MANAGE}</Bar>, actions: <Control className="w-28" w="w-14" /> }),
  invitations: () => card("invitations", { actions: <Control className="w-24" /> }),
  connections: () => card("connections"),
  languages: () => card("languages"),
  timezone: () => <TimeSkeleton />,
  account: () => <AccountSkeleton />,
};
export type TabKey = keyof typeof TAB_SKELETONS;

export const ConnectionsHeader = () => (
  <PageHeader show title="Connections">
    The accounts this business has connected, and what each one lets the agents do.
  </PageHeader>
);

/** The Connections page's route: the same card as the Settings tab, under the page's header. */
export const ConnectionsLoading = () => (
  <div className="flex flex-col gap-6">
    <ConnectionsHeader />
    {TAB_SKELETONS.connections()}
  </div>
);

/** Settings before the permissions arrive: the strip's place (which tabs show isn't known yet), then the tab. */
export function SettingsSkeleton({ tab }: { tab: TabKey }) {
  return (
    <>
      <div aria-hidden="true" className="flex max-w-full gap-1 self-start overflow-hidden rounded-control bg-background p-1">
        {["w-24", "w-16", "w-10", "w-18", "w-20", "w-18", "w-32", "w-20"].map((w, i) => (
          <div key={i} className="flex h-8 shrink-0 items-center px-4 pointer-coarse:min-h-11">
            <Bar className={w} />
          </div>
        ))}
      </div>
      {TAB_SKELETONS[tab]()}
    </>
  );
}

/** The route's loading state. loading.tsx is given no search params, so the tab is read here; unknown or none: the first. */
export function SettingsLoading() {
  const asked = useSearchParams().get("tab") ?? "";
  return (
    <div className="flex flex-col gap-5">
      <SettingsSkeleton tab={Object.hasOwn(TAB_SKELETONS, asked) ? (asked as TabKey) : "project"} />
    </div>
  );
}
