import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { Icon } from "@iconify/react";
import ReactSelect from "react-select";
import useDarkMode from "@/hooks/useDarkMode";
import { CARD_TITLE, reactSelectStyles } from "@/constants/ui";
import Modal from "@/components/ui/Modal";
import Tooltip from "@/components/ui/Tooltip";
import {
  useGetTallyConfig,
  useCreateOrUpdateTallyConfig,
  useGetParentLedgers,
  useGetTallyLedgers,
  useGetGstRateLedgerMappings,
  useUpsertGstRateLedgerMappings,
  useGetTallyCgstLedgers,
  useGetTallySgstLedgers,
  useGetTallyIgstLedgers,
} from "@/services/tally/tallyApiService";
import { globalToast } from "@/utils/toast";
import { GST_RATE_PERCENTS } from "@/constants/gstRates";

// "0.00", "5.00", "18.00", "40.00". Only these rows are shown and saved —
// a mapping stored for an old 12% / 28% slab is left untouched, so older
// bills at those rates still resolve their ledgers.
const GST_RATES = GST_RATE_PERCENTS.map((r) => r.toFixed(2));

// The six columns of the tax ledger mapping.
//
// Input is the GST we pay a supplier and claim back; output is the GST
// we charge a customer and owe. They are different ledgers in every
// chart of accounts, and until now one slot per rate served both — so a
// sale could post its tax to an input-credit ledger. The figures still
// balanced, which is why nothing on the voucher looked wrong, and the
// rate-wise summary GSTR-1 is filed from was wrong by the whole line.
//
// Everything in the section — state, save payload, the configured
// count, the table — is derived from this list, so a seventh column
// would be one entry rather than four edits.
const GST_MAPPING_COLUMNS = [
  { key: "cgst_ledger", tax: "cgst", label: "CGST Input", direction: "input" },
  { key: "cgst_output_ledger", tax: "cgst", label: "CGST Output", direction: "output" },
  { key: "sgst_ledger", tax: "sgst", label: "SGST Input", direction: "input" },
  { key: "sgst_output_ledger", tax: "sgst", label: "SGST Output", direction: "output" },
  { key: "igst_ledger", tax: "igst", label: "IGST Input", direction: "input" },
  { key: "igst_output_ledger", tax: "igst", label: "IGST Output", direction: "output" },
];

// Shared app scale — mirrors pages/_shared/BillsList.jsx.
const btnBase =
  "inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-semibold rounded-lg transition-all cursor-pointer disabled:opacity-50";
const btnNeutral =
  `${btnBase} text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800`;
const btnPrimary =
  `${btnBase} text-white bg-blue-600 hover:bg-blue-700 shadow-sm shadow-blue-600/20 ring-1 ring-blue-700/20`;

/* ------------------------------------------------------------------ */
/*  Field labels & metadata                                           */
/* ------------------------------------------------------------------ */
const TAX_FIELDS = [
  { key: "igst_parents", display: "igst_parent_names", label: "IGST input ledgers", icon: "heroicons:receipt-percent" },
  { key: "cgst_parents", display: "cgst_parent_names", label: "CGST input ledgers", icon: "heroicons:receipt-percent" },
  { key: "sgst_parents", display: "sgst_parent_names", label: "SGST input ledgers", icon: "heroicons:receipt-percent" },
  { key: "tds_parents", display: "tds_parent_names", label: "TDS payable", icon: "heroicons:document-currency-rupee" },
];

const ACCOUNT_FIELDS = [
  { side: "purchase", key: "vendor_parents", display: "vendor_parent_names", label: "Vendor ledgers", icon: "heroicons:building-storefront" },
  { side: "purchase", key: "chart_of_accounts_parents", display: "coa_parent_names", label: "Purchase parent ledger", icon: "heroicons:shopping-cart" },
  { side: "purchase", key: "chart_of_accounts_expense_parents", display: "expense_coa_parent_names", label: "Expense parent ledger", icon: "heroicons:credit-card" },
  { side: "purchase", key: "payment_parents", display: "payment_parent_names", label: "Payment ledgers", icon: "heroicons:banknotes" },
  // Sales side. Deliberately separate from the purchase groups: a
  // customer offered as a vendor, or a purchase account offered on a
  // sales line, posts revenue to the wrong side of the books.
  { side: "sales", key: "customer_parents", display: "customer_parent_names", label: "Customer ledgers", icon: "heroicons:user-group" },
  { side: "sales", key: "sales_coa_parents", display: "sales_coa_parent_names", label: "Sales parent ledger", icon: "heroicons:currency-rupee" },
  { side: "sales", key: "receipt_parents", display: "receipt_parent_names", label: "Receipt ledgers", icon: "heroicons:arrow-down-tray" },
  // Where the reverse-charge liability sits. Its own group because the
  // input-credit ledger and the payable ledger are different accounts
  // even though both live under Duties & Taxes.
  { side: "purchase", key: "rcm_parents", display: "rcm_parent_names", label: "RCM payable ledgers", icon: "heroicons:arrows-right-left" },
];

