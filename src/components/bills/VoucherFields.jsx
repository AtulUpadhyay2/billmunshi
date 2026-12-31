import React from "react";

/**
 * The pieces every voucher page is drawn from.
 *
 * They started as copies inside the vendor bill page. Purchase, Sales
 * and Journal had already drifted into three different vocabularies
 * for the same four things — "Bill from" against "Bill Information",
 * "Line items" against "Credit / Debit items" — because each page kept
 * its own markup. Keeping the parts here is what stops that happening
 * again: a change to how a field reads is made once.
 */

/**
 * A field that looks like text until it is reached for.
 *
 * The grid is a document, not a form, so a wall of boxes would be the
 * wrong reading of it. The border appears on hover and focus, which
 * still says plainly which figures can be corrected.
 */
export const FLAT_FIELD =
  "w-full bg-transparent border border-transparent rounded px-1.5 -ml-1.5 py-0.5 " +
  "text-[13px] font-semibold text-slate-900 dark:text-white " +
  "placeholder:font-normal placeholder:italic placeholder:text-slate-400 " +
  "hover:border-slate-300 dark:hover:border-slate-600 " +
  "focus:border-blue-500 focus:outline-none " +
  "disabled:opacity-60 disabled:cursor-not-allowed";

/**
 * One labelled cell of the voucher's field grid.
 *
 * The hint is the label's tooltip rather than a line of its own: a
 * line under every cell cost the grid a whole extra row of height for
 * text that is read once and then never again. An error still gets a
 * line, because a rejection nobody sees is a rejection that did not
 * happen.
 */
export const FieldCell = ({ label, hint, error, required, missing, children }) => (
  <div className="bg-white dark:bg-slate-900 px-2.5 py-1 min-w-0">
    <span
      title={hint || undefined}
      className={`block text-[11px] font-medium uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400 mb-0.5 ${
        hint ? "cursor-help" : ""
      }`}
    >
      {label}
      {/* A required field says so on its label, before anyone fills
          the form in. The only marker until now was the box turning
          rose once it was found empty at verify time, which reads as
          a mistake already made rather than a field still to fill. */}
      {required && (
        <span
          aria-hidden="true"
          title="Required"
          className="ml-0.5 text-rose-500 dark:text-rose-400"
        >
          *
        </span>
      )}
      {required && <span className="sr-only"> (required)</span>}
      {hint && <span aria-hidden="true"> ·</span>}
    </span>
    {/* Correction 27: a required field that is still empty is ringed
        in rose from the moment the form opens, not only once Verify
        has refused it. The asterisk says the field is required; the
        ring says this one is the field still to fill. */}
    {missing ? (
      <div className="rounded-md ring-2 ring-rose-300 dark:ring-rose-800">{children}</div>
    ) : (
      children
    )}
    {error && (
      <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
        {error}
      </p>
    )}
  </div>
);

/**
 * The grid those cells sit in. Two rows of three at desktop width.
 *
 * Square corners, and no ``overflow-hidden``. The dropdowns a cell can
 * hold (currency, payment mode) render their panel as an ordinary
 * absolutely-positioned child, not a portal — so a clipping ancestor
 * cuts them off and no z-index can rescue them. Rounding the grid
 * needed that clip to hide the corner cells' own square backgrounds,
 * so the rounding goes instead. It reads as what it is: a table.
 */
export const FieldGrid = ({ children }) => {
  // The dividers are the slate backdrop showing through a 1px gap
  // between white cells. That is what left a grey block beside Billing
  // currency: a last row that does not fill its columns exposes the
  // backdrop with no cell over it. The row is completed with blank
  // cells instead, so the grid closes off square whatever it holds.
  //
  // How many are needed depends on the breakpoint — three columns from
  // md, two below it — and CSS cannot be asked at render time, so both
  // answers are worked out here and the fillers are shown by class.
  const count = React.Children.toArray(children).length;
  const padSmall = count % 2 === 1 ? 1 : 0;
  const padLarge = count % 3 === 0 ? 0 : 3 - (count % 3);
  const show = (n) => {
    const small = padSmall >= n;
    const large = padLarge >= n;
    if (small && large) return "block";
    if (small) return "block md:hidden";
    if (large) return "hidden md:block";
    return null;
  };

  return (
    <div className="mt-1.5 grid grid-cols-2 md:grid-cols-3 gap-px bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800">
      {children}
      {[1, 2].map((n) => {
        const cls = show(n);
        return cls ? (
          <div key={`pad-${n}`} aria-hidden="true" className={`${cls} bg-white dark:bg-slate-900`} />
        ) : null;
      })}
    </div>
  );
};

/**
 * The party picker at the head of a voucher, dressed as its title.
 *
 * It is the same control as every other ledger dropdown — it just does
 * not announce itself as one until the operator reaches for it,
 * because on a bill the party's name is a heading first. It used to be
 * printed as a heading *and* offered again as a dropdown below: the
 * same fact twice, in two different shapes.
 */
export const PARTY_TITLE_SKIN =
  "w-full flex items-center text-left rounded-md px-1.5 -ml-1.5 py-0.5 " +
  "text-lg md:text-xl font-semibold tracking-tight " +
  "text-slate-900 dark:text-white " +
  "bg-transparent border border-transparent " +
  "hover:border-slate-300 dark:hover:border-slate-600 " +
  "focus:border-blue-500 focus:outline-none " +
  "disabled:opacity-60 disabled:cursor-not-allowed";

