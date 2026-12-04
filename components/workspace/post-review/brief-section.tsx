"use client";

/** The brief fields the post view reads (the workflow's Brief writer, or "written by hand" in New post). */
export type Brief = { goal?: string; audience?: string; keyMessage?: string; products?: string[]; cta?: string; visual?: string; questions?: string[]; angle?: string; written?: boolean };

/** The post's brief in the review drawer. */
export function BriefSection({ brief }: { brief: Brief }) {
  return (
    <section aria-labelledby="brief-h" className="border-t border-border pt-5">
      <h2 id="brief-h" className="text-sm font-semibold">Brief</h2>
      {brief.keyMessage ? (
        <dl className="mt-3 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[8rem_1fr]">
          {(
            [
              ["Goal", brief.goal],
              ["Audience", brief.audience],
              ["Message", brief.keyMessage],
              ["Products", brief.products?.length ? brief.products.join(", ") : "None named (team to choose)"],
              ["Ask", brief.cta],
              ["Visual", brief.visual],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
          {brief.questions?.length ? (
            <div className="contents">
              <dt className="text-muted-foreground">Questions</dt>
              <dd>
                <ul className="list-disc pl-4">{brief.questions.map((q) => <li key={q}>{q}</li>)}</ul>
              </dd>
            </div>
          ) : null}
        </dl>
      ) : brief.written ? (
        <p className="mt-2 text-sm text-muted-foreground">None: written by hand in New post.</p>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">Angle: {brief.angle?.trim().replace(/[.\s]+$/, "") || "-"}. The Brief writer hasn&rsquo;t written the brief yet.</p>
      )}
    </section>
  );
}
