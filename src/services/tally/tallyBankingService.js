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
  { organizationId, statementId, status } = {},
  options = {},
) =>
  useQuery({
    queryKey: ["bankTransactions", organizationId, statementId || "", status || ""],
    queryFn: () => {
      const params = new URLSearchParams();
      if (statementId) params.set("statement", statementId);
      if (status) params.set("status", status);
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