/**
 * One line of the totals stack.
 *
 * The stack reads the way a printed voucher does — sub-total, then
 * whatever is taken before GST, then the taxable value, then the tax,
 * then what is applied after — and ends with the two rows that answer
 * the only question left: does this agree with the paper in front of
 * the operator.
 *
 * Each line can carry the ledger it will post to and an editable
 * amount, because the figure and where it goes are one decision. They
 * used to be two: a table to set them and a summary below to read
 * them, with the same figures printed in both.
 */
export const TotalLine = ({
  label,
  rate,
  note,
  control,
  extra,
  amount,
  value,
  cur,
  grand,
  compare,
  tone,
  // Optional rows are added from the "+ Cess / + Freight" links, and
  // until now there was no way back: once a row was open it stayed,
  // and an operator who added one by mistake had to reload the page.
  onRemove,
  removeTitle,
  // On a phone, put the label and the picker on lines of their own.
  stack,
}) => (
  <div
    className={`flex items-center gap-3 ${
      stack ? "max-sm:flex-wrap max-sm:justify-end" : ""
    } ${
      grand
        ? "border-t-2 border-slate-300 dark:border-slate-600 mt-1.5 pt-2"
        : compare
          ? "border-t border-dashed border-slate-300 dark:border-slate-600 mt-1 pt-1.5 text-[11px]"
          : "py-1"
    }`}
  >
    <span
      className={`shrink-0 ${
        grand
          ? "text-[13px] font-semibold text-slate-900 dark:text-white"
          : "text-[13px] text-slate-600 dark:text-slate-400"
      } ${control ? "w-[132px]" : ""} ${
        stack && control ? "max-sm:w-full" : ""
      }`}
    >
      {label}
      {/* What the tax was worked out on, beside the tax itself. An
          operator checking a bill against its print needs the base and
          the rate as much as the amount; they were only derivable by
          reading three other lines. */}
      {rate && (
        <span className="block font-mono text-[11px] text-slate-400 dark:text-slate-500">
          {rate}
        </span>
      )}
      {note && (
        <span className="ml-1 text-[11px] text-slate-400 dark:text-slate-500">
          ({note})
        </span>
      )}
    </span>

    {control && (
      <span
        className={`flex-1 min-w-0 ${
          stack && extra ? "max-sm:basis-full" : ""
        }`}
      >
        {control}
      </span>
    )}
    {extra && <span className="shrink-0">{extra}</span>}
    {!control && <span className="flex-1" />}

    <span
      className={`shrink-0 text-right font-mono tabular-nums ${
        amount ? "w-[104px]" : ""
      } ${
        grand
          ? "text-[15px] font-semibold text-slate-900 dark:text-white"
          : tone === "bad"
            ? "text-[13px] font-semibold text-rose-600 dark:text-rose-400"
            : tone === "ok"
              ? "text-[13px] font-semibold text-emerald-600 dark:text-emerald-400"
              : "text-[13px] text-slate-800 dark:text-slate-200"
      }`}
    >
      {amount || (
        <>
          {cur}
          {value}
        </>
      )}
    </span>

    {/* Kept outside the amount cell so the figures stay in one column
        and the rows without a remove still line up with the rest. */}
    <span className="shrink-0 w-4">
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          title={removeTitle || "Remove this row"}
          aria-label={removeTitle || "Remove this row"}
          className="flex items-center justify-center w-4 h-4 rounded text-slate-400 hover:text-rose-600 dark:text-slate-500 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
        >
          <svg viewBox="0 0 12 12" className="w-2.5 h-2.5" fill="none"
               stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M2 2l8 8M10 2l-8 8" />
          </svg>
        </button>
      )}
    </span>
  </div>
);

/** The amount input used on every editable totals row. */
export const TOTALS_AMOUNT =
  "w-full px-2 py-1 text-right text-[13px] font-mono font-semibold " +
  "text-slate-900 dark:text-white bg-white dark:bg-slate-900 " +
  "border border-slate-200 dark:border-slate-700 rounded-md " +
  "focus:outline-none focus:border-blue-500 " +
  "disabled:opacity-60 disabled:cursor-not-allowed " +
  "[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none " +
  "[&::-webkit-inner-spin-button]:appearance-none";

/**
 * A switch that decides how the lines post, with its label.
 *
 * Used for the three that have a plain default and an exception —
 * lines are normally taxed on top, the supplier normally charges the
 * GST, items are normally kept separate. Where neither reading is the
 * default, the page uses the two-segment TaxBaseToggle instead, so
 * that an unlabelled "off" never makes the choice silently.
 */
export const SwitchPill = ({ label, title, children }) => (
  <div className="flex items-center gap-2 h-8 px-2.5 bg-slate-50 dark:bg-slate-900/60 rounded-lg border border-slate-200 dark:border-slate-800">
    <span
      title={title}
      className="text-xs font-semibold text-slate-700 dark:text-slate-300"
    >
      {label}
    </span>
    {/* The pill holds the switch's name, so the control itself had
        none: a screen reader read every one of them as a bare
        checkbox. Hand it down rather than repeating it at each call
        site, where it would drift from the visible text. */}
    {React.isValidElement(children) && !children.props.ariaLabel
      ? React.cloneElement(children, { ariaLabel: label })
      : children}
  </div>
);
