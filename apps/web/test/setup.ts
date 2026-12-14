import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vite-plus/test";

HTMLElement.prototype.scrollIntoView = vi.fn();
window.matchMedia = (media) => ({
  media,
  matches: false,
  onchange: null,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  addListener: vi.fn(),
  removeListener: vi.fn(),
  dispatchEvent: vi.fn(),
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

window.ResizeObserver = class {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
};
