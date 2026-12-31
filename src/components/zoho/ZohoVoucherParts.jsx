import React from "react";
import Icon from "@/components/ui/Icon";
import Switch from "@/components/ui/Switch";
import SearchableDropdown from "@/components/ui/SearchableDropdown";
import SuggestionChip from "@/components/bills/SuggestionChip";
import {
  PARTY_TITLE_SKIN,
  SwitchPill,
  TotalLine,
  TOTALS_AMOUNT,
} from "@/components/bills/VoucherFields";
import {
  CONTROL,
  CONTROL_NUM,
  CONTROL_SELECT,
  CONTROL_SELECT_ARROW,
} from "@/constants/ui";

/**
 * What the six Zoho voucher pages share, drawn the way the Tally
 * vouchers draw it.
 *
 * Each page had its own copy of a full-width party box, a "Not in the
 * list?" strip under it and a "New account" link per line, while the
 * Tally vouchers had moved to a "+" joined to the picker and one narrow
 * totals column.
 */

const RING = "ring-2 ring-rose-300 dark:ring-rose-800";

/** A picker with the "+" that adds what it does not hold. */
export const ZohoAddGroup = ({
  children,
  onAdd,
  addTitle,
  disabled,
  missing,
  className = "",
}) => (
  <div
    className={`flex items-stretch min-w-0 rounded-md ${missing ? RING : ""} ${className}`}
  >
    <div className="flex-1 min-w-0">{children}</div>
    <button
      type="button"
      onClick={onAdd}
      disabled={disabled}
      title={addTitle}
      aria-label={addTitle}
      className="inline-flex shrink-0 items-center justify-center self-stretch -ml-px w-9 rounded-r-lg rounded-l-none border border-blue-300 dark:border-blue-900/70 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-950/70 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
    >
      <Icon icon="heroicons:plus" className="text-sm" />
    </button>
  </div>
);

/** The vendor or customer, set as the voucher's title. */
export const ZohoPartyPicker = ({
  parties,
  value,
  onSelect,
  onAdd,
  kind = "vendor",
  loading,
  disabled,
}) => {
  const selected =
    typeof value === "object" && value !== null ? value.id : value || "";
  return (
    <ZohoAddGroup
      onAdd={onAdd}
      addTitle={`Create ${kind} in Zoho`}
      disabled={disabled}
      missing={!selected && !disabled}
      className="mb-2 max-w-md"
    >
      <SearchableDropdown
        options={(parties || []).map((party) => ({
          value: party.id,
          label: party.companyName,
          gstNo: party.gstNo,
        }))}
        value={selected}
        onChange={(id) => {
          const party = id && parties?.find((p) => p.id === id);
          if (party) onSelect(party);
          else if (!id) onSelect(null);
        }}
        onClear={() => onSelect(null)}
        placeholder={`Select a ${kind}...`}
        searchPlaceholder={`Search ${kind}s...`}
        loading={loading}
        loadingMessage={`Loading ${kind}s...`}
        noOptionsMessage={`No ${kind}s found`}
        disabled={disabled}
        triggerSkin={PARTY_TITLE_SKIN}
        renderOption={(option) => (
          <div>
            <div className="font-medium">{option.label}</div>
            {option.gstNo && (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                GST: {option.gstNo}
              </div>
            )}
          </div>
        )}
      />
    </ZohoAddGroup>
  );
};

/** Which kind of voucher this is, its number, its state and warnings. */
export const ZohoVoucherTitle = ({ type, bill, warningChips }) => (
  <div className="min-w-0">
    <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">
      {type}
    </div>
    <h1 className="text-base md:text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
      {bill?.bill_munshi_name || bill?.billmunshiName || type}
    </h1>
    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
      {bill?.status ? `Status: ${bill.status}` : type}
      {bill?.created_at &&
        ` · Uploaded ${new Date(bill.created_at).toLocaleDateString()}`}
    </p>
    <div className="mt-1 flex items-center gap-1.5 flex-wrap text-xs empty:hidden">
      {warningChips}
    </div>
  </div>
);

export const LinesIncludeGstSwitch = ({ value, onChange, disabled, title }) => (
  <SwitchPill
    label="Lines include GST"
    title={
      title ||
      "The rates on this bill already contain the GST, so it is not added on top again"
    }
  >
    <Switch
      value={value}
      onChange={onChange}
      disabled={disabled}
      activeClass="bg-blue-600"
    />
  </SwitchPill>
);

/** The rupee value of a bill-level discount, whichever way it was typed. */
export const discountValueOf = (form, linesTotal) => {
  const typed = parseFloat(form?.discount) || 0;
  if (!typed) return 0;
  const value =
    form.discount_type === "Percentage" ? (linesTotal * typed) / 100 : typed;
  return Math.round(value * 100) / 100;
};

const TAXES = [
  ["cgst", "CGST"],
  ["sgst", "SGST"],
  ["igst", "IGST"],
];

