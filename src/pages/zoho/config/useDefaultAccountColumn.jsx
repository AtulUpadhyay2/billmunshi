import { accountOptionLabel } from "@/utils/zohoAccounts";
import React, { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { Icon } from "@iconify/react";
import { toast } from "sonner";
import SearchableDropdown from "@/components/ui/SearchableDropdown";
import {
  useGetAllChartOfAccounts,
  useSetZohoContactDefault,
} from "@/services/zoho/zohoApiService";
import { extractErrorMessage } from "@/utils/apiErrorHandler";

/**
 * One inline default picker. The row's saved value is prepended as an
 * option when the option list does not carry it — an account that has
 * since left the chart of accounts would otherwise render as an empty box
 * and read as "nothing set".
 */
const DefaultAccountPicker = ({
  options,
  value,
  valueName,
  onPick,
  loading,
  saving,
}) => {
  const opts = useMemo(() => {
    if (value && valueName && !options.some((o) => o.value === value)) {
      return [{ value, label: valueName }, ...options];
    }
    return options;
  }, [options, value, valueName]);

  return (
    <SearchableDropdown
      size="sm"
      options={opts}
      value={value || null}
      onChange={(next) => onPick(next || null)}
      onClear={() => onPick(null)}
      placeholder="Set account"
      searchPlaceholder="Type to search..."
      // A saving row is only dimmed, not put back into "Loading…" — the
      // point of saving on the pick is that the new value stays on screen
      // while it goes.
      loading={loading && !value}
      disabled={saving}
    />
  );
};

/**
 * The "Default account" column for the vendor and customer screens. Goes
 * into `ZohoSyncTable`'s `columns` as-is; the editable cell rides in on
 * the column's `render`.
 *
 * @param {"vendors"|"customers"} contactType
 */
const useDefaultAccountColumn = (contactType) => {
  const { selectedOrganization } = useSelector((state) => state.auth);
  const orgId = selectedOrganization?.id;

  const { data: accountsData, isLoading: accountsLoading } =
    useGetAllChartOfAccounts(orgId, { enabled: !!orgId });

  const options = useMemo(
    () =>
      (accountsData?.results || []).map((a) => ({
        value: a.id,
        label: accountOptionLabel(a),
      })),
    [accountsData]
  );

  const setDefaultMutation = useSetZohoContactDefault();
  // Values shown ahead of the server's answer, and rolled back if it never
  // comes. Keyed by contact id; cleared once the response has been written
  // into the query cache.
  const [optimistic, setOptimistic] = useState({});
  const [savingIds, setSavingIds] = useState([]);

  // Contact ids are not shared across organizations; a leftover optimistic
  // value would otherwise sit on whatever row happens to collide.
  useEffect(() => {
    setOptimistic({});
    setSavingIds([]);
  }, [orgId]);

  const handlePick = async (row, accountId, accountName) => {
    const before = optimistic[row.id];

    setOptimistic((prev) => ({
      ...prev,
      [row.id]: {
        default_account_id: accountId,
        default_account_name: accountName,
        default_source: "manual",
      },
    }));
    setSavingIds((prev) => [...prev, row.id]);

    try {
      await setDefaultMutation.mutateAsync({
        organizationId: orgId,
        contactType,
        contactId: row.id,
        accountId,
      });
      // The response is already in the query cache.
      setOptimistic((prev) => {
        const { [row.id]: _done, ...rest } = prev;
        return rest;
      });
    } catch (err) {
      setOptimistic((prev) => {
        const next = { ...prev };
        if (before) next[row.id] = before;
        else delete next[row.id];
        return next;
      });
      toast.error(extractErrorMessage(err, "Failed to save default"));
    } finally {
      setSavingIds((prev) => prev.filter((id) => id !== row.id));
    }
  };

  return {
    key: "default_account_id",
    label: "Default account",
    className: "w-[13rem]",
    render: (row) => {
      const current = { ...row, ...(optimistic[row.id] || {}) };
      return (
        <div className="flex items-center gap-1.5">
          <div className="min-w-0 flex-1">
            <DefaultAccountPicker
              options={options}
              value={current.default_account_id}
              valueName={current.default_account_name}
              loading={accountsLoading}
              saving={savingIds.includes(row.id)}
              onPick={(next) =>
                handlePick(
                  row,
                  next,
                  options.find((o) => o.value === next)?.label || null
                )
              }
            />
          </div>
          {current.default_source === "learned" && (
            <span className="shrink-0 inline-flex items-center gap-0.5 px-1 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 ring-1 ring-slate-200 dark:ring-slate-700">
              <Icon icon="heroicons:sparkles" className="text-[10px]" />
              Auto
            </span>
          )}
        </div>
      );
    },
  };
};

export default useDefaultAccountColumn;