// "Additional Adjustments Mapping" — Cess / Discount / Freight / Round Off / TDS
// each pick ONE concrete Ledger from the org's Chart of Accounts (not a
// parent). Backend fields: `cess_ledger`, `discount_ledger`, etc.
const ADDITIONAL_ADJUSTMENT_FIELDS = [
  {
    key: "cess_ledger",
    display: "cess_ledger_name",
    salesKey: "cess_ledger_sales",
    salesDisplay: "cess_ledger_sales_name",
    label: "Cess",
    hint: "Ledger stamped on lines flagged as Cess.",
    icon: "heroicons:receipt-percent",
    color: "amber",
  },
  {
    key: "discount_ledger",
    display: "discount_ledger_name",
    salesKey: "discount_ledger_sales",
    salesDisplay: "discount_ledger_sales_name",
    label: "Discount",
    hint: "Ledger stamped when the bill carries a discount line.",
    icon: "heroicons:tag",
    color: "rose",
  },
  {
    key: "freight_ledger",
    display: "freight_ledger_name",
    salesKey: "freight_ledger_sales",
    salesDisplay: "freight_ledger_sales_name",
    label: "Freight Charges",
    hint: "Ledger stamped on freight / delivery / shipping lines.",
    icon: "heroicons:truck",
    color: "blue",
  },
  {
    key: "round_off_ledger",
    display: "round_off_ledger_name",
    salesKey: "round_off_ledger_sales",
    salesDisplay: "round_off_ledger_sales_name",
    label: "Round Off",
    hint: "Ledger used for the paise-adjustment entry that balances the voucher.",
    icon: "heroicons:calculator",
    color: "violet",
  },
  {
    key: "tds_ledger",
    display: "tds_ledger_name",
    salesKey: "tds_ledger_sales",
    salesDisplay: "tds_ledger_sales_name",
    label: "TDS",
    hint: "Ledger applied when TDS is deducted at source.",
    icon: "heroicons:document-currency-rupee",
    color: "emerald",
  },
];

// Client Correction 54: when an adjustment has no ledger yet, pre-select the
// first org ledger whose name contains one of these phrases (checked in
// order). Names are compared lower-cased with punctuation collapsed, so
// "Round-Off" matches "round off". The user still confirms via Save.
const ADDITIONAL_ADJUSTMENT_AUTO_RULES = {
  cess_ledger: ["cess"],
  discount_ledger: ["discount received", "purchase discount", "discount credit"],
  freight_ledger: [
    "freight inward",
    "freight expenses",
    "freight expense",
    "freight on purchase",
  ],
  round_off_ledger: ["rounding difference", "round off", "round diff"],
  tds_ledger: ["tds payable"],

  // The sales side wants different ledgers, and the keywords say so: a
  // discount a supplier gives us is income ("discount received"), a
  // discount we give a customer is an expense ("discount allowed"), and
  // freight we pay in is inward while freight we charge out is outward.
  cess_ledger_sales: ["cess on sales", "output cess", "cess"],
  discount_ledger_sales: ["discount allowed", "sales discount", "discount on sales"],
  freight_ledger_sales: [
    "freight outward",
    "freight on sales",
    "delivery charges",
    "freight charges",
  ],
  round_off_ledger_sales: ["rounding difference", "round off", "round diff"],
  tds_ledger_sales: ["tds receivable", "tds on sales", "tds"],
};

// Both slots of every adjustment, flattened — what the state, the save
// payload and the configured count are all built from.
const ADJUSTMENT_SLOT_KEYS = ADDITIONAL_ADJUSTMENT_FIELDS.flatMap((f) => [
  f.key,
  f.salesKey,
]);

const normalizeLedgerName = (name) =>
  String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const findAutoLedger = (fieldKey, options) => {
  const keywords = ADDITIONAL_ADJUSTMENT_AUTO_RULES[fieldKey] || [];
  for (const kw of keywords) {
    // Whole words only — "cess" must not match "Processing Charges".
    const hit = options.find((o) =>
      ` ${normalizeLedgerName(o.label)} `.includes(` ${kw} `),
    );
    if (hit) return hit.value;
  }
  return null;
};

// Once the user has saved this section for an org, stop auto-filling it —
// a field they deliberately left empty must stay empty on later visits.
const autoPickDoneKey = (orgId) => `bm_adj_autopick_done_${orgId}`;
const isAutoPickDone = (orgId) => {
  try {
    return localStorage.getItem(autoPickDoneKey(orgId)) === "1";
  } catch {
    return false;
  }
};
const markAutoPickDone = (orgId) => {
  try {
    localStorage.setItem(autoPickDoneKey(orgId), "1");
  } catch {
    /* storage unavailable — auto-pick simply runs again next visit */
  }
};

// Small colour palette for the per-row icon chip. Keeps the enhanced UI
// readable in both themes without pulling in a full design-system.
const ADJUSTMENT_COLOR_CLASSES = {
  amber: "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 ring-amber-100 dark:ring-amber-900/60",
  rose: "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 ring-rose-100 dark:ring-rose-900/60",
  blue: "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 ring-blue-100 dark:ring-blue-900/60",
  violet: "bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-400 ring-violet-100 dark:ring-violet-900/60",
  emerald: "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 ring-emerald-100 dark:ring-emerald-900/60",
};

const EMPTY_CONFIG = {
  tally_product_allow_sync: false,
  igst_parents: [],
  cgst_parents: [],
  sgst_parents: [],
  tds_parents: [],
  vendor_parents: [],
  chart_of_accounts_parents: [],
  chart_of_accounts_expense_parents: [],
  payment_parents: [],
  customer_parents: [],
  sales_coa_parents: [],
  receipt_parents: [],
  rcm_parents: [],
  round_off_parents: [],
  cess_parents: [],
  discount_parents: [],
  freight_parents: [],
  // Additional Adjustments Mapping — single Ledger FK per adjustment.
  cess_ledger: null,
  discount_ledger: null,
  freight_ledger: null,
  round_off_ledger: null,
  tds_ledger: null,
};

/* ------------------------------------------------------------------ */

