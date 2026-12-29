/** Look and number format shared by the two GST screens. */
const btnBase =
  "inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-semibold rounded-lg transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed";

export const btnNeutral = `${btnBase} text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800`;

export const btnPrimary = `${btnBase} text-white bg-blue-600 hover:bg-blue-700`;

/** The per-row action, as on Bank Statements. */
export const btnSoft = `${btnBase} text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 enabled:hover:bg-blue-100`;

export const thBase =
  "px-3 py-2 ltr:text-left rtl:text-right text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400 whitespace-nowrap";

export const tdBase =
  "px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap align-top";

export const money = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
