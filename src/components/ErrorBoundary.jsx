import React from "react";
import { Icon } from "@iconify/react";

// A render error used to blank the whole application: 88k lines of
// interface and not one boundary, so a single bad field on one voucher
// took the sidebar with it.
//
// Two of these are mounted. The one inside Layout keeps the navigation
// alive when a page crashes, so the operator can walk away from the
// broken screen. The one in main.jsx is the last resort for a crash in
// the shell itself.
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // Sentry reads window.onerror, which React does not trigger for a
    // caught render error, so report it by hand when it is configured.
    if (typeof window !== "undefined" && window.Sentry?.captureException) {
      window.Sentry.captureException(error, {
        extra: { componentStack: info?.componentStack },
      });
    }
    console.error(error, info?.componentStack);
  }

  componentDidUpdate(prevProps) {
    // A new route is a new chance: clear the error so navigating away
    // from the broken page works without a reload.
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="h-full min-h-[18rem] flex flex-col items-center justify-center gap-3 text-center px-6">
        <Icon
          icon="heroicons:exclamation-triangle"
          className="text-2xl text-slate-400"
        />
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          This screen could not be shown
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="h-8 px-3 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 cursor-pointer"
        >
          Reload
        </button>
      </div>
    );
  }
}

export default ErrorBoundary;
