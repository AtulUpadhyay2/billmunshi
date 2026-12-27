import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/utils/apiClient";
import { addToZohoList } from "./addToZohoList";

/**
 * Create a vendor or customer in the client's Zoho Books.
 *
 * The endpoint answers 409 with the contacts it found rather than
 * creating a near-duplicate, so the caller has to handle that case —
 * `apiFetch` rejects, and the candidates are on the error body. Resend
 * with `force: true` once the operator has looked at them and said it
 * really is a new supplier.
 *
 * On success the contact is already recorded locally, so the vendor and
 * customer lists are invalidated and the new row can be picked straight
 * away without pressing Sync.
 */
export const useCreateZohoContact = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ organizationId, ...body }) =>
      apiFetch(`zoho/org/${organizationId}/contacts/create/`, {
        method: "POST",
        body,
      }),
    onSuccess: (data, variables) => {
      // Both caches, not one. The paged list feeds the masters screen and
      // the "all" list feeds the dropdowns on the bill pages; they do not
      // prefix-match, so invalidating only the first left a contact that
      // had just been created missing from the very box that created it.
      const [pagedKey, allKey] =
        variables.contact_type === "customer"
          ? ["zohoCustomers", "zohoAllCustomers"]
          : ["zohoVendors", "zohoAllVendors"];
      addToZohoList(queryClient, [allKey, variables.organizationId], {
        id: data.id,
        contactId: data.contact_id,
        companyName: data.company_name,
        gstNo: data.gst_no,
      });
      for (const key of [pagedKey, allKey]) {
        queryClient.invalidateQueries({
          queryKey: [key, variables.organizationId],
        });
      }
    },
  });
};
