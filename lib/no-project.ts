import type { ShellResponse } from "@/shared";

const anyOf = new Intl.ListFormat("en-GB", { type: "disjunction" });

/** What somebody who sees no project and can't create one reads: who can help them. Without `noProject` (an older server), no names. */
export function noProjectCopy(noProject: ShellResponse["noProject"]): { title: string; body: string } {
  const ask = noProject?.helpers.length ? `You can ask ${anyOf.format(noProject.helpers)}.` : "Ask a workspace owner or admin.";
  return noProject?.exists
    ? { title: "You’re not in a project yet.", body: `Someone has to add you to one. ${ask} It then appears here.` }
    : { title: "No brand here yet.", body: `Someone has to add your brand’s website first. ${ask} It then appears here.` };
}
