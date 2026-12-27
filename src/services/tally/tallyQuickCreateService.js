import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/utils/apiClient";

/**
 * Quick-create service — used by the "+ Add New" modals in the Tally
 * bill detail view and standalone Ledgers / Items pages.
 *
 * Each mutation returns the newly-created row so the caller can push
 * it straight into a dropdown as the selected value.
 */

/**
 * Reload the ledger lists the pickers read, and wait for them.
 *
 * A picker can only show a selection that is in its list, so the row is
 * handed back once the lists have it; before that the box looks empty.
 *
 * Matched on the key's shape, so a picker added later is covered too.
 * ``keys`` narrows it when only one list can have changed. The complete
 * ledger list can be large and no "+" selects from it, so it reloads
 * without being waited for.
 */
export const refreshLedgerPickers = (qc, orgId, keys = null) => {
  qc.invalidateQueries({ queryKey: ["tallyLedgers", orgId] });
  return qc.invalidateQueries({
    predicate: ({ queryKey }) =>
      queryKey?.[1] === orgId &&
      queryKey[0] !== "tallyLedgers" &&
      (keys
        ? keys.includes(queryKey[0])
        : /^tally.*Ledgers$/.test(String(queryKey[0]))),
  });
};

// ----- Vendor ---------------------------------------------------------

export const useQuickCreateVendor = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ organizationId, name, gst_in, parent_ledger_id, parent_ledger_name }) => {
      return apiFetch(`tally/org/${organizationId}/quick-create/vendor/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          gst_in: gst_in || "",
          parent_ledger_id: parent_ledger_id || undefined,
          parent_ledger_name: parent_ledger_name || undefined,
        }),
      });
    },
    onSuccess: (_data, vars) =>
      refreshLedgerPickers(qc, vars.organizationId, ["tallyVendorLedgers"]),
  });
};

// ----- Customer (sales party) -----------------------------------------

export const useQuickCreateCustomer = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ organizationId, name, gst_in, parent_ledger_id, parent_ledger_name }) => {
      return apiFetch(`tally/org/${organizationId}/quick-create/customer/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          gst_in: gst_in || "",
          parent_ledger_id: parent_ledger_id || undefined,
          parent_ledger_name: parent_ledger_name || undefined,
        }),
      });
    },
    onSuccess: (_data, vars) =>
      refreshLedgerPickers(qc, vars.organizationId, ["tallyCustomerLedgers"]),
  });
};

// ----- Ledger (Purchase / Expense) ------------------------------------

export const useQuickCreateLedger = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ organizationId, name, parent_ledger_id, parent_ledger_name }) => {
      return apiFetch(`tally/org/${organizationId}/quick-create/ledger/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          parent_ledger_id: parent_ledger_id || undefined,
          parent_ledger_name: parent_ledger_name || undefined,
        }),
      });
    },
    onSuccess: (_data, vars) =>
      refreshLedgerPickers(qc, vars.organizationId),
  });
};

// ----- Stock Item (Inventory) -----------------------------------------

export const useQuickCreateItem = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      organizationId, name, unit, gst_rate, hsn_code, parent, alias, item_code,
    }) => {
      return apiFetch(`tally/org/${organizationId}/quick-create/item/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          unit: unit || "",
          gst_rate: gst_rate || "",
          hsn_code: hsn_code || "",
          parent: parent || "Primary",
          alias: alias || "",
          item_code: item_code || "",
        }),
      });
    },
    onSuccess: (_data, vars) => {
      // The stock-item dropdown reads ['tallyMasters', orgId]. Nothing
      // is registered under 'tallyStockItems', so this invalidation hit
      // no query at all and a freshly created item never appeared.
      if (_data?.id && _data?.name) {
        qc.setQueryData(["tallyMasters", vars.organizationId], (old) => {
          if (!old?.stock_items) return old;
          if (old.stock_items.some((i) => i.id === _data.id)) return old;
          return { ...old, stock_items: [...old.stock_items, _data] };
        });
      }
      qc.invalidateQueries({ queryKey: ["tallyMasters", vars.organizationId] });
    },
  });
};
