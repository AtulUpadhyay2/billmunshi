import React, { useEffect, useState } from "react";

import { CONTROL_NUM } from "@/constants/ui";

/**
 * Number input that lets the user type freely.
 *
 * The naive ``value={Number(value).toFixed(2)}`` pattern is hostile to typing
 * — every keystroke re-renders, snaps the displayed value back to a 2-dp
 * formatted string, and resets the caret. Intermediate states like ``2.``,
 * ``2.5`` or an empty cell during clear+retype become impossible to land on.
 *
 * So this keeps a local ``draft`` string while focused, and the user sees
 * exactly what they typed. ``onCommit`` fires on blur or Enter with the parsed
 * value; Escape reverts. While unfocused the input reflects the parent
 * ``value`` formatted to 2 decimals.
 *
 * One copy, shared by all five Tally detail pages.
 *
 * Geometry is the caller's choice and it matters. ``CONTROL_NUM`` (the
 * default) is a fixed 32px box, right for the summary tables. The GST-line
 * tables on the journal vouchers need ``CONTROL_NUM_COMPACT`` instead: the
 * native selects and ``size="sm"`` dropdowns beside it there are
 * padding-sized, and a 32px box leaves the row mismatched.
 */
const EditableTaxAmount = ({
  value,
  disabled,
  onCommit,
  className = CONTROL_NUM,
}) => {
  const formatted = Number(value || 0).toFixed(2);
  const [draft, setDraft] = useState(formatted);
  const [focused, setFocused] = useState(false);

  // When the parent-driven value changes (e.g. another cell triggered a
  // redistribution), sync the draft — but ONLY if the user isn't currently
  // typing into this input.
  useEffect(() => {
    if (!focused) setDraft(formatted);
  }, [formatted, focused]);

  const commit = () => {
    setFocused(false);
    const trimmed = draft.trim();
    if (trimmed === "") {
      onCommit("0");
      setDraft("0.00");
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isNaN(parsed)) {
      // Revert to last known good value.
      setDraft(formatted);
      return;
    }
    // Commit the same number the box shows. Previously the full-precision
    // value went into state while the cell rendered a 2-dp rounding of it, so
    // typing 100.005 displayed 100.01 but submitted 100.005.
    const rounded = parsed.toFixed(2);
    onCommit(rounded);
    setDraft(rounded);
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      value={draft}
      disabled={disabled}
      onFocus={(e) => {
        setFocused(true);
        e.target.select();
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          setDraft(formatted);
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
};

export default EditableTaxAmount;
