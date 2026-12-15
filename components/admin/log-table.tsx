import type { AdminLogRow as LogRow, LogKind } from "@/shared";
import { Ago, Empty, Money, Table, type Fx } from "@/components/admin/ui";
import { StatusBadge } from "@/components/ui/status-badge";
import { actionWords, typeWords } from "@/lib/audit-words";

const COMPACT = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const CALL_STATUS: Record<string, string> = { SUCCEEDED: "succeeded", FAILED: "failed", ESCALATED: "asked again", FELL_BACK: "used a backup" };
const str = (v: unknown) => (typeof v === "string" ? v : "");
/** A kind-specific field of a log row (each kind carries its own: action, agent, status…). */
const f = (r: LogRow, key: string) => (r as Record<string, unknown>)[key];
const n = (r: LogRow, key: string) => (typeof f(r, key) === "number" ? (f(r, key) as number) : null);

/** Internal ids are long: the last 6 characters, the full id on hover. */
const ShortId = ({ id }: { id: string }) => (
  <span className="font-mono text-xs text-muted-foreground" title={id}>
    …{id.slice(-6)}
  </span>
);

type Pick = (workspaceId: string) => string;

/**
 * A row's `error` or `message`. It can quote a customer's content, so the platform-wide log holds it back until a
 * workspace is picked, which records the opening. A plain link, so nothing is opened ahead of the click.
 */
function RowText({ row, field, className, pick }: { row: LogRow; field: "error" | "message"; className: string; pick?: Pick }) {
  const text = str(f(row, field));
  if (text) return <span className={className} title={field === "error" ? text : undefined}>{text}</span>;
  if (!row.textHidden) return field === "error" ? <Empty /> : null;
  if (!row.workspaceId || !pick) return <span className="text-xs text-muted-foreground">Text not shown</span>;
  return (
    <a href={pick(row.workspaceId)} className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:inline-block pointer-coarse:py-3">
      Pick the workspace to see it
    </a>
  );
}

const ERROR_TEXT = "line-clamp-2 max-w-xs text-xs text-destructive";

/** One page of a log. `platform`: rows from every workspace, so a Workspace column is shown. `bare`: an audit log inside a card. `words`: an audit log in plain words, its codes on hover. `pick`: this view narrowed to a workspace, for rows whose text is held back. */
export function LogTable({ kind, rows, fx, platform, bare, words, pick }: { kind: LogKind; rows: LogRow[]; fx: Fx; platform?: boolean; bare?: boolean; words?: boolean; pick?: Pick }) {
  const ws = (r: LogRow) => (platform ? [r.workspace ?? <span key="ws" className="text-muted-foreground">platform</span>] : []);
  const wsHead = platform ? ["Workspace"] : [];
  const project = (r: LogRow) => r.brand ?? <Empty key="p" />;

  if (kind === "audit") {
    return (
      <Table
        wide={platform}
        bare={bare}
        head={["When", "Who", "Action", "On", ...wsHead, "Project"]}
        empty="Nothing recorded."
        rows={rows.map((r) => [
          <Ago key="w" at={r.at} />,
          r.who ?? <span key="s" className="text-muted-foreground">system</span>,
          words ? (
            <span key="a" title={str(f(r, "action"))}>{actionWords(str(f(r, "action")))}</span>
          ) : (
            <span key="a" className="font-mono text-xs">{str(f(r, "action"))}</span>
          ),
          <span key="e" className="@3xl:whitespace-nowrap">
            {words ? <span title={str(f(r, "entityType"))}>{typeWords(str(f(r, "entityType")))}</span> : str(f(r, "entityType"))} <ShortId id={str(f(r, "entityId"))} />
          </span>,
          ...ws(r),
          project(r),
        ])}
      />
    );
  }
  if (kind === "runs") {
    return (
      <Table
        wide
        head={["When", "Agent", ...wsHead, "Project", "Started by", "Status", "Took", "Error"]}
        numeric={[platform ? 6 : 5]}
        empty="No runs."
        rows={rows.map((r) => [
          <Ago key="w" at={r.at} />,
          str(f(r, "agent")),
          ...ws(r),
          project(r),
          r.who ?? <span key="t" className="text-muted-foreground">{str(f(r, "trigger"))}</span>,
          <StatusBadge key="s" status={str(f(r, "status"))}>{str(f(r, "status")).toLowerCase()}</StatusBadge>,
          n(r, "seconds") !== null ? `${n(r, "seconds")} s` : <Empty key="d" />,
          <RowText key="e" row={r} field="error" className={ERROR_TEXT} pick={pick} />,
        ])}
      />
    );
  }
  if (kind === "events") {
    return (
      <Table
        head={["When", "Agent", ...wsHead, "Project", "Level", "Message"]}
        empty="No lines."
        rows={rows.map((r) => [
          <Ago key="w" at={r.at} />,
          str(f(r, "agent")),
          ...ws(r),
          project(r),
          <StatusBadge key="l" status={str(f(r, "level"))}>{str(f(r, "level")).toLowerCase()}</StatusBadge>,
          <RowText key="m" row={r} field="message" className="block max-w-prose" pick={pick} />,
        ])}
      />
    );
  }
  return (
    <Table
      wide
      head={["When", "Task", ...wsHead, "Model", "Status", "Checks", "Tokens", "Time", "Cost"]}
      numeric={platform ? [6, 7, 8] : [5, 6, 7]}
      empty="No AI calls."
      rows={rows.map((r) => [
        <Ago key="w" at={r.at} />,
        <div key="t">
          <span className="font-mono text-xs">{str(f(r, "task"))}</span>
          {r.brand ? <p className="text-xs text-muted-foreground">{r.brand}</p> : null}
        </div>,
        ...ws(r),
        <span key="m" className="whitespace-nowrap font-mono text-xs">
          {str(f(r, "model"))}
          {f(r, "tier") ? <span className="text-muted-foreground"> · {str(f(r, "tier"))}</span> : null}
        </span>,
        <div key="s" className="flex flex-col items-start gap-1">
          <StatusBadge status={str(f(r, "status"))}>{CALL_STATUS[str(f(r, "status"))] ?? str(f(r, "status")).toLowerCase()}</StatusBadge>
          {f(r, "error") || r.textHidden ? <RowText row={r} field="error" className={ERROR_TEXT} pick={pick} /> : null}
        </div>,
        f(r, "checks") === null || f(r, "checks") === undefined ? <Empty key="c" /> : <StatusBadge key="c" tone={f(r, "checks") ? "good" : "warn"}>{f(r, "checks") ? "passed" : "flagged"}</StatusBadge>,
        n(r, "tokens") ? COMPACT.format(n(r, "tokens")!) : <Empty key="k" />,
        n(r, "ms") !== null ? `${(n(r, "ms")! / 1000).toFixed(1)} s` : <Empty key="ms" />,
        n(r, "usd") !== null ? <Money key="u" usd={n(r, "usd")!} fx={fx} /> : <Empty key="u" />,
      ])}
    />
  );
}
