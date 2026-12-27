import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/utils/apiClient";

// ==================== CREDENTIALS ====================

// Get Zoho integration status
export const useGetZohoStatus = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ["zohoStatus", organizationId],
    queryFn: () => apiFetch(`zoho/org/${organizationId}/status/`),
    enabled: !!organizationId,
    ...options,
  });
};

// Fetch Zoho credentials
export const useGetZohoCredentials = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ["zohoCredentials", organizationId],
    queryFn: () => apiFetch(`zoho/org/${organizationId}/settings/credentials/`),
    enabled: !!organizationId,
    retry: (failureCount, error) => {
      // Don't retry on 404 - it's an expected state for first-time users
      if (error?.response?.status === 404) {
        return false;
      }
      return failureCount < 3;
    },
    ...options,
  });
};

// Sync Zoho credentials
export const useSyncZohoCredentials = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (organizationId) =>
      apiFetch(`zoho/${organizationId}/credentials/sync/`, {
        method: "POST",
      }),
    onSuccess: (data, organizationId) => {
      queryClient.invalidateQueries({
        queryKey: ["zohoCredentials", organizationId],
      });
    },
  });
};

// Generate Zoho token
export const useGenerateZohoToken = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (organizationId) =>
      apiFetch(`zoho/org/${organizationId}/generate-token/`, {
        method: "POST",
      }),
    onSuccess: (data, organizationId) => {
      queryClient.invalidateQueries({
        queryKey: ["zohoCredentials", organizationId],
      });
    },
  });
};

// Initiate Zoho OAuth flow
export const useInitiateZohoOAuth = () => {
  return useMutation({
    mutationFn: (organizationId) =>
      apiFetch(`zoho/org/${organizationId}/oauth/initiate/`, {
        method: "POST",
      }),
  });
};

// Handle OAuth callback
export const useHandleOAuthCallback = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ organizationId, code, state }) => {
      const params = new URLSearchParams({ code, state }).toString();
      return apiFetch(`zoho/org/${organizationId}/oauth/callback/?${params}`);
    },
    onSuccess: (data, { organizationId }) => {
      queryClient.invalidateQueries({
        queryKey: ["zohoCredentials", organizationId],
      });
      queryClient.invalidateQueries({
        queryKey: ["zohoStatus", organizationId],
      });
    },
  });
};

// ==================== CHART OF ACCOUNTS ====================

// Fetch Chart of Accounts
export const useGetChartOfAccounts = (
  { organizationId, page = 1 },
  options = {}
) => {
  return useQuery({
    queryKey: ["zohoChartOfAccounts", organizationId, page],
    queryFn: () =>
      apiFetch(
        `zoho/org/${organizationId}/chart-of-accounts/${
          page ? `?page=${page}` : ""
        }`
      ),
    enabled: !!organizationId,
    ...options,
  });
};

// Fetch ALL Chart of Accounts (for dropdowns)
export const useGetAllChartOfAccounts = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ["zohoAllChartOfAccounts", organizationId],
    queryFn: async () => {
      let allResults = [];
      let page = 1;
      let hasMore = true;

      while (hasMore) {
        const response = await apiFetch(
          `zoho/org/${organizationId}/chart-of-accounts/?page=${page}`
        );

        if (response.results && response.results.length > 0) {
          allResults = [...allResults, ...response.results];

          // Check if there's a next page
          hasMore = !!response.next;
          page++;
        } else {
          hasMore = false;
        }
      }

      return { results: allResults, count: allResults.length };
    },
    enabled: !!organizationId,
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes since this data doesn't change often
    ...options,
  });
};

// Sync Chart of Accounts
export const useSyncChartOfAccounts = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (organizationId) =>
      apiFetch(`zoho/org/${organizationId}/chart-of-accounts/sync/`, {
        method: "POST",
      }),
    onSuccess: (data, organizationId) => {
      queryClient.invalidateQueries({
        queryKey: ["zohoChartOfAccounts", organizationId],
      });
    },
  });
};

// ==================== TAXES ====================

// Fetch Taxes
export const useGetTaxes = ({ organizationId, page = 1 }, options = {}) => {
  return useQuery({
    queryKey: ["zohoTaxes", organizationId, page],
    queryFn: () =>
      apiFetch(
        `zoho/org/${organizationId}/taxes/${page ? `?page=${page}` : ""}`
      ),
    enabled: !!organizationId,
    ...options,
  });
};

