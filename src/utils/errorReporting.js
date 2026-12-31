// Error reporting, off unless VITE_SENTRY_DSN is set.
//
// A production failure used to surface only when a client sent a
// screenshot of the red toast. The import is dynamic so a build without
// a DSN never pulls the agent into the bundle.
//
// Nothing about the bill is sent: no request bodies, no field values. A
// GSTIN or a supplier name belongs in the database, not in an error
// tracker, and sendDefaultPii stays off for the same reason.
export async function startErrorReporting() {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn) return;

  try {
    const Sentry = await import("@sentry/react");
    Sentry.init({
      dsn,
      environment: import.meta.env.VITE_SENTRY_ENVIRONMENT || "production",
      release: import.meta.env.VITE_SENTRY_RELEASE || undefined,
      tracesSampleRate: 0,
      sendDefaultPii: false,
      // The access token lives in localStorage and the URL carries org
      // and bill ids. Keep both out of the breadcrumb trail.
      beforeBreadcrumb: (crumb) =>
        crumb.category === "console" || crumb.category === "xhr" ? null : crumb,
    });
    // ErrorBoundary reports caught render errors through this handle:
    // React does not route them to window.onerror.
    window.Sentry = Sentry;
  } catch (error) {
    console.error("Error reporting failed to start", error);
  }
}
