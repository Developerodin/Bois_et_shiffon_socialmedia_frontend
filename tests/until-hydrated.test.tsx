import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ hydrated: false }));
vi.mock("@/lib/media-query", () => ({ useHydrated: () => h.hydrated }));

import { UntilHydrated } from "@/components/shell/until-hydrated";

const html = () => renderToStaticMarkup(<UntilHydrated fallback={<button>plain</button>}><span>menu</span></UntilHydrated>);

describe("UntilHydrated", () => {
  it("renders the fallback on the server and while hydrating", () => {
    h.hydrated = false;
    expect(html()).toBe("<button>plain</button>");
  });
  it("renders the children once hydrated", () => {
    h.hydrated = true;
    expect(html()).toBe("<span>menu</span>");
  });
});
