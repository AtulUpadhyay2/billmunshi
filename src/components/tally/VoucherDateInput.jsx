import React, { useState } from "react";
import { CONTROL } from "@/constants/ui";
import { todayInputValue, toDateInputValue } from "@/utils/dateInput";

/** A finished date. While the year is typed the input reports 0002, 0020… */
const isComplete = (value) => /^(19|20)\d{2}-\d{2}-\d{2}$/.test(value);

/**
 * Voucher date cell of the Bank and GST grids.
 *
 * Shows today until a date is chosen, which is the date the server uses
 * for a blank one. Each finished date is sent through ``onCommit``;
 * emptying the box sends ``null`` and goes back to the default.
 */
const VoucherDateInput = ({ value, fallback, disabled, onCommit }) => {
  // What is being typed, while the box has focus.
  const [draft, setDraft] = useState(null);
  const saved = toDateInputValue(value);

  const handleChange = (event) => {
    const next = event.target.value;
    setDraft(next);
    if (isComplete(next) && next !== saved) onCommit(next);
  };

  const handleBlur = () => {
    if (draft === "" && saved) onCommit(null);
    setDraft(null);
  };

  return (
    <input
      type="date"
      aria-label="Voucher date"
      className={`${CONTROL} min-w-[8rem]`}
      value={draft ?? (saved || toDateInputValue(fallback) || todayInputValue())}
      disabled={disabled}
      onChange={handleChange}
      onBlur={handleBlur}
    />
  );
};

export default VoucherDateInput;
