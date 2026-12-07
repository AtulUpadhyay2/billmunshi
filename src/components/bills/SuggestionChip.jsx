import React from "react";
import Icon from "@/components/ui/Icon";

/**
 * Correction N3: what this party was given last time.
 *
 * The reader proposes a ledger or a mode, the operator corrects it, and
 * the correction used to be thrown away — so the same supplier's bill
 * arrived wrong again next month and was fixed again by hand.
 *
 * Offered, never applied. The value sits beside the empty field with the
 * number of times it was picked, and one click takes it. Filling the
 * field outright would be worse than leaving it blank: a field that
 * already looks filled is not re-read, so a wrong guess posts.
 *
 * The count is shown because it is the whole basis of the suggestion.
 * "Billmunshi thinks HDFC Bank" invites no judgement; "picked 4 times
 * for this party" can be agreed or disagreed with.
 *
 * Renders nothing when there is nothing to offer, or once the field has
 * a value — the server only sends a suggestion for an empty field, and
 * this is the guard for the moment between a click and a refetch.
 */
const SuggestionChip = ({ suggestion, filled, disabled, onApply }) => {
  if (!suggestion || filled || disabled) return null;

  const { label, times } = suggestion;
  if (!label) return null;

  return (
    <button
      type="button"
      onClick={() => onApply?.(suggestion)}
      title={`Picked ${times} time${times === 1 ? "" : "s"} for this party`}
      className="mt-1 inline-flex items-center gap-1 max-w-full px-1.5 py-0.5 rounded text-[10px] font-medium text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/60 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors cursor-pointer"
    >
      <Icon icon="heroicons:sparkles" className="text-[10px] shrink-0" />
      <span className="truncate">Use {label}</span>
      <span className="text-blue-500/80 dark:text-blue-500 tabular-nums shrink-0">
        ·{times}×
      </span>
    </button>
  );
};

/**
 * The suggestion for one adjustment row.
 *
 * The rows are data-driven and their ``key`` is already the model's
 * field prefix — ``round_off`` for ``round_off_taxes`` — so the field
 * is derived rather than listed a second time. A row whose field does
 * not follow that shape names it: the bank/cash row is keyed
 * ``amount_paid`` on both the payment and the receipt voucher but
 * carries a different field on each.
 */
export const suggestionFor = (suggestions, row) => {
  if (!suggestions || !row) return null;
  return suggestions[row.suggestField || `${row.key}_taxes`] || null;
};

export default SuggestionChip;
