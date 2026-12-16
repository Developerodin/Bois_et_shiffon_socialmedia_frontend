import { CLIENT_KEY, PERMISSIONS } from "@/shared";

/** A module's label, keyed by the catalogue's `category` (a test checks every category has one). */
export const MODULE_LABELS: Record<string, string> = {
  workspace: "Workspace",
  members: "Members",
  roles: "Roles",
  audit: "Audit",
  brands: "Projects",
  voices: "Voices",
  project: "Project",
  agents: "Agents",
  context: "Strategy",
  content: "Content",
  publishing: "Publishing",
  customers: "Customers",
  analytics: "Analytics",
  commercial: "Commercial",
  crm: "CRM",
  ads: "Ads",
  tasks: "Tasks",
};

export const moduleLabel = (category: string) => MODULE_LABELS[category] ?? category;

/** The catalogue's keys grouped by module, in catalogue order. */
const MODULES: { category: string; keys: { key: string; description: string }[] }[] = [];
for (const [key, category, description] of PERMISSIONS) {
  let m = MODULES.find((x) => x.category === category);
  if (!m) MODULES.push((m = { category, keys: [] }));
  m.keys.push({ key, description });
}

/** A key's short verb for summaries: "content.approveDateChange" → "approve date change". */
export function permissionVerb(key: string) {
  return key
    .slice(key.indexOf(".") + 1)
    .replace(/\./g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase();
}

/**
 * One line per module the role touches: "Content: create, approve" or "Tasks: All" when it holds every key of the
 * module. Modules with none are left out. Unknown keys are ignored. The client key isn't needed for "All" (staff roles
 * never hold it) and is named when held.
 */
export function roleSummary(permissions: readonly string[]) {
  const held = new Set(permissions);
  return MODULES.flatMap(({ category, keys }) => {
    const mine = keys.filter((k) => held.has(k.key));
    if (!mine.length) return [];
    const staff = mine.filter((k) => k.key !== CLIENT_KEY);
    const all = staff.length > 0 && staff.length === keys.filter((k) => k.key !== CLIENT_KEY).length;
    const verbs = (all ? mine.filter((k) => k.key === CLIENT_KEY) : mine).map((k) => permissionVerb(k.key));
    return [{ category, label: moduleLabel(category), text: [...(all ? ["All"] : []), ...verbs].join(", ") }];
  });
}

/** Read mode: a role's permissions as descriptions by module, with the raw keys on request. */
export function PermissionGroups({ permissions, showKeys }: { permissions: readonly string[]; showKeys: boolean }) {
  const held = new Set(permissions);
  const modules = MODULES.map((m) => ({ ...m, keys: m.keys.filter((k) => held.has(k.key)) })).filter((m) => m.keys.length);
  if (!modules.length) return <p className="text-sm text-muted-foreground">No permissions</p>;
  return (
    <div className="grid gap-4 @md/settings:grid-cols-2">
      {modules.map((m) => (
        <div key={m.category} className="min-w-0">
          <h4 className="text-xs font-medium text-muted-foreground">{moduleLabel(m.category)}</h4>
          <ul className="mt-1 space-y-1">
            {m.keys.map((k) => (
              <li key={k.key} className="text-sm">
                {k.description}
                {showKeys ? <span className="ml-2 font-mono text-xs text-muted-foreground">{k.key}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

const KEYS = new Set<string>(PERMISSIONS.map(([key]) => key));
const DESCRIPTION = new Map<string, string>(PERMISSIONS.map(([key, , description]) => [key, description]));

/**
 * Why the editor can't give a key, or null. From the editor's workspace permissions (my-permissions without a
 * project), as the server's checks run: holding workspace.manage (an owner) gives anything; otherwise ownership powers
 * never, and nothing you don't hold yourself. The client key needs no holding (nobody holds it; it restricts).
 */
export function cantGiveReason(key: string, mine: ReadonlySet<string>) {
  if (mine.has("workspace.manage") || key === CLIENT_KEY) return null;
  if (key === "workspace.manage") return "Only someone who manages the workspace can give or take this away";
  if (!mine.has(key)) return "You don't have this permission yourself";
  return null;
}

/**
 * The dependency hint (A19, a hint only: nothing ticks itself): a ticked `<group>.<verb>` (verb not `read`) whose
 * `<group>.read` exists and isn't ticked names that key's description.
 */
export function alsoNeeds(key: string, selected: ReadonlySet<string>) {
  const dot = key.lastIndexOf(".");
  if (dot < 0 || key.slice(dot + 1) === "read" || !selected.has(key)) return null;
  const read = `${key.slice(0, dot)}.read`;
  return KEYS.has(read) && !selected.has(read) ? `Also needs: ${DESCRIPTION.get(read)}` : null;
}

/** What a save changes, by module: the keys added and removed, as verbs. Modules with no change are left out. */
export function permissionDiff(before: readonly string[], after: readonly string[]) {
  const was = new Set(before);
  const now = new Set(after);
  return MODULES.flatMap(({ category, keys }) => {
    const added = keys.filter((k) => now.has(k.key) && !was.has(k.key)).map((k) => permissionVerb(k.key));
    const removed = keys.filter((k) => was.has(k.key) && !now.has(k.key)).map((k) => permissionVerb(k.key));
    return added.length || removed.length ? [{ category, label: moduleLabel(category), added, removed }] : [];
  });
}
