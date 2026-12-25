import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { setSession } from "../src/lib/session";

/** Every measured element reports this size. Change it to test other screens. */
export const screen = { width: 1200, height: 700 };

class FakeResizeObserver {
  private readonly report: ResizeObserverCallback;
  constructor(report: ResizeObserverCallback) {
    this.report = report;
  }
  observe() {
    this.report([{ contentRect: { ...screen } } as ResizeObserverEntry], this as unknown as ResizeObserver);
  }
  disconnect() {}
  unobserve() {}
}

beforeEach(() => {
  Object.assign(screen, { width: 1200, height: 700 });
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  Element.prototype.scrollIntoView = vi.fn();
  const devices = new EventTarget();
  Object.assign(devices, { getDisplayMedia: vi.fn(), enumerateDevices: async () => [] });
  Object.defineProperty(navigator, "mediaDevices", { value: devices, configurable: true });
});

afterEach(() => {
  cleanup();
  setSession(null);
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
