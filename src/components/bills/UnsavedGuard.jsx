import React, { useCallback, useRef, useState } from "react";
import Icon from "@/components/ui/Icon";

/**
 * Asks before leaving a voucher that has unsaved changes.
 *
 * Verify is the only save on these pages, and it is often disabled while
 * the operator is still resolving validation. Back and Next used to
 * navigate instantly and the work was gone with nothing said.
 */
const useUnsavedGuard = (hasEdits) => {
  const [open, setOpen] = useState(false);
  const pending = useRef(null);

  const guard = useCallback(
    (go) => {
      if (!hasEdits?.()) return go();
      pending.current = go;
      setOpen(true);
    },
    [hasEdits],
  );

  const leave = () => {
    const go = pending.current;
    pending.current = null;
    setOpen(false);
    go?.();
  };

  const unsavedPrompt = open ? (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 px-4">
      <div className="w-full max-w-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-4">
        <div className="flex items-start gap-2.5">
          <Icon
            icon="heroicons:exclamation-triangle"
            className="text-lg text-amber-500 shrink-0 mt-0.5"
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              Leave without verifying?
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Your changes will be lost.
            </p>
          </div>
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="h-8 px-3 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-all cursor-pointer"
          >
            Stay
          </button>
          <button
            type="button"
            onClick={leave}
            className="h-8 px-3 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-all cursor-pointer"
          >
            Leave
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return { guard, unsavedPrompt };
};

export default useUnsavedGuard;
