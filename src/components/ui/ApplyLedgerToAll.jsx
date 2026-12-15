import React from "react";
import SearchableDropdown from "@/components/ui/SearchableDropdown";

/**
 * Ledger column header control: pick one ledger, apply it to every line.
 *
 * Deliberately dumb — it knows nothing about how the page stores its lines.
 * `onApply` receives the selected option value and the page writes it through
 * the same per-line setter a manual pick uses.
 */
const ApplyLedgerToAll = ({
  options = [],
  value,
  onChange,
  onApply,
  disabled = false,
  loading = false,
  optionLabelKey = "label",
  optionValueKey = "value",
  placeholder = "Select ledger...",
  searchPlaceholder = "Type to search...",
}) => (
  <div className="mt-1.5 flex items-stretch gap-1 normal-case tracking-normal font-normal">
    <div className="min-w-0 flex-1">
      <SearchableDropdown
        size="sm"
        options={options}
        value={value || null}
        onChange={(next) => onChange(next || null)}
        onClear={() => onChange(null)}
        placeholder={placeholder}
        searchPlaceholder={searchPlaceholder}
        optionLabelKey={optionLabelKey}
        optionValueKey={optionValueKey}
        loading={loading}
        disabled={disabled}
      />
    </div>
    <button
      type="button"
      onClick={() => onApply(value)}
      disabled={disabled || !value}
      title="Apply this ledger to every line"
      className="h-8 shrink-0 whitespace-nowrap rounded-md border border-transparent bg-blue-600 px-2 text-[11px] font-semibold text-white transition-colors hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-blue-600"
    >
      Apply all
    </button>
  </div>
);

export default ApplyLedgerToAll;
