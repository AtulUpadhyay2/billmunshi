import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/utils/apiClient";

/**
 * Vendors' and customers' bank and contact details.
 *
 * The server answers account admins only. Only the masked values go in
 * the query cache; the full ones are handed straight to the caller.
 */
const json = { "Content-Type": "application/json" };

const detailUrl = (organizationId, ledgerId) =>
  `tally/org/${organizationId}/ledgers/${ledgerId}/party-details/`;

/** Masked details for every party that has any, keyed by ledger id. */
export const useGetPartyDetails = (organizationId, options = {}) =>
  useQuery({
    queryKey: ["tallyPartyDetails", organizationId],
    queryFn: () =>
      apiFetch(`tally/org/${organizationId}/party-details/`, { headers: json }),
    ...options,
  });

/** One party's full details. The server records each call. */
export const fetchPartyDetails = (organizationId, ledgerId) =>
  apiFetch(detailUrl(organizationId, ledgerId), { headers: json });

export const useSavePartyDetails = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, ledgerId, values }) =>
      apiFetch(detailUrl(organizationId, ledgerId), {
        method: "PUT",
        body: JSON.stringify(values),
        headers: json,
      }),
    // The full values travel as the mutation's variables; do not keep
    // them in memory once it has finished.
    gcTime: 0,
    onSuccess: (data, { organizationId, ledgerId }) => {
      queryClient.setQueryData(["tallyPartyDetails", organizationId], (old) => {
        const { [ledgerId]: _previous, ...details } = old?.details ?? {};
        if (data.detail) details[ledgerId] = data.detail;
        return { ...old, details };
      });
    },
  });
};
