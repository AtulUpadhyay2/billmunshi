import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import apiClient, { apiFetch } from "@/utils/apiClient";
import { downloadAuthenticatedFile } from "@/utils/downloadFile";

const JSON_HEADERS = { "Content-Type": "application/json" };

// ===========================
// LEDGER OPTIONS
// ===========================

/**
 * Flatten the `configs/ledgers/?parent_type=…` response into options.
 *
 * The endpoint answers `{grouped_ledgers: {k: {parent_name, ledgers}}}`;
 * every dropdown on this page wants one flat list with the group name
 * alongside each ledger.
 */
export const flattenGroupedLedgers = (data) => {
  const groups = data?.grouped_ledgers;
  if (!groups) return [];
  const out = [];
  Object.values(groups).forEach((group) => {
    (group?.ledgers || []).forEach((ledger) =>
      out.push({
        id: ledger.id,
        name: ledger.name,
        parent_name: group.parent_name,
      }),
    );
  });
  return out;
};

/**
 * Put a just-created ledger into this page's own ledger caches.
 *
 * `useQuickCreateLedger` invalidates the *bill* screens' query keys;
 * this grid reads `["bankingLedgers", orgId, parentType]`, which is not
 * among them. Unseeded, the ledger is created and selected and the box
 * still shows its placeholder, because `SearchableDropdown` resolves the
 * label out of `options` — the same failure the bill screens already hit
 * once, which is why `seedLedgerCaches` exists next door.
 *
 * Only a parent group the cache already holds is seeded: inventing one
 * would mean inventing a parent id the server never issued. For a
 * genuinely new group the invalidation below is what brings it in.
 */
export const useSeedBankingLedger = () => {
  const queryClient = useQueryClient();
  return (organizationId, parentTypes, ledger) => {
    if (!ledger?.id || !ledger?.name) return;
    const groupName = ledger.parent_ledger_name || ledger.parent;
    parentTypes.forEach((parentType) => {
      const key = ["bankingLedgers", organizationId, parentType];
      queryClient.setQueryData(key, (old) => {
        const group = groupName ? old?.grouped_ledgers?.[groupName] : null;
        if (!group || !Array.isArray(group.ledgers)) return old;
        if (group.ledgers.some((l) => l.id === ledger.id)) return old;
        return {
          ...old,
          grouped_ledgers: {
            ...old.grouped_ledgers,
            [groupName]: { ...group, ledgers: [...group.ledgers, ledger] },
          },
        };
      });
      queryClient.invalidateQueries({ queryKey: key });
    });
  };
};

/** Ledgers under one TallyConfig parent group. */
export const useLedgersByParentType = (organizationId, parentType, options = {}) =>
  useQuery({
    queryKey: ["bankingLedgers", organizationId, parentType],
    queryFn: () =>
      apiFetch(
        `tally/org/${organizationId}/configs/ledgers/?parent_type=${parentType}`,
        { method: "GET", headers: JSON_HEADERS },
      ),
    enabled: !!organizationId && !!parentType,
    ...options,
  });

// ===========================
// STATEMENTS
// ===========================

export const useGetBankStatements = (organizationId, options = {}) =>
  useQuery({
    queryKey: ["bankStatements", organizationId],
    queryFn: () =>
      apiFetch(`banking/org/${organizationId}/statements/`, {
        method: "GET",
        headers: JSON_HEADERS,
      }),
    enabled: !!organizationId,
    ...options,
  });

export const useUploadBankStatement = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ organizationId, file, bankLedgerId }) => {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("bank_ledger", bankLedgerId);
      const response = await apiClient.post(
        `banking/org/${organizationId}/statements/upload/`,
        formData,
        { headers: { "Content-Type": "multipart/form-data" } },
      );
      return response.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["bankStatements", variables.organizationId],
      });
    },
  });
};

/**
 * Header row, first rows, and the mapping to offer.
 *
 * `column_map_source === "remembered"` means this bank's export has been
 * mapped before — the page skips straight to analysis instead of asking
 * the same question again.
 */
export const useStatementPreview = () =>
  useMutation({
    mutationFn: ({ organizationId, statementId }) =>
      apiFetch(
        `banking/org/${organizationId}/statements/${statementId}/preview/`,
        { method: "GET", headers: JSON_HEADERS },
      ),
  });

export const useAnalyzeBankStatement = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, statementId, columnMap }) =>
      apiFetch(
        `banking/org/${organizationId}/statements/${statementId}/analyze/`,
        {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify(columnMap ? { column_map: columnMap } : {}),
        },
      ),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["bankStatements", variables.organizationId],
      });
      queryClient.invalidateQueries({
        queryKey: ["bankTransactions", variables.organizationId],
      });
    },
  });
};

export const useDeleteBankStatement = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, statementId }) =>
      apiFetch(
        `banking/org/${organizationId}/statements/${statementId}/delete/`,
        { method: "DELETE", headers: JSON_HEADERS },
      ),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["bankStatements", variables.organizationId],
      });
    },
  });
};

export const downloadStatementTemplate = (organizationId) =>
  downloadAuthenticatedFile(
    `banking/org/${organizationId}/statements/template/`,
    { fallbackName: "bank-statement-template.xlsx" },
  );

// ===========================
// TRANSACTIONS
// ===========================

export const useGetBankTransactions = (
  { organizationId, statementId, status, search } = {},
  options = {},
) =>
  useQuery({
    queryKey: [
      "bankTransactions", organizationId, statementId || "", status || "",
      search || "",
    ],
    queryFn: () => {
      const params = new URLSearchParams();
      if (statementId) params.set("statement", statementId);
      if (status) params.set("status", status);
      if (search) params.set("search", search);
      const query = params.toString();
      return apiFetch(
        `banking/org/${organizationId}/transactions/${query ? `?${query}` : ""}`,
        { method: "GET", headers: JSON_HEADERS },
      );
    },
    enabled: !!organizationId,
    ...options,
  });

export const useUpdateBankTransactions = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, transactions }) =>
      apiFetch(`banking/org/${organizationId}/transactions/update/`, {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ transactions }),
      }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["bankTransactions", variables.organizationId],
      });
    },
  });
};

export const useDeleteBankTransaction = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, transactionId }) =>
      apiFetch(
        `banking/org/${organizationId}/transactions/${transactionId}/delete/`,
        { method: "DELETE", headers: JSON_HEADERS },
      ),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["bankTransactions", variables.organizationId],
      });
    },
  });
};

/**
 * Save — persist the edits and run the sync gate, queueing nothing.
 *
 * The Verify button of the bill detail screens, for this grid: the
 * response carries `blocked`, the rows Tally would refuse, so the
 * operator learns it before Sync rather than after.
 */
export const useSaveBankTransactions = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, transactions }) =>
      apiFetch(`banking/org/${organizationId}/transactions/save/`, {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ transactions }),
      }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["bankTransactions", variables.organizationId],
      });
    },
  });
};

/** Pull queued rows back to Draft, so the bridge stops being served them. */
export const useUnqueueBankTransactions = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, transactionIds }) =>
      apiFetch(`banking/org/${organizationId}/transactions/unqueue/`, {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ transaction_ids: transactionIds }),
      }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["bankTransactions", variables.organizationId],
      });
    },
  });
};

/** Queue a whole batch — one call for every selected row. */
export const useSyncBankTransactions = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, transactionIds }) =>
      apiFetch(`banking/org/${organizationId}/transactions/sync/`, {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ transaction_ids: transactionIds }),
      }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["bankTransactions", variables.organizationId],
      });
    },
  });
};
