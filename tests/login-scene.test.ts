// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const stop = vi.hoisted(() => vi.fn());
const rollingSolids = vi.hoisted(() => vi.fn(() => stop));
vi.mock("@/components/auth/rolling-solids", () => ({ rollingSolids }));

import { LoginScene } from "@/components/auth/login-scene";

const setup = (wide: boolean, gl: object | null) => {
  window.matchMedia = vi.fn(() => ({ matches: wide, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as MediaQueryList);
  window.requestIdleCallback = (cb) => { cb({ didTimeout: false, timeRemaining: () => 50 }); return 1; };
  window.cancelIdleCallback = vi.fn();
  return vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(gl as never);
};
const settle = () => new Promise((r) => setTimeout(r, 20));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("login scene", () => {
  it("starts on a wide screen with WebGL and cleans up on leaving", async () => {
    setup(true, {});
    const { unmount } = render(h(LoginScene));
    await vi.waitFor(() => expect(rollingSolids).toHaveBeenCalledOnce());
    unmount();
    expect(stop).toHaveBeenCalledOnce();
  });

  it("stays empty without WebGL, and asks for nothing on a narrow screen", async () => {
    setup(true, null);
    const { container } = render(h(LoginScene));
    await settle();
    expect(container.innerHTML).toBe('<div aria-hidden="true"></div>');
    const getContext = setup(false, {});
    getContext.mockClear();
    render(h(LoginScene));
    await settle();
    expect(getContext).not.toHaveBeenCalled();
    expect(rollingSolids).not.toHaveBeenCalled();
  });
});