// Fetch ALL Taxes (for dropdowns)
export const useGetAllTaxes = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ["zohoAllTaxes", organizationId],
    queryFn: async () => {
      let allResults = [];
      let page = 1;
      let hasMore = true;

      while (hasMore) {
        const response = await apiFetch(
          `zoho/org/${organizationId}/taxes/?page=${page}`
        );

        if (response.results && response.results.length > 0) {
          allResults = [...allResults, ...response.results];
          hasMore = !!response.next;
          page++;
        } else {
          hasMore = false;
        }
      }

      return { results: allResults, count: allResults.length };
    },
    enabled: !!organizationId,
    staleTime: 5 * 60 * 1000,
    ...options,
  });
};

// Sync Taxes
export const useSyncTaxes = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (organizationId) =>
      apiFetch(`zoho/org/${organizationId}/taxes/sync/`, {
        method: "POST",
      }),
    onSuccess: (data, organizationId) => {
      queryClient.invalidateQueries({
        queryKey: ["zohoTaxes", organizationId],
      });
    },
  });
};

// ==================== TDS/TCS ====================

// Fetch TDS/TCS
export const useGetTdsTcs = (
  { organizationId, page = 1, tax_type },
  options = {}
) => {
  return useQuery({
    queryKey: ["zohoTdsTcs", organizationId, page, tax_type],
    queryFn: () => {
      const params = new URLSearchParams();
      if (page) params.append("page", page);
      if (tax_type) params.append("tax_type", tax_type);

      return apiFetch(
        `zoho/org/${organizationId}/tds-tcs/${
          params.toString() ? `?${params.toString()}` : ""
        }`
      );
    },
    enabled: !!organizationId,
    ...options,
  });
};

// Fetch ALL TDS/TCS (for dropdowns)
export const useGetAllTdsTcs = ({ organizationId, tax_type }, options = {}) => {
  return useQuery({
    queryKey: ["zohoAllTdsTcs", organizationId, tax_type],
    queryFn: async () => {
      let allResults = [];
      let page = 1;
      let hasMore = true;

      while (hasMore) {
        const params = new URLSearchParams();
        params.append("page", page);
        if (tax_type) params.append("tax_type", tax_type);

        const response = await apiFetch(
          `zoho/org/${organizationId}/tds-tcs/?${params.toString()}`
        );

        if (response.results && response.results.length > 0) {
          allResults = [...allResults, ...response.results];
          hasMore = !!response.next;
          page++;
        } else {
          hasMore = false;
        }
      }

      return { results: allResults, count: allResults.length };
    },
    enabled: !!organizationId,
    staleTime: 5 * 60 * 1000,
    ...options,
  });
};

// Sync TDS/TCS
export const useSyncTdsTcs = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (organizationId) =>
      apiFetch(`zoho/org/${organizationId}/tds-tcs/sync/`, {
        method: "POST",
      }),
    onSuccess: (data, organizationId) => {
      queryClient.invalidateQueries({
        queryKey: ["zohoTdsTcs", organizationId],
      });
    },
  });
};

// ==================== VENDORS ====================

// Fetch Vendors
// `withDefaults` adds the contact's default line account, off by default
// because it joins a second table only the config screen reads.
export const useGetVendors = (organizationId, options = {}) => {
  const { withDefaults = false, ...queryOptions } = options;
  return useQuery({
    queryKey: ["zohoVendors", organizationId, withDefaults],
    queryFn: () =>
      apiFetch(
        `zoho/org/${organizationId}/vendors/${withDefaults ? "?with_defaults=1" : ""}`
      ),
    enabled: !!organizationId,
    ...queryOptions,
  });
};

// Fetch ALL vendors (for the pickers on the bill pages). The paged list is
// 25 rows, so a picker reading it hid every vendor after the first page.
export const useGetAllVendors = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ["zohoAllVendors", organizationId],
    queryFn: async () => {
      const results = [];
      let page = 1;
      let hasMore = true;

      while (hasMore) {
        const response = await apiFetch(
          `zoho/org/${organizationId}/vendors/?page=${page}&page_size=100`
        );
        results.push(...(response.results || []));
        hasMore = !!response.next;
        page++;
      }

      return { results, count: results.length };
    },
    enabled: !!organizationId,
    ...options,
  });
};

