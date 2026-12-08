import { PERMISSIONS } from "@/shared";

/** A module's label, keyed by the catalogue's `category` (a test checks every category has one). */
export const MODULE_LABELS: Record<string, string> = {
  workspace: "Workspace",
  members: "Members",
  roles: "Roles",
  audit: "Audit log",
  brands: "Projects",
  voices: "Voices",
  project: "Project",
  agents: "Agents",
  context: "Brand strategy",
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
 * module. Modules with none are left out. Unknown keys are ignored.
 */
export function roleSummary(permissions: readonly string[]) {
  const held = new Set(permissions);
  return MODULES.flatMap(({ category, keys }) => {
    const mine = keys.filter((k) => held.has(k.key));
    if (!mine.length) return [];
    return [{ category, label: moduleLabel(category), text: mine.length === keys.length ? "All" : mine.map((k) => permissionVerb(k.key)).join(", ") }];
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
