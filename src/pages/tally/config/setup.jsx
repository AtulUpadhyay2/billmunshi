import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { Icon } from "@iconify/react";
import ReactSelect from "react-select";
import useDarkMode from "@/hooks/useDarkMode";
import { reactSelectStyles } from "@/constants/ui";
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
import { extractErrorMessage } from "@/utils/apiErrorHandler";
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
// One accent: flat blue. The ring and tinted shadow the primary button
// used to carry read as a second, violet hue next to the blue.
const btnPrimary = `${btnBase} text-white bg-blue-600 hover:bg-blue-700`;
// A disabled Save must look plainly unavailable rather than a faded
// primary — the faded blue read as "maybe clickable".
const btnDisabled =
  `${btnBase} text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-slate-800 cursor-not-allowed`;

/* ------------------------------------------------------------------ */
/*  Parent-ledger groups                                              */
/* ------------------------------------------------------------------ */
// `essential` marks the groups a voucher cannot be posted without: the
// party, the account its lines post to, and the GST group. Everything
// else refines a voucher that already works, so it sits behind one
// disclosure instead of competing for the first screen.
//
// One GST card in place of IGST/CGST/SGST: all three were always set to
// the same group and the operator had to say it three times.
const PARENT_FIELDS = [
  { key: "gst_parents", label: "GST parent ledger", icon: "heroicons:receipt-percent", essential: true },
  { key: "vendor_parents", label: "Vendor ledgers", icon: "heroicons:building-storefront", essential: true },
  // Purchase and Expense in one card: the purchase bill and the payment
  // voucher both offer this group on their line ledgers.
  { key: "purchase_expense_parents", label: "Purchase & Expense parent ledger", icon: "heroicons:shopping-cart", essential: true },
  // Sales side. Deliberately separate from the purchase groups: a
  // customer offered as a vendor, or a purchase account offered on a
  // sales line, posts revenue to the wrong side of the books.
  { key: "customer_parents", label: "Customer ledgers", icon: "heroicons:user-group", essential: true },
  { key: "sales_coa_parents", label: "Sales & Income parent ledger", icon: "heroicons:currency-rupee", essential: true },

  // Refinements: a voucher posts without them.
  { key: "rcm_parents", label: "RCM payable ledgers", icon: "heroicons:arrows-right-left" },
  { key: "tds_parents", label: "TDS parent ledger", icon: "heroicons:document-currency-rupee" },
  { key: "payment_parents", label: "Payment ledgers", icon: "heroicons:banknotes" },
  { key: "receipt_parents", label: "Receipt ledgers", icon: "heroicons:arrow-down-tray" },
  // The Journal entry's own two dropdowns: what its line items may post
  // to, and what its Paid/Payable row may post to.
  { key: "adhoc_parents", label: "Adhoc items parent ledgers", icon: "heroicons:squares-2x2" },
  { key: "balance_sheet_parents", label: "Balance sheet items parent ledgers", icon: "heroicons:scale" },
];

const ESSENTIAL_FIELDS = PARENT_FIELDS.filter((f) => f.essential);
const OPTIONAL_FIELDS = PARENT_FIELDS.filter((f) => !f.essential);

// A combined card writes the groups it replaced as well.
//
// `REPLACED_PARENT_GROUPS` in the backend lets a combined group fall
// back to an older one, but only in that direction: the ledger dropdowns
// on the voucher pages ask for `cgst_parents` /
// `chart_of_accounts_parents` by name and get nothing when only the
// combined group is set. Since the combined card is now the only control
// for any of them, it writes both — otherwise the one box the client
// asked for leaves those dropdowns empty.
//
// Only groups with no card of their own are listed here; a group the
// operator can still set by hand is never written from another one.
const ALSO_WRITE = {
  gst_parents: ["igst_parents", "cgst_parents", "sgst_parents"],
  purchase_expense_parents: ["chart_of_accounts_parents"],
  adhoc_parents: ["chart_of_accounts_expense_parents"],
};

