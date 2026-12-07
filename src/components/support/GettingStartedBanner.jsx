import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@iconify/react";

/**
 * Correction 33: the "new here?" prompt on the dashboard.
 *
 * The steps themselves live on the Tutorials page and are written in
 * the admin — this is only the pointer to them, so the two cannot drift
 * apart.
 *
 * Dismissed per workspace and remembered, because somebody who runs two
 * organisations has only set one of them up. localStorage rather than
 * the server: getting this wrong costs a banner, not data, and it is
 * not worth a column and a write on every dashboard load.
 */
const key = (orgId) => `bm.getting-started.dismissed.${orgId || "none"}`;

const GettingStartedBanner = ({ organizationId }) => {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(key(organizationId)) === "1";
    } catch {
      return false;
    }
  });

  if (hidden) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(key(organizationId), "1");
    } catch {
      /* private mode: the banner simply comes back next time */
    }
    setHidden(true);
  };

  return (
    <div className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/25 border border-blue-100 dark:border-blue-900/60">
      <div className="shrink-0 w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center">
        <Icon icon="heroicons:academic-cap" className="text-sm" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-bold text-slate-900 dark:text-white">
          New to Billmunshi?
        </div>
        <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
          Connect Tally, sync your ledgers and upload your first bill — the
          four steps are on the Tutorials page.
        </p>
      </div>
      <Link
        to="/tutorials"
        className="shrink-0 inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
      >
        Let's get started
        <Icon icon="heroicons:arrow-right" className="text-[11px]" />
      </Link>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss"
        title="Don't show this again"
        className="shrink-0 w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-white/70 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
      >
        <Icon icon="heroicons:x-mark" className="text-sm" />
      </button>
    </div>
  );
};

export default GettingStartedBanner;
