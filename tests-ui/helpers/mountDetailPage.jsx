/**
 * Mount a real voucher detail page against a fake network.
 *
 * A passing `vite build` only parses JSX. It has let four separate
 * ReferenceErrors reach the user on these pages, each of which threw on
 * first render: a const used above its own declaration, a state object
 * referred to by the name another page gives it, and two names the Zoho
 * pages spell differently from the Tally ones. The build was green every
 * time.
 *
 * So the pages are mounted here with their own hooks, their own router
 * and their own store, and only `apiClient` is replaced. Mocking the
 * service hooks instead would have skipped the data plumbing, which is
 * exactly where those four bugs lived.
 *
 * Unmatched requests are recorded rather than failed: a page asks for
 * more endpoints than any one test cares about, and a test should fail
 * on what it asserts, not on a lookup it never mentioned. Read
 * ``unmatched`` when a page renders emptier than expected.
 *
 * A test file must declare the module mock itself — ``vi.mock`` is
 * hoisted above imports and only applies in the file that calls it:
 *
 *     vi.mock("@/utils/apiClient", () => apiClientMock());
 *
 * ``mountDetailPage`` then points that mock at the test's fixtures.
 */

import React from "react";
import { render } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { vi } from "vitest";

import rootReducer from "@/store/rootReducer";

/**
 * The handler the mocked apiClient delegates to.
 *
 * One mutable slot rather than a fresh mock per test: ``vi.mock`` is
 * hoisted, so the factory runs before any test body and cannot see a
 * handler built inside one.
 */
let currentApi = async () => ({ data: {} });

/** The factory a test file passes to ``vi.mock("@/utils/apiClient")``. */
export function apiClientMock() {
  const client = (config) => currentApi(config);
  client.get = (url, config) => currentApi({ ...config, url, method: "GET" });
  client.post = (url, body, config) =>
    currentApi({ ...config, url, method: "POST", data: body });
  client.put = (url, body, config) =>
    currentApi({ ...config, url, method: "PUT", data: body });
  client.patch = (url, body, config) =>
    currentApi({ ...config, url, method: "PATCH", data: body });
  client.delete = (url, config) => currentApi({ ...config, url, method: "DELETE" });
  client.interceptors = {
    request: { use: () => {}, eject: () => {} },
    response: { use: () => {}, eject: () => {} },
  };
  client.defaults = { headers: { common: {} } };

  return {
    default: client,
    // The real apiFetch returns response.data and throws a decorated
    // error; the pages read both, so the shape is reproduced here
    // rather than stubbed to a plain resolve.
    apiFetch: async (endpoint, options = {}) => {
      const { method, body, headers, params, responseType } = options;
      const response = await currentApi({
        url: endpoint, method: method || "GET", data: body,
        headers, params, responseType,
      });
      return response.data;
    },
  };
}

export const ORG_ID = "11111111-1111-1111-1111-111111111111";
export const BILL_ID = "22222222-2222-2222-2222-222222222222";

export const ORGANIZATION = {
  id: ORG_ID,
  name: "Harness Org",
  gst_number: "27AAACH1234A1Z5",
};

/**
 * The app's own reducers, with the organisation preloaded.
 *
 * Deliberately not a hand-written slice list. A page reads
 * ``state.auth.selectedOrganization``, and the first attempt here
 * declared only ``auth`` — ``useMobileMenu`` then threw on
 * ``state.layout.mobileMenu``. Enumerating slices by hand is the same
 * mistake that dropped two parent groups from the Tally config save:
 * the list goes stale the moment a slice is added. ``rootReducer`` is
 * the one source.
 */
function makeStore(organization) {
  return configureStore({
    reducer: rootReducer,
    preloadedState: { auth: { selectedOrganization: organization, user: { id: 1 } } },
  });
}

/**
 * Route a request to the first fixture whose key the URL contains.
 *
 * Keys are matched longest-first so a specific path wins over a prefix
 * of itself — `expense-bills/detail` before `expense-bills`.
 */
export function fakeApi(fixtures) {
  const keys = Object.keys(fixtures).sort((a, b) => b.length - a.length);
  const unmatched = [];
  const requested = [];

  const handler = async (config) => {
    const url = typeof config === "string" ? config : config?.url || "";
    requested.push(url);
    const key = keys.find((k) => url.includes(k));
    if (key === undefined) {
      unmatched.push(url);
      return { data: {} };
    }
    const value = fixtures[key];
    const body = typeof value === "function" ? value(url) : value;
    return { data: body };
  };

  handler.unmatched = unmatched;
  // Every URL the page asked for, in order. A page that renders nothing
  // is usually a page whose first request never went out.
  handler.requested = requested;
  return handler;
}

/**
 * @param Page      the page component under test
 * @param options.path      route pattern, e.g. "/tally/journal-entry/:billId"
 * @param options.url       the URL to visit
 * @param options.fixtures  endpoint substring -> response body
 */
export function mountDetailPage(Page, { path, url, fixtures = {}, organization } = {}) {
  const api = fakeApi(fixtures);
  currentApi = api;

  // react-query must not retry or log: a retry turns one missing
  // fixture into a test that hangs for the full back-off.
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0, staleTime: Infinity },
      mutations: { retry: false },
    },
  });

  const store = makeStore(organization === undefined ? ORGANIZATION : organization);

  const result = render(
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path={path} element={<Page />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </Provider>,
  );

  return { ...result, api, queryClient, store };
}

/**
 * Fail the test on anything React or the page logged as an error.
 *
 * A React render error is reported through console.error and the tree
 * still renders what it can, so a page can look mounted while having
 * thrown. Call in beforeEach; the matching assertion is
 * ``expectNoRenderErrors``.
 */
export function captureConsoleErrors() {
  const seen = [];
  const spy = vi.spyOn(console, "error").mockImplementation((...args) => {
    seen.push(args.map(String).join(" "));
  });
  return { seen, restore: () => spy.mockRestore() };
}

/**
 * Wait until the page has actually drawn the bill, not merely mounted.
 *
 * The first version of this waited for the absence of the word
 * "loading" and passed instantly, because these pages render a brand
 * splash while the query is in flight rather than that word. Every
 * assertion after it then ran against an empty shell: the eleven-page
 * render table reported green while each page had drawn nothing but
 * "Billmunshi". A mutation that throws on mount still failed it, which
 * is what hid the hole.
 *
 * ``bill_munshi_name`` is the anchor because all eleven responses carry
 * it and every page prints it in its header.
 */
export async function settled(screen, waitFor, expect, billMunshiName) {
  await waitFor(
    () => {
      expect(
        screen.getAllByText(new RegExp(billMunshiName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).length,
      ).toBeGreaterThan(0);
    },
    { timeout: 5000 },
  );
}

export function expectNoRenderErrors(captured, expect) {
  const real = captured.seen.filter(
    (line) =>
      // Not every console.error is a failure. These two are noise the
      // pages emit under jsdom and neither means a broken render.
      !/not wrapped in act|React Router Future Flag/i.test(line),
  );
  expect(real, `the page logged ${real.length} error(s):\n${real.join("\n")}`)
    .toEqual([]);
}