const TallySetup = () => {
  // react-select renders its own DOM and ignores Tailwind classes, so its
  // palette has to be handed in explicitly rather than inherited from the
  // `dark` class on <body>. Previously it was hard-coded to the light palette,
  // which left white dropdowns on the dark page.
  const [isDark] = useDarkMode();
  const selectStyles = reactSelectStyles(isDark);
  const { selectedOrganization } = useSelector((state) => state.auth);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [configData, setConfigData] = useState(EMPTY_CONFIG);

  const { data: configResponse, isLoading, error, refetch } = useGetTallyConfig(
    selectedOrganization?.id,
    { enabled: !!selectedOrganization?.id }
  );

  const { data: parentLedgersData, isLoading: isLoadingParentLedgers } = useGetParentLedgers(
    selectedOrganization?.id,
    { enabled: !!selectedOrganization?.id }
  );

  const createOrUpdateConfigMutation = useCreateOrUpdateTallyConfig();
  const config = configResponse?.data;

  // ---------- GST rate → ledger mapping ----------
  const {
    data: gstRateMappingsResponse,
    isLoading: isLoadingGstRateMappings,
    refetch: refetchGstRateMappings,
  } = useGetGstRateLedgerMappings(selectedOrganization?.id, {
    enabled: !!selectedOrganization?.id,
  });
  const upsertGstRateMappingsMutation = useUpsertGstRateLedgerMappings();

  const { data: cgstLedgersData } = useGetTallyCgstLedgers(
    selectedOrganization?.id,
    { enabled: !!selectedOrganization?.id }
  );
  const { data: sgstLedgersData } = useGetTallySgstLedgers(
    selectedOrganization?.id,
    { enabled: !!selectedOrganization?.id }
  );
  const { data: igstLedgersData } = useGetTallyIgstLedgers(
    selectedOrganization?.id,
    { enabled: !!selectedOrganization?.id }
  );

  const flattenLedgers = (resp) => {
    const grouped = resp?.grouped_ledgers || {};
    const out = [];
    Object.values(grouped).forEach((g) => {
      (g.ledgers || []).forEach((l) =>
        out.push({ value: l.id, label: l.name })
      );
    });
    return out;
  };
  const cgstLedgerOptions = useMemo(() => flattenLedgers(cgstLedgersData), [cgstLedgersData]);
  const sgstLedgerOptions = useMemo(() => flattenLedgers(sgstLedgersData), [sgstLedgersData]);
  const igstLedgerOptions = useMemo(() => flattenLedgers(igstLedgersData), [igstLedgersData]);
  // Both the input and the output column for a tax pick from the same
  // group of ledgers — "Input CGST 18%" and "Output CGST 18%" both live
  // under Duties & Taxes. Which one is which is the operator's call,
  // which is the whole point of the two columns.
  const ledgerOptionsByTax = useMemo(
    () => ({
      cgst: cgstLedgerOptions,
      sgst: sgstLedgerOptions,
      igst: igstLedgerOptions,
    }),
    [cgstLedgerOptions, sgstLedgerOptions, igstLedgerOptions],
  );

  const [rateMapState, setRateMapState] = useState({});
  useEffect(() => {
    const list = gstRateMappingsResponse?.data || [];
    const map = {};
    GST_RATES.forEach((r) => {
      const existing = list.find((m) => Number(m.rate) === Number(r));
      map[r] = GST_MAPPING_COLUMNS.reduce(
        (row, col) => ({ ...row, [col.key]: existing?.[col.key] || null }),
        {},
      );
    });
    setRateMapState(map);
  }, [gstRateMappingsResponse]);

  const handleRateLedgerChange = (rate, key, ledgerId) => {
    setRateMapState((prev) => ({
      ...prev,
      [rate]: { ...(prev[rate] || {}), [key]: ledgerId || null },
    }));
  };

  const handleSaveRateMappings = async () => {
    try {
      const mappings = GST_RATES.map((r) =>
        GST_MAPPING_COLUMNS.reduce(
          (row, col) => ({ ...row, [col.key]: rateMapState[r]?.[col.key] || null }),
          { rate: r },
        ),
      );
      await upsertGstRateMappingsMutation.mutateAsync({
        organizationId: selectedOrganization.id,
        mappings,
      });
      globalToast.success("Tax & Adjustments saved");
      refetchGstRateMappings();
    } catch (err) {
      const errorMessage =
        err.response?.data?.message ||
        err.response?.data?.detail ||
        "Failed to save GST rate mappings";
      globalToast.error(errorMessage);
    }
  };

  const rateMappingsConfigured = useMemo(() => {
    return GST_RATES.reduce((count, r) => {
      const m = rateMapState[r];
      if (!m) return count;
      return count + GST_MAPPING_COLUMNS.filter((col) => m[col.key]).length;
    }, 0);
  }, [rateMapState]);

  // ---------- Additional Adjustments Mapping (Cess / Discount / Freight / Round Off / TDS) ----------
  // Every adjustment is a SINGLE Ledger FK (picked from the org's full
  // Chart of Accounts), NOT a set of ParentLedgers.
  const [additionalAdjustmentsState, setAdditionalAdjustmentsState] = useState(() =>
    ADJUSTMENT_SLOT_KEYS.reduce((acc, key) => ({ ...acc, [key]: null }), {})
  );

  useEffect(() => {
    if (config) {
      setAdditionalAdjustmentsState(
        ADJUSTMENT_SLOT_KEYS.reduce(
          (acc, key) => ({ ...acc, [key]: config[key] || null }),
          {}
        )
      );
    }
  }, [config]);

  // Fields pre-filled by the Correction 54 keyword rules (not yet saved),
  // and fields the user changed by hand — those are never auto-filled again.
  const [autoSelectedAdjustments, setAutoSelectedAdjustments] = useState({});
  const userTouchedAdjustmentsRef = useRef(new Set());

  const handleAdditionalAdjustmentChange = (fieldKey, value) => {
    userTouchedAdjustmentsRef.current.add(fieldKey);
    setAutoSelectedAdjustments((prev) => ({ ...prev, [fieldKey]: false }));
    setAdditionalAdjustmentsState((prev) => ({ ...prev, [fieldKey]: value || null }));
  };

  const handleSaveAdditionalAdjustments = async () => {
    try {
      const payload = ADJUSTMENT_SLOT_KEYS.reduce(
        (acc, key) => ({ ...acc, [key]: additionalAdjustmentsState[key] || null }),
        {}
      );
      await createOrUpdateConfigMutation.mutateAsync({
        organizationId: selectedOrganization.id,
        // No `tally_product_allow_sync` here on purpose: the save endpoint
        // leaves inventory sync untouched when the flag isn't sent.
        ...payload,
      });
      globalToast.success("Additional Adjustments Mapping saved");
      setAutoSelectedAdjustments({});
      markAutoPickDone(selectedOrganization.id);
      refetch();
    } catch (err) {
      const errorMessage =
        err.response?.data?.message ||
        err.response?.data?.detail ||
        "Failed to save additional adjustments mapping";
      globalToast.error(errorMessage);
    }
  };

  const additionalAdjustmentsConfigured = useMemo(() => {
    if (!config) return 0;
    return ADJUSTMENT_SLOT_KEYS.reduce(
      (sum, key) => sum + (config[key] ? 1 : 0),
      0
    );
  }, [config]);

  // Full Chart of Accounts for the Additional Adjustments dropdowns.
  const { data: allLedgersData, isLoading: isLoadingAllLedgers } =
    useGetTallyLedgers(selectedOrganization?.id, {
      enabled: !!selectedOrganization?.id,
    });
  const allLedgerOptions = useMemo(() => {
    // The Tally ledgers endpoint returns a grouped shape:
    //   { grouped_ledgers: { "<parent_id>": { parent_name, ledgers: [...] } } }
    // — used by the Chart of Accounts page. Also handle legacy raw-array
    // / `results` / `data` shapes defensively so any future shape shift
    // doesn't crash the setup page.
    const d = allLedgersData;
    const rows = [];

    if (d?.grouped_ledgers && typeof d.grouped_ledgers === "object") {
      Object.values(d.grouped_ledgers).forEach((group) => {
        const parentName = group?.parent_name || "";
        (group?.ledgers || []).forEach((l) => {
          rows.push({ ...l, parent_name: parentName });
        });
      });
    } else if (Array.isArray(d)) {
      rows.push(...d);
    } else if (Array.isArray(d?.results)) {
      rows.push(...d.results);
    } else if (Array.isArray(d?.data)) {
      rows.push(...d.data);
    } else if (Array.isArray(d?.data?.results)) {
      rows.push(...d.data.results);
    }

    return rows.map((l) => ({
      value: l.id,
      label: l.name || l.ledger_name || "(unnamed)",
      parent:
        l.parent_name ||
        (typeof l.parent === "string" ? l.parent : "") ||
        "",
    }));
  }, [allLedgersData]);

  // Correction 54: pre-select ledgers for adjustments that are still empty
  // (never overrides a saved value or a manual pick/clear).
  useEffect(() => {
    if (!config || !allLedgerOptions.length) return;
    if (isAutoPickDone(selectedOrganization?.id)) return;
    const picks = {};
    // Both slots of each adjustment — the purchase one and the sales
    // one — each matched against its own keywords.
    ADJUSTMENT_SLOT_KEYS.forEach((key) => {
      if (config[key] || userTouchedAdjustmentsRef.current.has(key)) return;
      const ledgerId = findAutoLedger(key, allLedgerOptions);
      if (ledgerId) picks[key] = ledgerId;
    });
    if (!Object.keys(picks).length) return;
    setAdditionalAdjustmentsState((prev) => {
      const next = { ...prev };
      Object.entries(picks).forEach(([key, ledgerId]) => {
        if (!next[key]) next[key] = ledgerId;
      });
      return next;
    });
    setAutoSelectedAdjustments((prev) => ({
      ...prev,
      ...Object.fromEntries(Object.keys(picks).map((k) => [k, true])),
    }));
  }, [config, allLedgerOptions, selectedOrganization?.id]);

  const hasUnsavedAutoSelections = Object.values(autoSelectedAdjustments).some(Boolean);

  const parentLedgerOptions = useMemo(
    () =>
      (parentLedgersData?.results || []).map((ledger) => ({
        value: ledger.id,
        label: ledger.parent,
      })),
    [parentLedgersData]
  );

  useEffect(() => {
    if (config) {
      setConfigData({
        tally_product_allow_sync: config.tally_product_allow_sync || false,
        igst_parents: config.igst_parents || [],
        cgst_parents: config.cgst_parents || [],
        sgst_parents: config.sgst_parents || [],
        tds_parents: config.tds_parents || [],
        vendor_parents: config.vendor_parents || [],
        chart_of_accounts_parents: config.chart_of_accounts_parents || [],
        chart_of_accounts_expense_parents: config.chart_of_accounts_expense_parents || [],
        payment_parents: config.payment_parents || [],
        customer_parents: config.customer_parents || [],
        sales_coa_parents: config.sales_coa_parents || [],
        receipt_parents: config.receipt_parents || [],
        rcm_parents: config.rcm_parents || [],
        round_off_parents: config.round_off_parents || [],
        cess_parents: config.cess_parents || [],
        discount_parents: config.discount_parents || [],
        freight_parents: config.freight_parents || [],
      });
    }
  }, [config]);

  const totalConfigured = useMemo(() => {
    if (!config) return 0;
    return [...TAX_FIELDS, ...ACCOUNT_FIELDS].reduce(
      (sum, f) => sum + (config[f.display]?.length || 0),
      0
    );
  }, [config]);

  const taxConfigured = useMemo(() => {
    if (!config) return 0;
    return TAX_FIELDS.reduce((sum, f) => sum + (config[f.display]?.length || 0), 0);
  }, [config]);

  const accountConfigured = useMemo(() => {
    if (!config) return 0;
    return ACCOUNT_FIELDS.reduce((sum, f) => sum + (config[f.display]?.length || 0), 0);
  }, [config]);

  // Correction 43: which single card the modal was opened from. `null` means
  // the header's "Edit configuration" button, i.e. show every field.
  const [focusFieldKey, setFocusFieldKey] = useState(null);

  // Correction 43: when the modal is opened from a single card, show only that
  // card's field; the header button leaves `focusFieldKey` null and shows all.
  // Save still submits the whole `configData`, so the untouched fields are
  // written back exactly as they were read.
  const focusedField = focusFieldKey
    ? [...TAX_FIELDS, ...ACCOUNT_FIELDS].find((f) => f.key === focusFieldKey)
    : null;
  const visibleInModal = (field) =>
    !focusFieldKey || field.key === focusFieldKey;
  const showTaxBlock = TAX_FIELDS.some(visibleInModal);
  const showAccountBlock = ACCOUNT_FIELDS.some(visibleInModal);

  // Every field the config API round-trips. Shared by the modal and by the
  // inventory toggle so a partial payload can never silently blank a mapping
  // the other path knows about.
  const configPayloadFrom = (source) => ({
    tally_product_allow_sync: source.tally_product_allow_sync || false,
    igst_parents: source.igst_parents || [],
    cgst_parents: source.cgst_parents || [],
    sgst_parents: source.sgst_parents || [],
    tds_parents: source.tds_parents || [],
    vendor_parents: source.vendor_parents || [],
    chart_of_accounts_parents: source.chart_of_accounts_parents || [],
    chart_of_accounts_expense_parents:
      source.chart_of_accounts_expense_parents || [],
    payment_parents: source.payment_parents || [],
    customer_parents: source.customer_parents || [],
    sales_coa_parents: source.sales_coa_parents || [],
    receipt_parents: source.receipt_parents || [],
    rcm_parents: source.rcm_parents || [],
    round_off_parents: source.round_off_parents || [],
    cess_parents: source.cess_parents || [],
    discount_parents: source.discount_parents || [],
    freight_parents: source.freight_parents || [],
  });

  const handleOpenModal = (fieldKey = null) => {
    setFocusFieldKey(typeof fieldKey === "string" ? fieldKey : null);
    setConfigData(config ? configPayloadFrom(config) : EMPTY_CONFIG);
    setIsConfigModalOpen(true);
  };

  // Correction 43: inventory sync is switched straight from its stat card.
  // It used to be reachable only through the configuration modal, which this
  // correction removes from the header.
  const handleToggleInventorySync = async () => {
    if (!config || createOrUpdateConfigMutation.isPending) return;
    const next = !config.tally_product_allow_sync;
    try {
      await createOrUpdateConfigMutation.mutateAsync({
        organizationId: selectedOrganization.id,
        ...configPayloadFrom(config),
        tally_product_allow_sync: next,
      });
      globalToast.success(`Inventory sync turned ${next ? "on" : "off"}`);
      refetch();
    } catch (err) {
      globalToast.error(
        err.response?.data?.message ||
          err.response?.data?.detail ||
          "Failed to update inventory sync",
      );
    }
  };

  const handleCloseModal = () => {
    setFocusFieldKey(null);
    setIsConfigModalOpen(false);
    setConfigData(EMPTY_CONFIG);
  };

  const handleInputChange = (field, value) => {
    setConfigData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await createOrUpdateConfigMutation.mutateAsync({
        organizationId: selectedOrganization.id,
        ...configData,
      });
      globalToast.success(`Configuration ${config ? "updated" : "created"} successfully!`);
      handleCloseModal();
      refetch();
    } catch (err) {
      const errorMessage =
        err.response?.data?.message ||
        err.response?.data?.detail ||
        err.response?.data?.errors ||
        "Failed to save configuration";
      globalToast.error(errorMessage);
    }
  };

  /* ----- Renderers ----- */

  const renderLedgerList = (names = [], title, icon, fieldKey = null) => (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col">
      <div className="flex items-center gap-2.5 mb-3 pb-3 border-b border-slate-100 dark:border-slate-800">
        <span className="w-8 h-8 inline-flex items-center justify-center rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 ring-1 ring-blue-100 dark:ring-blue-900/60">
          <Icon icon={icon} className="text-sm" />
        </span>
        <div className="flex-1 min-w-0">
          <div className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">
            {title}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {names.length} {names.length === 1 ? "ledger" : "ledgers"} configured
          </div>
        </div>
        {/* Correction 43: edit this one mapping without going through the
            whole-configuration modal. */}
        {fieldKey && config && (
          <button
            type="button"
            onClick={() => handleOpenModal(fieldKey)}
            title={`Edit ${title}`}
            aria-label={`Edit ${title}`}
            className="shrink-0 inline-flex items-center gap-1 h-7 px-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <Icon icon="heroicons:pencil-square" className="text-xs" />
            Edit
          </button>
        )}
      </div>
      {names.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center py-4 text-center">
          <Icon icon="heroicons:minus-circle" className="text-xl text-slate-300 dark:text-slate-600 mb-1" />
          <span className="text-xs italic text-slate-400 dark:text-slate-500">Not configured</span>
        </div>
      ) : (
        <div className="space-y-1.5">
          {names.map((name, i) => (
            <div
              key={i}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800"
            >
              <Icon icon="heroicons:check-circle" className="text-emerald-500 text-sm shrink-0" />
              <span className="text-[13px] font-medium text-slate-700 dark:text-slate-300 truncate">
                {name}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderMultiSelect = (field) => {
    const value = configData[field.key] || [];
    if (isLoadingParentLedgers) {
      return (
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            {field.label}
          </label>
          <div className="h-11 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
        </div>
      );
    }
    if (parentLedgerOptions.length === 0) {
      return (
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            {field.label}
          </label>
          <div className="h-11 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center px-3 text-xs italic text-slate-500 dark:text-slate-400">
            No parent ledgers available — sync from Tally first
          </div>
        </div>
      );
    }
    return (
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
            <Icon icon={field.icon} className="text-blue-600 dark:text-blue-400 text-sm" />
            {field.label}
          </label>
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 ring-1 ring-blue-100 dark:ring-blue-900/60 text-[10px] font-bold">
            {value.length} selected
          </span>
        </div>
        <ReactSelect
          isMulti
          options={parentLedgerOptions}
          value={parentLedgerOptions.filter((o) => value.includes(o.value))}
          onChange={(selected) => {
            const vals = Array.isArray(selected) ? selected.map((s) => s.value) : [];
            handleInputChange(field.key, vals);
          }}
          placeholder={`Select ${field.label.toLowerCase()}…`}
          isSearchable
          closeMenuOnSelect={false}
          hideSelectedOptions={false}
          styles={selectStyles}
          menuPlacement="auto"
          menuPosition="fixed"
        />
      </div>
    );
  };

  /* ----- Empty / loading / no workspace states ----- */

  if (!selectedOrganization?.id) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center">
        <div className="w-10 h-10 rounded-xl bg-slate-50 dark:bg-slate-900/60 ring-1 ring-slate-200 dark:ring-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center mb-2.5">
          <Icon icon="heroicons:building-office" className="text-lg" />
        </div>
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          No workspace selected
        </p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
          Please select a client to configure Tally integration.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Page header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-base md:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Tally integration
          </h1>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Map Tally parent ledgers to Billmunshi categories so vouchers post correctly.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isLoading}
            className={btnNeutral}
          >
            <Icon icon="heroicons:arrow-path" className={`text-sm ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          {/* Correction 43: the whole-configuration "Edit" entry point is gone
              — each card carries its own Edit, and inventory sync is switched
              from its stat card. The button stays only for first-time setup,
              since an organisation with no config has nothing to edit yet. */}
          {!config && (
            <button
              type="button"
              onClick={handleOpenModal}
              disabled={isLoading}
              className={btnPrimary}
            >
              <Icon icon="heroicons:plus" className="text-sm" />
              Create configuration
            </button>
          )}
        </div>
      </div>

      {/* Correction 34: when the chart of accounts last came over.
          Nothing on this page said, so an operator mapping ledgers had
          no way to tell whether the list in front of them was current.
          Derived from the newest ledger row, which is stamped as it is
          written, so it needs no tracking of its own. */}
      {allLedgersData?.last_ledger_sync && (
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[11px]">
          <span className="text-slate-500 dark:text-slate-400">
            Ledgers last synced from Tally
          </span>
          <span className="font-semibold text-slate-900 dark:text-white">
            {new Date(allLedgersData.last_ledger_sync).toLocaleString()}
          </span>
          <span className="text-slate-500 dark:text-slate-400">
            · Map ledgers only after a sync, or the list here will be out
            of date with Tally.
          </span>
        </div>
      )}

      {/* Compact stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {[
          {
            label: "Total mapped",
            value: totalConfigured,
            icon: "heroicons:check-badge",
          },
          {
            label: "Tax ledgers",
            value: taxConfigured,
            icon: "heroicons:receipt-percent",
          },
          {
            label: "Account ledgers",
            value: accountConfigured,
            icon: "heroicons:book-open",
          },
          {
            label: "Inventory sync",
            value: config?.tally_product_allow_sync ? "On" : "Off",
            icon: "heroicons:cube",
            toggle: true,
          },
        ].map((s, i) => (
          <div
            key={i}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center gap-2"
          >
            <span className="shrink-0 w-7 h-7 inline-flex items-center justify-center rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 ring-1 ring-blue-100 dark:ring-blue-900/60">
              <Icon icon={s.icon} className="text-xs" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                {s.label}
              </div>
              <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-white leading-none mt-0.5">
                {isLoading ? "—" : s.value}
              </div>
            </div>
            {s.toggle && config && (
              <label
                className={`relative inline-flex items-center shrink-0 ${
                  createOrUpdateConfigMutation.isPending
                    ? "cursor-wait opacity-60"
                    : "cursor-pointer"
                }`}
                title={
                  config.tally_product_allow_sync
                    ? "Turn inventory sync off"
                    : "Turn inventory sync on"
                }
              >
                <input
                  type="checkbox"
                  checked={!!config.tally_product_allow_sync}
                  onChange={handleToggleInventorySync}
                  disabled={createOrUpdateConfigMutation.isPending}
                  className="sr-only peer"
                />
                <div className="w-8 h-4.5 bg-slate-200 dark:bg-slate-700 rounded-full peer peer-checked:bg-blue-600 peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-focus:ring-2 peer-focus:ring-blue-500/20" />
              </label>
            )}
          </div>
        ))}
      </div>

      {/* Body */}
      {isLoading ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-16 rounded-lg bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
          ))}
        </div>
      ) : error ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center">
          <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/40 ring-1 ring-rose-100 dark:ring-rose-900/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto mb-2.5">
            <Icon icon="heroicons:exclamation-triangle" className="text-lg" />
          </div>
          <p className="text-xs font-semibold text-slate-900 dark:text-white">Failed to load configuration</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 mb-3">
            {error?.data?.message || error?.message || "An error occurred while fetching the configuration."}
          </p>
          <button type="button" onClick={() => refetch()} className={btnNeutral}>
            <Icon icon="heroicons:arrow-path" className="text-sm" />
            Try again
          </button>
        </div>
      ) : !config ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/40 ring-1 ring-blue-100 dark:ring-blue-900/60 text-blue-700 dark:text-blue-400 flex items-center justify-center mx-auto mb-3">
            <Icon icon="heroicons:cog-6-tooth" className="text-xl" />
          </div>
          <p className="text-sm font-bold text-slate-900 dark:text-white">No configuration yet</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 mb-3.5 max-w-md mx-auto">
            Set up Tally ledger mappings so purchase vouchers, journal entries, and taxes post to the right ledgers automatically.
          </p>
          <button
            type="button"
            onClick={handleOpenModal}
            className={btnPrimary}
          >
            <Icon icon="heroicons:plus" className="text-sm" />
            Create configuration
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Tax Ledger Mapping section.

              Correction 43: the four tax parent-ledger cards (IGST input,
              CGST input, SGST input, TDS payable) are gone. Tax ledgers are
              chosen per GST slab in the table below, which made the cards a
              second, competing place to configure the same thing. The stored
              parent fields are untouched — the backend still falls back to
              them when a slab has no explicit mapping. */}
          <section>
            <div className="flex items-center justify-between mb-2 px-0.5">
              <div className="flex items-center gap-2">
                <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-700 dark:text-slate-300">
                  Tax Ledger Mapping
                </h2>
                <Tooltip
                  content="For mixed-rate bills, map each GST slab (5/18/40) to its specific CGST/SGST/IGST ledger. Required for line-item level tax assignment."
                  placement="right"
                  arrow
                >
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-help">
                    <Icon icon="heroicons:question-mark-circle" className="text-xs" />
                  </span>
                </Tooltip>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {rateMappingsConfigured} mapped
                </span>
                <button
                  type="button"
                  onClick={handleSaveRateMappings}
                  disabled={
                    upsertGstRateMappingsMutation.isPending || isLoadingGstRateMappings
                  }
                  className="inline-flex items-center gap-1 px-2.5 h-7 text-[11px] font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-md shadow-sm shadow-blue-600/20 ring-1 ring-blue-700/20 transition-all cursor-pointer"
                >
                  {upsertGstRateMappingsMutation.isPending ? (
                    <>
                      <Icon icon="heroicons:arrow-path" className="text-xs animate-spin" />
                      Saving…
                    </>
                  ) : (
                    <>
                      <Icon icon="heroicons:check" className="text-xs" />
                      Save mappings
                    </>
                  )}
                </button>
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {/* Six columns now, so the header only draws where there
                  is room for it; narrower screens get the labels on the
                  selects themselves. */}
              <div className="hidden xl:grid grid-cols-[70px_repeat(6,minmax(0,1fr))] gap-2 px-3 py-1.5 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
                  Rate
                </span>
                {GST_MAPPING_COLUMNS.map((col) => (
                  <span
                    key={col.key}
                    className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400"
                  >
                    {col.label}
                  </span>
                ))}
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {GST_RATES.map((rate) => (
                  <div
                    key={rate}
                    className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[70px_repeat(6,minmax(0,1fr))] gap-2 px-3 py-2 items-center"
                  >
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center justify-center w-9 h-6 rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 ring-1 ring-blue-100 dark:ring-blue-900/60 text-[11px] font-bold">
                        {Number(rate)}%
                      </span>
                    </div>
                    {GST_MAPPING_COLUMNS.map((col) => {
                      const options = ledgerOptionsByTax[col.tax] || [];
                      return (
                        <div key={col.key} className="min-w-0">
                          <span className="xl:hidden block mb-1 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
                            {col.label}
                          </span>
                          <ReactSelect
                            options={options}
                            value={
                              options.find(
                                (o) => o.value === rateMapState[rate]?.[col.key],
                              ) || null
                            }
                            onChange={(opt) =>
                              handleRateLedgerChange(rate, col.key, opt?.value || null)
                            }
                            isClearable
                            /* Correction 1: six columns where there were
                               three, so "Select CGST Output ledger…" no
                               longer fits — it wrapped and the second
                               line was clipped by the row. The column
                               heading already says which tax this is. */
                            placeholder={col.label}
                            styles={selectStyles}
                            menuPlacement="auto"
                            menuPosition="fixed"
                          />
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Account ledgers section */}
          <section>
            <div className="flex items-center justify-between mb-2 px-0.5">
              <div className="flex items-center gap-2">
                <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-700 dark:text-slate-300">
                  Select Parent Ledgers
                </h2>
                <Tooltip
                  content="Select parent ledgers per side of the books. Purchase covers vendors, purchase and expense accounts, payments and RCM; Sales covers customers, sales accounts and receipts."
                  placement="right"
                  arrow
                >
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-help">
                    <Icon icon="heroicons:question-mark-circle" className="text-xs" />
                  </span>
                </Tooltip>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {accountConfigured} mapped
              </span>
            </div>
            {/* Purchase and sales, apart.
                These were one flat run of eight cards, and the two
                sides of the books read as one list: a customer group
                sat beside a vendor group with nothing saying which was
                which. Splitting them is also what makes it obvious
                when one side has been configured and the other has
                not — which is exactly the state that sends a sales
                line to a purchase ledger. */}
            {[
              { side: "purchase", title: "Purchase", icon: "heroicons:shopping-cart" },
              { side: "sales", title: "Sales", icon: "heroicons:currency-rupee" },
            ].map(({ side, title, icon }) => {
              const fields = ACCOUNT_FIELDS.filter((f) => f.side === side);
              const mapped = fields.reduce(
                (sum, f) => sum + (config[f.display]?.length || 0),
                0,
              );
              return (
                <div key={side} className="mb-4 last:mb-0">
                  <div className="flex items-center gap-2 mb-2 px-1">
                    <Icon icon={icon} className="text-sm text-slate-400 dark:text-slate-500" />
                    <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-400">
                      {title}
                    </h3>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500">
                      {mapped} mapped
                    </span>
                  </div>
                  {/* Auto-fill, not a fixed four. Purchase carries five
                      groups and Sales three, so a hard four-column grid
                      left the fifth card stranded on a row of its own
                      with three columns of white space beside it. */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fill,minmax(215px,1fr))]">
                    {fields.map((f) => (
                      <React.Fragment key={f.key}>
                        {renderLedgerList(config[f.display] || [], f.label, f.icon, f.key)}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              );
            })}
          </section>


          {/* Additional Adjustments Mapping section */}
          <section>
            <div className="flex items-center justify-between mb-3 px-1">
              <div className="flex items-center gap-2">
                <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-700 dark:text-slate-300">
                  Additional Mapping
                </h2>
                <Tooltip
                  content="Pick the specific Tally ledger to use whenever a bill has a Cess, Discount, Freight, Round Off or TDS adjustment. Options list every ledger in this org's Chart of Accounts."
                  placement="right"
                  arrow
                >
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-help">
                    <Icon icon="heroicons:question-mark-circle" className="text-xs" />
                  </span>
                </Tooltip>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {hasUnsavedAutoSelections && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                    <Icon icon="heroicons:sparkles" className="text-xs" />
                    Auto-selected — review &amp; save
                  </span>
                )}
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {additionalAdjustmentsConfigured} mapped
                </span>
                <button
                  type="button"
                  onClick={handleSaveAdditionalAdjustments}
                  disabled={createOrUpdateConfigMutation.isPending || isLoadingAllLedgers}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-md shadow-sm shadow-blue-600/20 ring-1 ring-blue-700/20 transition-all cursor-pointer"
                >
                  {createOrUpdateConfigMutation.isPending ? (
                    <>
                      <Icon icon="heroicons:arrow-path" className="text-sm animate-spin" />
                      Saving…
                    </>
                  ) : (
                    <>
                      <Icon icon="heroicons:check" className="text-sm" />
                      Save mappings
                    </>
                  )}
                </button>
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="hidden md:grid grid-cols-[240px_1fr] gap-4 px-5 py-2.5 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
                  Adjustment
                </span>
                <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
                  Purchase ledger
                </span>
                <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
                  Sales ledger
                </span>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {ADDITIONAL_ADJUSTMENT_FIELDS.map((f) => {
                  const chipCls =
                    ADJUSTMENT_COLOR_CLASSES[f.color] ||
                    ADJUSTMENT_COLOR_CLASSES.blue;
                  // One row, two ledgers. A discount a supplier gives
                  // us is income and a discount we give a customer is an
                  // expense; a single slot could only ever be right for
                  // one side of the books.
                  const slots = [
                    { key: f.key, side: "purchase" },
                    { key: f.salesKey, side: "sales" },
                  ];
                  return (
                    <div
                      key={f.key}
                      className="grid grid-cols-1 md:grid-cols-[240px_1fr_1fr] gap-4 px-5 py-4 items-start md:items-center hover:bg-slate-50/60 dark:hover:bg-slate-900/40 transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          className={`inline-flex w-9 h-9 items-center justify-center rounded-lg ring-1 shrink-0 ${chipCls}`}
                        >
                          <Icon icon={f.icon} className="text-base" />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap text-[13px] font-semibold text-slate-900 dark:text-white">
                            {f.label}
                            {(autoSelectedAdjustments[f.key] ||
                              autoSelectedAdjustments[f.salesKey]) && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 ring-1 ring-amber-100 dark:ring-amber-900/60">
                                Auto-selected
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                            {f.hint}
                          </div>
                        </div>
                      </div>
                      {isLoadingAllLedgers ? (
                        <>
                          <div className="h-10 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
                          <div className="h-10 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
                        </>
                      ) : (
                        slots.map((slot) => {
                          const currentOption =
                            allLedgerOptions.find(
                              (o) =>
                                o.value ===
                                (additionalAdjustmentsState[slot.key] || null),
                            ) || null;
                          return (
                            <div key={slot.key} className="min-w-0">
                              <span className="md:hidden block mb-1 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
                                {slot.side} ledger
                              </span>
                              <ReactSelect
                                options={allLedgerOptions}
                                value={currentOption}
                                onChange={(selected) =>
                                  handleAdditionalAdjustmentChange(
                                    slot.key,
                                    selected ? selected.value : null,
                                  )
                                }
                                placeholder={`${f.label} on ${slot.side}…`}
                                isClearable
                                isSearchable
                                styles={selectStyles}
                                menuPlacement="auto"
                                menuPosition="fixed"
                                formatOptionLabel={(o) => (
                                  <div className="flex flex-col leading-tight">
                                    <span className="text-[13px] text-slate-900 dark:text-white">
                                      {o.label}
                                    </span>
                                    {o.parent && (
                                      <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                        under {o.parent}
                                      </span>
                                    )}
                                  </div>
                                )}
                                noOptionsMessage={() =>
                                  "No ledgers in this org yet. Import from Tally or create one under Ledgers."
                                }
                              />
                            </div>
                          );
                        })
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Configuration Modal */}
      <Modal
        title={
          focusedField
            ? `Edit ${focusedField.label}`
            : `${config ? "Edit" : "Create"} Tally configuration`
        }
        labelclassName="btn-outline-dark"
        activeModal={isConfigModalOpen}
        onClose={handleCloseModal}
        className="max-w-3xl"
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          {/* Inventory toggle */}
          {!focusedField && (
          <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 inline-flex items-center justify-center rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 ring-1 ring-blue-100 dark:ring-blue-900/60">
                <Icon icon="heroicons:cube" className="text-sm" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-white tracking-tight">
                  Inventory accounting
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  Capture inventory details when posting to Tally.
                </div>
              </div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={configData.tally_product_allow_sync}
                onChange={(e) => handleInputChange("tally_product_allow_sync", e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-slate-200 dark:bg-slate-700 rounded-full peer peer-checked:bg-blue-600 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-focus:ring-2 peer-focus:ring-blue-500/20" />
            </label>
          </div>
          )}

          {/* Tax section */}
          {showTaxBlock && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
              <Icon icon="heroicons:receipt-percent" className="text-blue-600 dark:text-blue-400 text-sm" />
              <h3 className={CARD_TITLE}>
                Tax configuration
              </h3>
            </div>
            <div className="p-3 space-y-3">
              {TAX_FIELDS.filter(visibleInModal).map((f) => (
                <React.Fragment key={f.key}>{renderMultiSelect(f)}</React.Fragment>
              ))}
            </div>
          </div>
          )}

          {/* Account section */}
          {showAccountBlock && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
              <Icon icon="heroicons:book-open" className="text-blue-600 dark:text-blue-400 text-sm" />
              <h3 className={CARD_TITLE}>
                Account configuration
              </h3>
            </div>
            <div className="p-3 space-y-3">
              {ACCOUNT_FIELDS.filter(visibleInModal).map((f) => (
                <React.Fragment key={f.key}>{renderMultiSelect(f)}</React.Fragment>
              ))}
            </div>
          </div>
          )}

          {/* Footer actions */}
          <div className="flex justify-end gap-2 pt-2.5 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={handleCloseModal} className={btnNeutral}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={createOrUpdateConfigMutation.isPending || isLoadingParentLedgers}
              className={btnPrimary}
            >
              {createOrUpdateConfigMutation.isPending ? (
                <>
                  <Icon icon="heroicons:arrow-path" className="text-sm animate-spin" />
                  {config ? "Updating…" : "Creating…"}
                </>
              ) : (
                <>
                  <Icon icon={config ? "heroicons:check" : "heroicons:plus"} className="text-sm" />
                  {config ? "Update configuration" : "Create configuration"}
                </>
              )}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default TallySetup;
