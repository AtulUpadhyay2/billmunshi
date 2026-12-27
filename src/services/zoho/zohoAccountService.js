import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/utils/apiClient";
import { addToZohoList } from "./addToZohoList";

/**
 * Create a chart-of-accounts head in the client's Zoho Books.
 *
 * Only heads that can sit on a line of a bill can be created — expense,
 * income, an asset. A bank or a control account is the structure of the
 * books and belongs to the accountant, and the server refuses those.
 *
 * The endpoint answers 409 with what the duplicate search found rather
 * than creating a second head with the same name; `apiFetch` rejects and
 * the candidates are on the error body. Resend with `force: true` once
 * the operator has looked at them.
 *
 * Both chart-of-accounts caches are invalidated. The paged one feeds the
 * masters screen and the "all" one feeds the dropdowns on the bill pages
 * — invalidating only one leaves the operator with a head that exists
 * but cannot be picked, which is how this goes wrong silently.
 */
export const useCreateZohoAccount = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ organizationId, ...body }) =>
      apiFetch(`zoho/org/${organizationId}/accounts/create/`, {
        method: "POST",
        body,
      }),
    onSuccess: (data, variables) => {
      addToZohoList(
        queryClient,
        ["zohoAllChartOfAccounts", variables.organizationId],
        {
          id: data.id,
          accountId: data.account_id,
          accountName: data.account_name,
          accountType: data.account_type,
        },
      );
      for (const key of ["zohoChartOfAccounts", "zohoAllChartOfAccounts"]) {
        queryClient.invalidateQueries({
          queryKey: [key, variables.organizationId],
        });
      }
    },
  });
};
