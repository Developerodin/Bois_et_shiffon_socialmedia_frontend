import { fromIdeaTitle } from "@/lib/idea-plan";

/** A search result in words: its title, and for a post found by its idea's name, that idea. */
export function SearchHit({ hit }: { hit: { title: string; idea?: string } }) {
  const idea = fromIdeaTitle({ title: hit.title, opportunity: hit.idea ? { title: hit.idea } : null });
  return (
    <>
      <span className="block truncate">{hit.title}</span>
      {idea && <span className="block truncate text-xs text-muted-foreground">From idea: {idea}</span>}
    </>
  );
}
