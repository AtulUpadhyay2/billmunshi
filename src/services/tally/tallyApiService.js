import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import apiClient, { apiFetch } from '@/utils/apiClient';

// ===========================
// TALLY CONFIGS
// ===========================

/**
 * Get Tally configuration for an organization (single endpoint)
 */
export const useGetTallyConfig = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ['tallyConfig', organizationId],
    queryFn: async () => {
      const response = await apiFetch(`tally/org/${organizationId}/config/`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });
      return response;
    },
    enabled: !!organizationId,
    ...options,
  });
};

/**
 * Create or update Tally configuration (single endpoint handles both)
 */
export const useCreateOrUpdateTallyConfig = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ organizationId, ...configData }) => {
      const response = await apiFetch(`tally/org/${organizationId}/config/save/`, {
        method: 'POST',
        body: JSON.stringify(configData),
        headers: {
          'Content-Type': 'application/json',
        },
      });
      return response;
    },
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['tallyConfig', variables.organizationId] });

      // Every ledger dropdown is scoped by one of the config's parent
      // groups, so changing the config changes what belongs in them.
      //
      // Only the config query was invalidated here. With `staleTime` at
      // five minutes and `refetchOnMount` off, an operator who had just
      // configured "Customer ledgers" went back to the invoice and saw
      // the same empty picker they came from — for five minutes, or
      // until they reloaded the page. The configuration had saved; it
      // just could not be seen to have saved.
      //
      // Matched on the key rather than listed one by one: a thirteenth
      // dropdown added later is covered without anybody remembering to
      // come back here. The two vouchers that build their own query
      // inline (receipt/payment mode) follow the same naming and are
      // caught too.
      queryClient.invalidateQueries({
        predicate: (query) => {
          const key = query.queryKey?.[0];
          return typeof key === 'string' && /^tally.*Ledgers$/.test(key);
        },
      });
    },
  });
};

// ===========================
// BILL IMAGE SCANNER (server-side OpenCV)
// ===========================

/**
 * Send a bill image to the server for CamScanner-style enhancement.
 *
 * The same backend helper (apps/common/image_enhancement.py) is mounted under
 * both /tally/.../scan/process/ and /zoho/.../scan/process/, so we pick the
 * correct URL based on `module` ("tally" by default).
 *
 * Args:
 *   organizationId
 *   module:   "tally" | "zoho"           — default "tally"
 *   image:    File   — raw image picked by the operator
 *   corners?: [{x,y}, ...4]  — optional, in working-resolution coords from
 *                              a previous response. If omitted, server
 *                              auto-detects.
 *   filter?:  "bw" | "grayscale" | "original"  — default "bw"
 *
 * Returns:
 *   { success, enhanced_b64, corners: [{x,y}, ...], image_size: {width,height} }
 */
export const useProcessBillScan = () => {
  return useMutation({
    mutationFn: async ({
      organizationId,
      module = "tally",
      image,
      corners,
      filter,
    }) => {
      const formData = new FormData();
      formData.append("image", image);
      if (corners && corners.length === 4) {
        formData.append("corners", JSON.stringify(corners));
      }
      if (filter) {
        formData.append("filter", filter);
      }
      const base = module === "zoho" ? "zoho" : "tally";
      const response = await apiClient.post(
        `${base}/org/${organizationId}/scan/process/`,
        formData,
        { headers: { "Content-Type": "multipart/form-data" } },
      );
      return response.data;
    },
  });
};

// ===========================
// GST RATE → LEDGER MAPPINGS
// ===========================

/**
 * Get per-org GST rate → CGST/SGST/IGST ledger mappings.
 * Used for line-item level tax assignment on mixed-rate vendor bills.
 */
export const useGetGstRateLedgerMappings = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ['gstRateLedgerMappings', organizationId],
    queryFn: async () => {
      const response = await apiFetch(
        `tally/org/${organizationId}/config/gst-rate-mappings/`,
        {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        }
      );
      return response;
    },
    enabled: !!organizationId,
    ...options,
  });
};

/**
 * Bulk upsert GST rate → ledger mappings.
 * Body shape: { mappings: [{ rate, cgst_ledger, sgst_ledger, igst_ledger }, ...] }
 */
export const useUpsertGstRateLedgerMappings = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ organizationId, mappings }) => {
      const response = await apiFetch(
        `tally/org/${organizationId}/config/gst-rate-mappings/save/`,
        {
          method: 'POST',
          body: JSON.stringify({ mappings }),
          headers: { 'Content-Type': 'application/json' },
        }
      );
      return response;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ['gstRateLedgerMappings', variables.organizationId],
      });
    },
  });
};

