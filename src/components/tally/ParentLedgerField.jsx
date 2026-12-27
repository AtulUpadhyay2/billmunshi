import React from "react";
import SearchableDropdown from "@/components/ui/SearchableDropdown";
import { useGetParentLedgers } from "@/services/tally/tallyApiService";

/**
 * Parent ledger picker for the "+" dialogs.
 *
 * Every parent group the workspace has, opening on ``defaultParent``.
 * Pick only: parent groups come from Tally and cannot be created here.
 */
const ParentLedgerField = ({
  organizationId,
  enabled,
  defaultParent,
  value,
  onChange,
  labelClassName,
}) => {
  const { data, isLoading } = useGetParentLedgers(organizationId, { enabled });
  const parents = data?.results || data || [];
  const options = Array.from(
    new Set([
      defaultParent,
      ...(Array.isArray(parents) ? parents.map((p) => p.parent) : []),
    ]),
  )
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({ id: name, name }));

  return (
    <div>
      <label className={labelClassName}>Parent Ledger</label>
      <SearchableDropdown
        options={options}
        value={value || null}
        onChange={(name) => onChange(name || "")}
        placeholder={defaultParent}
        searchPlaceholder="Search parent groups…"
        optionLabelKey="name"
        optionValueKey="id"
        loading={isLoading}
        size="sm"
      />
    </div>
  );
};

export default ParentLedgerField;