// Never a hand-written list of config fields: the save sends exactly the
// groups this page has a control for, plus the ones those controls
// mirror. The endpoint only touches a group whose key is in the request,
// so every other `*_parents` group is left exactly as stored — a
// hand-written "send everything" list is what silently cleared the sales
// and receipt groups once.
const parentSavePayload = (draft) => {
  const payload = {};
  PARENT_FIELDS.forEach((f) => {
    payload[f.key] = draft[f.key] || [];
  });
  Object.entries(ALSO_WRITE).forEach(([key, mirrors]) => {
    mirrors.forEach((m) => {
      payload[m] = draft[key] || [];
    });
  });
  return payload;
};

const parentDraftFrom = (config) =>
  Object.fromEntries(
    PARENT_FIELDS.map((f) => [f.key, [...(config?.[f.key] || [])]]),
  );

const sameIds = (a = [], b = []) => {
  if (a.length !== b.length) return false;
  const x = [...a].sort();
  const y = [...b].sort();
  return x.every((v, i) => v === y[i]);
};

// "Additional Adjustments Mapping" — Cess / Discount / Freight / Round Off / TDS
// each pick ONE concrete Ledger from the org's Chart of Accounts (not a
// parent). Backend fields: `cess_ledger`, `discount_ledger`, etc.
const ADDITIONAL_ADJUSTMENT_FIELDS = [
  {
    key: "cess_ledger",
    salesKey: "cess_ledger_sales",
    label: "Cess",
    hint: "Ledger stamped on lines flagged as Cess.",
    icon: "heroicons:receipt-percent",
  },
  {
    key: "discount_ledger",
    salesKey: "discount_ledger_sales",
    label: "Discount",
    hint: "Ledger stamped when the bill carries a discount line.",
    icon: "heroicons:tag",
  },
  {
    key: "freight_ledger",
    salesKey: "freight_ledger_sales",
    label: "Freight Charges",
    hint: "Ledger stamped on freight / delivery / shipping lines.",
    icon: "heroicons:truck",
  },
  {
    key: "round_off_ledger",
    salesKey: "round_off_ledger_sales",
    label: "Round Off",
    hint: "Ledger used for the paise-adjustment entry that balances the voucher.",
    icon: "heroicons:calculator",
  },
  {
    key: "tds_ledger",
    salesKey: "tds_ledger_sales",
    label: "TDS",
    hint: "Ledger applied when TDS is deducted at source.",
    icon: "heroicons:document-currency-rupee",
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

/* ------------------------------------------------------------------ */

// Section state. Only "attention" is a deficiency: the per-slab tax
// ledgers and the adjustment ledgers both fall back to the GST parent
// group in `rate_mapped_tax_ledger`, so a voucher syncs without them —
// a count of 0 there is a choice, not a problem, and must not read like
// one next to "Ready to sync".
const CHIP = {
  done: "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 ring-emerald-200/70 dark:ring-emerald-900/60",
  attention:
    "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 ring-amber-200/70 dark:ring-amber-900/60",
  optional:
    "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 ring-slate-200 dark:ring-slate-700",
};

const Chip = ({ tone = "optional", children, title }) => (
  <span
    title={title}
    className={`shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ring-1 ${CHIP[tone]}`}
  >
    {children}
  </span>
);

// One section. All of them start open — a page of collapsed bars over
// empty space reads as unfinished; collapsing is the operator's choice.
const Section = ({ title, meta, tone, chip, chipTitle, open, onToggle, children }) => (
  <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className={`w-full flex items-center gap-2 px-3 py-2 cursor-pointer text-left ${
        open ? "border-b border-slate-200 dark:border-slate-800" : ""
      }`}
    >
      <Icon
        icon={open ? "heroicons:chevron-down" : "heroicons:chevron-right"}
        className="text-sm text-slate-400 dark:text-slate-500 shrink-0"
      />
      <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-700 dark:text-slate-300 truncate">
        {title}
      </h2>
      {chip && (
        <Chip tone={tone} title={chipTitle}>
          {chip}
        </Chip>
      )}
      {meta && (
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
          {meta}
        </span>
      )}
    </button>
    {open && <div className="p-3">{children}</div>}
  </section>
);

const TallySetup = () => {
  // react-select renders its own DOM and ignores Tailwind classes, so its
  // palette has to be handed in explicitly rather than inherited from the
  // `dark` class on <body>. Previously it was hard-coded to the light palette,
  // which left white dropdowns on the dark page.
  const [isDark] = useDarkMode();
  const selectStyles = reactSelectStyles(isDark);
  // The shared style pins a control to one 32px row, which is right for
  // the single-ledger pickers. A group holding three parents is now
  // shown in its control rather than in a list below it, so these grow
  // instead of clipping the second chip.
  const multiSelectStyles = useMemo(
    () => ({
      ...selectStyles,
      control: (base, state) => ({
        ...selectStyles.control(base, state),
        height: "auto",
        minHeight: "32px",
      }),
      valueContainer: (base) => ({
        ...selectStyles.valueContainer(base),
        height: "auto",
        minHeight: "30px",
        flexWrap: "wrap",
        padding: "2px 6px",
      }),
      indicatorsContainer: (base) => ({ ...base, height: "auto" }),
    }),
    // `selectStyles` is rebuilt every render; the palette is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isDark],
  );
  const { selectedOrganization } = useSelector((state) => state.auth);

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

  // Every section starts open; this records the ones the operator has
  // folded away.
  const [closedSections, setClosedSections] = useState({});
  const [showOptionalGroups, setShowOptionalGroups] = useState(false);
  const isOpen = (key) => !closedSections[key];
  const toggleSection = (key) =>
    setClosedSections((prev) => ({ ...prev, [key]: !prev[key] }));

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

  const savedRateMap = useMemo(() => {
    const list = gstRateMappingsResponse?.data || [];
    const map = {};
    GST_RATES.forEach((r) => {
      const existing = list.find((m) => Number(m.rate) === Number(r));
      map[r] = GST_MAPPING_COLUMNS.reduce(
        (row, col) => ({ ...row, [col.key]: existing?.[col.key] || null }),
        {},
      );
    });
    return map;
  }, [gstRateMappingsResponse]);

  const [rateMapState, setRateMapState] = useState({});
  useEffect(() => {
    setRateMapState(savedRateMap);
  }, [savedRateMap]);

  const rateDirty = useMemo(
    () =>
      GST_RATES.some((r) =>
        GST_MAPPING_COLUMNS.some(
          (col) => (rateMapState[r]?.[col.key] || null) !== (savedRateMap[r]?.[col.key] || null),
        ),
      ),
    [rateMapState, savedRateMap],
  );

  const handleRateLedgerChange = (rate, key, ledgerId) => {
    setRateMapState((prev) => ({
      ...prev,
      [rate]: { ...(prev[rate] || {}), [key]: ledgerId || null },
    }));
  };

  const rateMappingsPayload = () =>
    GST_RATES.map((r) =>
      GST_MAPPING_COLUMNS.reduce(
        (row, col) => ({ ...row, [col.key]: rateMapState[r]?.[col.key] || null }),
        { rate: r },
      ),
    );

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

  const adjustmentsPayload = () =>
    ADJUSTMENT_SLOT_KEYS.reduce(
      (acc, key) => ({ ...acc, [key]: additionalAdjustmentsState[key] || null }),
      {}
    );

  const adjustmentsDirty = useMemo(
    () =>
      !!config &&
      ADJUSTMENT_SLOT_KEYS.some(
        (key) => (additionalAdjustmentsState[key] || null) !== (config[key] || null),
      ),
    [additionalAdjustmentsState, config],
  );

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

  // ---------- Parent ledger groups ----------
  // Edited in place. They used to be read-only cards, each with its own
  // Edit button opening a modal of every field — eleven ways in to one
  // save, and the save sent a hand-written list of keys.
  const [parentDraft, setParentDraft] = useState(() => parentDraftFrom(null));
  useEffect(() => {
    if (config) setParentDraft(parentDraftFrom(config));
  }, [config]);

  const parentDirty = useMemo(
    () =>
      !!config &&
      PARENT_FIELDS.some(
        (f) => !sameIds(parentDraft[f.key], config[f.key] || []),
      ),
    [parentDraft, config],
  );

  const missingEssential = useMemo(
    () => ESSENTIAL_FIELDS.filter((f) => !(parentDraft[f.key] || []).length),
    [parentDraft],
  );

  const totalConfigured = useMemo(
    () =>
      PARENT_FIELDS.reduce(
        (sum, f) => sum + (parentDraft[f.key]?.length || 0),
        0,
      ),
    [parentDraft],
  );

  const handleParentChange = (key, values) => {
    setParentDraft((prev) => ({ ...prev, [key]: values }));
  };

  // One Save for the page. Three sections used to carry three buttons —
  // two of them labelled "Save mappings" — and the parent groups had no
  // button at all, only an Edit per card into a modal.
  const anyDirty = parentDirty || rateDirty || adjustmentsDirty;
  const isSaving =
    createOrUpdateConfigMutation.isPending || upsertGstRateMappingsMutation.isPending;

  const handleSaveAll = async () => {
    if (!anyDirty || isSaving) return;
    try {
      if (parentDirty || adjustmentsDirty) {
        await createOrUpdateConfigMutation.mutateAsync({
          organizationId: selectedOrganization.id,
          // Only the sections that changed, and never
          // `tally_product_allow_sync`: the endpoint leaves every key it
          // is not sent exactly as stored.
          ...(parentDirty ? parentSavePayload(parentDraft) : {}),
          ...(adjustmentsDirty ? adjustmentsPayload() : {}),
        });
      }
      if (rateDirty) {
        await upsertGstRateMappingsMutation.mutateAsync({
          organizationId: selectedOrganization.id,
          mappings: rateMappingsPayload(),
        });
      }
      globalToast.success("Configuration saved");
      setAutoSelectedAdjustments({});
      markAutoPickDone(selectedOrganization.id);
      refetch();
      refetchGstRateMappings();
    } catch (err) {
      globalToast.error(extractErrorMessage(err, "Failed to save configuration"));
    }
  };

  // First-time setup is one button: the backend seeds a new configuration
  // with the standard Tally groups (Duties & Taxes, Sundry Creditors,
  // Sundry Debtors …), so the operator lands on a filled page to correct
  // rather than an empty form of eleven dropdowns to invent.
  const handleCreateConfig = async () => {
    try {
      await createOrUpdateConfigMutation.mutateAsync({
        organizationId: selectedOrganization.id,
      });
      globalToast.success("Configuration created");
      refetch();
    } catch (err) {
      globalToast.error(extractErrorMessage(err, "Failed to create configuration"));
    }
  };

  const handleToggleInventorySync = async () => {
    if (!config || createOrUpdateConfigMutation.isPending) return;
    const next = !config.tally_product_allow_sync;
    try {
      await createOrUpdateConfigMutation.mutateAsync({
        organizationId: selectedOrganization.id,
        // Only the flag: the endpoint leaves every group it is not sent
        // untouched, so this cannot disturb the ledger mappings.
        tally_product_allow_sync: next,
      });
      globalToast.success(`Inventory sync turned ${next ? "on" : "off"}`);
      refetch();
    } catch (err) {
      globalToast.error(extractErrorMessage(err, "Failed to update inventory sync"));
    }
  };

  /* ----- Renderers ----- */

  const renderGroupCard = (field) => {
    const value = parentDraft[field.key] || [];
    return (
      <div
        key={field.key}
        data-group={field.key}
        className={`rounded-lg border bg-white dark:bg-slate-900 p-2.5 ${
          field.essential && !value.length
            ? "border-amber-300 dark:border-amber-900/70"
            : "border-slate-200 dark:border-slate-800"
        }`}
      >
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <label
            htmlFor={`sel-${field.key}`}
            className="text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5 min-w-0"
          >
            <Icon icon={field.icon} className="text-blue-600 dark:text-blue-400 text-sm shrink-0" />
            <span className="truncate">{field.label}</span>
          </label>
          <span
            className={`shrink-0 inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold ring-1 ${
              value.length
                ? "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 ring-blue-100 dark:ring-blue-900/60"
                : "bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 ring-slate-200 dark:ring-slate-700"
            }`}
          >
            {value.length}
          </span>
        </div>
        {isLoadingParentLedgers ? (
          <div className="h-10 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
        ) : parentLedgerOptions.length === 0 ? (
          <div className="h-10 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center px-3 text-xs italic text-slate-500 dark:text-slate-400">
            Sync ledgers from Tally first
          </div>
        ) : (
          <ReactSelect
            isMulti
            inputId={`sel-${field.key}`}
            options={parentLedgerOptions}
            value={parentLedgerOptions.filter((o) => value.includes(o.value))}
            onChange={(selected) =>
              handleParentChange(
                field.key,
                Array.isArray(selected) ? selected.map((s) => s.value) : [],
              )
            }
            placeholder="Select…"
            isSearchable
            closeMenuOnSelect={false}
            hideSelectedOptions={false}
            styles={multiSelectStyles}
            menuPlacement="auto"
            menuPosition="fixed"
          />
        )}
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
        <div className="flex items-center gap-2.5">
          {config && (
            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              {ESSENTIAL_FIELDS.length - missingEssential.length} of{" "}
              {ESSENTIAL_FIELDS.length} essential groups mapped
            </span>
          )}
          {config && (
            <label
              className={`inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 ${
                createOrUpdateConfigMutation.isPending ? "cursor-wait opacity-60" : "cursor-pointer"
              }`}
              title="Capture inventory details when posting to Tally"
            >
              <input
                type="checkbox"
                checked={!!config.tally_product_allow_sync}
                onChange={handleToggleInventorySync}
                disabled={createOrUpdateConfigMutation.isPending}
                className="sr-only peer"
              />
              <span className="relative inline-block w-8 h-4.5 bg-slate-200 dark:bg-slate-700 rounded-full peer-checked:bg-blue-600 peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all" />
              Inventory sync
            </label>
          )}
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isLoading}
            className={btnNeutral}
          >
            <Icon icon="heroicons:arrow-path" className={`text-sm ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          {config && (
            <button
              type="button"
              onClick={handleSaveAll}
              disabled={!anyDirty || isSaving}
              className={anyDirty && !isSaving ? btnPrimary : btnDisabled}
              title={anyDirty ? "Save every change on this page" : "No unsaved changes"}
            >
              <Icon
                icon={isSaving ? "heroicons:arrow-path" : "heroicons:check"}
                className={`text-sm ${isSaving ? "animate-spin" : ""}`}
              />
              {isSaving ? "Saving…" : "Save changes"}
            </button>
          )}
        </div>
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
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 mb-3.5">
            Start with the standard Tally groups, then adjust.
          </p>
          <button
            type="button"
            onClick={handleCreateConfig}
            disabled={createOrUpdateConfigMutation.isPending}
            className={btnPrimary}
          >
            <Icon
              icon={createOrUpdateConfigMutation.isPending ? "heroicons:arrow-path" : "heroicons:plus"}
              className={`text-sm ${createOrUpdateConfigMutation.isPending ? "animate-spin" : ""}`}
            />
            Create configuration
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {/* Named only when something is missing — the header already
              carries the count and each section its own state chip. */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
            {missingEssential.length > 0 && (
              <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                <Icon icon="heroicons:exclamation-circle" className="text-sm" />
                Not mapped: {missingEssential.map((f) => f.label).join(", ")}
              </span>
            )}
            {allLedgersData?.last_ledger_sync && (
              <span className="text-slate-500 dark:text-slate-400">
                Ledgers synced{" "}
                <span className="font-semibold text-slate-900 dark:text-white">
                  {new Date(allLedgersData.last_ledger_sync).toLocaleString()}
                </span>
              </span>
            )}
          </div>

          {/* 1. Ledger groups — the only section a first sync needs. */}
          <Section
            title="Ledger groups"
            meta={`${totalConfigured} mapped`}
            tone={missingEssential.length ? "attention" : "done"}
            chip={
              missingEssential.length
                ? `${missingEssential.length} to map`
                : "Done"
            }
            chipTitle={
              missingEssential.length
                ? `Still to map: ${missingEssential.map((f) => f.label).join(", ")}`
                : "Every essential group is mapped"
            }
            open={isOpen("groups")}
            onToggle={() => toggleSection("groups")}
          >
            <div className="grid grid-cols-1 items-start gap-2.5 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(260px,1fr))]">
              {ESSENTIAL_FIELDS.map(renderGroupCard)}
            </div>
            <button
              type="button"
              onClick={() => setShowOptionalGroups((v) => !v)}
              aria-expanded={showOptionalGroups}
              className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 cursor-pointer"
            >
              <Icon
                icon={showOptionalGroups ? "heroicons:chevron-down" : "heroicons:chevron-right"}
                className="text-xs"
              />
              {showOptionalGroups ? "Hide" : "Show"} {OPTIONAL_FIELDS.length} more groups
            </button>
            {showOptionalGroups && (
              <div className="mt-2.5 grid grid-cols-1 items-start gap-2.5 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(260px,1fr))]">
                {OPTIONAL_FIELDS.map(renderGroupCard)}
              </div>
            )}
          </Section>

          {/* 2. Per-slab tax ledgers. A refinement, not a requirement:
              with no mapping `rate_mapped_tax_ledger` returns nothing and
              the voucher falls back to a ledger under the GST group. */}
          <Section
            title="Tax ledger mapping"
            meta={`${rateMappingsConfigured} of ${GST_RATES.length * GST_MAPPING_COLUMNS.length} mapped`}
            tone="optional"
            chip="Optional"
            chipTitle="Not needed to sync — unmapped slabs use a ledger under the GST parent group"
            open={isOpen("rates")}
            onToggle={() => toggleSection("rates")}
          >
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              {/* Six columns, so the header only draws where there is room
                  for it; narrower screens get the labels on the selects. */}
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
                            inputId={`rate-${rate}-${col.key}`}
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
          </Section>

          {/* 3. Adjustment ledgers: used only when a bill carries that
              adjustment line, so an empty slot is not a deficiency. */}
          <Section
            title="Adjustment ledgers"
            meta={
              hasUnsavedAutoSelections
                ? `${additionalAdjustmentsConfigured} mapped · auto-selected, review`
                : `${additionalAdjustmentsConfigured} of ${ADJUSTMENT_SLOT_KEYS.length} mapped`
            }
            tone="optional"
            chip="Optional"
            chipTitle="Used only when a bill carries that adjustment"
            open={isOpen("adjustments")}
            onToggle={() => toggleSection("adjustments")}
          >
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="hidden md:grid grid-cols-[200px_1fr_1fr] gap-3 px-3 py-1.5 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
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
                  // One row, two ledgers. A discount a supplier gives
                  // us is income and a discount we give a customer is an
                  // expense; a single slot could only ever be right for
                  // one side of the books.
                  const slots = [
                    { key: f.key, side: "purchase" },
                    { key: f.salesKey, side: "sales" },
                  ];
                  const auto =
                    autoSelectedAdjustments[f.key] || autoSelectedAdjustments[f.salesKey];
                  return (
                    <div
                      key={f.key}
                      className="grid grid-cols-1 md:grid-cols-[200px_1fr_1fr] gap-3 px-3 py-2 items-start md:items-center"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Icon
                          icon={f.icon}
                          className="text-sm text-blue-600 dark:text-blue-400 shrink-0"
                        />
                        <span
                          className="text-[13px] font-semibold text-slate-900 dark:text-white truncate"
                          title={f.hint}
                        >
                          {f.label}
                        </span>
                        {auto && (
                          <span
                            className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 ring-1 ring-amber-100 dark:ring-amber-900/60"
                            title="Pre-selected by name — save to keep"
                          >
                            Auto
                          </span>
                        )}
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
                                inputId={`sel-${slot.key}`}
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
                                noOptionsMessage={() => "No ledgers in this org yet"}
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
          </Section>
        </div>
      )}
    </div>
  );
};

export default TallySetup;
