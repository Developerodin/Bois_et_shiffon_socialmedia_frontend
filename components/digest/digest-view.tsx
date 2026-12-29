import { Mail } from "lucide-react";
import { DigestLink } from "@/components/digest/digest-link";
import { DIGEST_CARD, DIGEST_HEADING, DIGEST_MATTER, DIGEST_MATTER_BODY, DIGEST_MATTERS, DIGEST_NOTES, DIGEST_TOP, digestFigures } from "@/components/digest/digest-skeleton";
import { OlderWeek } from "@/components/digest/older-week";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";
import { digestCard, NEEDS_ATTENTION, NOTHING_NEEDS_ATTENTION, type DigestCard, type DigestDto } from "@/shared";

type Context = { workspaceId: string; activeBrandId: string | null };

/** A business's week under its title: figures, what needs attention, the small print. Its words are shared/digest-card.ts, the email's own. */
function CardBody({ card, workspaceId, activeBrandId }: { card: DigestCard } & Context) {
  return (
    <>
      <dl className={digestFigures(card.figures.length)}>
        {card.figures.map((f) => (
          <div key={f.label} className="min-w-0 break-words tabular-nums">
            <dt className="text-meta text-muted-foreground">{f.label}</dt>
            <dd className="font-display text-xl font-medium @min-[20rem]/digest:text-2xl">{f.value}</dd>
            {f.move || f.note ? (
              <dd className="text-meta text-muted-foreground">
                {f.move ? <><span className={cn(f.tone && "font-semibold", f.tone === "good" && "text-success-ink", f.tone === "bad" && "text-destructive")}>{f.move}</span> </> : null}
                {f.note}
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
      <h3 className={cn(DIGEST_HEADING, "text-section text-muted-foreground")}>{NEEDS_ATTENTION}</h3>
      {card.matters.length ? (
        <ul className={DIGEST_MATTERS}>
          {card.matters.map((m) => (
            <li key={m.title} className={DIGEST_MATTER}>
              <span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full @min-[40rem]/digest:mt-0", m.urgent ? "bg-destructive" : "bg-warning-ink")} />
              <div className={DIGEST_MATTER_BODY}>
                <div className="min-w-0 flex-1 text-sm break-words tabular-nums">
                  <p className="font-medium"><span className="sr-only">{m.urgent ? "Urgent: " : "Worth a look: "}</span>{m.title}</p>
                  <p className="text-muted-foreground">{m.detail}</p>
                </div>
                <DigestLink workspaceId={workspaceId} brandId={card.brandId} active={card.brandId === activeBrandId} {...m.link} about={m.title} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 pt-1 pb-4 text-sm @min-[40rem]/digest:px-5">{NOTHING_NEEDS_ATTENTION}</p>
      )}
      {card.notes.length ? <p className={DIGEST_NOTES}>{card.notes.join(" ")}</p> : null}
    </>
  );
}

/** The weekly digests as the server sent them (already filtered by what the reader may see now): the newest week open, the older ones closed. */
export function DigestView({ digests, year = new Date().getUTCFullYear(), ...context }: { digests: DigestDto[]; year?: number } & Context) {
  if (!digests.length)
    return <EmptyState icon={Mail} title="No digest yet" description="Your first digest arrives on Monday: last week for each business you work on, as far as your role can see." />;
  // With one business its name is on the open card only.
  const several = new Set(digests.flatMap((d) => d.body.brands.map((b) => b.brandId))).size > 1;
  return (
    <div className="flex flex-col gap-3">
      {digests.map((d, i) => {
        const cards = d.body.brands.map((b) => digestCard(b, { year, older: i > 0 }));
        if (!cards.length)
          return i ? null : <p key={d.id} className="rounded-card border border-dashed border-border px-5 py-6 text-sm text-muted-foreground">Nothing you can still see in the newest week.</p>;
        return cards.map((card) =>
          i ? (
            <OlderWeek key={`${d.id}:${card.brandId}`} title={several ? `${card.brandName}, ${card.dates}` : card.dates} summary={card.summary}>
              <CardBody card={card} {...context} />
            </OlderWeek>
          ) : (
            <article key={`${d.id}:${card.brandId}`} className={DIGEST_CARD}>
              <div className={DIGEST_TOP}>
                <h2 className="min-w-0 font-display text-lg font-medium break-words">{card.brandName}</h2>
                <p className="text-meta text-muted-foreground tabular-nums">{card.dates}</p>
              </div>
              <CardBody card={card} {...context} />
            </article>
          ),
        );
      })}
    </div>
  );
}