/**
 * One narrow totals column in place of the wide cards.
 *
 * `discount`, `adjustment` and `withheld` are optional: a voucher type
 * that has no such thing leaves them out and the row is not drawn.
 */
export const ZohoTotals = ({
  cur,
  locked,
  notices,
  linesTotal,
  includeGst,
  taxes,
  onTaxChange,
  discount,
  adjustment,
  withheld,
  total,
  totalInput,
  match,
  matchLabel = "Printed on the bill",
  matchValue,
}) => (
  <div className="p-5 border-b border-slate-200 dark:border-slate-800">
    <div className="flex flex-wrap items-start justify-end gap-4">
      <div className="min-w-0 flex-1 basis-64 empty:hidden">{notices}</div>
      <div className="min-w-0 grow-[3] basis-[430px] max-w-[480px]">
        <TotalLine
          label="Sub total"
          note={includeGst ? "incl. GST" : undefined}
          cur={cur}
          value={linesTotal.toFixed(2)}
        />

        {discount && (
          <>
            <TotalLine
              stack
              label="Discount"
              control={
                <div className="flex gap-1.5">
                  <select
                    name="discount_type"
                    value={discount.form.discount_type || ""}
                    onChange={(e) =>
                      discount.onChange("discount_type", e.target.value)
                    }
                    disabled={locked}
                    aria-label="Discount type"
                    className={CONTROL_SELECT}
                    style={CONTROL_SELECT_ARROW}
                  >
                    <option value="" disabled>
                      Type
                    </option>
                    <option value="INR">{cur} Amount</option>
                    <option value="Percentage">% Percent</option>
                  </select>
                  <input
                    type="number"
                    name="discount"
                    value={discount.form.discount}
                    onChange={(e) =>
                      discount.onChange("discount", e.target.value)
                    }
                    placeholder="0"
                    min="0"
                    step="0.01"
                    disabled={locked}
                    aria-label="Discount"
                    className={CONTROL_NUM}
                  />
                </div>
              }
              cur={discount.value ? `−${cur}` : cur}
              value={discount.value.toFixed(2)}
            />
            {(discount.value > 0 || discount.form.discount_account) && (
              <TotalLine
                stack
                label="Discount account"
                control={
                  <>
                    {discount.accountPicker}
                    <SuggestionChip
                      suggestion={discount.suggestion}
                      filled={!!discount.form.discount_account}
                      disabled={locked}
                      onApply={(hit) =>
                        discount.onChange("discount_account", hit.value)
                      }
                    />
                  </>
                }
              />
            )}
          </>
        )}

        {TAXES.map(([key, label]) => (
          <TotalLine
            key={key}
            label={label}
            note={includeGst ? "inside the lines" : undefined}
            amount={
              <input
                type="number"
                name={key}
                value={taxes[key]}
                onChange={(e) => onTaxChange(key, e.target.value)}
                placeholder="0.00"
                disabled={locked}
                aria-label={label}
                className={TOTALS_AMOUNT}
              />
            }
          />
        ))}

        {adjustment && (
          <TotalLine
            stack
            label={
              <>
                Adjustment
                {adjustment.onAutoFill && (
                  <button
                    type="button"
                    onClick={adjustment.onAutoFill}
                    title={adjustment.autoFillTitle}
                    className="block text-[11.5px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Auto-fill
                  </button>
                )}
              </>
            }
            control={
              <input
                type="text"
                name="adjustment_description"
                value={adjustment.description}
                onChange={(e) =>
                  adjustment.onChange("adjustment_description", e.target.value)
                }
                placeholder="Description, e.g. Round off"
                disabled={locked}
                aria-label="Adjustment description"
                className={CONTROL}
              />
            }
            amount={
              <input
                type="number"
                name="adjustment_amount"
                value={adjustment.amount}
                onChange={(e) =>
                  adjustment.onChange("adjustment_amount", e.target.value)
                }
                placeholder="0.00"
                disabled={locked}
                aria-label="Adjustment"
                className={TOTALS_AMOUNT}
              />
            }
          />
        )}

        {withheld}

        <TotalLine
          grand
          label="Total"
          cur={cur}
          value={(parseFloat(total) || 0).toFixed(2)}
          amount={totalInput}
        />

        {match?.hasBillValue && (
          <>
            <TotalLine
              compare
              label={matchLabel}
              cur={cur}
              value={(matchValue ?? match.billTotal).toFixed(2)}
            />
            <TotalLine
              compare
              label="Difference"
              cur={match.isMatch ? "" : cur}
              tone={match.isMatch ? "ok" : "bad"}
              value={
                match.isMatch
                  ? matchValue === undefined
                    ? "none — matches the bill"
                    : "none"
                  : `${match.diff > 0 ? "+" : "−"}${Math.abs(match.diff).toFixed(2)}`
              }
            />
          </>
        )}
      </div>
    </div>
  </div>
);
