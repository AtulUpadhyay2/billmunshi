import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

afterEach(cleanup);

/*
 * Browser APIs jsdom does not implement.
 *
 * These are stubs for things the environment lacks, not for anything the
 * app does. Without ResizeObserver the <HorizontalScrollArea> inside the
 * voucher pages throws, React unmounts the tree, and the page renders as
 * an empty container — with no exception out of `render()`, because the
 * throw happens in an effect. Three detail pages looked like they had no
 * content for this reason alone.
 *
 * Each one records its callback rather than being a bare no-op, so a
 * test that needs to drive a resize or an intersection can reach it
 * instead of having to re-stub.
 */

class StubObserver {
  constructor(callback) {
    this.callback = callback;
    this.elements = new Set();
  }
  observe(element) {
    this.elements.add(element);
  }
  unobserve(element) {
    this.elements.delete(element);
  }
  disconnect() {
    this.elements.clear();
  }
  takeRecords() {
    return [];
  }
}

if (!globalThis.ResizeObserver) globalThis.ResizeObserver = StubObserver;
if (!globalThis.IntersectionObserver) globalThis.IntersectionObserver = StubObserver;

if (!globalThis.matchMedia) {
  globalThis.matchMedia = (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
}

if (globalThis.Element && !globalThis.Element.prototype.scrollIntoView) {
  globalThis.Element.prototype.scrollIntoView = () => {};
}
