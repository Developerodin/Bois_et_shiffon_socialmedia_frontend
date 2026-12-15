import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApprovalBar } from "@/components/workspace/approval-bar";

const order = (html: string, texts: string[]) => texts.map((t) => html.indexOf(`>${t}<`));

describe("ApprovalBar", () => {
  it("keeps the order primary, secondary, destructive, then the note", () => {
    const html = renderToStaticMarkup(<ApprovalBar note={<p id="why">Why</p>} destructive={<button>Reject</button>} secondary={<button>Changes</button>} primary={<button>Approve</button>} />);
    const at = order(html, ["Approve", "Changes", "Reject", "Why"]);
    expect(at.every((n) => n > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
  it("adds the note's id to the primary's own ids, once, and to no other button", () => {
    const html = (ids?: string) => renderToStaticMarkup(<ApprovalBar primary={<button aria-describedby={ids}>Approve</button>} secondary={<button>Changes</button>} note={<p id="why">Why</p>} />);
    expect(html("arrived")).toContain('<button aria-describedby="arrived why">Approve</button><button>Changes</button>');
    expect(html("why")).toContain('<button aria-describedby="why">Approve</button>');
    expect(html()).toContain('<button aria-describedby="why">Approve</button>');
  });
  it("leaves the primary as given without a note, and may have none", () => {
    expect(renderToStaticMarkup(<ApprovalBar primary={<button aria-describedby="arrived">Approve</button>} />)).toContain('<button aria-describedby="arrived">Approve</button>');
    expect(renderToStaticMarkup(<ApprovalBar primary={<button>Approve</button>} />)).toContain("<button>Approve</button>");
    expect(renderToStaticMarkup(<ApprovalBar primary={null} secondary={<button>Changes</button>} />)).toContain("<button>Changes</button>");
  });
});