// Sync Vendors
export const useSyncVendors = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (organizationId) =>
      apiFetch(`zoho/org/${organizationId}/vendors/sync/`, {
        method: "POST",
      }),
    onSuccess: (data, organizationId) => {
      queryClient.invalidateQueries({
        queryKey: ["zohoVendors", organizationId],
      });
      queryClient.invalidateQueries({
        queryKey: ["zohoAllVendors", organizationId],
      });
    },
  });
};

// ==================== CUSTOMERS ====================

// Fetch Customers
// `withDefaults` as on vendors above.
export const useGetCustomers = (organizationId, options = {}) => {
  const { withDefaults = false, ...queryOptions } = options;
  return useQuery({
    queryKey: ["zohoCustomers", organizationId, withDefaults],
    queryFn: () =>
      apiFetch(
        `zoho/org/${organizationId}/customers/${withDefaults ? "?with_defaults=1" : ""}`
      ),
    enabled: !!organizationId,
    ...queryOptions,
  });
};

// Fetch ALL Customers (for dropdowns). The customers endpoint paginates
// like the chart of accounts one, so the sales/receipt pickers have to walk
// every page or they silently offer only the first.
export const useGetAllCustomers = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ["zohoAllCustomers", organizationId],
    queryFn: async () => {
      let allResults = [];
      let page = 1;
      let hasMore = true;

      while (hasMore) {
        const response = await apiFetch(
          `zoho/org/${organizationId}/customers/?page=${page}`
        );

        if (response.results && response.results.length > 0) {
          allResults = [...allResults, ...response.results];
          hasMore = !!response.next;
          page++;
        } else {
          hasMore = false;
        }
      }

      return { results: allResults, count: allResults.length };
    },
    enabled: !!organizationId,
    staleTime: 5 * 60 * 1000,
    ...options,
  });
};

// Sync Customers
export const useSyncCustomers = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (organizationId) =>
      apiFetch(`zoho/org/${organizationId}/customers/sync/`, {
        method: "POST",
      }),
    onSuccess: (data, organizationId) => {
      queryClient.invalidateQueries({
        queryKey: ["zohoCustomers", organizationId],
      });
      queryClient.invalidateQueries({
        queryKey: ["zohoAllCustomers", organizationId],
      });
    },
  });
};

// ==================== CONTACT DEFAULTS ====================

const CONTACT_QUERY_KEY = {
  vendors: "zohoVendors",
  customers: "zohoCustomers",
};

/**
 * Set (or clear) one contact's default line account. `accountId: null`
 * clears it. Zoho has no item master, so the account is the whole default.
 */
export const useSetZohoContactDefault = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ organizationId, contactType, contactId, accountId }) =>
      apiFetch(
        `zoho/org/${organizationId}/${contactType}/${contactId}/default/`,
        {
          method: "PUT",
          body: JSON.stringify({ account_id: accountId ?? null }),
          headers: { "Content-Type": "application/json" },
        }
      ),
    onSuccess: (data, variables) => {
      const defaults = {
        default_account_id: data?.default_account_id ?? null,
        default_account_name: data?.default_account_name ?? null,
        default_source: data?.default_source ?? null,
      };
      const key = CONTACT_QUERY_KEY[variables.contactType];
      queryClient.setQueriesData(
        {
          predicate: (query) =>
            query.queryKey?.[0] === key &&
            query.queryKey?.[1] === variables.organizationId,
        },
        (old) => {
          if (!old?.results) return old;
          return {
            ...old,
            results: old.results.map((r) =>
              r.id === variables.contactId ? { ...r, ...defaults } : r
            ),
          };
        }
      );
    },
  });
};

// ==================== VENDOR CREDITS ====================

// Fetch Vendor Credits
export const useGetVendorCredits = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ["zohoVendorCredits", organizationId],
    queryFn: () => apiFetch(`zoho/org/${organizationId}/vendor-credits/`),
    enabled: !!organizationId,
    ...options,
  });
};

// Sync Vendor Credits
export const useSyncVendorCredits = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (organizationId) =>
      apiFetch(`zoho/org/${organizationId}/vendor-credits/sync/`, {
        method: "POST",
      }),
    onSuccess: (data, organizationId) => {
      queryClient.invalidateQueries({
        queryKey: ["zohoVendorCredits", organizationId],
      });
    },
  });
};
