import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import ErrorBoundary from "@/components/ErrorBoundary";

// React logs every caught render error to console.error itself, and the
// boundary logs a second time on purpose. Silenced so a passing run is
// readable; the boundary's own call is asserted where it matters.
let consoleError;

beforeEach(() => {
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  delete window.Sentry;
});

const Boom = ({ message = "boom" }) => {
  throw new Error(message);
};

const FALLBACK = "This screen could not be shown";

describe("ErrorBoundary", () => {
  it("renders its children untouched when nothing throws", () => {
    render(
      <ErrorBoundary>
        <p>the real screen</p>
      </ErrorBoundary>,
    );

    expect(screen.getByText("the real screen")).toBeInTheDocument();
    expect(screen.queryByText(FALLBACK)).not.toBeInTheDocument();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("renders the fallback, not the children, when a child throws", () => {
    render(
      <ErrorBoundary>
        <Boom />
        <p>the real screen</p>
      </ErrorBoundary>,
    );

    expect(screen.getByText(FALLBACK)).toBeInTheDocument();
    expect(screen.queryByText("the real screen")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Reload" }),
    ).toBeInTheDocument();
  });

  it("reloads the page when the fallback's button is pressed", async () => {
    const reload = vi.fn();
    const original = window.location;
    // jsdom's location is not writable; replace the whole object.
    delete window.location;
    window.location = { ...original, reload };

    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Reload" }));

    expect(reload).toHaveBeenCalledTimes(1);
    window.location = original;
  });

  it("reports the error and the component stack to Sentry when it is configured", () => {
    const captureException = vi.fn();
    window.Sentry = { captureException };

    render(
      <ErrorBoundary>
        <Boom message="sentry please" />
      </ErrorBoundary>,
    );

    expect(captureException).toHaveBeenCalledTimes(1);
    const [error, context] = captureException.mock.calls[0];
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe("sentry please");
    expect(context.extra.componentStack).toEqual(expect.stringContaining("Boom"));
  });

  it("still renders the fallback and logs when Sentry is absent", () => {
    expect(window.Sentry).toBeUndefined();

    expect(() =>
      render(
        <ErrorBoundary>
          <Boom message="no sentry here" />
        </ErrorBoundary>,
      ),
    ).not.toThrow();

    expect(screen.getByText(FALLBACK)).toBeInTheDocument();
    // The boundary's own console.error, distinguishable from React's by
    // its first argument being the Error itself.
    expect(
      consoleError.mock.calls.some(
        (args) => args[0] instanceof Error && args[0].message === "no sentry here",
      ),
    ).toBe(true);
  });

  it("does not report when window.Sentry exists but has no captureException", () => {
    window.Sentry = {};

    expect(() =>
      render(
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>,
      ),
    ).not.toThrow();
    expect(screen.getByText(FALLBACK)).toBeInTheDocument();
  });

  it("clears the error and shows the new screen when resetKey changes", () => {
    const { rerender } = render(
      <ErrorBoundary resetKey="/tally/vendor-bill/1">
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByText(FALLBACK)).toBeInTheDocument();

    // What navigation does: a new route key and a different child.
    rerender(
      <ErrorBoundary resetKey="/tally/vendor-bill/2">
        <p>the next screen</p>
      </ErrorBoundary>,
    );

    expect(screen.getByText("the next screen")).toBeInTheDocument();
    expect(screen.queryByText(FALLBACK)).not.toBeInTheDocument();
  });

  it("keeps the fallback when resetKey is unchanged and the tree re-renders", () => {
    const { rerender } = render(
      <ErrorBoundary resetKey="/tally/vendor-bill/1">
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByText(FALLBACK)).toBeInTheDocument();

    rerender(
      <ErrorBoundary resetKey="/tally/vendor-bill/1">
        <p>should not be shown</p>
      </ErrorBoundary>,
    );

    expect(screen.getByText(FALLBACK)).toBeInTheDocument();
    expect(screen.queryByText("should not be shown")).not.toBeInTheDocument();
  });
});