/**
 * Delete a single GST rate → ledger mapping by id.
 */
export const useDeleteGstRateLedgerMapping = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ organizationId, mappingId }) => {
      const response = await apiFetch(
        `tally/org/${organizationId}/config/gst-rate-mappings/${mappingId}/delete/`,
        {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
        }
      );
      return response;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ['gstRateLedgerMappings', variables.organizationId],
      });
    },
  });
};

/**
 * Get all Parent Ledgers for an organization (for form options)
 */
export const useGetParentLedgers = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ['parentLedgers', organizationId],
    queryFn: async () => {
      const response = await apiFetch(`tally/org/${organizationId}/parent-ledgers/`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });
      return response;
    },
    enabled: !!organizationId,
    ...options,
  });
};

// ===========================
// TALLY LEDGERS
// ===========================

/**
 * Get all Tally ledgers for an organization
 */
export const useGetTallyLedgers = (organizationId, options = {}) => {
  // `withUsage` adds the voucher count and the expense-ledger flag the
  // chart-of-accounts page shows (Correction 28). It is off by default
  // because computing it walks every voucher relation, and most callers
  // only want the master list.
  // `withDefaults` adds the party-level default ledger / stock item the
  // same page edits. Also off by default: it joins a second table that
  // only matters for Sundry Creditors and Sundry Debtors.
  const { withUsage = false, withDefaults = false, ...queryOptions } = options;
  return useQuery({
    queryKey: ['tallyLedgers', organizationId, withUsage, withDefaults],
    queryFn: async () => {
      const params = [];
      if (withUsage) params.push('with_usage=1');
      if (withDefaults) params.push('with_defaults=1');
      const query = params.length ? `?${params.join('&')}` : '';
      const response = await apiFetch(`tally/org/${organizationId}/ledgers/${query}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });
      return response;
    },
    enabled: !!organizationId,
    ...queryOptions,
  });
};

/**
 * Set (or clear) one party ledger's default line ledger and stock item.
 *
 * Either half is optional; `null` clears that half, and clearing both
 * drops the row server-side and returns all five fields as null.
 *
 * The response is written straight into whatever `tallyLedgers` queries
 * are cached rather than invalidating them: the page that edits these is
 * the one query that asks for `with_usage`, and refetching it to learn a
 * value the response already carried would walk every voucher relation
 * on each keystroke-sized edit.
 */
export const useSetTallyLedgerDefault = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ organizationId, ledgerId, ...fields }) => {
      const body = {};
      if ('ledger_id' in fields) body.ledger_id = fields.ledger_id;
      if ('stock_item_id' in fields) body.stock_item_id = fields.stock_item_id;
      const response = await apiFetch(
        `tally/org/${organizationId}/ledgers/${ledgerId}/default/`,
        {
          method: 'PUT',
          body: JSON.stringify(body),
          headers: { 'Content-Type': 'application/json' },
        },
      );
      return response;
    },
    onSuccess: (data, variables) => {
      const defaults = {
        default_ledger_id: data?.default_ledger_id ?? null,
        default_ledger_name: data?.default_ledger_name ?? null,
        default_item_id: data?.default_item_id ?? null,
        default_item_name: data?.default_item_name ?? null,
        default_source: data?.default_source ?? null,
      };
      queryClient.setQueriesData(
        {
          predicate: (query) =>
            query.queryKey?.[0] === 'tallyLedgers' &&
            query.queryKey?.[1] === variables.organizationId,
        },
        (old) => {
          if (!old?.grouped_ledgers) return old;
          const grouped = {};
          Object.entries(old.grouped_ledgers).forEach(([key, group]) => {
            grouped[key] = {
              ...group,
              ledgers: (group.ledgers || []).map((l) =>
                l.id === variables.ledgerId ? { ...l, ...defaults } : l,
              ),
            };
          });
          return { ...old, grouped_ledgers: grouped };
        },
      );
    },
  });
};

/**
 * Get Tally vendor ledgers for an organization
 */
/**
 * Customer ledgers — the sales-side party list, scoped by the
 * ``customer_parents`` config group (normally Sundry Debtors).
 */
export const useGetTallyCustomerLedgers = (organizationId, options = {}) => {
  // `withDefaults` adds each customer's remembered default line ledger, for
  // the receipt page's fill-on-pick. Off by default, as on the ledger list.
  const { withDefaults = false, ...queryOptions } = options;
  return useQuery({
    queryKey: ['tallyCustomerLedgers', organizationId, withDefaults],
    queryFn: async () => {
      const response = await apiFetch(
        `tally/org/${organizationId}/configs/ledgers/?parent_type=customer_parents${
          withDefaults ? '&with_defaults=1' : ''
        }`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );
      return response;
    },
    enabled: !!organizationId,
    ...queryOptions,
  });
};

/**
 * Sales ledgers — the revenue accounts a sales line is credited to,
 * scoped by the ``sales_coa_parents`` config group.
 */
export const useGetTallySalesLedgers = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ['tallySalesLedgers', organizationId],
    queryFn: async () => {
      const response = await apiFetch(
        `tally/org/${organizationId}/configs/ledgers/?parent_type=sales_coa_parents`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );
      return response;
    },
    enabled: !!organizationId,
    ...options,
  });
};

/**
 * RCM payable ledgers — where a reverse-charge liability is owed,
 * scoped by the ``rcm_parents`` config group.
 *
 * Deliberately its own group: the input-credit ledger and the payable
 * ledger are different accounts even though both sit under Duties &
 * Taxes, and posting the liability to the credit ledger would cancel
 * the credit out instead of recording the debt.
 */
export const useGetTallyRcmLedgers = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ['tallyRcmLedgers', organizationId],
    queryFn: async () => {
      const response = await apiFetch(
        `tally/org/${organizationId}/configs/ledgers/?parent_type=rcm_parents`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );
      return response;
    },
    enabled: !!organizationId,
    ...options,
  });
};

export const useGetTallyVendorLedgers = (organizationId, options = {}) => {
  // `withDefaults` as on customers above — the payment page's fill-on-pick.
  const { withDefaults = false, ...queryOptions } = options;
  return useQuery({
    queryKey: ['tallyVendorLedgers', organizationId, withDefaults],
    queryFn: async () => {
      const response = await apiFetch(
        `tally/org/${organizationId}/configs/ledgers/?parent_type=vendor_parents${
          withDefaults ? '&with_defaults=1' : ''
        }`,
        {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
        }
      );
      return response;
    },
    enabled: !!organizationId,
    ...queryOptions,
  });
};

/**
 * Get Tally tax ledgers for an organization
 */
export const useGetTallyTaxLedgers = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ['tallyTaxLedgers', organizationId],
    queryFn: async () => {
      const response = await apiFetch(
        `tally/org/${organizationId}/configs/ledgers/?parent_type=chart_of_accounts_parents`,
        {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
        }
      );
      return response;
    },
    enabled: !!organizationId,
    ...options,
  });
};

/**
 * Get Tally expense chart of accounts ledgers for an organization
 */
export const useGetTallyExpenseChartOfAccountsLedgers = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ['tallyExpenseChartOfAccountsLedgers', organizationId],
    queryFn: async () => {
      const response = await apiFetch(
        `tally/org/${organizationId}/configs/ledgers/?parent_type=chart_of_accounts_expense_parents`,
        {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
        }
      );
      return response;
    },
    enabled: !!organizationId,
    ...options,
  });
};

/**
 * Get Tally purchase ledgers for an organization
 */
export const useGetTallyPurchaseLedgers = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ['tallyPurchaseLedgers', organizationId],
    queryFn: async () => {
      const response = await apiFetch(
        `tally/org/${organizationId}/configs/ledgers/?parent_type=chart_of_accounts_parents`,
        {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
        }
      );
      return response;
    },
    enabled: !!organizationId,
    ...options,
  });
};

/** Bank and cash ledgers a payment can be made from. */
export const useGetTallyPaymentModeLedgers = (organizationId, options = {}) =>
  useQuery({
    queryKey: ['tallyPaymentModeLedgers', organizationId],
    queryFn: () =>
      apiFetch(
        `tally/org/${organizationId}/configs/ledgers/?parent_type=payment_parents`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      ),
    enabled: !!organizationId,
    ...options,
  });

/**
 * Get Tally TDS ledgers for an organization.
 *
 * Scoped by `tds_parents`, which is what the backend resolves a TDS
 * ledger against (the 'TDS' entry in views/helpers.py). The journal's
 * TDS picker used to read `chart_of_accounts_parents` — the PURCHASE
 * group — so on any setup where those two groups differ it offered the
 * wrong ledgers, and on a setup with no purchase accounts it offered
 * none at all.
 */
export const useGetTallyTdsLedgers = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ['tallyTdsLedgers', organizationId],
    queryFn: async () => {
      const response = await apiFetch(
        `tally/org/${organizationId}/configs/ledgers/?parent_type=tds_parents`,
        {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
        }
      );
      return response;
    },
    enabled: !!organizationId,
    ...options,
  });
};

/**
 * Get Tally CGST ledgers for an organization
 */
export const useGetTallyCgstLedgers = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ['tallyCgstLedgers', organizationId],
    queryFn: async () => {
      const response = await apiFetch(
        `tally/org/${organizationId}/configs/ledgers/?parent_type=cgst_parents`,
        {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
        }
      );
      return response;
    },
    enabled: !!organizationId,
    ...options,
  });
};

/**
 * Get Tally SGST ledgers for an organization
 */
export const useGetTallySgstLedgers = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ['tallySgstLedgers', organizationId],
    queryFn: async () => {
      const response = await apiFetch(
        `tally/org/${organizationId}/configs/ledgers/?parent_type=sgst_parents`,
        {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
        }
      );
      return response;
    },
    enabled: !!organizationId,
    ...options,
  });
};

/**
 * Get Tally IGST ledgers for an organization
 */
export const useGetTallyIgstLedgers = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ['tallyIgstLedgers', organizationId],
    queryFn: async () => {
      const response = await apiFetch(
        `tally/org/${organizationId}/configs/ledgers/?parent_type=igst_parents`,
        {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
        }
      );
      return response;
    },
    enabled: !!organizationId,
    ...options,
  });
};

/**
 * A ledger dropdown is this request with a different parent group. The
 * hooks above each carry their own copy; these are written through one
 * factory so the groups added from here on stay one line each. Query
 * keys keep the same shape, which is what the cache invalidation in this
 * file matches on.
 */
const parentGroupLedgers = (queryKey, parentType) =>
  (organizationId, options = {}) =>
    useQuery({
      queryKey: [queryKey, organizationId],
      queryFn: () =>
        apiFetch(
          `tally/org/${organizationId}/configs/ledgers/?parent_type=${parentType}`,
          { method: 'GET', headers: { 'Content-Type': 'application/json' } },
        ),
      enabled: !!organizationId,
      ...options,
    });

// The combined groups the client asked for in December 2026: one GST
// group in place of IGST/CGST/SGST, one Purchase & Expense group in
// place of two, and the Journal entry's own two. The server falls back
// to the groups each replaced, so these answer for a workspace that has
// not re-saved its Tally settings yet.
export const useGetTallyGstLedgers = parentGroupLedgers(
  'tallyGstLedgers', 'gst_parents',
);

export const useGetTallyPurchaseExpenseLedgers = parentGroupLedgers(
  'tallyPurchaseExpenseLedgers', 'purchase_expense_parents',
);

export const useGetTallyAdhocLedgers = parentGroupLedgers(
  'tallyAdhocLedgers', 'adhoc_parents',
);

export const useGetTallyBalanceSheetLedgers = parentGroupLedgers(
  'tallyBalanceSheetLedgers', 'balance_sheet_parents',
);

/**
 * Get all Tally masters for an organization
 */
export const useGetTallyMasters = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ['tallyMasters', organizationId],
    queryFn: async () => {
      const response = await apiFetch(`tally/org/${organizationId}/masters/`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });
      return response;
    },
    enabled: !!organizationId,
    ...options,
  });
};

/**
 * Get help data for an organization
 */
export const useGetHelpData = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ['tallyHelp', organizationId],
    queryFn: async () => {
      const response = await apiFetch(`tally/org/${organizationId}/help/`, {
        method: 'GET',
      });
      return response;
    },
    enabled: !!organizationId,
    staleTime: 5 * 60 * 1000,
    ...options,
  });
};

/**
 * Poll the Tally TCP bridge health status. Returns whether the last
 * ping from the connector arrived within the server-side threshold
 * (currently 15 min = 10 min interval + 5 min grace). Refetched
 * automatically so the Account Info badge reflects reality without
 * a page reload.
 *
 * Response shape:
 *   { connected: boolean, last_ping_at: string|null,
 *     seconds_since_ping: number|null, threshold_seconds: number,
 *     ping_interval_seconds: number, message: string }
 */
export const useGetTallyHealthStatus = (organizationId, options = {}) => {
  return useQuery({
    queryKey: ['tallyHealth', organizationId],
    queryFn: async () => {
      const response = await apiFetch(`tally/org/${organizationId}/health/`, {
        method: 'GET',
      });
      return response;
    },
    enabled: !!organizationId,
    refetchInterval: 60 * 1000,
    refetchIntervalInBackground: false,
    staleTime: 30 * 1000,
    ...options,
  });
};

/**
 * Get the admin-managed Tally setup guide steps.
 * Returns: { steps: [{ id, step_number, title, description, image_url, image_alt, order }] }
 */
export const useGetTallySetupGuide = (options = {}) => {
  return useQuery({
    queryKey: ['tallySetupGuide'],
    queryFn: async () => {
      const response = await apiFetch(`tally/setup-guide/`, {
        method: 'GET',
      });
      return response;
    },
    staleTime: 10 * 60 * 1000,
    ...options,
  });
};
