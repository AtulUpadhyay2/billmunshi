import React, { useState, useEffect, useRef, useMemo } from "react";
import useUnsavedGuard from "@/components/bills/UnsavedGuard";
import HorizontalScrollArea from "@/components/HorizontalScrollArea";
import { headFirst, headMismatch } from "@/utils/gstLedgerHead";
import { useBillWarnings } from "@/components/bills/BillWarnings";
import ActivityPanel from "@/components/bills/ActivityPanel";
import ApprovalPanel from "@/components/bills/ApprovalPanel";
import BillRecordLayout from "@/components/bills/BillRecordLayout";
import MoveVoucherMenu from "@/components/bills/MoveVoucherMenu";
import SuggestionChip, { suggestionFor } from "@/components/bills/SuggestionChip";
import VoucherNotices from "@/components/bills/VoucherNotices";
import TaxBaseToggle from "@/components/bills/TaxBaseToggle";
import {
  FLAT_FIELD,
  FieldCell,
  FieldGrid,
  PARTY_TITLE_SKIN,
  TotalLine,
  TOTALS_AMOUNT,
  SwitchPill,
} from "@/components/bills/VoucherFields";
import CurrencyPanel from "@/components/bills/CurrencyPanel";
import { useNavigate, useParams } from "react-router-dom";
import { Icon } from "@iconify/react";
import SearchableDropdown from "@/components/ui/SearchableDropdown";
import ApplyLedgerToAll from "@/components/ui/ApplyLedgerToAll";
import Switch from "@/components/ui/Switch";
import useMobileMenu from "@/hooks/useMobileMenu";
import useSidebar from "@/hooks/useSidebar";
import {
  useGetTallyVendorBillDetails,
  useUpdateTallyVendorBill,
  useVerifyTallyVendorBill,
  useSyncTallyVendorBill,

  useMoveTallyVendorBills,} from "@/services/tally/tallyVendorBillService";
import {
  useGetTallyLedgers,
  useGetTallyVendorLedgers,
  useGetTallyGstLedgers,
  useGetTallyPurchaseExpenseLedgers,
  useGetTallyRcmLedgers,
  useGetTallyMasters,
  useGetTallyConfig,
  useGetGstRateLedgerMappings,
} from "@/services/tally/tallyApiService";
import { useSelector } from "react-redux";
import Loading from "@/components/Loading";
import { globalToast } from "@/utils/toast";
import { extractErrorMessage } from "@/utils/apiErrorHandler";
import { currencySymbol } from "@/utils/currency";
import { useForexRates, useSetBillCurrency } from "@/services/forexService";
import { findVendorOption } from "@/utils/vendorMatch";
import { toDateInputValue, todayInputValue } from "@/utils/dateInput";
import { QuickAddGroup } from "@/components/tally/QuickAddMaster";
import { tallySyncWithMastersGuard } from "@/utils/tallySyncGuard";
import useUnsavedEdits from "@/hooks/useUnsavedEdits";
import {
  resolveTaxableBase,
  lineTaxableValue,
  grossOfLines,
  netLineAmount,
  totalLineDiscount,
  taxOnLine,
  netOfTax,
  evenGstHalves,
  equalHalvesToleranceForLines,
  rateOf,
} from "@/utils/taxBase";
import { toast } from "sonner";
import { BACKDROP_VIEWER, BADGE, BTN_PRIMARY, BTN_SECONDARY, BTN_SOFT, CONTROL, CONTROL_NUM, CONTROL_SELECT, CONTROL_SELECT_ARROW, CONTROL_TEXTAREA, CONTROL_VALIDATED } from "@/constants/ui";
import { GST_RATE_PERCENTS, gstRateLabel, gstRateOptionsFor, LEGACY_GST_RATE_PERCENTS } from "@/constants/gstRates";
import { useDeleteTallyVendorBill } from "@/services/tally/tallyVendorBillService";
import ConfirmDialog from "@/components/modals/ConfirmDialog";

// One shared "nothing here yet" object. A fresh `{}` on every render looks
// like new data to the effect that fills the form, and it refills over
// whatever the user has picked.
const EMPTY_DATA = {};

// A discount reads as a negative figure wherever it appears.
//
// The line column is stored and synced as a positive magnitude — the
// server takes abs() of it and subtracts — so this is about what the
// operator sees and types, not about what posts. Showing 100 in a
// column headed DISCOUNT, beside an AMOUNT that is also positive,
// leaves the direction to be inferred; -100 states it.
const asDiscount = (value) => {
  if (value === "" || value === null || value === undefined) return "";
  const n = parseFloat(value);
  if (!Number.isFinite(n) || n === 0) return value;
  return String(-Math.abs(n));
};


// Line-item GST dropdown: 0% / 5% / 18% / 40% / Exempted / N/A.
const PRODUCT_GST_OPTIONS = [
  ...GST_RATE_PERCENTS.map((r) => `${r}%`),
  "Exempted",
  "N/A",
];

// Client Correction 49: always show amounts with both paise digits
// (62816.10, not 62816.1). Falls back when the value isn't numeric.
const toMoneyString = (value, fallback) => {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n.toFixed(2) : fallback;
};

/**
 * Correction 39: quantity defaults to 1 when the invoice doesn't state one.
 *
 * OCR leaves `quantity` blank on service-style invoices that only carry an
 * amount. The line then hydrated with `quantity: ""`, the amount calculation
 * multiplied by zero, and the whole row read as blank — bill 20260811TB00006
 * showed price 49420.27, qty 0, amount 0.00. A missing quantity means "one of
 * this thing", so blank / non-numeric / zero all become 1.
 */
const normalizeQty = (value) => {
  const n = parseFloat(value);
  return !Number.isFinite(n) || n === 0 ? "1" : String(value);
};

/**
 * Reconcile a line's price / quantity / amount into a self-consistent triple.
 *
 * Correction 36: OCR keeps putting the line *amount* into the rate column on
 * invoices whose quantity column carries a unit suffix ("43.000 Duty"). The row
 * then hydrated with price 25481.37 × qty 43 and rendered an amount of
 * ₹1,095,698.91 — a figure that appears nowhere on the invoice.
 *
 * The stated amount is the one number on these invoices that is reliably read,
 * so it wins, and the unit rate is recovered from it: 25481.37 / 43 = 592.59
 * and 32222.40 / 60 = 537.04, which are exactly the rates printed on the bill.
 * When price × quantity already agrees with the amount, nothing is touched.
 */
/**
 * Correction 16: what the Amount box shows while "Lines include GST" is
 * on, and what a value typed into it means.
 *
 * The stored amount is always the gross the invoice printed — that is
 * the number anybody reconciles against, and rewriting it would lose
 * it. Only the display is converted, and a typed figure is converted
 * straight back, so flipping the switch twice leaves the line exactly
 * as it was.
 */
const grossToTaxable = (product) => {
  const gross = parseFloat(product?.amount);
  if (!Number.isFinite(gross)) return product?.amount ?? "";
  const rate = rateOf(product?.gst);
  if (!rate) return product.amount;
  return (gross / (1 + rate / 100)).toFixed(2);
};

const taxableToGross = (typed, gstText) => {
  const taxable = parseFloat(typed);
  if (!Number.isFinite(taxable)) return typed;
  const rate = rateOf(gstText);
  if (!rate) return typed;
  return (taxable * (1 + rate / 100)).toFixed(2);
};

const reconcileLine = (rawPrice, rawQty, rawAmount) => {
  const quantity = normalizeQty(rawQty);
  const qty = parseFloat(quantity) || 1;
  const price = parseFloat(rawPrice);
  const amount = parseFloat(rawAmount);
  const hasPrice = Number.isFinite(price) && price !== 0;
  const hasAmount = Number.isFinite(amount) && amount !== 0;

  if (hasAmount && (!hasPrice || Math.abs(price * qty - amount) > 0.01)) {
    return {
      price: (amount / qty).toFixed(2),
      quantity,
      amount: toMoneyString(rawAmount, String(rawAmount)),
    };
  }

  return {
    price: hasPrice ? String(rawPrice) : "",
    quantity,
    amount: hasPrice ? (price * qty).toFixed(2) : "",
  };
};

/**
 * The one rule for a line's tax: amount × rate, split by supply type.
 *
 * Correction 40: this used to live only inside `handleProductChange`, so a
 * line's CGST/SGST/IGST were correct only for lines the user had touched.
 * Every untouched line kept whatever the OCR produced, and the GST-by-rate
 * rollup sums those per-line values — which is how bill 20260801TB00094 ended
 * up showing ₹8221.45 of IGST against ₹48500.00 of taxable at 18% (18% of
 * 48500 is ₹8730.00). Hoisted so the hydration pass can apply the same rule.
 */
const computeLineTax = (
  amount,
  rateText,
  isInterState,
  taxableValue,
  inclusive,
) => {
  const rate = rateText ? Number(String(rateText).match(/([\d.]+)/)?.[1] || 0) : 0;
  const amt = parseFloat(amount) || 0;
  // What this line is actually taxed on. Equal to its own amount on an
  // ordinary bill; lower or higher once a pre-tax discount or taxable
  // freight has moved the base, and lower again when the amount
  // already holds its GST (see utils/taxBase.js).
  const base =
    taxableValue === undefined || taxableValue === null
      ? amt
      : parseFloat(taxableValue) || 0;
  const total = taxOnLine(base, rateText, inclusive);

  if (!rate || !amt || !base)
    return { cgst: "0.00", sgst: "0.00", igst: "0.00" };
  if (isInterState)
    return { cgst: "0.00", sgst: "0.00", igst: total.toFixed(2) };
  // Correction 6: CGST and SGST are equal halves, always. Giving one of
  // them the remainder kept the pair's sum exact but printed 766.66
  // against 766.67, which is not a split GST returns or Tally will
  // accept — the two components of an intra-state tax are equal by law.
  // The half-paisa that no longer fits lands in Round Off, which is
  // computed at verify precisely to absorb this.
  const half = Math.round((total / 2) * 100) / 100;
  return {
    cgst: half.toFixed(2),
    sgst: half.toFixed(2),
    igst: "0.00",
  };
};

/**
 * Number input that lets the user type freely.
 *
 * The naive ``value={Number(value).toFixed(2)}`` pattern is hostile to
 * typing — every keystroke re-renders, snaps the displayed value back
 * to a 2-dp formatted string, and resets the caret. Intermediate states
 * like ``2.``, ``2.5`` or an empty cell during clear+retype become
 * impossible to land on.
 *
 * This wrapper keeps a local ``draft`` string while focused so the user
 * sees exactly what they typed. ``onCommit`` fires on blur (or Enter),
 * passing the parsed numeric string to the parent. While unfocused,
 * the input reflects the parent ``value`` formatted to 2 decimals.
 *
 * Geometry (``px-2 py-1.5 text-xs``) is deliberately identical to the
 * native selects and the ``size="sm"`` ledger dropdowns it sits beside in
 * the tax tables, so every control in a row is the same height.
 */
const EditableTaxAmount = ({ value, disabled, onCommit }) => {
  const formatted = Number(value || 0).toFixed(2);
  const [draft, setDraft] = useState(formatted);
  const [focused, setFocused] = useState(false);

  // When the parent-driven value changes (e.g. another cell triggered a
  // redistribution), sync the draft — but ONLY if the user isn't
  // currently typing into this input.
  useEffect(() => {
    if (!focused) setDraft(formatted);
  }, [formatted, focused]);

  const commit = () => {
    setFocused(false);
    const trimmed = draft.trim();
    if (trimmed === "") {
      onCommit("0");
      setDraft("0.00");
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isNaN(parsed)) {
      // Revert to last known good value.
      setDraft(formatted);
      return;
    }
    // Commit the same number the box shows. Previously the full-precision
    // value went into state while the cell rendered a 2-dp rounding of it,
    // so typing 100.005 displayed 100.01 but submitted 100.005.
    const rounded = parsed.toFixed(2);
    onCommit(rounded);
    setDraft(rounded);
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      value={draft}
      disabled={disabled}
      onFocus={(e) => {
        setFocused(true);
        e.target.select();
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          setDraft(formatted);
          e.currentTarget.blur();
        }
      }}
      className={CONTROL_NUM}
    />
  );
};

const TallyVendorBillDetail = () => {
  const [mobileMenu, setMobileMenu] = useMobileMenu();
  const [collapsed, setMenuCollapsed] = useSidebar();
  const navigate = useNavigate();
  const [isActivityOpen, setIsActivityOpen] = useState(false);
  // Which tab of the record is showing, and whether the scan pane is
  // open. Both are view state only; nothing about the bill depends on
  // them.
  // Adjustment rows the operator opened although the bill has no
  // amount for them yet. A row with an amount is always shown.
  const [openAdjustments, setOpenAdjustments] = useState([]);
  const [scanOpen, setScanOpen] = useState(true);
  const [isCurrencyOpen, setIsCurrencyOpen] = useState(false);
  const { id: billId } = useParams();
  const { selectedOrganization } = useSelector((state) => state.auth);

  // The currency the document is written in. Changing it goes through
  // the forex endpoint rather than the verify payload, because that is
  // what freezes the rate the voucher will post at — writing the code
  // alone would leave every figure on the bill restated by whatever
  // rate happened to be stored.
  const { data: forexData } = useForexRates(selectedOrganization?.id, {
    enabled: Boolean(selectedOrganization?.id),
  });
  const { mutateAsync: setBillCurrency, isPending: currencySaving } =
    useSetBillCurrency(selectedOrganization?.id, billId);
  const currencyOptions = forexData?.currencies?.length
    ? forexData.currencies
    : [{ code: "INR", label: "Indian Rupee" }];

  // Refs to track if initial matching has been done
  const vendorMatchedRef = useRef(false);
  const stockItemsMatchedRef = useRef(false);
  // Two separate flags — name-based match effect and ID-based match
  // effect each run once. Sharing a single ref meant whichever fired
  // first blocked the other forever, so an ID-loaded backend response
  // never let the name matcher retry (and vice-versa).
  const taxLedgersMatchedRef = useRef(false);          // name-based effect
  const taxLedgersByIdMatchedRef = useRef(false);      // id-based effect
  const productTaxMatchedRef = useRef(false);
  const stockItemsInitialMatchedRef = useRef(false);

  // Tracks which adjustment ledgers the user has explicitly CLEARED in
  // this session (via the dropdown's × button). Without this, the
  // auto-match effect would immediately re-fill the field from
  // ``tallyAnalysedData`` because its condition is
  // ``backendValue && !currentValue`` — clearing sets current to null
  // and the effect re-applies the backend value, defeating the X click.
  const userClearedLedgersRef = useRef(new Set());

  // Form state for vendor information
  const [vendorForm, setVendorForm] = useState({
    vendorName: "",
    invoiceNumber: "",
    vendorGST: "",
    dateIssued: "",
    voucherDate: "",
    dueDate: "",
    selectedVendor: null,
    // Printed on the invoice and extracted since e-invoicing went in,
    // but never returned to this screen — so a misread place of supply
    // could not be corrected by the one person looking at the invoice.
    placeOfSupply: "",
    irn: "",
    ackNo: "",
    reverseCharge: false,
    inputNotEligible: false,
    is_tax: "TDS", // Default to TDS
  });

  // State for managing item quantities
  const [itemQuantities, setItemQuantities] = useState([]);

  // State for managing products from tally_bill
  const [products, setProducts] = useState([]);

  // Ledger chosen in the column header for "Apply all"
  const [bulkTaxLedgerId, setBulkTaxLedgerId] = useState(null);

  // State for consolidate toggle
  const [isConsolidated, setIsConsolidated] = useState(false);

  // null = follow the org-wide inventory setting, true/false = this
  // voucher decides.
  const [enableInventory, setEnableInventory] = useState(null);

  // State for TDS/TCS selection
  const [selectedTdsTcs, setSelectedTdsTcs] = useState(null);

  // Form state for bill summary
  const [billSummaryForm, setBillSummaryForm] = useState({
    subtotal: "",
    cgst: "",
    sgst: "",
    igst: "",
    total: "",
    cgstLedgerId: null,
    sgstLedgerId: null,
    igstLedgerId: null,
    discount: "",
    discountLedgerId: null,
    cess: "",
    cessLedgerId: null,
    freight: "",
    freightLedgerId: null,
    round_off: "",
    roundOffLedgerId: null,
    // Whether GST is charged before or after these two come off/on.
    // They change the value GST is charged on, so they are part of the
    // bill the operator has to agree with, not a hidden setting.
    discountBeforeTax: false,
    freightTaxable: false,
    // MRP-priced lines hold their own GST.
    linesIncludeGst: false,
  });

  // State for notes
  const [notes, setNotes] = useState("");

  // State for date validation errors
  const [dateErrors, setDateErrors] = useState({
    dateIssued: "",
    voucherDate: "",
    dueDate: "",
  });

  // State for image zoom and viewing
  const [zoomLevel, setZoomLevel] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // State for verification loading
  // Synchronous re-entry guards. React batches setState so two rapid
  // clicks both pass an `isVerifying === false` check; a ref set on the
  // same tick blocks the second call before either state update flushes.
  const verifyInFlightRef = useRef(false);
  const syncInFlightRef = useRef(false);
  // Goes up by one after each successful save, to refill the form with what
  // the server stored even when the saved bill came back unchanged.
  const [savedCount, setSavedCount] = useState(0);
  // Sync posts the SAVED bill, so it has to know about edits made since.
  const { hasEdits, reset: resetEdits } = useUnsavedEdits(() =>
    buildVerificationPayload(),
  );
  const [isVerifying, setIsVerifying] = useState(false);

  // State for verification
  const [verificationStatus, setVerificationStatus] = useState(null); // 'success', 'error', or null
  const [verificationMessage, setVerificationMessage] = useState("");

  // State to track if user manually cleared vendor selection
  const [vendorManuallyCleared, setVendorManuallyCleared] = useState(false);

  // State for sync operation
  const [isSyncing, setIsSyncing] = useState(false);

  // Fetch vendor bill details
  const {
    data: vendorBillData,
    error,
    isLoading,
    // `isLoading` is `isPending && isFetching` in react-query v5, so it
    // is false once the bill has loaded once. `isFetching` is the flag
    // that stays true for a manual refetch — the Refresh spinner needs
    // that one, not `isLoading`.
    isFetching,
    refetch,
  } = useGetTallyVendorBillDetails(
    { organizationId: selectedOrganization?.id, billId },
    { enabled: !!selectedOrganization?.id && !!billId },
  );

  // Fetch Tally config to get product sync setting
  const { data: configResponse } = useGetTallyConfig(selectedOrganization?.id, {
    enabled: !!selectedOrganization?.id,
  });

  // Fetch ledgers for dropdown (available for Tally)
  const { data: ledgersData, isLoading: ledgersLoading } = useGetTallyLedgers(
    selectedOrganization?.id,
    { enabled: !!selectedOrganization?.id },
  );

  // Fetch vendor ledgers for vendor selection dropdown
  const { data: vendorLedgersData, isLoading: vendorLedgersLoading } =
    useGetTallyVendorLedgers(selectedOrganization?.id, {
      enabled: !!selectedOrganization?.id,
    });

  // Fetch tax ledgers for product tax selection dropdown
  const { data: taxLedgersData, isLoading: taxLedgersLoading } =
    useGetTallyPurchaseExpenseLedgers(selectedOrganization?.id, {
      enabled: !!selectedOrganization?.id,
    });

  // Fetch CGST ledgers for CGST dropdown
  const { data: cgstLedgersData, isLoading: cgstLedgersLoading } =
    useGetTallyGstLedgers(selectedOrganization?.id, {
      enabled: !!selectedOrganization?.id,
    });

  // Fetch SGST ledgers for SGST dropdown
  const { data: sgstLedgersData, isLoading: sgstLedgersLoading } =
    useGetTallyGstLedgers(selectedOrganization?.id, {
      enabled: !!selectedOrganization?.id,
    });

  // Fetch IGST ledgers for IGST dropdown
  const { data: igstLedgersData, isLoading: igstLedgersLoading } =
    useGetTallyGstLedgers(selectedOrganization?.id, {
      enabled: !!selectedOrganization?.id,
    });

  // Reverse charge: the ledgers a liability may be owed to. Its own
  // config group — the input-credit ledger and the payable ledger are
  // different accounts.
  const { data: rcmLedgersData } = useGetTallyRcmLedgers(
    selectedOrganization?.id,
    { enabled: !!selectedOrganization?.id },
  );
  const rcmLedgerOptions = useMemo(() => {
    const out = [];
    Object.values(rcmLedgersData?.grouped_ledgers || {}).forEach((group) => {
      (group.ledgers || []).forEach((l) =>
        out.push({ id: l.id, name: l.name, parent_name: group.parent_name }),
      );
    });
    return out;
  }, [rcmLedgersData]);

  // Which ledger the liability for each tax head is owed to. One per
  // head, not per rate: CGST and SGST are owed to different
  // governments, but 18% CGST and 5% CGST are owed to the same one.
  const [rcmLedgerIds, setRcmLedgerIds] = useState({
    igst: null, cgst: null, sgst: null,
  });

  // Fetch Purchase ledgers for discount dropdown
  const { data: purchaseLedgersData, isLoading: purchaseLedgersLoading } =
    useGetTallyPurchaseExpenseLedgers(selectedOrganization?.id, {
      enabled: !!selectedOrganization?.id,
    });

  // Fetch Expense ledgers for discount dropdown
  const { data: expenseLedgersData, isLoading: expenseLedgersLoading } =
    useGetTallyPurchaseExpenseLedgers(selectedOrganization?.id, {
      enabled: !!selectedOrganization?.id,
    });

  // Fetch masters data for item name dropdown
  const { data: mastersData, isLoading: mastersLoading } = useGetTallyMasters(
    selectedOrganization?.id,
    { enabled: !!selectedOrganization?.id },
  );

  // GST rate → CGST/SGST/IGST ledger mapping (used for line-item tax ledger auto-fill)
  const { data: gstRateMappingsResponse } = useGetGstRateLedgerMappings(
    selectedOrganization?.id,
    { enabled: !!selectedOrganization?.id },
  );
  const rateLedgerMap = useMemo(() => {
    const list = gstRateMappingsResponse?.data || [];
    const m = {};
    list.forEach((entry) => {
      const rateKey = String(Number(entry.rate));
      m[rateKey] = {
        cgst_ledger: entry.cgst_ledger || null,
        cgst_ledger_name: entry.cgst_ledger_name || "",
        sgst_ledger: entry.sgst_ledger || null,
        sgst_ledger_name: entry.sgst_ledger_name || "",
        igst_ledger: entry.igst_ledger || null,
        igst_ledger_name: entry.igst_ledger_name || "",
      };
    });
    return m;
  }, [gstRateMappingsResponse]);

  // Parse "18%" / "5%" / "Exempted" / "" → numeric rate ("18", "5", "0").
  const parseGstRate = (gst) => {
    if (!gst) return null;
    const match = String(gst).match(/([\d.]+)/);
    if (!match) return "0";
    return String(Number(match[1]));
  };

  // Resolve the per-line tax ledgers for a given GST rate, using mapping + bill GST type.
  // Returns { cgst_ledger, sgst_ledger, igst_ledger } where each is the ledger UUID or null.
  const resolveLineTaxLedgers = (gstRateText) => {
    const rateKey = parseGstRate(gstRateText);
    if (!rateKey) return { cgst_ledger: null, sgst_ledger: null, igst_ledger: null };
    const mapping = rateLedgerMap[rateKey];
    if (!mapping) return { cgst_ledger: null, sgst_ledger: null, igst_ledger: null };
    return {
      cgst_ledger: mapping.cgst_ledger,
      sgst_ledger: mapping.sgst_ledger,
      igst_ledger: mapping.igst_ledger,
    };
  };

  // Bill-level CGST / SGST / IGST derived from per-line values. The backend
  // verify endpoint reconciles line totals against bill-level totals (±₹1),
  // so we keep them in sync as the user edits line items.
  const lineTaxTotals = useMemo(() => {
    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    (products || []).forEach((p) => {
      cgst += parseFloat(p.cgst) || 0;
      sgst += parseFloat(p.sgst) || 0;
      igst += parseFloat(p.igst) || 0;
    });
    return {
      cgst: Number(cgst.toFixed(2)),
      sgst: Number(sgst.toFixed(2)),
      igst: Number(igst.toFixed(2)),
    };
  }, [products]);

  // Push the line-item tax sums up to the bill-level fields — but not before
  // the lines actually carry tax. The OCR fallback hydration builds every line
  // with a blank rate and zero tax, so running this on the first pass wiped
  // the CGST/SGST/IGST figures read off the invoice and collapsed the total to
  // the subtotal. Once any line has shown a rate, the sum governs from then on
  // (including when the user clears it back to zero).
  const lineGstSeenRef = useRef(false);
  useEffect(() => {
    if (!lineGstSeenRef.current) {
      const linesCarryTax = (products || []).some(
        (p) =>
          parseGstRate(p.gst) !== null ||
          (parseFloat(p.cgst) || 0) > 0 ||
          (parseFloat(p.sgst) || 0) > 0 ||
          (parseFloat(p.igst) || 0) > 0,
      );
      if (!linesCarryTax) return;
      lineGstSeenRef.current = true;
    }

    // Correction 6b: the pair that reaches the voucher is equal too.
    // Every line is evened below, so their sums normally are; this is
    // the guard for the sums themselves, because a bill long enough can
    // accumulate a gap out of lines that were each left alone.
    const evened = evenGstHalves(
      lineTaxTotals.cgst,
      lineTaxTotals.sgst,
      equalHalvesToleranceForLines((products || []).length),
    );
    setBillSummaryForm((prev) => ({
      ...prev,
      cgst: String(evened.cgst || 0),
      sgst: String(evened.sgst || 0),
      igst: String(lineTaxTotals.igst || 0),
    }));
  }, [lineTaxTotals.cgst, lineTaxTotals.sgst, lineTaxTotals.igst, products]);

  // The taxable base currently in force, and each line's share of it.
  //
  // Both toggles on the Adjustments rows feed this: until they did, the
  // operator could flip "off sub-total" / "off total" and watch nothing
  // move, because every figure on the screen came from amount x rate.
  // The flag was stored and only a re-analysis ever acted on it.
  const taxBasis = useMemo(() => {
    const gross = grossOfLines(products);
    return {
      gross,
      inclusive: Boolean(billSummaryForm.linesIncludeGst),
      base: resolveTaxableBase({
        gross,
        discount: billSummaryForm.discount,
        freight: billSummaryForm.freight,
        discountBeforeTax: billSummaryForm.discountBeforeTax,
        freightTaxable: billSummaryForm.freightTaxable,
      }),
    };
  }, [
    products,
    billSummaryForm.discount,
    billSummaryForm.freight,
    billSummaryForm.discountBeforeTax,
    billSummaryForm.freightTaxable,
    billSummaryForm.linesIncludeGst,
  ]);

  // Group line items by GST rate for the read-only Tax-by-rate rollup table.
  // The bucket also carries the currently-effective CGST/SGST/IGST ledger so
  // the inline dropdowns can show a real "selected" value. When the products
  // in the bucket disagree on a ledger (rare, manual edit on a single line),
  // we surface that with a special ``mixed`` marker so the user notices.
  const taxRateRollup = useMemo(() => {
    const buckets = {};
    (products || []).forEach((p) => {
      const rateKey = parseGstRate(p.gst);
      if (rateKey === null) return;
      if (!buckets[rateKey]) {
        buckets[rateKey] = {
          rate: rateKey,
          taxable: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          // Default-fall-back to the org's rate→ledger mapping until any
          // product in the bucket picks a custom ledger.
          cgst_ledger_id: rateLedgerMap[rateKey]?.cgst_ledger || null,
          sgst_ledger_id: rateLedgerMap[rateKey]?.sgst_ledger || null,
          igst_ledger_id: rateLedgerMap[rateKey]?.igst_ledger || null,
          cgst_ledger_name: rateLedgerMap[rateKey]?.cgst_ledger_name || "",
          sgst_ledger_name: rateLedgerMap[rateKey]?.sgst_ledger_name || "",
          igst_ledger_name: rateLedgerMap[rateKey]?.igst_ledger_name || "",
          _cgst_ledger_ids: new Set(),
          _sgst_ledger_ids: new Set(),
          _igst_ledger_ids: new Set(),
          // Correction 37: set while every line in the bucket has had this tax
          // type explicitly cleared, so the rate-map default below is not
          // resurrected into the dropdown the user just emptied.
          _cgst_cleared: true,
          _sgst_cleared: true,
          _igst_cleared: true,
        };
      }
      buckets[rateKey].taxable += netOfTax(
        lineTaxableValue(netLineAmount(p), taxBasis.gross, taxBasis.base),
        p.gst,
        taxBasis.inclusive,
      );
      buckets[rateKey].cgst += parseFloat(p.cgst) || 0;
      buckets[rateKey].sgst += parseFloat(p.sgst) || 0;
      buckets[rateKey].igst += parseFloat(p.igst) || 0;
      if (p.cgst_ledger) buckets[rateKey]._cgst_ledger_ids.add(p.cgst_ledger);
      if (p.sgst_ledger) buckets[rateKey]._sgst_ledger_ids.add(p.sgst_ledger);
      if (p.igst_ledger) buckets[rateKey]._igst_ledger_ids.add(p.igst_ledger);
      ["cgst", "sgst", "igst"].forEach((t) => {
        if (!p[`${t}_ledger_cleared`]) buckets[rateKey][`_${t}_cleared`] = false;
      });
    });
    return Object.values(buckets)
      .map((b) => {
        // If every product in the bucket agrees on the per-line ledger, use
        // that as the selected value; otherwise stay on the rate-map default.
        ["cgst", "sgst", "igst"].forEach((t) => {
          const ids = b[`_${t}_ledger_ids`];
          if (ids.size === 1) {
            b[`${t}_ledger_id`] = Array.from(ids)[0];
          } else if (ids.size > 1) {
            b[`${t}_ledger_mixed`] = true;
          } else if (b[`_${t}_cleared`]) {
            // Explicitly emptied by the user — show empty, not the org default.
            b[`${t}_ledger_id`] = null;
            b[`${t}_ledger_name`] = "";
          }
          delete b[`_${t}_ledger_ids`];
          delete b[`_${t}_cleared`];
        });
        return b;
      })
      .sort((a, b) => Number(a.rate) - Number(b.rate));
  }, [products, rateLedgerMap, taxBasis]);

  // Update mutation
  const { mutateAsync: updateVendorBill } = useUpdateTallyVendorBill();

  // Verify mutation
  const { mutateAsync: verifyVendorBill } = useVerifyTallyVendorBill();

  // Sync mutation
  const { mutateAsync: syncVendorBill } = useSyncTallyVendorBill();

  // Extract data from the API response - Memoized to prevent recreating objects on every render
  const billInfo = useMemo(
    () => vendorBillData?.bill || vendorBillData || {},
    [vendorBillData],
  );
  // Duplicate / not-this-organisation warnings: the gate dialog, the
  // header chips, and the flag that holds Verify and Sync.
  const { blocked: warningBlocked, warningGate, warningChips } =
    useBillWarnings(billInfo);

  // What a greyed-out Verify is waiting on. The validation messages
  // are only half of it: the duplicate / wrong-organisation gate holds
  // Verify too, and said so only in the button's title.
  const blockingReasons = () => {
    const reasons = warningBlocked ? ["Open the warning and proceed first"] : [];
    return reasons.concat(hasValidationErrors() ? getValidationErrorMessages() : []);
  };
  const analysedData = useMemo(
    () => vendorBillData?.analysed_data || billInfo?.analysed_data || EMPTY_DATA,
    [vendorBillData, billInfo],
  );
  const tallyAnalysedData = useMemo(
    () => vendorBillData?.analyzed_bill || EMPTY_DATA,
    [vendorBillData],
  );
  // Correction N3: what this organisation picks for this party, for the
  // fields this voucher has left empty. The server sends nothing for a
  // field that already carries a value.
  const suggestions = vendorBillData?.suggestions || {};

  // Every figure below is printed in the bill's own currency. This was
  // a hardcoded ₹ in about twenty places per page, so a dollar invoice
  // rendered its totals labelled as rupees.
  const cur = currencySymbol(tallyAnalysedData?.currency);

  // Currency correction: the screen shows rupees on a foreign bill.
  //
  // The amounts are stored in the currency the document was raised in,
  // and the sync payload already converts them on the way to Tally —
  // so the operator was reading dollars while Tally received rupees,
  // with no way to tell what had actually been posted. Everything the
  // screen shows is converted at the stored rate; the figure the
  // document printed stays beside it so the bill can still be checked
  // against the paper.
  //
  // Only the display converts. What is stored stays in the billing
  // currency, so correcting the rate later re-states the voucher
  // instead of being impossible.
  const fx = Number(tallyAnalysedData?.exchange_rate) || 1;
  const isForeign =
    (tallyAnalysedData?.currency || "INR") !== "INR" && fx > 0 && fx !== 1;
  const billingCur = cur;
  const showCur = isForeign ? "\u20b9" : cur;
  const toInr = (v) => (parseFloat(v) || 0) * (isForeign ? fx : 1);
  const fromInr = (v) => {
    const n = parseFloat(v);
    if (!Number.isFinite(n)) return v;
    return isForeign ? (n / fx).toFixed(2) : v;
  };

  // Bill-image vs line-items reconciliation. ``analysed_data`` carries
  // the raw CGST/SGST/IGST values extracted from the original bill image
  // before any user edits. The user can re-pick GST rates per line, which
  // silently shifts line tax totals. We compare the two sides so the
  // operator gets an explicit warning when the verified bill no longer
  // matches what was printed on the invoice.
  const billTaxMatch = useMemo(() => {
    const TOL = 1; // ±₹1 — same tolerance as the backend verify check
    const billValues = {
      cgst: parseFloat(analysedData?.cgst) || 0,
      sgst: parseFloat(analysedData?.sgst) || 0,
      igst: parseFloat(analysedData?.igst) || 0,
    };
    const haveBillValues =
      billValues.cgst > 0 || billValues.sgst > 0 || billValues.igst > 0;
    if (!haveBillValues) {
      return { hasBillValues: false };
    }
    const diffs = {
      cgst: Number((lineTaxTotals.cgst - billValues.cgst).toFixed(2)),
      sgst: Number((lineTaxTotals.sgst - billValues.sgst).toFixed(2)),
      igst: Number((lineTaxTotals.igst - billValues.igst).toFixed(2)),
    };
    const mismatches = ["cgst", "sgst", "igst"].filter(
      (k) => Math.abs(diffs[k]) > TOL,
    );
    return {
      hasBillValues: true,
      billValues,
      diffs,
      mismatches,
      isMatch: mismatches.length === 0,
    };
  }, [analysedData, lineTaxTotals]);

  // Invoice-total reconciliation. Compares the OCR-extracted invoice
  // total against the auto-computed total (subtotal + taxes + adjustments).
  // Like ``billTaxMatch``, this is informational only — it never blocks
  // verification, just surfaces drift so the operator can sanity-check.
  const billTotalMatch = useMemo(() => {
    // Paise-level tolerance — half a paisa, so genuine rupee-level drift
    // (e.g. 13125.52 vs 13125.00) is never mistaken for a match, while
    // float rounding noise (e.g. 13125.00 vs 13125.00499) still is.
    const TOL = 0.005;
    // Normalize both sides through the same fixed(2) rounding before
    // comparing so trailing-float artifacts (0.1 + 0.2 style) can't flip
    // the match either way.
    const billTotalRaw = parseFloat(analysedData?.total);
    const computedTotalRaw = parseFloat(billSummaryForm.total);
    if (!billTotalRaw || Number.isNaN(billTotalRaw)) {
      return { hasBillValue: false };
    }
    if (Number.isNaN(computedTotalRaw)) {
      return { hasBillValue: false };
    }
    const billTotal = parseFloat(billTotalRaw.toFixed(2));
    const computedTotal = parseFloat(computedTotalRaw.toFixed(2));
    const diff = Number((computedTotal - billTotal).toFixed(2));
    return {
      hasBillValue: true,
      billTotal,
      computedTotal,
      diff,
      isMatch: Math.abs(diff) < TOL,
    };
  }, [analysedData?.total, billSummaryForm.total]);

  const productSync = useMemo(
    () => configResponse?.data?.tally_product_allow_sync || false,
    [configResponse],
  );

  const inventoryEnabled = enableInventory ?? productSync;

  // Disable inputs only when bill is fully posted to Tally (tally_synced is true)
  // Locked, not "verified": a verified bill can be corrected and
  // verified again. What closes the voucher for editing is it having
  // been posted to Tally, because after that the figures are history.
  const isLocked = billInfo?.tally_synced === true;

  // Move this voucher to Trash, from inside the voucher.
  //
  // Until now the only way to bin a bill was to go back to the list,
  // find the row again and select it — so the one screen where you can
  // see that a document is a duplicate, or the wrong scan, was the one
  // screen that could not act on it.
  //
  // Soft, like the list's own action: the row and its file are kept and
  // the bill stays restorable from Trash.
  const [isTrashOpen, setIsTrashOpen] = useState(false);
  const { mutateAsync: trashThisBill, isPending: isTrashing } = useDeleteTallyVendorBill();

  const handleTrashBill = async () => {
    try {
      await trashThisBill({
        organizationId: selectedOrganization?.id,
        id: billId,
      });
      globalToast.success("Moved to Trash");
      setIsTrashOpen(false);
      navigate("/tally/vendor-bill");
    } catch (err) {
      globalToast.error(extractErrorMessage(err, "Could not move to Trash"));
    }
  };

  // Inter-state supply ⇒ IGST; intra-state ⇒ CGST + SGST split.
  //
  // The fallback must not read `billSummaryForm.igst`: another effect derives
  // that from the line items, so clearing the GST rate on the last IGST line
  // drove it to 0 and silently flipped an IGST bill to CGST+SGST on the next
  // edit. Decide from the analysed GST type, else from the figures as first
  // loaded, and hold that decision steady for the rest of the session.
  // Which GST heads this bill carries, and who decides.
  //
  // Extraction decides it from the figures it read: any IGST above zero
  // and the whole bill is inter-state. A bill that prints CGST and SGST
  // then shows a single IGST row, and there was no way to say otherwise
  // — the split is described in the code as "a server decision", so the
  // operator looked at an intra-state invoice and an inter-state
  // voucher and could only re-upload.
  //
  // So the head is now correctable. Switching it re-splits every line's
  // tax, because the figures have to follow the heads: one IGST becomes
  // an equal CGST and SGST, and back.
  const [gstHeadOverride, setGstHeadOverride] = useState(null);

  const interStateRef = useRef(null);
  const isInterStateSupply = useMemo(() => {
    if (gstHeadOverride === "IGST") return true;
    if (gstHeadOverride === "CGST_SGST") return false;
    if (tallyAnalysedData?.gst_type === "IGST") return true;
    if (tallyAnalysedData?.gst_type === "CGST_SGST") return false;
    if (interStateRef.current !== null) return interStateRef.current;

    const seeded =
      (parseFloat(tallyAnalysedData?.igst) || 0) > 0 ||
      (products || []).some((p) => (parseFloat(p.igst) || 0) > 0);
    if ((products || []).length > 0) interStateRef.current = seeded;
    return seeded;
  }, [tallyAnalysedData, products, gstHeadOverride]);

  // Whether a taxable base couples the lines together. Only then does
  // one line's amount change what another is taxed on.
  const baseCouplesLines = () =>
    Boolean(
      billSummaryForm.discountBeforeTax ||
        billSummaryForm.freightTaxable ||
        billSummaryForm.linesIncludeGst,
    );

  // Re-tax every line against the base. Whole-list, not per-line: the
  // base is shared out by each line's share of the gross, so one line's
  // amount changing re-prices all of them.
  //
  // *overrides* lets a handler pass the value it is about to set, since
  // the state it reads has not updated yet at that point.
  const applyLineTaxes = (list, overrides = {}) => {
    const gross = grossOfLines(list);
    const base = resolveTaxableBase({
      gross,
      discount: overrides.discount ?? billSummaryForm.discount,
      freight: overrides.freight ?? billSummaryForm.freight,
      discountBeforeTax:
        overrides.discountBeforeTax ?? billSummaryForm.discountBeforeTax,
      freightTaxable:
        overrides.freightTaxable ?? billSummaryForm.freightTaxable,
    });
    const inclusive = Boolean(
      overrides.linesIncludeGst ?? billSummaryForm.linesIncludeGst,
    );
    return (list || []).map((p) => ({
      ...p,
      ...computeLineTax(
        p.amount,
        p.gst,
        overrides.interState ?? isInterStateSupply,
        lineTaxableValue(netLineAmount(p), gross, base),
        inclusive,
      ),
    }));
  };

  // Switch the bill between IGST and CGST+SGST.
  //
  // The amounts move with the heads: an IGST of 180 becomes CGST 90 and
  // SGST 90, and back. Leaving the figures where they were would show
  // the right labels over the wrong columns, which is the same fault
  // wearing a different hat.
  const handleGstHeadChange = (head) => {
    const nextInterState = head === "IGST";
    setGstHeadOverride(head);
    setProducts((prev) => applyLineTaxes(prev, { interState: nextInterState }));
  };

  // Correction 17 — adding a GST head by hand.
  //
  // The tax rows on this screen are derived: a line carries a rate, the
  // rate makes a bucket, the bucket renders as CGST + SGST or as IGST.
  // That is right when extraction read the tax off the bill, and leaves
  // no way forward when it did not — a bill whose GST the OCR missed
  // entirely shows "GST — no taxable lines" and nothing to type into.
  //
  // So "add CGST" is not a new kind of row bolted beside the derived
  // ones; it gives the lines the rate they are missing and picks the
  // head, which produces exactly the same rows the extractor would have.
  // Everything downstream — the editable amount, the ledger dropdown,
  // the RCM mirror, the sync payload — keeps working unchanged, because
  // nothing downstream can tell the difference.
  //
  // CGST and SGST are one choice, not two: GST does not have one without
  // the other, so either link produces the pair.
  const DEFAULT_MANUAL_GST_RATE = "18%";

  const handleAddGstHead = (head) => {
    handleGstHeadChange(head);
    setProducts((prev) => {
      const rated = prev.map((p) => {
        const rate = parseGstRate(p.gst);
        if (rate !== null && Number(rate) > 0) return p;
        return {
          ...p,
          gst: DEFAULT_MANUAL_GST_RATE,
          ...resolveLineTaxLedgers(DEFAULT_MANUAL_GST_RATE),
        };
      });
      return applyLineTaxes(rated, { interState: head === "IGST" });
    });
  };

  // Removing a tax row removes the rate that produced it. Zeroing the
  // amounts alone would leave the row on screen with 0.00 in it, which
  // is not what "remove" means anywhere else on this page.
  const handleRemoveGstRate = (rateKey) => {
    setProducts((prev) =>
      applyLineTaxes(
        prev.map((p) =>
          parseGstRate(p.gst) === rateKey
            ? {
                ...p,
                gst: "",
                cgst: 0,
                sgst: 0,
                igst: 0,
                cgst_ledger: null,
                sgst_ledger: null,
                igst_ledger: null,
                cgst_ledger_cleared: true,
                sgst_ledger_cleared: true,
                igst_ledger_cleared: true,
              }
            : p,
        ),
      ),
    );
  };

  // A bill whose tax is recorded only at bill level.
  //
  // The tax rows on this screen are built from the per-line GST rate.
  // That holds for anything the extractor read off an invoice, and
  // breaks for a bill whose tax reached us some other way — a voucher
  // moved here from the Payment or Journal stack, where tax lives on
  // the voucher and not on its lines, is the common one. Such a bill
  // arrives with ``igst`` (or cgst/sgst) set, every line blank, and the
  // screen then shows "GST — no taxable lines / 0.00" beside a Total
  // that plainly includes the tax.
  //
  // It is not only a display fault. The sync payload builds its GST
  // rows from the lines too, so the voucher went out with the party
  // credited the full amount and no tax row to balance it against.
  //
  // So the rate is recovered from the figures that are there: tax over
  // taxable value, matched to the nearest real slab. The stored amounts
  // are then written onto the lines as they stand rather than
  // recomputed, so what was read off the bill is what posts — the rate
  // only decides which bucket the row lands in and what the row says
  // it was charged on.
  //
  // Once per bill, and only when there is nothing to lose: every line
  // blank, and a bill-level figure to recover. A bill whose lines
  // already carry rates is never touched.
  const billLevelTaxHealedRef = useRef(false);
  useEffect(() => {
    if (billLevelTaxHealedRef.current || isLocked) return;
    if (!products || products.length === 0) return;

    const cgst = parseFloat(billSummaryForm.cgst) || 0;
    const sgst = parseFloat(billSummaryForm.sgst) || 0;
    const igst = parseFloat(billSummaryForm.igst) || 0;
    const billTax = cgst + sgst + igst;
    if (billTax <= 0) return;

    const linesCarryRate = products.some((p) => {
      const r = parseGstRate(p.gst);
      return r !== null && Number(r) > 0;
    });
    const linesCarryTax = products.some(
      (p) =>
        (parseFloat(p.cgst) || 0) !== 0 ||
        (parseFloat(p.sgst) || 0) !== 0 ||
        (parseFloat(p.igst) || 0) !== 0,
    );
    if (linesCarryRate || linesCarryTax) {
      billLevelTaxHealedRef.current = true;
      return;
    }

    const taxable = products.reduce((sum, p) => sum + netLineAmount(p), 0);
    if (taxable <= 0) return;

    // Nearest real slab. An invoice's own rounding means the quotient
    // is rarely exactly 18, so matching has to be by proximity — but
    // only to a slab that exists, and only if it is close enough that
    // no other slab is a better reading.
    const slabs = [...GST_RATE_PERCENTS, ...LEGACY_GST_RATE_PERCENTS]
      .filter((r) => r > 0)
      .sort((a, b) => a - b);
    const implied = (billTax / taxable) * 100;
    const slab = slabs.reduce((best, r) =>
      Math.abs(r - implied) < Math.abs(best - implied) ? r : best,
    );
    if (Math.abs(slab - implied) > 1) return;

    const head = igst > 0 ? "IGST" : "CGST_SGST";
    const rateText = `${slab}%`;
    const ledgers = resolveLineTaxLedgers(rateText);

    // Share the stored figures over the lines by value, last line
    // absorbing the rounding residual, so the per-line amounts add back
    // to exactly what the bill recorded.
    const split = (totalAmount) => {
      const out = [];
      let allocated = 0;
      products.forEach((p, i) => {
        let share;
        if (i === products.length - 1) share = totalAmount - allocated;
        else share = (totalAmount * netLineAmount(p)) / taxable;
        share = Math.round(share * 100) / 100;
        allocated = Math.round((allocated + share) * 100) / 100;
        out.push(share);
      });
      return out;
    };
    // Correction 6: split the intra-state tax as one figure, then give
    // each line equal halves. Splitting CGST and SGST separately let the
    // residual land on a different line for each, so a line could come
    // out 766.66 against 766.67 even when the bill totals agreed.
    const igstSplit = split(igst);
    const intraSplit = split(Number((cgst + sgst).toFixed(2)));
    const cgstSplit = intraSplit.map((v) => Math.round((v / 2) * 100) / 100);
    const sgstSplit = cgstSplit;

    billLevelTaxHealedRef.current = true;
    setGstHeadOverride(head);
    setProducts((prev) =>
      prev.map((p, i) => ({
        ...p,
        gst: rateText,
        ...ledgers,
        cgst: cgstSplit[i].toFixed(2),
        sgst: sgstSplit[i].toFixed(2),
        igst: igstSplit[i].toFixed(2),
      })),
    );
  }, [
    products,
    billSummaryForm.cgst,
    billSummaryForm.sgst,
    billSummaryForm.igst,
    isLocked,
  ]);

  // Correction 6 — even out a CGST/SGST pair that the invoice or the OCR
  // read a paisa apart. Runs once the lines are up and only on a
  // rounding-sized gap, so a genuinely odd pair is left for the
  // extraction check to report rather than quietly reshaped.
  //
  // Correction 6b: a locked bill is evened too. It used to be skipped,
  // and since the figures under Sub Total are the sums of these lines,
  // a verified bill printed the raw pair — 9.93 against 9.92 — which is
  // exactly the complaint. Nothing is saved from a locked bill, so this
  // only decides what the summary shows, and it now shows the pair the
  // voucher is actually made of.
  const halvesEvenedRef = useRef(false);
  useEffect(() => {
    if (halvesEvenedRef.current) return;
    if (!products || products.length === 0) return;
    const carriesTax = products.some(
      (p) => (parseFloat(p.cgst) || 0) !== 0 || (parseFloat(p.sgst) || 0) !== 0,
    );
    if (!carriesTax) return;
    const anyUneven = products.some(
      (p) => evenGstHalves(p.cgst, p.sgst).changed,
    );
    halvesEvenedRef.current = true;
    if (!anyUneven) return;
    setProducts((prev) =>
      prev.map((p) => {
        const { cgst, sgst, changed } = evenGstHalves(p.cgst, p.sgst);
        return changed
          ? { ...p, cgst: cgst.toFixed(2), sgst: sgst.toFixed(2) }
          : p;
      }),
    );
  }, [products, isLocked]);

  // Correction 24 — reverse charge on a bill that prints no GST.
  //
  // RCM means the buyer owes the tax the seller did not charge. On a
  // bill that shows GST the mirror rows already follow from the figures
  // that are there. On a bill that shows none — an unregistered
  // supplier, which is the common RCM case — there was nothing to
  // mirror, so switching RCM on produced no rows at all and the
  // liability simply went unrecorded.
  //
  // So turning it on now creates the tax it is the mirror of: the head
  // the place-of-supply rules already decide (IGST when they cannot
  // tell, which the GST-heads toggle can change), 18% by default, on
  // the same taxable value every other row is worked out on. That
  // yields two rows for IGST and four for CGST + SGST, which is what
  // the correction asks for, and each one keeps its own editable
  // amount and ledger.
  //
  // Only when there is no GST at all. A bill that already carries tax
  // is left exactly as it is — inventing a second rate on top of a
  // rate the extractor read would be a silent, wrong edit.
  const handleReverseChargeToggle = () => {
    const next = !vendorForm.reverseCharge;
    handleFormChange("reverseCharge", next);
    if (!next || isLocked) return;
    const carriesGst = (products || []).some((p) => {
      const rate = parseGstRate(p.gst);
      return rate !== null && Number(rate) > 0;
    });
    if (carriesGst) return;
    handleAddGstHead(isInterStateSupply ? "IGST" : "CGST_SGST");
  };

  // Validation helper functions
  const isVendorRequired = !vendorForm.selectedVendor;
  const getProductsWithoutItemName = () =>
    inventoryEnabled ? products.filter((product) => !product.item_id) : [];
  const getProductsWithoutTaxLedger = () =>
    products.filter((product) => !product.tax_ledger_id);
  const getProductsWithoutGST = () =>
    products.filter((product) => !product.gst);
  // Ledger that will actually carry a line's CGST/SGST/IGST, in the same
  // order the sync XML resolves it: the explicit per-line pick, then the
  // org's rate→ledger mapping default (what the Tax-by-rate dropdown shows
  // when no line has an explicit pick), then the bill-level ledger the XML
  // builder falls back to.
  const effectiveLineTaxLedger = (product, taxType) => {
    // Correction 37: an explicit clear beats every fallback. Without this the
    // dropdown showed empty while the XML still posted to the rate-map default
    // — the UI would have been lying about where the tax was going.
    if (product?.[`${taxType}_ledger_cleared`]) return null;
    return (
      product?.[`${taxType}_ledger`] ||
      rateLedgerMap[parseGstRate(product?.gst)]?.[`${taxType}_ledger`] ||
      billSummaryForm[`${taxType}LedgerId`] ||
      null
    );
  };

  // Lines carrying a non-zero tax amount with no ledger to post it to.
  //
  // This is validated per line — NOT against ``billSummaryForm.*LedgerId``.
  // The bill-level CGST/SGST/IGST dropdowns were removed when tax ledgers
  // moved into the per-rate table, so the old bill-level check could only
  // ever be satisfied by backend auto-match: picking a ledger in the UI
  // left the warning banner stuck on screen with nothing left to fix.
  const getLinesWithoutTaxLedger = (taxType) =>
    (products || []).filter(
      (p) =>
        (parseFloat(p[taxType]) || 0) > 0 && !effectiveLineTaxLedger(p, taxType),
    );
  const isCgstLedgerRequired = () => getLinesWithoutTaxLedger("cgst").length > 0;
  const isSgstLedgerRequired = () => getLinesWithoutTaxLedger("sgst").length > 0;
  const isIgstLedgerRequired = () => getLinesWithoutTaxLedger("igst").length > 0;

  // "Select a CGST ledger for the 5%, 18% rates in the Tax by rate table"
  const missingTaxLedgerMessage = (taxType) => {
    const rates = Array.from(
      new Set(
        getLinesWithoutTaxLedger(taxType)
          .map((p) => parseGstRate(p.gst))
          .filter((r) => r && Number(r) > 0),
      ),
    );
    const where = rates.length
      ? ` for the ${rates.map((r) => `${r}%`).join(", ")} rate${rates.length > 1 ? "s" : ""}`
      : "";
    return `Select a ${taxType.toUpperCase()} ledger${where} in the Tax by rate table`;
  };
  const isDiscountLedgerRequired = () =>
    // Non-zero, not "> 0": a discount that reduces the bill is negative under
    // the signed convention, and `> 0` would have quietly stopped asking for
    // its ledger.
    parseFloat(billSummaryForm.discount || 0) !== 0 &&
    !billSummaryForm.discountLedgerId;
  const isCessLedgerRequired = () =>
    parseFloat(billSummaryForm.cess || 0) > 0 && !billSummaryForm.cessLedgerId;
  const isFreightLedgerRequired = () =>
    parseFloat(billSummaryForm.freight || 0) > 0 &&
    !billSummaryForm.freightLedgerId;
  // Round-off ledger required whenever round_off is non-zero (can be
  // negative — abs check via !== 0).
  const isRoundOffLedgerRequired = () =>
    parseFloat(billSummaryForm.round_off || 0) !== 0 &&
    !billSummaryForm.roundOffLedgerId;
  // Removed: a "subtotal cannot exceed total" guard.
  //
  // The total is derived as subtotal + GST + cess + discount + freight +
  // round_off, so subtotal > total is only possible when those adjustments are
  // net negative — which is exactly what a discount is. On a 0%-GST bill with
  // any discount at all the guard fired every time (subtotal 6922 vs total
  // 6840) and blocked verification on a perfectly valid voucher. Nothing is
  // lost: the arithmetic above already guarantees the identity holds.
  const hasValidationErrors = () =>
    isVendorRequired ||
    (inventoryEnabled && getProductsWithoutItemName().length > 0) ||
    getProductsWithoutTaxLedger().length > 0 ||
    getProductsWithoutGST().length > 0 ||
    isCgstLedgerRequired() ||
    isSgstLedgerRequired() ||
    isIgstLedgerRequired() ||
    isDiscountLedgerRequired() ||
    isCessLedgerRequired() ||
    isFreightLedgerRequired() ||
    isRoundOffLedgerRequired();

  // Get specific validation error messages
  const getValidationErrorMessages = () => {
    const errors = [];
    if (isVendorRequired) errors.push("Please select a vendor");
    if (inventoryEnabled && getProductsWithoutItemName().length > 0) {
      errors.push(
        `${getProductsWithoutItemName().length} product(s) are missing item names`,
      );
    }
    if (getProductsWithoutTaxLedger().length > 0) {
      errors.push(
        `${getProductsWithoutTaxLedger().length} product(s) are missing purchase ledgers`,
      );
    }
    if (getProductsWithoutGST().length > 0) {
      errors.push(
        `${getProductsWithoutGST().length} product(s) are missing GST rates`,
      );
    }
    if (isCgstLedgerRequired()) errors.push(missingTaxLedgerMessage("cgst"));
    if (isSgstLedgerRequired()) errors.push(missingTaxLedgerMessage("sgst"));
    if (isIgstLedgerRequired()) errors.push(missingTaxLedgerMessage("igst"));
    if (isDiscountLedgerRequired())
      errors.push("Discount ledger is required when a discount amount is entered");
    if (isCessLedgerRequired())
      errors.push("Cess ledger is required when cess amount > 0");
    if (isFreightLedgerRequired())
      errors.push("Freight ledger is required when freight amount > 0");
    if (isRoundOffLedgerRequired())
      errors.push("Round-off ledger is required when round-off amount is set");
    return errors;
  };

  // Date validation helper function
  const validateDateInput = (dateString) => {
    if (!dateString) return true; // Allow empty dates

    // Check if the date string is in valid format (YYYY-MM-DD)
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(dateString)) return false;

    const [year, month, day] = dateString.split("-").map(Number);

    // Validate year (between 1900 and 2100)
    if (year < 1900 || year > 2100) return false;

    // Validate month (1-12)
    if (month < 1 || month > 12) return false;

    // Validate day based on month
    const daysInMonth = new Date(year, month, 0).getDate();
    if (day < 1 || day > daysInMonth) return false;

    return true;
  };

  // Handle date input changes.
  //
  // CRITICAL: always commit the typed value to state, even mid-typing.
  // Native ``<input type="date">`` fires onChange for every intermediate
  // year segment (e.g. ``0002-06-17`` → ``0020-…`` → ``0202-…`` →
  // ``2026-…``). Previously we rejected those intermediates and returned
  // early, so the first three keystrokes of the year were silently
  // dropped — the user had to "type the year three times" before it
  // stuck. The validation is now non-blocking: state always updates,
  // and any error is shown inline. Toast spam on every keystroke is
  // also gone.
  const handleDateChange = (name, value) => {
    // Always update the value first so typing feels responsive.
    if (name === "dateIssued") {
      // The due date trails the bill date while nothing else is in it:
      // blank, or still equal to the bill date it was defaulted from. A
      // due date the invoice supplied, or one typed here, is kept.
      setVendorForm((prev) => ({
        ...prev,
        dateIssued: value,
        dueDate:
          !prev.dueDate || prev.dueDate === prev.dateIssued
            ? value
            : prev.dueDate,
      }));
    } else {
      handleFormChange(name, value);
    }

    // Then surface a non-blocking inline error if it's invalid. Empty
    // values clear the error. Errors only appear on a fully-formed but
    // out-of-range value — partial dates (e.g. ``002-06-17``) won't
    // match the regex and silently clear, so the user isn't yelled at
    // mid-typing.
    if (!value) {
      setDateErrors((prev) => ({ ...prev, [name]: "" }));
      return;
    }
    if (validateDateInput(value)) {
      setDateErrors((prev) => ({ ...prev, [name]: "" }));
      return;
    }
    // Only emit an error if it parses as a full YYYY-MM-DD — that means
    // the user finished typing and the result is genuinely out-of-range
    // (year < 1900 or > 2100, or a calendar-invalid date).
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(value)) {
      setDateErrors((prev) => ({ ...prev, [name]: "" }));
      return;
    }
    const [year] = value.split("-").map(Number);
    const errorMessage =
      year < 1900 || year > 2100
        ? "Year must be between 1900 and 2100"
        : "Invalid date";
    setDateErrors((prev) => ({ ...prev, [name]: errorMessage }));
  };

  // Process vendor ledgers data for dropdown - Memoized
  const vendorOptions = useMemo(() => {
    if (!vendorLedgersData?.grouped_ledgers) return [];

    const vendors = [];
    Object.values(vendorLedgersData.grouped_ledgers).forEach((group) => {
      if (group.ledgers && Array.isArray(group.ledgers)) {
        group.ledgers.forEach((ledger) => {
          vendors.push({
            id: ledger.id,
            name: ledger.name,
            gst_in: ledger.gst_in,
            master_id: ledger.master_id,
            alter_id: ledger.alter_id,
            opening_balance: ledger.opening_balance,
            company: ledger.company,
            parent_name: group.parent_name,
          });
        });
      }
    });
    return vendors;
  }, [vendorLedgersData]);

  // Process tax ledgers data for dropdown - Memoized
  const taxLedgerOptions = useMemo(() => {
    if (!taxLedgersData?.grouped_ledgers) return [];

    const taxLedgers = [];
    Object.values(taxLedgersData.grouped_ledgers).forEach((group) => {
      if (group.ledgers && Array.isArray(group.ledgers)) {
        group.ledgers.forEach((ledger) => {
          taxLedgers.push({
            id: ledger.id,
            name: ledger.name,
            master_id: ledger.master_id,
            alter_id: ledger.alter_id,
            opening_balance: ledger.opening_balance,
            company: ledger.company,
            parent_name: group.parent_name,
          });
        });
      }
    });
    return taxLedgers;
  }, [taxLedgersData]);

  // Process CGST ledgers data for dropdown - Memoized
  const cgstLedgerOptions = useMemo(() => {
    if (!cgstLedgersData?.grouped_ledgers) return [];

    const cgstLedgers = [];
    Object.values(cgstLedgersData.grouped_ledgers).forEach((group) => {
      if (group.ledgers && Array.isArray(group.ledgers)) {
        group.ledgers.forEach((ledger) => {
          cgstLedgers.push({
            id: ledger.id,
            name: ledger.name,
            master_id: ledger.master_id,
            alter_id: ledger.alter_id,
            opening_balance: ledger.opening_balance,
            company: ledger.company,
            parent_name: group.parent_name,
          });
        });
      }
    });
    return cgstLedgers;
  }, [cgstLedgersData]);

  // Process SGST ledgers data for dropdown - Memoized
  const sgstLedgerOptions = useMemo(() => {
    if (!sgstLedgersData?.grouped_ledgers) return [];

    const sgstLedgers = [];
    Object.values(sgstLedgersData.grouped_ledgers).forEach((group) => {
      if (group.ledgers && Array.isArray(group.ledgers)) {
        group.ledgers.forEach((ledger) => {
          sgstLedgers.push({
            id: ledger.id,
            name: ledger.name,
            master_id: ledger.master_id,
            alter_id: ledger.alter_id,
            opening_balance: ledger.opening_balance,
            company: ledger.company,
            parent_name: group.parent_name,
          });
        });
      }
    });
    return sgstLedgers;
  }, [sgstLedgersData]);

  // Process IGST ledgers data for dropdown - Memoized
  const igstLedgerOptions = useMemo(() => {
    if (!igstLedgersData?.grouped_ledgers) return [];

    const igstLedgers = [];
    Object.values(igstLedgersData.grouped_ledgers).forEach((group) => {
      if (group.ledgers && Array.isArray(group.ledgers)) {
        group.ledgers.forEach((ledger) => {
          igstLedgers.push({
            id: ledger.id,
            name: ledger.name,
            master_id: ledger.master_id,
            alter_id: ledger.alter_id,
            opening_balance: ledger.opening_balance,
            company: ledger.company,
            parent_name: group.parent_name,
          });
        });
      }
    });
    return igstLedgers;
  }, [igstLedgersData]);

  // Process Purchase and Expense ledgers data for discount dropdown - Memoized
  const discountLedgerOptions = useMemo(() => {
    const options = [];
    const seenIds = new Set();

    // Add Purchase ledgers
    if (purchaseLedgersData?.grouped_ledgers) {
      Object.values(purchaseLedgersData.grouped_ledgers).forEach((group) => {
        if (group.ledgers && Array.isArray(group.ledgers)) {
          group.ledgers.forEach((ledger) => {
            // Skip duplicates to avoid key conflicts
            if (seenIds.has(ledger.id)) {
              return;
            }
            seenIds.add(ledger.id);

            options.push({
              id: ledger.id,
              name: ledger.name,
              master_id: ledger.master_id,
              alter_id: ledger.alter_id,
              opening_balance: ledger.opening_balance,
              company: ledger.company,
              parent_name: group.parent_name,
              type: "Purchase",
            });
          });
        }
      });
    }

    // Add Expense ledgers
    if (expenseLedgersData?.grouped_ledgers) {
      Object.values(expenseLedgersData.grouped_ledgers).forEach((group) => {
        if (group.ledgers && Array.isArray(group.ledgers)) {
          group.ledgers.forEach((ledger) => {
            // Skip duplicates to avoid key conflicts
            if (seenIds.has(ledger.id)) {
              return;
            }
            seenIds.add(ledger.id);

            options.push({
              id: ledger.id,
              name: ledger.name,
              master_id: ledger.master_id,
              alter_id: ledger.alter_id,
              opening_balance: ledger.opening_balance,
              company: ledger.company,
              parent_name: group.parent_name,
              type: "Expense",
            });
          });
        }
      });
    }

    // Correction 56: whatever the setup page mapped is selectable here.
    //
    // This list is scoped to the purchase and expense Chart-of-Accounts
    // parent groups, while Additional Adjustments on the setup page
    // picks from the WHOLE chart. A Round Off ledger sitting under a
    // group that is in neither — which is the normal place for it — was
    // therefore absent, and both the config auto-pick below and the
    // bill's own stored ledger need the option to exist: one checks the
    // list before selecting, the other has no label to render without
    // it. The mapping was saved, displayed on the setup page, and
    // dropped on the floor by every bill.
    const cfg = configResponse?.data;
    if (cfg) {
      [
        ["cess_ledger", "cess_ledger_name"],
        ["discount_ledger", "discount_ledger_name"],
        ["freight_ledger", "freight_ledger_name"],
        ["round_off_ledger", "round_off_ledger_name"],
      ].forEach(([idKey, nameKey]) => {
        const id = cfg[idKey];
        if (!id || seenIds.has(id)) return;
        seenIds.add(id);
        options.push({ id, name: cfg[nameKey] || "", type: "Configured" });
      });
    }

    return options;
  }, [purchaseLedgersData, expenseLedgersData, configResponse]);

  // Process masters data for item name dropdown - Memoized
  const stockItemOptions = useMemo(() => {
    if (!mastersData?.stock_items) return [];

    return mastersData.stock_items.map((item) => ({
      id: item.id,
      name: item.name,
      alias: item.alias,
      unit: item.unit,
      category: item.category,
      parent: item.parent,
      gst_applicable: item.gst_applicable,
    }));
  }, [mastersData]);

  // Units actually in use in this org's stock masters, offered as
  // suggestions on the line's Unit box. A datalist rather than a select:
  // Tally accepts any unit symbol, and an invoice can name one the
  // masters have not seen yet.
  const unitSuggestions = useMemo(() => {
    const seen = new Set();
    stockItemOptions.forEach((item) => {
      const unit = (item.unit || "").trim();
      if (unit) seen.add(unit);
    });
    return [...seen].sort((a, b) => a.localeCompare(b));
  }, [stockItemOptions]);

  // Update form when data is loaded
  const hasVendorBillData = Boolean(vendorBillData);
  useEffect(() => {
    if (hasVendorBillData) {
      resetEdits();
      // Reset all matching refs when new data is loaded
      vendorMatchedRef.current = false;
      stockItemsMatchedRef.current = false;
      taxLedgersMatchedRef.current = false;
      taxLedgersByIdMatchedRef.current = false;
      productTaxMatchedRef.current = false;
      stockItemsInitialMatchedRef.current = false;

      const data = analysedData;
      const tally = tallyAnalysedData;

      setVendorForm({
        vendorName: tally?.vendor?.name || data.from?.name || "",
        invoiceNumber: data.invoiceNumber || tally?.bill_no || "",
        vendorGST: tally?.vendor?.gst_in || "",
        dateIssued:
          tally?.bill_date ||
          (data.dateIssued
            ? new Date(data.dateIssued).toISOString().split("T")[0]
            : ""),
        // Correction 2: the date Tally posts the voucher under. Today
        // until somebody chooses otherwise, and frozen once Tally has
        // confirmed the voucher — never the bill's own date, which is
        // the invoice's and is left exactly as the OCR read it.
        voucherDate:
          toDateInputValue(tally?.voucher_date) || todayInputValue(),
        dueDate:
          tally?.due_date ||
          (data.dueDate
            ? new Date(data.dueDate).toISOString().split("T")[0]
            : tally?.bill_date ||
              (data.dateIssued
                ? new Date(data.dateIssued).toISOString().split("T")[0]
                : "")),
        selectedVendor: null, // Will be set in the next useEffect
        placeOfSupply: tally?.place_of_supply || "",
        irn: tally?.irn || "",
        ackNo: tally?.ack_no || "",
        reverseCharge: Boolean(tally?.is_reverse_charge),
        inputNotEligible: Boolean(tally?.input_not_eligible),
        is_tax: "TDS", // Default to TDS
      });

      setRcmLedgerIds({
        igst: tally?.igst_rcm_taxes || null,
        cgst: tally?.cgst_rcm_taxes || null,
        sgst: tally?.sgst_rcm_taxes || null,
      });

      // Initialize Bill Summary Form - use analyzed_bill as primary source for total
      const cgstAmount = data.cgst || tally?.cgst || "";
      const sgstAmount = data.sgst || tally?.sgst || "";
      const igstAmount = data.igst || tally?.igst || "";
      const totalAmount = tally?.total || data.total || "";
      const discountAmount = tally?.discount || "";
      const cessAmount = tally?.cess || "";
      const freightAmount = tally?.freight || "";
      const roundOffAmount = tally?.round_off || "";

      setBillSummaryForm({
        subtotal: (
          data.items?.reduce(
            (sum, item) => sum + (item.price * item.quantity || 0),
            0,
          ) || ""
        ).toString(),
        cgst: cgstAmount.toString(),
        sgst: sgstAmount.toString(),
        igst: igstAmount.toString(),
        total: totalAmount.toString(),
        cgstLedgerId: tally?.cgst_taxes || null,
        sgstLedgerId: tally?.sgst_taxes || null,
        igstLedgerId: tally?.igst_taxes || null,
        discount: discountAmount.toString(),
        // Seed adjustment ledger IDs from the analyzed bill so the
        // Verify button doesn't spuriously report "ledger missing"
        // during the window between initial render and the follow-up
        // dropdown-load effect that used to fill these in.
        discountLedgerId: tally?.discount_taxes || null,
        cess: cessAmount.toString(),
        cessLedgerId: tally?.cess_taxes || null,
        freight: freightAmount.toString(),
        freightLedgerId: tally?.freight_taxes || null,
        round_off: roundOffAmount.toString(),
        roundOffLedgerId: tally?.round_off_taxes || null,
        discountBeforeTax: Boolean(tally?.discount_before_tax),
        freightTaxable: Boolean(tally?.freight_taxable),
        linesIncludeGst: Boolean(tally?.lines_include_gst),
      });

      // Seed notes from backend so re-opening a bill shows what the
      // user entered on last verify (was hardcoded to "").
      setNotes(tally?.note || "");

      // Initialize consolidate status from analyzed_bill
      const consolidateStatus = tally?.consolidate || false;
      setIsConsolidated(consolidateStatus);

      setEnableInventory(
        tally?.enable_inventory === null || tally?.enable_inventory === undefined
          ? null
          : Boolean(tally.enable_inventory),
      );

      // Initialize products based on consolidate status
      let sourceProducts = [];

      if (consolidateStatus) {
        // Use consolidate_prod if available, fallback to consolidated_product
        if (
          tally?.consolidate_prod &&
          Array.isArray(tally.consolidate_prod) &&
          tally.consolidate_prod.length > 0
        ) {
          sourceProducts = tally.consolidate_prod;
        } else if (tally?.consolidated_product) {
          sourceProducts = [tally.consolidated_product];
        }
      } else {
        // Use individual products
        if (tally?.products && Array.isArray(tally.products)) {
          sourceProducts = tally.products;
        }
      }

      if (sourceProducts.length > 0) {
        setProducts(
          sourceProducts.map((item, index) => ({
            id: item.item_id || item.id || index,
            item_id: item.item_id || item.id || null,
            item_name: item.item_name || null,
            item_details: item.item_details || "",
            // Backend guard treats blank/sentinel names as "no change".
            // Send empty string here so a stale "No Purchase Ledger"
            // never round-trips into a real (bogus) ledger row.
            tax_ledger: item.tax_ledger &&
              !["No Purchase Ledger", "No Tax Ledger"].includes(item.tax_ledger)
              ? item.tax_ledger : "",
            tax_ledger_id: item.tax_ledger_id || item.taxes || null,
            ...reconcileLine(
              item.price || item.rate,
              item.quantity,
              item.amount,
            ),
            gst: item.product_gst || "",
            // Read off the invoice line. Carried through state and
            // the verify payload so a re-save does not blank them,
            // and the voucher can fall back to them when the stock
            // item master has no HSN of its own.
            hsn: item.hsn || "",
            discount: asDiscount(item.discount),
            unit: item.unit || "",
            cgst_ledger: item.cgst_ledger || null,
            sgst_ledger: item.sgst_ledger || null,
            igst_ledger: item.igst_ledger || null,
            igst: item.igst || 0.0,
            cgst: item.cgst || 0.0,
            sgst: item.sgst || 0.0,
          })),
        );
      } else if (data.items && data.items.length > 0) {
        setProducts(
          data.items.map((item, index) => ({
            id: Date.now() + index,
            item_id: null,
            item_name: null,
            item_details: item.description || "",
            // Backend guard treats blank as "no change". A sentinel
            // like "No Purchase Ledger" would round-trip and create
            // a bogus ledger on the next verify.
            tax_ledger: "",
            tax_ledger_id: null,
            ...reconcileLine(item.price, item.quantity, item.amount),
            gst: "",
            igst: 0.0,
            cgst: 0.0,
            sgst: 0.0,
          })),
        );
      } else {
        // Initialize with empty product if no products exist
        setProducts([
          {
            id: Date.now(),
            item_id: null,
            item_name: null,
            item_details: "",
            // Backend guard treats blank as "no change". A sentinel
            // like "No Purchase Ledger" would round-trip and create
            // a bogus ledger on the next verify.
            tax_ledger: "",
            tax_ledger_id: null,
            price: "",
            // Correction 39: a fresh row starts at 1, not blank — typing a
            // price then has an effect on the amount straight away.
            quantity: "1",
            amount: "",
            gst: "",
            igst: 0.0,
            cgst: 0.0,
            sgst: 0.0,
          },
        ]);
      }

      // Initialize item quantities
      if (data.items && data.items.length > 0) {
        setItemQuantities(data.items.map((item) => item.quantity || 0));
      }
    }
    // Only the bill's own content refills the form. The bill object itself
    // is new on every refetch (its file link is re-signed each time), and
    // depending on it threw away unsaved picks whenever the page refetched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasVendorBillData, billId, savedCount, analysedData, tallyAnalysedData]);

  // Match vendor from API response with vendor options when both are available
  // Only auto-match if user hasn't manually cleared the vendor
  useEffect(() => {
    if (vendorMatchedRef.current) return; // Skip if already matched

    if (
      vendorOptions.length > 0 &&
      tallyAnalysedData &&
      !vendorForm.selectedVendor &&
      !vendorManuallyCleared
    ) {
      // First try to match by vendor_name from analyzed_data
      let matchedVendor = null;

      if (tallyAnalysedData.vendor_name) {
        matchedVendor = vendorOptions.find(
          (vendor) => vendor.name === tallyAnalysedData.vendor_name,
        );
      }

      // If not found by vendor_name, try other matching methods
      if (!matchedVendor && tallyAnalysedData.vendor) {
        matchedVendor = vendorOptions.find(
          (vendor) =>
            vendor.name === tallyAnalysedData.vendor.name ||
            vendor.gst_in === tallyAnalysedData.vendor.gst_in ||
            vendor.id === tallyAnalysedData.vendor.id,
        );
      }

      // Correction 50: the detail endpoint sends `vendor` as a plain UUID,
      // and the backend match can miss a vendor added after analysis — fall
      // back to the saved id, then the bill's GSTIN / name (case-insensitive).
      if (!matchedVendor) {
        matchedVendor = findVendorOption(vendorOptions, {
          id:
            typeof tallyAnalysedData.vendor === "string"
              ? tallyAnalysedData.vendor
              : null,
          name: tallyAnalysedData.vendor_name,
        });
      }
      if (!matchedVendor) {
        matchedVendor = findVendorOption(vendorOptions, {
          name: analysedData?.from?.name,
          gst: analysedData?.from?.gst_number,
        });
      }

      if (matchedVendor) {
        setVendorForm((prev) => ({
          ...prev,
          selectedVendor: matchedVendor,
          vendorName: matchedVendor.name || prev.vendorName,
          vendorGST: matchedVendor.gst_in || prev.vendorGST,
        }));
        vendorMatchedRef.current = true; // Mark as matched
      }
    }
  }, [
    vendorOptions,
    tallyAnalysedData,
    analysedData,
    vendorForm.selectedVendor,
    vendorManuallyCleared,
  ]);

  // Match stock items from API response with stock item options when both are available
  useEffect(() => {
    if (stockItemsMatchedRef.current) return; // Skip if already matched

    if (
      stockItemOptions.length > 0 &&
      tallyAnalysedData?.products &&
      products.length > 0
    ) {
      let hasChanges = false;
      const updatedProducts = products.map((product) => {
        // If product already has item_id and a matching stock item exists, don't override
        if (product.item_id) {
          const existingStockItem = stockItemOptions.find(
            (item) => item.id === product.item_id,
          );
          if (existingStockItem) {
            return product;
          }
        }

        // Find corresponding product in analyzed_data by matching various fields
        let analyzedProduct = tallyAnalysedData.products.find(
          (p) =>
            p.item_details === product.item_details ||
            (p.item_id && p.item_id === product.item_id) ||
            (p.item_name && p.item_name === product.item_name),
        );

        if (analyzedProduct) {
          let matchedStockItem = null;

          // First try to match by item_id if available and valid
          if (analyzedProduct.item_id) {
            matchedStockItem = stockItemOptions.find(
              (stockItem) => stockItem.id === analyzedProduct.item_id,
            );
          }

          // If not found by ID, try to match by item_name with case-insensitive comparison
          if (!matchedStockItem && analyzedProduct.item_name) {
            matchedStockItem = stockItemOptions.find(
              (stockItem) =>
                stockItem.name &&
                stockItem.name.toLowerCase().trim() ===
                  analyzedProduct.item_name.toLowerCase().trim(),
            );
          }

          // Update product if we found a matching stock item
          if (matchedStockItem) {
            const currentItemValid =
              product.item_id &&
              stockItemOptions.find((item) => item.id === product.item_id);

            // Only update if current selection is invalid or different
            if (!currentItemValid || product.item_id !== matchedStockItem.id) {
              hasChanges = true;
              return {
                ...product,
                item_id: matchedStockItem.id,
                item_name: matchedStockItem.name,
              };
            }
          }
        }

        return product;
      });

      // Only update if there are actual changes
      if (hasChanges) {
        setProducts(updatedProducts);
      }
      stockItemsMatchedRef.current = true; // Mark as matched
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stockItemOptions, tallyAnalysedData]);

  // Match tax ledgers from API response when both are available
  useEffect(() => {
    // Skip once matched — otherwise clearing a ledger from UI would
    // instantly re-fill from the backend name, silently overriding
    // the user's explicit pick (was issue #4).
    if (taxLedgersMatchedRef.current) return;
    // Check if we have the required data for matching
    if (
      cgstLedgerOptions.length > 0 &&
      sgstLedgerOptions.length > 0 &&
      igstLedgerOptions.length > 0 &&
      tallyAnalysedData?.taxes
    ) {
      const taxes = tallyAnalysedData.taxes;
      const updates = {};

      // Match CGST ledger - Always try to match if ledger name exists and current ID is null
      if (
        taxes.cgst?.ledger &&
        taxes.cgst.ledger !== "No Tax Ledger" &&
        !billSummaryForm.cgstLedgerId
      ) {
        // Try exact match first
        let matchedCgstLedger = cgstLedgerOptions.find(
          (ledger) =>
            ledger.name &&
            ledger.name.toLowerCase().trim() ===
              taxes.cgst.ledger.toLowerCase().trim(),
        );

        // Try partial match if exact match fails
        if (!matchedCgstLedger) {
          const searchTerm = taxes.cgst.ledger.toLowerCase().trim();
          matchedCgstLedger = cgstLedgerOptions.find(
            (ledger) =>
              ledger.name &&
              (ledger.name.toLowerCase().includes(searchTerm) ||
                searchTerm.includes(ledger.name.toLowerCase())),
          );
        }

        if (matchedCgstLedger) {
          updates.cgstLedgerId = matchedCgstLedger.id;
        }
      }

      // Match SGST ledger - Always try to match if ledger name exists and current ID is null
      if (
        taxes.sgst?.ledger &&
        taxes.sgst.ledger !== "No Tax Ledger" &&
        !billSummaryForm.sgstLedgerId
      ) {
        // Try exact match first
        let matchedSgstLedger = sgstLedgerOptions.find(
          (ledger) =>
            ledger.name &&
            ledger.name.toLowerCase().trim() ===
              taxes.sgst.ledger.toLowerCase().trim(),
        );

        // Try partial match if exact match fails
        if (!matchedSgstLedger) {
          const searchTerm = taxes.sgst.ledger.toLowerCase().trim();
          matchedSgstLedger = sgstLedgerOptions.find(
            (ledger) =>
              ledger.name &&
              (ledger.name.toLowerCase().includes(searchTerm) ||
                searchTerm.includes(ledger.name.toLowerCase())),
          );
        }

        if (matchedSgstLedger) {
          updates.sgstLedgerId = matchedSgstLedger.id;
        }
      }

      // Match IGST ledger - Always try to match if ledger name exists and current ID is null
      if (
        taxes.igst?.ledger &&
        taxes.igst.ledger !== "No Tax Ledger" &&
        !billSummaryForm.igstLedgerId
      ) {
        // Try exact match first
        let matchedIgstLedger = igstLedgerOptions.find(
          (ledger) =>
            ledger.name &&
            ledger.name.toLowerCase().trim() ===
              taxes.igst.ledger.toLowerCase().trim(),
        );

        // Try partial match if exact match fails
        if (!matchedIgstLedger) {
          const searchTerm = taxes.igst.ledger.toLowerCase().trim();
          matchedIgstLedger = igstLedgerOptions.find(
            (ledger) =>
              ledger.name &&
              (ledger.name.toLowerCase().includes(searchTerm) ||
                searchTerm.includes(ledger.name.toLowerCase())),
          );
        }

        if (matchedIgstLedger) {
          updates.igstLedgerId = matchedIgstLedger.id;
        }
      }

      // Apply all updates in a single setState call
      if (Object.keys(updates).length > 0) {
        setBillSummaryForm((prev) => ({
          ...prev,
          ...updates,
        }));
        taxLedgersMatchedRef.current = true; // Mark as matched
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    cgstLedgerOptions,
    sgstLedgerOptions,
    igstLedgerOptions,
    tallyAnalysedData,
    billSummaryForm.cgstLedgerId,
    billSummaryForm.sgstLedgerId,
    billSummaryForm.igstLedgerId,
  ]);

  // Handle tax ledger IDs when they are returned as IDs (not names) from backend
  useEffect(() => {
    if (!tallyAnalysedData || taxLedgersByIdMatchedRef.current) return;

    // Check if we have tax ledger IDs directly in the analyzed_bill data
    const { cgst_taxes, sgst_taxes, igst_taxes } = tallyAnalysedData;

    if (
      (cgst_taxes || sgst_taxes || igst_taxes) &&
      (cgstLedgerOptions.length > 0 ||
        sgstLedgerOptions.length > 0 ||
        igstLedgerOptions.length > 0)
    ) {
      const updates = {};

      // Match CGST ledger by ID
      if (cgst_taxes && cgstLedgerOptions.length > 0) {
        const matchedCgstLedger = cgstLedgerOptions.find(
          (ledger) => ledger.id === cgst_taxes,
        );
        if (matchedCgstLedger) {
          updates.cgstLedgerId = matchedCgstLedger.id;
        }
      }

      // Match SGST ledger by ID
      if (sgst_taxes && sgstLedgerOptions.length > 0) {
        const matchedSgstLedger = sgstLedgerOptions.find(
          (ledger) => ledger.id === sgst_taxes,
        );
        if (matchedSgstLedger) {
          updates.sgstLedgerId = matchedSgstLedger.id;
        }
      }

      // Match IGST ledger by ID
      if (igst_taxes && igstLedgerOptions.length > 0) {
        const matchedIgstLedger = igstLedgerOptions.find(
          (ledger) => ledger.id === igst_taxes,
        );
        if (matchedIgstLedger) {
          updates.igstLedgerId = matchedIgstLedger.id;
        }
      }

      // Apply updates if any were found
      if (Object.keys(updates).length > 0) {
        setBillSummaryForm((prev) => ({
          ...prev,
          ...updates,
        }));
        taxLedgersByIdMatchedRef.current = true;
      }
    }
  }, [
    tallyAnalysedData,
    cgstLedgerOptions,
    sgstLedgerOptions,
    igstLedgerOptions,
  ]);

  // Handle discount ledger ID when returned from backend
  useEffect(() => {
    if (!tallyAnalysedData) return;

    const { discount_taxes, cess_taxes, freight_taxes, round_off_taxes } =
      tallyAnalysedData;

    if (discountLedgerOptions.length > 0) {
      const updates = {};
      // ``userClearedLedgersRef`` lets the user actually clear a ledger
      // via the dropdown × — without this guard, the effect would
      // immediately re-fill the field from the backend value.
      const cleared = userClearedLedgersRef.current;

      if (
        discount_taxes &&
        !billSummaryForm.discountLedgerId &&
        !cleared.has("discount")
      ) {
        const matchedDiscountLedger = discountLedgerOptions.find(
          (ledger) => ledger.id === discount_taxes,
        );
        if (matchedDiscountLedger) {
          updates.discountLedgerId = matchedDiscountLedger.id;
        }
      }

      if (
        cess_taxes &&
        !billSummaryForm.cessLedgerId &&
        !cleared.has("cess")
      ) {
        const matchedCessLedger = discountLedgerOptions.find(
          (ledger) => ledger.id === cess_taxes,
        );
        if (matchedCessLedger) {
          updates.cessLedgerId = matchedCessLedger.id;
        }
      }

      if (
        freight_taxes &&
        !billSummaryForm.freightLedgerId &&
        !cleared.has("freight")
      ) {
        const matchedFreightLedger = discountLedgerOptions.find(
          (ledger) => ledger.id === freight_taxes,
        );
        if (matchedFreightLedger) {
          updates.freightLedgerId = matchedFreightLedger.id;
        }
      }

      if (
        round_off_taxes &&
        !billSummaryForm.roundOffLedgerId &&
        !cleared.has("round_off")
      ) {
        const matchedRoundOffLedger = discountLedgerOptions.find(
          (ledger) => ledger.id === round_off_taxes,
        );
        if (matchedRoundOffLedger) {
          updates.roundOffLedgerId = matchedRoundOffLedger.id;
        }
      }

      if (Object.keys(updates).length > 0) {
        setBillSummaryForm((prev) => ({
          ...prev,
          ...updates,
        }));
      }
    }
  }, [
    tallyAnalysedData,
    discountLedgerOptions,
    billSummaryForm.discountLedgerId,
    billSummaryForm.cessLedgerId,
    billSummaryForm.freightLedgerId,
    billSummaryForm.roundOffLedgerId,
  ]);

  // The configured adjustment ledgers, finally read.
  //
  // TallyConfig has carried a ledger per adjustment for a while. The
  // setup page saved them and displayed them, and no voucher ever
  // looked at them: the operator mapped "Discount" to a ledger and
  // every bill still opened with the field blank. This fills a slot
  // the bill itself did not already name.
  //
  // A purchase reads the PURCHASE slots — the original
  // five fields, which keep their names and their meaning.
  useEffect(() => {
    const cfg = configResponse?.data;
    if (!cfg) return;
    const cleared = userClearedLedgersRef.current;
    const updates = {};
    const slots = [
      ["discount", "discountLedgerId", cfg.discount_ledger],
      ["cess", "cessLedgerId", cfg.cess_ledger],
      ["freight", "freightLedgerId", cfg.freight_ledger],
      ["round_off", "roundOffLedgerId", cfg.round_off_ledger],
    ];
    slots.forEach(([name, formKey, ledgerId]) => {
      if (!ledgerId || billSummaryForm[formKey] || cleared.has(name)) return;
      // Only offer a ledger the dropdown actually lists, or the field
      // would hold an id with no label and render blank.
      if (discountLedgerOptions.some((o) => o.id === ledgerId)) {
        updates[formKey] = ledgerId;
      }
    });
    if (Object.keys(updates).length > 0) {
      setBillSummaryForm((prev) => ({ ...prev, ...updates }));
    }
  }, [
    configResponse,
    discountLedgerOptions,
    billSummaryForm.discountLedgerId,
    billSummaryForm.cessLedgerId,
    billSummaryForm.freightLedgerId,
    billSummaryForm.roundOffLedgerId,
  ]);

  // Auto-select freight ledger when FREIGHT amount > 0 (not discount).
  // Previous logic keyed off discount by mistake; discount and freight
  // are independent adjustments and a bill can have one without the
  // other. Skipped if the user cleared freight explicitly.
  useEffect(() => {
    if (
      parseFloat(billSummaryForm.freight || 0) > 0 &&
      !billSummaryForm.freightLedgerId &&
      !userClearedLedgersRef.current.has("freight") &&
      discountLedgerOptions.length > 0
    ) {
      const freightLedger = discountLedgerOptions.find(
        (ledger) =>
          ledger.name?.toLowerCase() === "delivery charges" ||
          ledger.name?.toLowerCase() === "freight inward",
      );
      if (freightLedger) {
        setBillSummaryForm((prev) => ({
          ...prev,
          freightLedgerId: freightLedger.id,
        }));
      }
    }
  }, [
    billSummaryForm.freight,
    billSummaryForm.freightLedgerId,
    discountLedgerOptions,
  ]);

  // Match product tax ledgers from API response
  useEffect(() => {
    // Check if we need to run matching logic
    // Skip if already matched AND taxLedgerOptions and tallyAnalysedData haven't changed
    if (productTaxMatchedRef.current && taxLedgerOptions.length > 0) {
      // Check if any products have invalid or missing tax_ledger_id.
      // Rows the user deliberately cleared are not "missing" — without this
      // exclusion, clearing a Purchase Ledger re-triggers matching and the
      // value the user just removed comes straight back.
      const needsReMatching = products.some(
        (product) =>
          !product.tax_ledger_cleared &&
          (!product.tax_ledger_id ||
            !taxLedgerOptions.find(
              (ledger) => ledger.id === product.tax_ledger_id,
            )),
      );

      if (!needsReMatching) {
        return; // Skip if all products have valid tax_ledger_id
      }
    }

    if (taxLedgerOptions.length > 0 && products.length > 0) {
      let hasChanges = false;

      const updatedProducts = products.map((product, index) => {
        // Leave rows the user cleared alone. The early-return above only
        // skips the effect when NO row needs matching; once any other row
        // triggers a pass, every row goes through this map, so the flag has
        // to be honoured here too.
        if (product.tax_ledger_cleared) {
          return product;
        }

        // If product already has a valid tax_ledger_id, don't override
        if (product.tax_ledger_id) {
          const isValidId = taxLedgerOptions.find(
            (ledger) => ledger.id === product.tax_ledger_id,
          );
          if (isValidId) {
            return product;
          }
        }

        // Try to match by the tax_ledger name or ID from the product
        let taxLedgerToMatch = product.tax_ledger;
        let taxLedgerIdToMatch = null;

        // Also check analyzed_data if available
        const savedRows =
          isConsolidated && tallyAnalysedData?.consolidate_prod?.length
            ? tallyAnalysedData.consolidate_prod
            : tallyAnalysedData?.products;
        let savedLedgerName = "";
        if (savedRows) {
          const analyzedProduct =
            savedRows[index] ||
            savedRows.find(
              (p) =>
                p.item_details === product.item_details ||
                p.item_name === product.item_name,
            );

          if (analyzedProduct) {
            // Check for tax ledger name
            if (
              analyzedProduct.tax_ledger &&
              analyzedProduct.tax_ledger !== "No Tax Ledger"
            ) {
              taxLedgerToMatch = analyzedProduct.tax_ledger;
            }
            // Check for tax ledger ID (when backend returns IDs instead of names)
            if (analyzedProduct.taxes) {
              taxLedgerIdToMatch = analyzedProduct.taxes;
              savedLedgerName =
                analyzedProduct.taxes_name || analyzedProduct.tax_ledger || "";
            }
          }
        }

        // First try: Match by ID if available
        if (taxLedgerIdToMatch && taxLedgerOptions.length > 0) {
          // Older saves went by name alone and could store a ledger of the
          // same name from another group, which this list does not offer.
          // Show the one it does offer instead of an empty box.
          const wantedName = savedLedgerName.toLowerCase().trim();
          const matchedTaxLedgerById =
            taxLedgerOptions.find(
              (taxLedger) => taxLedger.id === taxLedgerIdToMatch,
            ) ||
            (wantedName &&
              taxLedgerOptions.find(
                (taxLedger) =>
                  taxLedger.name?.toLowerCase().trim() === wantedName,
              ));
          if (
            matchedTaxLedgerById &&
            product.tax_ledger_id !== matchedTaxLedgerById.id
          ) {
            hasChanges = true;
            return {
              ...product,
              tax_ledger_id: matchedTaxLedgerById.id,
            };
          }
        } else if (taxLedgerToMatch && taxLedgerToMatch !== "No Tax Ledger") {
          let matchedTaxLedger = null;

          // First try: Exact match (case-insensitive and trimmed)
          matchedTaxLedger = taxLedgerOptions.find(
            (taxLedger) =>
              taxLedger.name &&
              taxLedger.name.toLowerCase().trim() ===
                taxLedgerToMatch.toLowerCase().trim(),
          );

          // Second try: Partial match if exact match fails (for typos like PURCHAGE vs PURCHASE)
          if (!matchedTaxLedger) {
            const searchTerm = taxLedgerToMatch.toLowerCase().trim();
            matchedTaxLedger = taxLedgerOptions.find(
              (taxLedger) =>
                taxLedger.name &&
                (taxLedger.name.toLowerCase().includes(searchTerm) ||
                  searchTerm.includes(taxLedger.name.toLowerCase())),
            );
          }

          if (
            matchedTaxLedger &&
            product.tax_ledger_id !== matchedTaxLedger.id
          ) {
            hasChanges = true;
            return {
              ...product,
              tax_ledger: matchedTaxLedger.name,
              tax_ledger_id: matchedTaxLedger.id,
            };
          }
        }

        return product;
      });

      if (hasChanges) {
        setProducts(updatedProducts);
        productTaxMatchedRef.current = true; // Mark as matched only after successful update
      } else {
        // No changes needed, mark as matched
        productTaxMatchedRef.current = true;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taxLedgerOptions, tallyAnalysedData, products]);

  // Specific effect to handle initial stock item selection after products are loaded
  // Correction 40: bring every line's CGST/SGST/IGST in line with its own
  // (amount × rate) once the bill has loaded.
  //
  // Only lines the user edited went through `handleProductChange`, so an
  // untouched line kept whatever the OCR produced. Since the GST-by-rate
  // rollup sums the per-line figures, one stale line made the whole bucket
  // internally inconsistent — 18% of ₹48500 rendering as ₹8221.45.
  //
  // Skipped for synced bills: their numbers are history and the page is
  // read-only, so silently rewriting them would misrepresent what was posted.
  // Discrepancies against the invoice are still surfaced by the
  // "differs from bill" banner rather than being hidden by this pass.
  const lineTaxNormalisedRef = useRef(false);
  useEffect(() => {
    if (lineTaxNormalisedRef.current || isLocked) return;
    if (products.length === 0) return;

    const retaxed = applyLineTaxes(products);
    const changed = retaxed.some((p, i) =>
      ["cgst", "sgst", "igst"].some(
        (k) =>
          Math.abs((parseFloat(products[i][k]) || 0) - parseFloat(p[k])) > 0.01,
      ),
    );

    lineTaxNormalisedRef.current = true;
    if (changed) setProducts(retaxed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, isLocked, tallyAnalysedData, isInterStateSupply]);

  useEffect(() => {
    if (stockItemsInitialMatchedRef.current) return; // Skip if already matched

    if (stockItemOptions.length > 0 && products.length > 0) {
      let needsUpdate = false;
      const updatedProducts = products.map((product) => {
        // Case 1: Product has item_id and it exists in stockItemOptions
        if (product.item_id) {
          const stockItemExists = stockItemOptions.find(
            (item) => item.id === product.item_id,
          );
          if (stockItemExists) {
            // Ensure item_name is also set if it's missing
            if (!product.item_name && stockItemExists.name) {
              needsUpdate = true;
              return {
                ...product,
                item_name: stockItemExists.name,
              };
            }
            return product;
          }
        }

        // Case 2: Product has item_name (even if item_id doesn't match or is invalid)
        if (product.item_name) {
          const stockItemByName = stockItemOptions.find(
            (item) =>
              item.name &&
              item.name.toLowerCase().trim() ===
                product.item_name.toLowerCase().trim(),
          );
          if (stockItemByName) {
            // Update both item_id and item_name to ensure consistency
            if (
              product.item_id !== stockItemByName.id ||
              product.item_name !== stockItemByName.name
            ) {
              needsUpdate = true;
              return {
                ...product,
                item_id: stockItemByName.id,
                item_name: stockItemByName.name,
              };
            }
          }
        }

        // Case 3: Product has item_id but no matching stock item found
        // In this case, clear the item_id since it's invalid
        if (
          product.item_id &&
          !stockItemOptions.find((item) => item.id === product.item_id)
        ) {
          needsUpdate = true;
          return {
            ...product,
            item_id: null,
            item_name: null,
          };
        }

        return product;
      });

      if (needsUpdate) {
        setProducts(updatedProducts);
      }
      stockItemsInitialMatchedRef.current = true; // Mark as matched
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stockItemOptions, products]);

  // Recalculate subtotal whenever products change
  useEffect(() => {
    const calculatedSubtotal = products.reduce((sum, product) => {
      const amount = parseFloat(product.amount) || 0;
      return sum + amount;
    }, 0);

    // Only update if different to avoid infinite loop
    if (parseFloat(billSummaryForm.subtotal) !== calculatedSubtotal) {
      setBillSummaryForm((prev) => ({
        ...prev,
        subtotal: calculatedSubtotal.toString(),
      }));
    }
  }, [products, billSummaryForm.subtotal]);

  // Invoice math:
  //   subtotal + GST + cess + discount + freight + round_off = total
  //
  // Every adjustment is added exactly as it is entered. `discount` used to be
  // subtracted, which meant a positive 82 in the box quietly reduced the
  // total while the identical-looking Cess and Freight boxes increased it —
  // three controls that looked the same behaving two different ways. A
  // discount that reduces a bill is now a negative number, the same rule
  // `round_off` has always followed.
  // ``total`` is derived — recomputed live whenever any input moves.
  // ``round_off`` is user-editable (some invoices print an explicit
  // rounding amount that doesn't come from arithmetic; user should be
  // able to clear it and see the true computed total).
  //
  // If OCR captured a wrong price/qty, user edits line items → total
  // shifts. To re-balance against the printed invoice total, the user
  // clicks the "Auto-fill round-off" button next to the round-off row
  // (see ``handleAutoFillRoundOff``).
  useEffect(() => {
    const subtotal = parseFloat(billSummaryForm.subtotal) || 0;
    const cgst = parseFloat(billSummaryForm.cgst) || 0;
    const sgst = parseFloat(billSummaryForm.sgst) || 0;
    const igst = parseFloat(billSummaryForm.igst) || 0;
    const cess = parseFloat(billSummaryForm.cess) || 0;
    const freight = parseFloat(billSummaryForm.freight) || 0;
    const discount = parseFloat(billSummaryForm.discount) || 0;
    const roundOff = parseFloat(billSummaryForm.round_off) || 0;
    // Discounts shown against individual lines. ``subtotal`` is the sum
    // of the printed line amounts, so these have to come off here —
    // they already came off what GST was charged on, but not off what
    // the bill comes to.
    const lineDiscounts = totalLineDiscount(products);

    // Correction 24: under reverse charge the supplier charges no GST,
    // so the tax is not part of what is owed to the party. It is still
    // booked — as a debit and a mirrored credit that cancel — but
    // adding it here would credit the party the tax as well, which both
    // disagrees with the figure printed on the bill and overstates the
    // payable by the whole tax amount.
    const gstInTotal = vendorForm.reverseCharge ? 0 : cgst + sgst + igst;

    const nextTotal = (
      subtotal +
      gstInTotal +
      cess +
      discount +
      freight +
      roundOff -
      lineDiscounts
    ).toFixed(2);

    setBillSummaryForm((prev) =>
      prev.total === nextTotal ? prev : { ...prev, total: nextTotal },
    );
  }, [
    billSummaryForm.subtotal,
    billSummaryForm.cgst,
    billSummaryForm.sgst,
    billSummaryForm.igst,
    billSummaryForm.cess,
    billSummaryForm.freight,
    billSummaryForm.discount,
    billSummaryForm.round_off,
    vendorForm.reverseCharge,
    products,
  ]);

  // Handle form input changes
  const handleFormChange = (name, value) => {
    setVendorForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  // Handle vendor selection
  const handleVendorSelect = (vendorId) => {
    if (vendorId === null || vendorId === "") {
      // If null/empty value is passed via onChange, treat as clear
      handleVendorClear();
      return;
    }

    const vendor = vendorOptions.find((v) => v.id === vendorId);
    if (vendor) {
      setVendorForm((prev) => ({
        ...prev,
        selectedVendor: vendor,
        vendorName: vendor.name || "",
        vendorGST: vendor.gst_in || "",
      }));
      setVendorManuallyCleared(false); // Reset flag when vendor is manually selected
    }
  };

  // Correction 50: select a vendor returned by the "Add vendor" modal —
  // freshly created, or the existing one when the name already exists.
  // Only ledgers that are in the vendor list get selected; a new ledger
  // shows up there once the list refetches, so wait for it.
  const [pendingVendorId, setPendingVendorId] = useState(null);
  const handleVendorCreated = (ledger) => {
    if (ledger?.id) setPendingVendorId(ledger.id);
  };
  useEffect(() => {
    if (!pendingVendorId) return;
    const vendor = vendorOptions.find((v) => v.id === pendingVendorId);
    if (!vendor) return;
    setVendorForm((prev) => ({
      ...prev,
      selectedVendor: vendor,
      vendorName: vendor.name || "",
      vendorGST: vendor.gst_in || "",
    }));
    setVendorManuallyCleared(false);
    setPendingVendorId(null);
  }, [pendingVendorId, vendorOptions]);

  // Correction 55: the same for a stock item created from a line's "+".
  // The item was created and the row it was created from stayed empty
  // and outlined red, because nothing told the row about it — the "+"
  // had no ``onCreated`` at all. The row is remembered by its own id,
  // not its index, so a row added or removed while the modal is open
  // cannot send the item to the wrong line.
  const [pendingItem, setPendingItem] = useState(null);
  const handleItemCreated = (rowId) => (item) => {
    if (item?.id) setPendingItem({ rowId, itemId: item.id });
  };
  useEffect(() => {
    if (!pendingItem) return;
    if (!stockItemOptions.some((i) => i.id === pendingItem.itemId)) return;
    const index = products.findIndex((p) => p.id === pendingItem.rowId);
    if (index === -1) {
      setPendingItem(null);
      return;
    }
    handleItemNameSelect(index, pendingItem.itemId);
    setPendingItem(null);
  }, [pendingItem, stockItemOptions, products]);

  // Handle vendor deselection
  const handleVendorClear = () => {
    setVendorForm((prev) => ({
      ...prev,
      selectedVendor: null,
      vendorName: analysedData?.from?.name || "",
      vendorGST: "",
    }));
    setVendorManuallyCleared(true); // Flag that user manually cleared vendor
  };

  // Handle tax ledger selection
  const handleTaxLedgerSelect = (productIndex, taxLedgerId) => {
    const taxLedger = taxLedgerOptions.find((tl) => tl.id === taxLedgerId);
    if (taxLedger) {
      setProducts((prev) => {
        const updated = [...prev];
        updated[productIndex] = {
          ...updated[productIndex],
          tax_ledger: taxLedger.name,
          tax_ledger_id: taxLedger.id,
          // An explicit pick releases the "user cleared this" hold, so
          // auto-match may correct the row again on later data refreshes.
          tax_ledger_cleared: false,
        };
        return updated;
      });
    }
  };

  // Apply the header-picked ledger to every line, overwriting what is there.
  const handleTaxLedgerApplyAll = (taxLedgerId) => {
    if (!taxLedgerId) return;
    products.forEach((_, index) =>
      handleTaxLedgerSelect(index, taxLedgerId),
    );
  };

  // Handle tax ledger deselection
  //
  // ``tax_ledger_cleared`` is what makes the clear stick. The auto-match
  // effect below re-runs on every ``products`` change (it has to — new rows
  // need matching), and it treats "no tax_ledger_id" as "not matched yet", so
  // it would immediately re-apply the ledger the user just removed. The flag
  // lives on the row rather than in an index-keyed ref so it survives adding,
  // deleting and reordering line items.
  const handleTaxLedgerClear = (productIndex) => {
    setProducts((prev) => {
      const updated = [...prev];
      updated[productIndex] = {
        ...updated[productIndex],
        tax_ledger: "",
        tax_ledger_id: null,
        tax_ledger_cleared: true,
      };
      return updated;
    });
  };

  // Handle item name selection
  const handleItemNameSelect = (productIndex, itemId) => {
    const stockItem = stockItemOptions.find((item) => item.id === itemId);
    if (stockItem) {
      setProducts((prev) => {
        const updated = [...prev];
        updated[productIndex] = {
          ...updated[productIndex],
          item_name: stockItem.name,
          item_id: stockItem.id,
        };
        return updated;
      });
    }
  };

  // Handle item name deselection
  const handleItemNameClear = (productIndex) => {
    setProducts((prev) => {
      const updated = [...prev];
      updated[productIndex] = {
        ...updated[productIndex],
        item_name: null,
        item_id: null,
      };
      return updated;
    });
  };

  // Handle Bill Summary form changes
  const handleBillSummaryChange = (name, value) => {
    if (name === "round_off") roundOffTouchedRef.current = true;
    // A discount is a reduction, so it is held as a negative figure.
    //
    // Every adjustment on this panel is added exactly as entered —
    // that is what makes Cess, Freight and Round Off read the same way
    // — and the discount is the one where a positive number does the
    // opposite of what the label says: typing 82 raised the bill by 82
    // instead of lowering it, with nothing on screen to say so.
    //
    // Only a positive figure is flipped. An empty box, a lone minus
    // sign mid-type, and a value already negative are left exactly as
    // they are, so this never fights someone typing.
    if (name === "discount") {
      const entered = parseFloat(value);
      if (Number.isFinite(entered) && entered > 0) {
        value = String(-entered);
      }
    }
    setBillSummaryForm((prev) => ({
      ...prev,
      [name]: value,
    }));
    // A discount that comes off before GST, or freight that is taxable,
    // is part of the base — so editing its amount re-prices every line.
    if (
      (name === "discount" && billSummaryForm.discountBeforeTax) ||
      (name === "freight" && billSummaryForm.freightTaxable)
    ) {
      setProducts((prev) => applyLineTaxes(prev, { [name]: value }));
    }
  };

  // Handle tax ledger selections
  const handleCgstLedgerSelect = (ledgerId) => {
    setBillSummaryForm((prev) => ({
      ...prev,
      cgstLedgerId: ledgerId,
    }));
  };

  const handleSgstLedgerSelect = (ledgerId) => {
    setBillSummaryForm((prev) => ({
      ...prev,
      sgstLedgerId: ledgerId,
    }));
  };

  const handleIgstLedgerSelect = (ledgerId) => {
    setBillSummaryForm((prev) => ({
      ...prev,
      igstLedgerId: ledgerId,
    }));
  };

  const handleCgstLedgerClear = () => {
    setBillSummaryForm((prev) => ({
      ...prev,
      cgstLedgerId: null,
    }));
  };

  const handleSgstLedgerClear = () => {
    setBillSummaryForm((prev) => ({
      ...prev,
      sgstLedgerId: null,
    }));
  };

  const handleIgstLedgerClear = () => {
    setBillSummaryForm((prev) => ({
      ...prev,
      igstLedgerId: null,
    }));
  };

  // Adjustment ledger select / clear handlers. ``userClearedLedgersRef``
  // remembers which fields the user has explicitly cleared in this
  // session so the auto-match useEffect doesn't immediately re-fill
  // them from ``tallyAnalysedData`` (the source of the "X button doesn't
  // work" bug). Selecting any value clears the mark — the user is
  // actively engaging again.
  const handleDiscountLedgerSelect = (ledgerId) => {
    userClearedLedgersRef.current.delete("discount");
    setBillSummaryForm((prev) => ({
      ...prev,
      discountLedgerId: ledgerId,
    }));
  };

  const handleDiscountLedgerClear = () => {
    userClearedLedgersRef.current.add("discount");
    setBillSummaryForm((prev) => ({
      ...prev,
      discountLedgerId: null,
    }));
  };

  const handleCessLedgerSelect = (ledgerId) => {
    userClearedLedgersRef.current.delete("cess");
    setBillSummaryForm((prev) => ({
      ...prev,
      cessLedgerId: ledgerId,
    }));
  };

  const handleCessLedgerClear = () => {
    userClearedLedgersRef.current.add("cess");
    setBillSummaryForm((prev) => ({
      ...prev,
      cessLedgerId: null,
    }));
  };

  const handleFreightLedgerSelect = (ledgerId) => {
    userClearedLedgersRef.current.delete("freight");
    setBillSummaryForm((prev) => ({
      ...prev,
      freightLedgerId: ledgerId,
    }));
  };

  const handleFreightLedgerClear = () => {
    userClearedLedgersRef.current.add("freight");
    setBillSummaryForm((prev) => ({
      ...prev,
      freightLedgerId: null,
    }));
  };

  const handleRoundOffLedgerSelect = (ledgerId) => {
    userClearedLedgersRef.current.delete("round_off");
    setBillSummaryForm((prev) => ({
      ...prev,
      roundOffLedgerId: ledgerId,
    }));
  };

  const handleRoundOffLedgerClear = () => {
    userClearedLedgersRef.current.add("round_off");
    setBillSummaryForm((prev) => ({
      ...prev,
      roundOffLedgerId: null,
    }));
  };

  // Auto round off, computed where the operator can see it — the same
  // thing the Journal, Payment and Receipt vouchers do.
  //
  // The server fills it at analysis and at verify. In between, a line
  // corrected on screen left "Difference 0.26" beside no round off.
  // Same rule as the server: only inside ₹1, so a real mismatch stays
  // visible. It fills a blank once and never replaces what the operator
  // typed or removed, and it waits until a round-off ledger is known, so
  // it cannot leave a row that stops Verify.
  const roundOffTouchedRef = useRef(false);
  const roundOffLedgerGuess =
    billSummaryForm.roundOffLedgerId ||
    discountLedgerOptions.find((l) => /round/i.test(l.name || ""))?.id ||
    null;
  useEffect(() => {
    if (isLocked || roundOffTouchedRef.current) return;
    if (!billTotalMatch.hasBillValue || billTotalMatch.isMatch) return;
    if (parseFloat(billSummaryForm.round_off || 0) !== 0) return;
    if (Math.abs(billTotalMatch.diff) >= 1 || !roundOffLedgerGuess) return;

    setBillSummaryForm((prev) => ({
      ...prev,
      round_off: (-billTotalMatch.diff).toFixed(2),
      roundOffLedgerId: roundOffLedgerGuess,
    }));
  }, [isLocked, billTotalMatch, billSummaryForm.round_off, roundOffLedgerGuess]);

  // Auto-fill round-off: set round_off so the computed total matches
  // the OCR-extracted bill total. One-click balance when the operator
  // has corrected line items and needs the ledger to match the invoice.
  const handleAutoFillRoundOff = () => {
    const billTotalRaw = parseFloat(analysedData?.total);
    if (!billTotalRaw || Number.isNaN(billTotalRaw)) {
      globalToast.error(
        "No bill total available from OCR — enter round-off manually.",
      );
      return;
    }
    // Normalize to 2dp (paise) before any subtraction so trailing-float
    // noise can't masquerade as a real round-off amount — same tolerance
    // convention as ``billTotalMatch`` above.
    const billTotal = parseFloat(billTotalRaw.toFixed(2));
    // The total on screen less its round off: line discounts, reverse
    // charge and every adjustment are already in it.
    const derived =
      billTotal -
      ((parseFloat(billSummaryForm.total) || 0) -
        (parseFloat(billSummaryForm.round_off) || 0));
    const rounded = Math.abs(derived) < 0.005 ? 0 : Number(derived.toFixed(2));
    setBillSummaryForm((prev) => ({
      ...prev,
      round_off: rounded.toString(),
      roundOffLedgerId: rounded === 0 ? prev.roundOffLedgerId : roundOffLedgerGuess,
    }));
    if (rounded === 0) {
      globalToast.success("Already balanced — no round-off needed.");
    } else {
      globalToast.success(
        `Round-off set to ${cur}${rounded.toFixed(2)} to match bill total ${cur}${billTotal.toFixed(2)}.`,
      );
    }
  };

  // Handle consolidate toggle
  const handleConsolidateToggle = () => {
    const newConsolidateStatus = !isConsolidated;
    setIsConsolidated(newConsolidateStatus);

    const tally = tallyAnalysedData;

    // When toggling to consolidated, use consolidate_prod if available, fallback to consolidated_product
    if (newConsolidateStatus) {
      if (
        tally?.consolidate_prod &&
        Array.isArray(tally.consolidate_prod) &&
        tally.consolidate_prod.length > 0
      ) {
        setProducts((prev) => {
          // Preserve prior per-line picks so toggling into consolidate
          // view doesn't wipe user selections. Backend consolidate_prod
          // rows return `tax_ledger_id` (UUID). Legacy shapes may still
          // carry `tax_ledger` (name); resolve name→id when only the
          // name is available.
          const prevByKey = new Map();
          prev.forEach((row) => {
            const key = row.item_id || row.item_details;
            if (key) prevByKey.set(key, row);
          });
          const resolveTaxId = (item) => {
            if (item.tax_ledger_id) return item.tax_ledger_id;
            if (item.taxes) return item.taxes; // legacy key
            if (item.tax_ledger) {
              const match = taxLedgerOptions.find(
                (o) => o.name === item.tax_ledger,
              );
              if (match) return match.id;
            }
            const prevRow = prevByKey.get(item.id || item.item_details);
            return prevRow?.tax_ledger_id || null;
          };
          const resolveTaxName = (item, id) => {
            if (item.tax_ledger) return item.tax_ledger;
            const match = taxLedgerOptions.find((o) => o.id === id);
            return match?.name || "";
          };
          return tally.consolidate_prod.map((item) => {
            const taxId = resolveTaxId(item);
            return {
              id: item.id,
              item_id: item.id,
              item_name: item.item_name || null,
              item_details: item.item_details || "",
              tax_ledger: resolveTaxName(item, taxId),
              tax_ledger_id: taxId,
              ...reconcileLine(
                item.price || item.rate,
                item.quantity,
                item.amount,
              ),
              gst: item.product_gst || "",
              // Read off the invoice line. Carried through state and
              // the verify payload so a re-save does not blank them,
              // and the voucher can fall back to them when the stock
              // item master has no HSN of its own.
              hsn: item.hsn || "",
              discount: asDiscount(item.discount),
              unit: item.unit || "",
              cgst_ledger: item.cgst_ledger || null,
              sgst_ledger: item.sgst_ledger || null,
              igst_ledger: item.igst_ledger || null,
              igst: item.igst || 0.0,
              cgst: item.cgst || 0.0,
              sgst: item.sgst || 0.0,
            };
          });
        });
      } else if (
        !tally?.consolidated_product &&
        products.length > 0
      ) {
        // Nothing stored to consolidate into — roll the rows on screen
        // up instead of leaving them alone. The toggle used to flip the
        // label and the badge and change nothing else, and verify then
        // posted every individual row as a "consolidated" one, so the
        // bill came back with as many consolidated rows as it had
        // lines. One row is what consolidating means.
        const rates = new Set(products.map((r) => r.gst).filter(Boolean));
        const uniform = rates.size === 1;
        setProducts((prev) => {
          const sum = (key) =>
            prev.reduce((total, row) => total + (parseFloat(row[key]) || 0), 0);
          const amount = sum("amount");
          const first = prev[0] || {};
          return [
            {
              id: `consolidated-${Date.now()}`,
              item_id: null,
              item_name: null,
              item_details: `Consolidated (${prev.length} items)`,
              // Carry the ledger and rate forward only when every line
              // agreed on them. A mixed-rate bill has no single answer
              // and guessing one would post the wrong tax.
              tax_ledger: uniform ? first.tax_ledger || "" : "",
              tax_ledger_id: uniform ? first.tax_ledger_id || null : null,
              price: amount.toFixed(2),
              quantity: "1",
              amount: amount.toFixed(2),
              hsn: "",
              unit: "",
              gst: uniform ? first.gst || "" : "",
              cgst_ledger: uniform ? first.cgst_ledger || null : null,
              sgst_ledger: uniform ? first.sgst_ledger || null : null,
              igst_ledger: uniform ? first.igst_ledger || null : null,
              igst: sum("igst").toFixed(2),
              cgst: sum("cgst").toFixed(2),
              sgst: sum("sgst").toFixed(2),
            },
          ];
        });
        if (!uniform) {
          toast.warning(
            "Lines carry more than one GST rate — pick a rate and ledger for the consolidated row.",
          );
        }
      } else if (tally?.consolidated_product) {
        setProducts([
          {
            id: tally.consolidated_product.id,
            item_id: null,
            item_name: tally.consolidated_product.item_name || null,
            item_details: tally.consolidated_product.item_details || "",
            tax_ledger: "",
            tax_ledger_id: null,
            ...reconcileLine(
              tally.consolidated_product.price,
              tally.consolidated_product.quantity,
              tally.consolidated_product.amount,
            ),
            gst: tally.consolidated_product.product_gst || "",
            cgst_ledger: tally.consolidated_product.cgst_ledger || null,
            sgst_ledger: tally.consolidated_product.sgst_ledger || null,
            igst_ledger: tally.consolidated_product.igst_ledger || null,
            igst: tally.consolidated_product.igst || 0.0,
            cgst: tally.consolidated_product.cgst || 0.0,
            sgst: tally.consolidated_product.sgst || 0.0,
          },
        ]);
      }
    } else {
      // When toggling to non-consolidated, use products if available
      if (tally?.products && tally.products.length > 0) {
        setProducts(
          tally.products.map((item, index) => ({
            id: item.item_id || index,
            item_id: item.item_id || null,
            item_name: item.item_name || null,
            item_details: item.item_details || "",
            tax_ledger: item.tax_ledger || "",
            tax_ledger_id: item.tax_ledger_id || null,
            ...reconcileLine(item.price, item.quantity, item.amount),
            gst: item.product_gst || "",
            // Read off the invoice line. Carried through state and
            // the verify payload so a re-save does not blank them,
            // and the voucher can fall back to them when the stock
            // item master has no HSN of its own.
            hsn: item.hsn || "",
            discount: asDiscount(item.discount),
            unit: item.unit || "",
            cgst_ledger: item.cgst_ledger || null,
            sgst_ledger: item.sgst_ledger || null,
            igst_ledger: item.igst_ledger || null,
            igst: item.igst || 0.0,
            cgst: item.cgst || 0.0,
            sgst: item.sgst || 0.0,
          })),
        );
      }
    }
  };

  // Handle quantity updates
  const updateQuantity = (index, newQuantity) => {
    if (newQuantity >= 0) {
      setItemQuantities((prev) => {
        const updated = [...prev];
        updated[index] = newQuantity;
        return updated;
      });
    }
  };

  // Product manipulation functions
  const handleProductChange = (index, field, value) => {
    setProducts((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };

      // Auto-calculate amount when price or quantity changes
      if (field === "price" || field === "quantity") {
        const price =
          field === "price"
            ? parseFloat(value) || 0
            : parseFloat(updated[index].price) || 0;
        const quantity =
          field === "quantity"
            ? parseFloat(value) || 0
            : parseFloat(updated[index].quantity) || 0;
        updated[index].amount = (price * quantity).toFixed(2);
      }

      // When the GST rate changes, auto-fill the per-line CGST/SGST/IGST ledger
      // from the org's rate→ledger mapping (only if the user hasn't picked a
      // custom one explicitly).
      if (field === "gst") {
        const ledgers = resolveLineTaxLedgers(value);
        if (!updated[index].cgst_ledger_id_user_set) {
          updated[index].cgst_ledger = ledgers.cgst_ledger;
        }
        if (!updated[index].sgst_ledger_id_user_set) {
          updated[index].sgst_ledger = ledgers.sgst_ledger;
        }
        if (!updated[index].igst_ledger_id_user_set) {
          updated[index].igst_ledger = ledgers.igst_ledger;
        }
      }

      // Re-derive per-line CGST/SGST/IGST from (amount × rate) whenever the
      // *amount* could have shifted — that means price, quantity, the amount
      // field itself, or the GST rate. Previously this only ran on rate
      // changes, so a user editing the line amount (e.g. correcting an OCR
      // miss) left the tax totals at their stale values.
      if (
        field === "price" ||
        field === "quantity" ||
        field === "amount" ||
        field === "discount" ||
        field === "gst"
      ) {
        // With a taxable base in force the lines are coupled — each
        // one's share of the gross decides its taxable value — so one
        // amount changing re-prices all of them.
        //
        // Without one they are independent, and re-taxing the whole
        // list would quietly undo a per-bucket override made in the
        // Tax-by-rate table: the operator nudges the 18% CGST to match
        // the invoice, edits an unrelated line, and their correction is
        // gone. So the ordinary bill keeps the one-line rule.
        if (baseCouplesLines()) return applyLineTaxes(updated);

        // The net amount, not the printed one: a discount against
        // this line comes off before GST is worked out on it, and this
        // path runs whenever no bill-level base couples the lines.
        const tax = computeLineTax(
          updated[index].amount,
          updated[index].gst,
          isInterStateSupply,
          netLineAmount(updated[index]),
        );
        updated[index].cgst = tax.cgst;
        updated[index].sgst = tax.sgst;
        updated[index].igst = tax.igst;
      }

      return updated;
    });
  };

  // ------------------------------------------------------------------
  // Tax Summary by Rate — editable amount + ledger
  // ------------------------------------------------------------------
  // When the user overrides the CGST/SGST/IGST amount for a single GST
  // rate bucket, distribute the new total back to the underlying line
  // items in that bucket *proportionally* by line amount. This lets the
  // user nudge a single sub-tax (e.g. OCR captured an off-by-one) without
  // having to edit every line individually.
  const handleSummaryTaxAmountChange = (rateKey, taxType, rawValue) => {
    const newTotal = parseFloat(rawValue);
    if (Number.isNaN(newTotal)) return;
    const heads = taxType === "igst" ? ["igst"] : ["cgst", "sgst"];

    setProducts((prev) => {
      const bucketIndexes = [];
      let bucketAmountSum = 0;
      prev.forEach((p, i) => {
        if (parseGstRate(p.gst) !== rateKey) return;
        bucketIndexes.push(i);
        bucketAmountSum += parseFloat(p.amount) || 0;
      });
      if (bucketIndexes.length === 0) return prev;

      const next = [...prev];
      let allocated = 0;
      bucketIndexes.forEach((idx, k) => {
        const lineAmount = parseFloat(prev[idx].amount) || 0;
        let share;
        if (k === bucketIndexes.length - 1) {
          // Last bucket entry absorbs the rounding residual so the
          // group total matches the edited value exactly.
          share = newTotal - allocated;
        } else if (bucketAmountSum > 0) {
          share = (newTotal * lineAmount) / bucketAmountSum;
        } else {
          share = newTotal / bucketIndexes.length;
        }
        share = Math.round(share * 100) / 100;
        allocated = Math.round((allocated + share) * 100) / 100;
        // Correction 6b: CGST and SGST are one tax typed in two boxes.
        // Whichever of the two the operator edits, the figure they typed
        // is what lands — on both heads. Editing one alone is the other
        // way the pair came out uneven, and the box being typed in is
        // never rewritten.
        heads.forEach((head) => {
          next[idx] = { ...next[idx], [head]: share.toFixed(2) };
        });
      });
      return next;
    });
  };

  // Pick a CGST/SGST/IGST ledger for an entire rate bucket. The selection
  // is applied to every product in that bucket and the per-line ledger is
  // marked as user-set so future GST-rate edits don't overwrite it.
  //
  // Correction 37 (second × in the image): clearing this dropdown has to
  // actually clear. A null ledger alone wasn't enough — the rollup falls back
  // to the org's rate→ledger mapping for display, and the sync resolver falls
  // back to it too, so the removed ledger reappeared and would still have been
  // posted. `${taxType}_ledger_cleared` records the explicit removal so both
  // the display and the resolver skip the default. Picking a ledger lifts it.
  const handleSummaryTaxLedgerChange = (rateKey, taxType, ledgerId) => {
    setProducts((prev) =>
      prev.map((p) => {
        if (parseGstRate(p.gst) !== rateKey) return p;
        return {
          ...p,
          [`${taxType}_ledger`]: ledgerId,
          [`${taxType}_ledger_id_user_set`]: true,
          [`${taxType}_ledger_cleared`]: !ledgerId,
        };
      }),
    );
  };

  const addProduct = () => {
    setProducts((prev) => [
      ...prev,
      {
        id: Date.now(),
        item_id: null,
        item_name: null,
        item_details: "",
        tax_ledger: "",
        tax_ledger_id: null,
        price: "",
        // Correction 39: new manual rows start at qty 1.
        quantity: "1",
        amount: "",
        hsn: "",
        unit: "",
        discount: "",
        gst: "",
        igst: 0.0,
        cgst: 0.0,
        sgst: 0.0,
      },
    ]);
  };

  const removeProduct = (index) => {
    if (products.length > 1) {
      // Re-spread after the list changes, for the same reason the edit
      // handler does: the base is shared out by each line's share of
      // the gross. With no base in force the remaining lines are
      // untouched, so any per-bucket override on them survives.
      setProducts((prev) => {
        const left = prev.filter((_, i) => i !== index);
        return baseCouplesLines() ? applyLineTaxes(left) : left;
      });
    }
  };

  // What Verify sends: the whole form, as it stands.
  const buildVerificationPayload = () => {
    // Get tax ledger information for summary.
    //
    // The bill-level CGST/SGST/IGST ledger is no longer picked directly —
    // the user picks per rate in the Tax-by-rate table. Derive it from the
    // lines (ledger carrying the largest tax amount wins when rates
    // disagree) and only fall back to the auto-matched bill-level value.
    // This matters for consolidated bills: consolidated products carry no
    // per-line GST ledger, so the sync XML uses the bill-level ledger.
    const dominantLineTaxLedgerId = (taxType) => {
      const byLedger = {};
      (products || []).forEach((p) => {
        const amount = parseFloat(p[taxType]) || 0;
        if (amount <= 0) return;
        const ledgerId = effectiveLineTaxLedger(p, taxType);
        if (!ledgerId) return;
        byLedger[ledgerId] = (byLedger[ledgerId] || 0) + amount;
      });
      const ranked = Object.entries(byLedger).sort((a, b) => b[1] - a[1]);
      return ranked.length > 0 ? ranked[0][0] : null;
    };
    const findLedger = (options, taxType, fallbackId) =>
      options.find((ledger) => ledger.id === dominantLineTaxLedgerId(taxType)) ||
      options.find((ledger) => ledger.id === fallbackId);

    const cgstLedger = findLedger(
      cgstLedgerOptions,
      "cgst",
      billSummaryForm.cgstLedgerId,
    );
    const sgstLedger = findLedger(
      sgstLedgerOptions,
      "sgst",
      billSummaryForm.sgstLedgerId,
    );
    const igstLedger = findLedger(
      igstLedgerOptions,
      "igst",
      billSummaryForm.igstLedgerId,
    );
    const discountLedger = discountLedgerOptions.find(
      (ledger) => ledger.id === billSummaryForm.discountLedgerId,
    );
    const cessLedger = discountLedgerOptions.find(
      (ledger) => ledger.id === billSummaryForm.cessLedgerId,
    );
    const freightLedger = discountLedgerOptions.find(
      (ledger) => ledger.id === billSummaryForm.freightLedgerId,
    );
    const roundOffLedger = discountLedgerOptions.find(
      (ledger) => ledger.id === billSummaryForm.roundOffLedgerId,
    );

    // Backend prefers ledger_id UUID over name (issue #4 audit) —
    // send both so a name collision across parent groups doesn't
    // pick the wrong ledger. Sending ledger_id: null for zero-
    // amount rows lets the backend drop the FK cleanly.
    const _ledgerBlock = (amount, ledger) => ({
      amount: parseFloat(amount) || 0.0,
      ledger: ledger?.name || "",
      ledger_id: ledger?.id || null,
    });

    return {
      bill_id: billId,
      analyzed_data: {
        vendor: {
          vendor_name: vendorForm.vendorName || "Unknown Vendor",
          // Explicit UUID — backend fuzzy-match on name silently
          // picked wrong vendor when multiple ledgers shared name.
          vendor_id: vendorForm.selectedVendor?.id || null,
        },
        bill_no: vendorForm.invoiceNumber || "",
        // Date fields are stored as `YYYY-MM-DD` strings by <input type="date">.
        // A `new Date(str).toLocaleDateString("en-GB")` round-trip goes
        // through UTC → local, so a value like `2024-03-31` reads as
        // `2024-04-01` in IST after midnight — the payload silently
        // shifted by a day. Ship the string verbatim.
        bill_date: (vendorForm.dateIssued || "").slice(0, 10),
        voucher_date: (vendorForm.voucherDate || "").slice(0, 10),
        due_date: (vendorForm.dueDate || "").slice(0, 10),
        total_amount: parseFloat(billSummaryForm.total) || 0,
        consolidate: isConsolidated,
        enable_inventory: inventoryEnabled,
        // Notes were silently dropped before — backend reads
        // ``analyzed_data.note`` but frontend never included it.
        note: notes || "",
        taxes: {
          igst:      _ledgerBlock(billSummaryForm.igst, igstLedger),
          cgst:      _ledgerBlock(billSummaryForm.cgst, cgstLedger),
          sgst:      _ledgerBlock(billSummaryForm.sgst, sgstLedger),
          discount:  _ledgerBlock(billSummaryForm.discount, discountLedger),
          cess:      _ledgerBlock(billSummaryForm.cess, cessLedger),
          freight:   _ledgerBlock(billSummaryForm.freight, freightLedger),
          round_off: _ledgerBlock(billSummaryForm.round_off, roundOffLedger),
        },
        // Sent at the top of analyzed_data, not inside `taxes`: these
        // are not amounts with a ledger, they decide what GST is
        // charged on. The backend reads them from here.
        discount_before_tax: Boolean(billSummaryForm.discountBeforeTax),
        freight_taxable: Boolean(billSummaryForm.freightTaxable),
        lines_include_gst: Boolean(billSummaryForm.linesIncludeGst),
        // Decides IGST vs CGST+SGST, so it is the operator's to
        // correct rather than something extraction decides alone.
        place_of_supply: vendorForm.placeOfSupply || "",
        irn: vendorForm.irn || "",
        ack_no: vendorForm.ackNo || "",
        is_reverse_charge: Boolean(vendorForm.reverseCharge),
        input_not_eligible: Boolean(vendorForm.inputNotEligible),
        // The heads the operator settled on, so a correction made
        // here survives the save instead of being recomputed from
        // the same figures that got it wrong.
        gst_type: isInterStateSupply ? "IGST" : "CGST_SGST",
        // Flat, beside `taxes`: the liability carries no amount of
        // its own — it is the input row's, by definition.
        igst_rcm_taxes: rcmLedgerIds.igst || null,
        cgst_rcm_taxes: rcmLedgerIds.cgst || null,
        sgst_rcm_taxes: rcmLedgerIds.sgst || null,

        // Send products to the appropriate key based on consolidate status
        ...(isConsolidated
          ? {
              consolidate_prod: products.map((product) => {
                const taxLedger = taxLedgerOptions.find(
                  (ledger) => ledger.id === product.tax_ledger_id,
                );
                return {
                  item_id: product.id || null,
                  item_name: product.item_name || null,
                  item_details: product.item_details || "",
                  // By id: two ledgers can share a name across groups.
                  tax_ledger_id: taxLedger?.id || null,
                  tax_ledger: taxLedger?.name || "",
                  price: parseFloat(product.price) || 0,
                  quantity: parseFloat(product.quantity) || 0,
                  amount: parseFloat(product.amount) || 0,
                  product_gst: product.gst || null,
                  hsn: product.hsn || "",
                  discount: parseFloat(product.discount) || 0,
                  unit: product.unit || "",
                  igst: parseFloat(product.igst) || 0.0,
                  cgst: parseFloat(product.cgst) || 0.0,
                  sgst: parseFloat(product.sgst) || 0.0,
                  // Send the *effective* ledger (explicit pick → rate-map
                  // default → bill-level), not just the explicit pick — a
                  // rate-map default was previously shown as selected in the
                  // UI but sent as null.
                  cgst_ledger: effectiveLineTaxLedger(product, "cgst"),
                  sgst_ledger: effectiveLineTaxLedger(product, "sgst"),
                  igst_ledger: effectiveLineTaxLedger(product, "igst"),
                  original_items_count: products.length,
                };
              }),
            }
          : {
              products: products.map((product) => {
                const taxLedger = taxLedgerOptions.find(
                  (ledger) => ledger.id === product.tax_ledger_id,
                );
                return {
                  item_id: product.id || null,
                  item_name: product.item_name || null,
                  item_details: product.item_details || "",
                  // By id: two ledgers can share a name across groups.
                  tax_ledger_id: taxLedger?.id || null,
                  tax_ledger: taxLedger?.name || "",
                  price: parseFloat(product.price) || 0,
                  quantity: parseFloat(product.quantity) || 0,
                  amount: parseFloat(product.amount) || 0,
                  product_gst: product.gst || null,
                  hsn: product.hsn || "",
                  discount: parseFloat(product.discount) || 0,
                  unit: product.unit || "",
                  igst: parseFloat(product.igst) || 0.0,
                  cgst: parseFloat(product.cgst) || 0.0,
                  sgst: parseFloat(product.sgst) || 0.0,
                  cgst_ledger: effectiveLineTaxLedger(product, "cgst"),
                  sgst_ledger: effectiveLineTaxLedger(product, "sgst"),
                  igst_ledger: effectiveLineTaxLedger(product, "igst"),
                };
              }),
            }),
      },
    };
  };

  // Handle verification similar to Zoho. Resolves to whether it saved.
  const handleVerification = async () => {
    if (verifyInFlightRef.current) return false;
    if (hasValidationErrors()) {
      const errorMessages = getValidationErrorMessages();
      const errorText =
        errorMessages.length > 1
          ? `Please fix the following issues:\n${errorMessages.map((msg, idx) => `${idx + 1}. ${msg}`).join("\n")}`
          : errorMessages[0];
      toast.error(errorText);
      return false;
    }

    verifyInFlightRef.current = true;
    try {
      setIsVerifying(true);
      setVerificationStatus(null);
      setVerificationMessage("");

      await verifyVendorBill({
        organizationId: selectedOrganization.id,
        ...buildVerificationPayload(),
      });

      setVerificationStatus("success");
      setVerificationMessage("Bill verified successfully!");
      toast.success("Bill verified successfully!");

      // Refill the form from the saved bill. The verify response is not used
      // for that: it leaves out HSN, unit, discount and the GST ledgers, so
      // copying it in blanked those on every line.
      const { isError } = await refetch();
      if (!isError) setSavedCount((n) => n + 1);
      return true;
    } catch (error) {
      console.error("Verification failed:", error);
      setVerificationStatus("error");
      setVerificationMessage(error.message || "Verification failed");
      toast.error(error.message || "Failed to verify bill. Please try again.");
      return false;
    } finally {
      setIsVerifying(false);
      verifyInFlightRef.current = false;
    }
  };

  // Save function - now calls verification
  const handleSave = async () => {
    await handleVerification();
  };

  // Sync function
  const handleSync = async () => {
    if (syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    try {
      setIsSyncing(true);

      // Sync posts what is saved, not what is on screen. Save edits made
      // since the last Verify first, or Tally gets the old values and the
      // reload after it wipes the new ones.
      if (hasEdits() && !(await handleVerification())) return;

      // Backend accepts the sync into Billmunshi's queue and returns
      // 200 with `tally_sync_status` = "pending_tally" or "confirmed".
      // Tally TCP eventually pulls the bill + any pending masters and
      // posts a callback that flips `tally_synced` on the bill. The
      // detail view re-reads `bill.tally_synced` / `.tally_sync_message`
      // to show the final state.
      // 409 MASTERS_PENDING gets the "waiting for Tally to import N
      // masters" message instead of a bare error. No retryFn: the guard's
      // self-scheduling retry has no cancellation, so it would keep
      // toasting after the user navigates away.
      const guarded = await tallySyncWithMastersGuard(() =>
        syncVendorBill({ organizationId: selectedOrganization?.id, billId }),
      );
      if (guarded?.status !== "success") {
        refetch();
        return;
      }
      const result = guarded.result;
      const data = result?.data || result;
      const state = data?.tally_sync_status || "pending_tally";
      const pendingCount = data?.pending_masters_count || 0;

      if (state === "confirmed") {
        globalToast.success("Bill synced to Tally");
      } else if (pendingCount > 0) {
        globalToast.info(
          `Queued. Tally will import ${pendingCount} new master${pendingCount > 1 ? "s" : ""} first.`,
        );
      } else {
        globalToast.info(
          "Bill queued for Tally. Waiting for Tally to confirm.",
        );
      }
      refetch();
    } catch (error) {
      console.error("Failed to sync vendor bill:", error);
      globalToast.error(extractErrorMessage(error, "Failed to sync purchase voucher"));
    } finally {
      setIsSyncing(false);
      syncInFlightRef.current = false;
    }
  };

  // Zoom and viewing functions
  const handleZoomIn = () => {
    setZoomLevel((prev) => Math.min(prev + 0.25, 3));
  };

  const handleZoomOut = () => {
    setZoomLevel((prev) => Math.max(prev - 0.25, 0.25));
  };

  const handleResetZoom = () => {
    setZoomLevel(1);
  };

  const toggleFullscreen = () => {
    setIsFullscreen(!isFullscreen);
  };

  // Check if file is PDF
  const isPDF = (fileUrl) => {
    return (
      fileUrl &&
      (fileUrl.toLowerCase().includes(".pdf") ||
        fileUrl.toLowerCase().includes("pdf"))
    );
  };

  // Handle verification success/error
  useEffect(() => {
    if (verificationStatus === "success") {
      // Auto-clear success message after 3 seconds
      const timer = setTimeout(() => setVerificationStatus(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [verificationStatus]);

  // Keyboard shortcuts for zoom and fullscreen
  useEffect(() => {
    const handleKeyPress = (e) => {
      if (!billInfo?.file || isPDF(billInfo.file)) {
        // For PDF, only handle Escape key for fullscreen
        if (e.key === "Escape" && isFullscreen) {
          e.preventDefault();
          setIsFullscreen(false);
        }
        return;
      }

      switch (e.key) {
        case "f":
        case "F":
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            toggleFullscreen();
          }
          break;
        case "=":
        case "+":
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            handleZoomIn();
          }
          break;
        case "-":
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            handleZoomOut();
          }
          break;
        case "0":
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            handleResetZoom();
          }
          break;
        case "Escape":
          if (isFullscreen) {
            e.preventDefault();
            setIsFullscreen(false);
          }
          break;
      }
    };

    document.addEventListener("keydown", handleKeyPress);
    return () => document.removeEventListener("keydown", handleKeyPress);
  }, [billInfo?.file, isFullscreen, zoomLevel]);

  // Auto-close sidebar when component mounts
  useEffect(() => {
    // Close mobile menu if it's open
    if (mobileMenu) {
      setMobileMenu(false);
    }
    // Always collapse sidebar when entering detail page for better viewing experience
    if (!collapsed) {
      setMenuCollapsed(true);
    }
  }, []); // Empty dependency array to run only on mount

  // Handle back button click
  const { guard, unsavedPrompt } = useUnsavedGuard(hasEdits);

  const handleBackClick = () => {
    // Open sidebar if it's collapsed
    if (collapsed) {
      setMenuCollapsed(false);
    }
    // Navigate back to vendor bill list
    navigate("/tally/vendor-bill");
  };

  // Show loading state
  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loading />
      </div>
    );
  }

  // Show error state
  if (error) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
        <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/40 ring-1 ring-rose-100 dark:ring-rose-900/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto mb-3">
          <Icon icon="heroicons:exclamation-triangle" className="text-lg" />
        </div>
        <p className="text-sm font-semibold text-slate-900 dark:text-white">
          Failed to load purchase voucher
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4">
          {error?.data?.message ||
            error?.message ||
            "An error occurred while fetching purchase voucher details."}
        </p>
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => guard(handleBackClick)}
            className={BTN_SECONDARY}
          >
            <Icon icon="heroicons:arrow-left" className="text-sm" />
            Go back
          </button>
          <button
            type="button"
            onClick={() => refetch()}
            className={BTN_PRIMARY}
          >
            <Icon icon="heroicons:arrow-path" className="text-sm" />
            Try again
          </button>
        </div>
      </div>
    );
  }

  // Show message if no organization selected
  if (!selectedOrganization?.id) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center">
        <div className="w-10 h-10 rounded-xl bg-slate-50 dark:bg-slate-900/60 ring-1 ring-slate-200 dark:ring-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center mb-3">
          <Icon icon="heroicons:building-office" className="text-lg" />
        </div>
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
          No workspace selected
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Select an organization.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {warningGate}
      {unsavedPrompt}
      {/* Page header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0 md:flex-1 md:basis-0 md:min-w-[13rem]">
          <button
            type="button"
            onClick={() => guard(handleBackClick)}
            className="shrink-0 inline-flex items-center justify-center w-7 h-7 rounded-lg text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all cursor-pointer"
            title="Back to purchase vouchers"
          >
            <Icon icon="heroicons:arrow-left" className="text-sm" />
          </button>
          <div className="min-w-0">
            {/* Correction 33: the document number alone does not say
                 which kind of voucher this is. */}
            <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">
              Purchase voucher
            </div>
            <h1 className="text-base md:text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {billInfo?.bill_munshi_name || "Vendor bill"}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {billInfo?.status ? `Status: ${billInfo.status === "Synced" && billInfo?.tally_synced === false ? (billInfo?.tally_sync_message ? "Tally sync failed" : "Sync pending in Tally") : billInfo.status}` : "Vendor bill detail"}
              {billInfo?.created_at && ` · Uploaded ${new Date(billInfo.created_at).toLocaleDateString()}`}
            </p>
            {/* Badges get their own row, so the status line and the buttons
                stay put whether or not there are any. */}
            <div className="mt-1 flex items-center gap-1.5 flex-wrap text-xs empty:hidden">
              {billInfo?.status === "Synced" && billInfo?.tally_synced === true && (
                <span className={`${BADGE} bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300`}>
                  <Icon icon="heroicons:check-circle" className="text-xs" />
                  Synced to Tally
                </span>
              )}
              {billInfo?.status === "Synced" && billInfo?.tally_synced === false && !billInfo?.tally_sync_message && (
                <span className={`${BADGE} bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300`}>
                  <Icon icon="heroicons:clock" className="text-xs" />
                  Waiting for Tally
                </span>
              )}
              {!billInfo?.tally_synced && billInfo?.tally_sync_message && (
                <span
                  className={`${BADGE} bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300`}
                  title={billInfo.tally_sync_message}
                >
                  <Icon icon="heroicons:x-circle" className="text-xs" />
                  Tally sync failed
                </span>
              )}
              {warningChips}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap md:justify-end">
          {/* Quick-add masters moved out of this toolbar — each "+" now
              sits on the label / column header of the dropdown it feeds
              (Vendor, Purchase Ledger, Item Name). */}
          <button
            type="button"
            onClick={() => guard(() => navigate(`/tally/vendor-bill/${vendorBillData?.previous_bill}`))}
            disabled={!vendorBillData?.previous_bill}
            className={BTN_SECONDARY}
            title={vendorBillData?.previous_bill ? "Go to previous bill" : "No previous bill"}
          >
            <Icon icon="heroicons:arrow-left" className="text-sm" />
            Back
          </button>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className={BTN_SECONDARY}
          >
            <Icon icon="heroicons:arrow-path" className={`text-sm ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </button>
          {/* Trash, beside the other per-voucher actions. Disabled
              once the bill has posted to Tally: binning it here would
              leave the voucher standing in Tally with nothing on this
              side to reconcile against. */}
          <button
            type="button"
            onClick={() => setIsTrashOpen(true)}
            disabled={isLocked || isTrashing}
            className={`${BTN_SECONDARY} text-rose-700 dark:text-rose-400`}
            title={
              isLocked
                ? "Already synced to Tally — cannot be trashed from here"
                : "Move this voucher to Trash"
            }
          >
            <Icon icon="heroicons:trash" className="text-sm" />
            Trash
          </button>
          {/* Correction 15 / 19: on every voucher, not only the three
              the client listed — filing under the wrong type is just as
              easy here. Locked once posted, like Trash. */}
          <MoveVoucherMenu
            billId={billId}
            module="tally"
            from="vendor"
            useMoveBills={useMoveTallyVendorBills}
            disabled={isLocked}
            onMoved={() => navigate("/tally/vendor-bill")}
          />
          <button
            type="button"
            onClick={() => guard(() => navigate(`/tally/vendor-bill/${vendorBillData?.next_bill}`))}
            disabled={!vendorBillData?.next_bill}
            className={BTN_SECONDARY}
            title={vendorBillData?.next_bill ? "Go to next bill" : "No next bill"}
          >
            Next
            <Icon icon="heroicons:arrow-right" className="text-sm" />
          </button>
          <button
            type="button"
            onClick={() => setIsActivityOpen(true)}
            aria-label="Activity"
            className="inline-flex items-center justify-center h-8 w-8 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-all cursor-pointer"
            title="Who did what to this bill"
          >
            <Icon icon="heroicons:clock" className="text-sm" />
          </button>
          {/* Currency sits beside Activity rather than inline above the
              checks: almost every bill is in rupees, and a full-width
              strip for a setting nobody changes is a strip wasted. The
              code on the button keeps a foreign-currency bill visible. */}
          <button
            type="button"
            onClick={() => setIsCurrencyOpen(true)}
            aria-label="Currency"
            className="inline-flex items-center justify-center gap-1 h-8 px-2 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-all cursor-pointer"
            title="Currency and the rate this voucher posts at"
          >
            <Icon icon="heroicons:banknotes" className="text-sm" />
            {tallyAnalysedData?.currency &&
              tallyAnalysedData.currency !== "INR" && (
                <span className="font-mono">{tallyAnalysedData.currency}</span>
              )}
          </button>
          <span className="hidden md:inline w-px h-6 bg-slate-200 dark:bg-slate-700" />
          <button
            type="button"
            onClick={handleSave}
            disabled={isVerifying || isLocked || warningBlocked || hasValidationErrors()}
            className={BTN_SOFT}
            title={
              warningBlocked
                ? "Proceed with the warning first"
                : isVerifying
                ? "Verifying…"
                : isLocked
                  ? "Bill already synced"
                  : hasValidationErrors()
                    ? getValidationErrorMessages().join(" · ")
                    : "Verify"
            }
          >
            <Icon icon={isVerifying ? "heroicons:arrow-path" : "heroicons:check-badge"} className={`text-sm ${isVerifying ? "animate-spin" : ""}`} />
            {isVerifying ? "Verifying…" : isLocked ? "Verified" : "Verify"}
          </button>
          {/* The reason a greyed-out Verify is greyed out. It was
              only ever in the button's title, which needs a hover on a
              disabled control — nothing at all on a touch screen. The
              first blocker only: the rest are already ringed in red on
              the fields themselves. */}
          {!isVerifying && (warningBlocked || hasValidationErrors()) && (
            <span
              data-blocking-reason
              className="hidden lg:inline text-[11px] font-medium text-rose-600 dark:text-rose-400 max-w-[18rem] truncate"
              title={blockingReasons().join(" · ")}
            >
              {blockingReasons()[0]}
            </span>
          )}
          <button
            type="button"
            onClick={handleSync}
            disabled={isSyncing || isLocked || warningBlocked || billInfo?.status !== "Verified"}
            className={`group ${BTN_PRIMARY}`}
            title={
              warningBlocked
                ? "Proceed with the warning first"
                : isSyncing
                ? "Syncing…"
                : isLocked
                  ? "Bill already synced"
                  : billInfo?.status !== "Verified"
                    ? "Bill must be verified before sync"
                    : "Sync with Tally"
            }
          >
            <Icon icon={isSyncing ? "heroicons:arrow-path" : "heroicons:arrow-path-rounded-square"} className={`text-sm ${isSyncing ? "animate-spin" : ""}`} />
            {isSyncing ? "Syncing…" : "Sync to Tally"}
          </button>
        </div>
      </div>

      <BillRecordLayout
        organizationId={selectedOrganization?.id}
        billId={billId}
        scanOpen={scanOpen}
        onToggleScan={() => setScanOpen((v) => !v)}
        // No notice across the top. A blank mandatory field says so by
        // staying outlined; a banner repeating those fields was a second
        // thing to read and it pushed the bill below the fold.
        scan={
            <div className="bg-slate-50 dark:bg-slate-900/60 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden h-[400px] lg:h-[calc(100vh-10.5rem)] flex flex-col">
              {billInfo?.file ? (
                <div className="w-full h-full flex flex-col">
                  {/* Fixed Header - Always Visible */}
                  <div className="flex items-center justify-between px-3 py-2 bg-white border-b border-slate-200 dark:border-slate-700 flex-shrink-0 z-10">
                    <h3 className="text-base font-medium text-slate-900 dark:text-white truncate mr-2">
                      {billInfo.bill_munshi_name
                        ? `${billInfo.bill_munshi_name}`
                        : "Document"}
                    </h3>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {/* Keyboard Shortcuts Info */}
                      {!isPDF(billInfo.file) && (
                        <div className="relative group">
                          <button className="p-1 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-gray-200 transition-colors">
                            <svg
                              className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                              />
                            </svg>
                          </button>
                          <div className="absolute bottom-full right-0 mb-2 w-48 p-2 bg-gray-900 text-white text-xs rounded-lg shadow-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-20">
                            <div className="font-medium mb-1">
                              Keyboard Shortcuts:
                            </div>
                            <div>Ctrl/Cmd + F: Fullscreen</div>
                            <div>Ctrl/Cmd + +: Zoom In</div>
                            <div>Ctrl/Cmd + -: Zoom Out</div>
                            <div>Ctrl/Cmd + 0: Reset Zoom</div>
                            <div>Esc: Exit Fullscreen</div>
                          </div>
                        </div>
                      )}

                      {/* Zoom Controls - only for images */}
                      {!isPDF(billInfo.file) && (
                        <>
                          <button
                            onClick={handleZoomOut}
                            className="p-1 rounded-md bg-white border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:bg-slate-900/60 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            title="Zoom Out (Ctrl + -)"
                            disabled={zoomLevel <= 0.25}
                          >
                            <svg
                              className="w-3.5 h-3.5"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM13 10H7"
                              />
                            </svg>
                          </button>
                          <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300 min-w-[38px] text-center bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                            {Math.round(zoomLevel * 100)}%
                          </span>
                          <button
                            onClick={handleZoomIn}
                            className="p-1 rounded-md bg-white border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:bg-slate-900/60 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            title="Zoom In (Ctrl + +)"
                            disabled={zoomLevel >= 3}
                          >
                            <svg
                              className="w-3.5 h-3.5"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7"
                              />
                            </svg>
                          </button>
                          <button
                            onClick={handleResetZoom}
                            className="p-1 rounded-md bg-white border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:bg-slate-900/60 transition-colors"
                            title="Reset Zoom (Ctrl + 0)"
                          >
                            <svg
                              className="w-3.5 h-3.5"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                              />
                            </svg>
                          </button>
                        </>
                      )}

                      {/* Fullscreen Toggle */}
                      <button
                        onClick={toggleFullscreen}
                        className="p-1 rounded-md bg-white border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:bg-slate-900/60 transition-colors"
                        title="Toggle Fullscreen (Ctrl + F)"
                      >
                        <svg
                          className="w-3.5 h-3.5"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4"
                          />
                        </svg>
                      </button>
                    </div>
                  </div>

                  {/* Scrollable Content Area */}
                  <div className="flex-1 overflow-auto bg-white">
                    {isPDF(billInfo.file) ? (
                      // PDF Viewer
                      <iframe
                        src={billInfo.file}
                        className="w-full h-full border-0"
                        title="Bill PDF Document"
                      />
                    ) : (
                      // Image Viewer with Zoom and Scroll
                      <div
                        className="w-full h-full p-4"
                        style={{
                          cursor: zoomLevel > 1 ? "move" : "default",
                          minHeight: "100%",
                          display: "flex",
                          alignItems: zoomLevel <= 1 ? "center" : "flex-start",
                          justifyContent:
                            zoomLevel <= 1 ? "center" : "flex-start",
                        }}
                      >
                        <img
                          src={billInfo.file}
                          alt="Bill Document"
                          className="rounded-lg shadow-lg transition-transform duration-200 select-none"
                          style={{
                            width:
                              zoomLevel <= 1 ? "100%" : `${zoomLevel * 100}%`,
                            height: "auto",
                            maxWidth: zoomLevel <= 1 ? "100%" : "none",
                            objectFit: "contain",
                          }}
                          draggable="false"
                          onError={(e) => {
                            e.target.style.display = "none";
                            e.target.nextSibling.style.display = "flex";
                          }}
                        />
                        <div
                          style={{ display: "none" }}
                          className="flex flex-col items-center justify-center w-full h-full"
                        >
                          <svg
                            className="w-12 h-12 text-slate-400 dark:text-slate-500 mb-4"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"
                            />
                          </svg>
                          <p className="text-sm text-slate-600 dark:text-slate-400">
                            Unable to load document
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center">
                  <svg
                    className="w-12 h-12 text-slate-400 dark:text-slate-500 mb-4"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"
                    />
                  </svg>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
                    Bill Document
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">No document available</p>
                </div>
              )}
            </div>
        }
      >
              {/* The voucher opens the way the paper does: who it is
                  from on the left, what it comes to on the right. The
                  fields that follow are the same ones as before — this
                  only puts the two figures an operator looks for first
                  where they can be read without hunting. */}
              <div className="px-5 pt-4 pb-3 flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500 mb-1">
                    Bill from
                  
                    {/* The party is required on every voucher; the
                        label says so rather than waiting for verify
                        to reject the bill. */}
                    <span aria-hidden="true" title="Required" className="text-rose-500 dark:text-rose-400">*</span>
                  </div>
                  {/* The vendor name IS the picker. It used to be
                      printed here and offered again as a "Vendor *"
                      dropdown in the section below — the same fact
                      twice, in two different shapes. The quick-add "+"
                      rides beside it, so a vendor the bill names but
                      Tally does not have can be created from where the
                      name is read. */}
                  <QuickAddGroup
                    kind="vendor"
                    onCreated={handleVendorCreated}
                    disabled={isLocked}
                    title="Vendor not in the list? Create one"
                    // Seed the New Vendor modal with what OCR parsed
                    // from the bill so the user doesn't retype either.
                    vendorDefaultName={analysedData?.from?.name || ""}
                    vendorDefaultGstIn={
                      analysedData?.from?.gst_number || ""
                    }
                    className={`mb-2 max-w-md ${
                      isVendorRequired && !isLocked
                        ? "ring-2 ring-rose-300 dark:ring-rose-800 rounded-md"
                        : ""
                    }`}
                  >
                    <SearchableDropdown
                      triggerSkin={PARTY_TITLE_SKIN}
                      options={vendorOptions}
                      value={vendorForm.selectedVendor?.id || null}
                      onChange={handleVendorSelect}
                      onClear={handleVendorClear}
                      placeholder="Search and select party..."
                      searchPlaceholder="Type to search vendors..."
                      optionLabelKey="name"
                      optionValueKey="id"
                      loading={vendorLedgersLoading}
                      disabled={isLocked}
                      renderOption={(vendor) => (
                        <div className="flex flex-col py-1">
                          <div className="font-medium text-slate-900 dark:text-white">
                            {vendor.name}
                          </div>
                          {vendor.gst_in && (
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              GST: {vendor.gst_in}
                            </div>
                          )}
                          {/* {vendor.parent_name && (
                                                        <div className="text-xs text-blue-600">{vendor.parent_name}</div>
                                                    )} */}
                        </div>
                      )}
                    />
                  </QuickAddGroup>

                  {/* Organization Mismatch Warning */}
                  {/* {vendorForm.selectedVendor &&
                    vendorForm.selectedVendor.organization_id !==
                      selectedOrganization?.id && (
                      <div className="mt-2 p-2 bg-yellow-50 border border-yellow-200 rounded-md text-xs text-yellow-700 flex items-start gap-2">
                        <svg
                          className="w-4 h-4 text-yellow-600 flex-shrink-0 mt-0.5"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                          />
                        </svg>
                        <span>
                          <strong>Warning:</strong> The selected vendor
                          belongs to a different organization. This may
                          cause issues during sync.
                        </span>
                      </div>
                    )} */}

                  {/* The "not found in the list" badge is gone. It fired
                      on every bill the moment it opened, before anyone
                      had had the chance to pick a party, so it read as
                      an error about an unfinished form. The picker is
                      outlined until a party is chosen, which says the
                      same thing without a sentence. */}

                  {analysedData?.from?.address && (
                    <div className="text-xs text-slate-500 dark:text-slate-400 max-w-[46ch]">
                      {analysedData.from.address}
                    </div>
                  )}
                  <div className="mt-0.5 flex items-center gap-2 flex-wrap">
                    <input
                      type="text"
                      name="vendorGST"
                      value={vendorForm.vendorGST}
                      onChange={(e) =>
                        handleFormChange("vendorGST", e.target.value)
                      }
                      placeholder="GSTIN not on the bill"
                      aria-label="GST number"
                      disabled={isLocked}
                      readOnly={
                        vendorForm.selectedVendor &&
                        vendorForm.selectedVendor.gst_in &&
                        !isLocked
                      }
                      className={`${FLAT_FIELD} font-mono text-xs! font-normal! w-[22ch]`}
                    />
                  </div>
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500 mb-1">
                    Bill total
                  </div>
                  <div className="text-2xl font-black tabular-nums tracking-tight text-slate-900 dark:text-white">
                    {cur}
                    {toMoneyString(billSummaryForm.total, "0.00")}
                  </div>
                </div>
              </div>

              {/* The fields of the voucher. No heading and no icon: the
                  grid below says what it holds, and a coloured badge
                  above every block was furniture, not information. */}
              <div className="px-5 pb-4 border-b border-t border-slate-200 dark:border-slate-800 pt-3">
                <div className="space-y-3">

                  {/* Every scalar field on the voucher, in one bordered
                      grid. They used to run across three rows of
                      differing column counts, which made the invoice
                      number read as part of the vendor picker and
                      pushed place of supply — the field that decides
                      IGST vs CGST+SGST — to the very bottom. */}
                  <FieldGrid>
                    <FieldCell label="Invoice number">
                      <input
                        type="text"
                        name="invoiceNumber"
                        value={vendorForm.invoiceNumber}
                        onChange={(e) =>
                          handleFormChange("invoiceNumber", e.target.value)
                        }
                        placeholder="not on the bill"
                        disabled={isLocked}
                        className={FLAT_FIELD}
                      />
                    </FieldCell>

                    <FieldCell label="Bill date" error={dateErrors.dateIssued}>
                      <input
                        type="date"
                        name="dateIssued"
                        value={vendorForm.dateIssued}
                        onChange={(e) =>
                          handleDateChange("dateIssued", e.target.value)
                        }
                        min="1900-01-01"
                        max="2100-12-31"
                        disabled={isLocked}
                        className={`${FLAT_FIELD} ${
                          dateErrors.dateIssued
                            ? "border-rose-500 dark:border-rose-500"
                            : ""
                        }`}
                      />
                    </FieldCell>

                    <FieldCell label="Voucher date">
                      <input
                        type="date"
                        name="voucherDate"
                        value={vendorForm.voucherDate}
                        onChange={(e) =>
                          handleFormChange("voucherDate", e.target.value)
                        }
                        min="1900-01-01"
                        max="2100-12-31"
                        disabled={isLocked}
                        className={FLAT_FIELD}
                      />
                    </FieldCell>

                    <FieldCell label="Due date" error={dateErrors.dueDate}>
                      <input
                        type="date"
                        name="dueDate"
                        value={vendorForm.dueDate}
                        onChange={(e) =>
                          handleDateChange("dueDate", e.target.value)
                        }
                        min="1900-01-01"
                        max="2100-12-31"
                        disabled={isLocked}
                        className={`${FLAT_FIELD} ${
                          dateErrors.dueDate
                            ? "border-rose-500 dark:border-rose-500"
                            : ""
                        }`}
                      />
                    </FieldCell>


                    <FieldCell
                      label="Place of supply"
                      hint="Decides IGST vs CGST+SGST"
                    >
                      <input
                        type="text"
                        value={vendorForm.placeOfSupply}
                        onChange={(e) =>
                          handleFormChange("placeOfSupply", e.target.value)
                        }
                        placeholder="as printed"
                        maxLength={120}
                        disabled={isLocked}
                        className={FLAT_FIELD}
                      />
                    </FieldCell>

                    {/* Currency correction: two boxes, not one. The
                        accounting currency is always the rupee — that
                        is what posts to Tally and what the books are
                        kept in — while the billing currency is whatever
                        the document was raised in. One box called
                        "Currency" left it unsaid which of the two it
                        meant. */}
                    <FieldCell
                      label="Accounting currency"
                      hint="Vouchers always post to Tally in rupees"
                    >
                      <div className={`${FLAT_FIELD} flex items-center text-slate-500 dark:text-slate-400`}>
                        INR — Indian Rupee
                      </div>
                    </FieldCell>

                    <FieldCell
                      label="Billing currency"
                      hint={
                        tallyAnalysedData?.currency &&
                        tallyAnalysedData.currency !== "INR"
                          ? `1 ${tallyAnalysedData.currency} = ${tallyAnalysedData.exchange_rate} INR${tallyAnalysedData.exchange_rate_reference ? ` · ${tallyAnalysedData.exchange_rate_reference}` : ""}`
                          : "As read from the document"
                      }
                    >
                      <select
                        value={tallyAnalysedData?.currency || "INR"}
                        disabled={isLocked || currencySaving}
                        aria-label="Currency"
                        onChange={async (e) => {
                          const code = e.target.value;
                          try {
                            await setBillCurrency({ currency: code });
                            refetch();
                          } catch (err) {
                            // The endpoint refuses rather than guessing
                            // when it has no rate, and that refusal is
                            // the useful part — say it and leave the
                            // currency as it was.
                            toast.error(
                              err?.data?.detail ||
                                err?.message ||
                                `Could not set the currency to ${code}.`,
                            );
                          }
                        }}
                        className={FLAT_FIELD}
                      >
                        {currencyOptions.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.code} — {c.label}
                          </option>
                        ))}
                      </select>
                    </FieldCell>

                    <FieldCell label="IRN">
                      <input
                        type="text"
                        value={vendorForm.irn}
                        onChange={(e) => handleFormChange("irn", e.target.value)}
                        placeholder="not an e-invoice"
                        maxLength={64}
                        disabled={isLocked}
                        className={`${FLAT_FIELD} font-mono text-[11px]`}
                      />
                    </FieldCell>

                    <FieldCell label="Ack no.">
                      <input
                        type="text"
                        value={vendorForm.ackNo}
                        onChange={(e) =>
                          handleFormChange("ackNo", e.target.value)
                        }
                        placeholder="not an e-invoice"
                        maxLength={32}
                        disabled={isLocked}
                        className={`${FLAT_FIELD} font-mono text-[11px]`}
                      />
                    </FieldCell>

                  </FieldGrid>
                </div>
              </div>

              {/* Product Information Section */}
              <div className="relative p-5 border-b border-slate-200 dark:border-slate-800">
                {/* Products Section */}
                <div>
                  <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-700 dark:text-slate-300">
                        Line items{" "}
                        {isConsolidated && (
                          <span className="ml-1 inline-flex items-center px-1.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 ring-1 ring-blue-100 dark:ring-blue-900/60 text-[10px] font-bold normal-case tracking-normal">
                            Consolidated
                          </span>
                        )}
                      </h3>
                    </div>
                    <div className="flex items-center gap-3">
                      {/* These switches all decide how the
                          lines below post rather than what the invoice
                          says — which is why they sit together here and
                          not among the invoice references.

                          A switch suits all three because each has a
                          plain default and an exception: lines are
                          normally taxed on top, the supplier normally
                          charges the GST, items are normally kept
                          separate. The two-segment toggle is kept for
                          discount and freight, where neither reading is
                          the default and an unlabelled "off" would be
                          making the choice silently. */}
                      <div className="flex items-center gap-2 h-8 px-2.5 bg-slate-50 dark:bg-slate-900/60 rounded-lg border border-slate-200 dark:border-slate-800">
                        <span
                          className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                          title="The printed line amounts already contain their GST (MRP pricing)"
                        >
                          Lines include GST
                        </span>
                        <Switch
                          ariaLabel="Lines include GST"
                          value={billSummaryForm.linesIncludeGst}
                          onChange={() => {
                            const v = !billSummaryForm.linesIncludeGst;
                            setBillSummaryForm((prev) => ({
                              ...prev,
                              linesIncludeGst: v,
                            }));
                            setProducts((prev) =>
                              applyLineTaxes(prev, { linesIncludeGst: v }),
                            );
                          }}
                          disabled={isLocked}
                          activeClass="bg-blue-600"
                        />
                      </div>

                      <div className="flex items-center gap-2 h-8 px-2.5 bg-slate-50 dark:bg-slate-900/60 rounded-lg border border-slate-200 dark:border-slate-800">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Reverse charge
</span>
                        {/* A switch, not the two-segment toggle used on
                            discount and freight. Those are two readings
                            of the same document and neither is a
                            default; reverse charge is plainly on or
                            off, and it sits beside Consolidate, which
                            is already a switch. */}
                        <Switch
                          ariaLabel="Reverse charge"
                          value={vendorForm.reverseCharge}
                          // Switch hands its onChange the raw event, not
                          // a boolean, so the new value is derived here
                          // — the same way handleConsolidateToggle does.
                          onChange={() => handleReverseChargeToggle()}
                          disabled={isLocked}
                          activeClass="bg-blue-600"
                        />
                      </div>

                      {/* Consolidate Toggle Switch */}
                      <div className="flex items-center gap-2 h-8 px-2.5 bg-slate-50 dark:bg-slate-900/60 rounded-lg border border-slate-200 dark:border-slate-800">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Consolidate Items
                        </span>
                        <Switch
                          ariaLabel="Consolidate Items"
                          value={isConsolidated}
                          onChange={handleConsolidateToggle}
                          disabled={isLocked}
                          activeClass="bg-blue-600"
                        />
                      </div>

                      <div className="flex items-center gap-2 h-8 px-2.5 bg-slate-50 dark:bg-slate-900/60 rounded-lg border border-slate-200 dark:border-slate-800">
                        <span
                          className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                          title="On: post the lines as stock items. Off: post them as plain ledger lines."
                        >
                          Inventory
                        </span>
                        <Switch
                          ariaLabel="Inventory"
                          value={inventoryEnabled}
                          onChange={() => setEnableInventory(!inventoryEnabled)}
                          disabled={isLocked}
                          activeClass="bg-blue-600"
                        />
                      </div>
                      <button
                        onClick={addProduct}
                        disabled={isLocked}
                        className={`inline-flex items-center justify-center h-8 w-8 p-0 text-xs font-semibold text-white bg-green-600 border border-transparent rounded-lg shadow-sm hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-green-500 transition-all duration-200 ${
                          isLocked
                            ? "opacity-50 cursor-not-allowed bg-gray-400 hover:bg-gray-400"
                            : ""
                        }`}
                        title={
                          isConsolidated
                            ? "Add consolidated product"
                            : "Add product"
                        }
                      >
                        <svg
                          className="w-4 h-4"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M12 6v6m0 0v6m0-6h6m-6 0H6"
                          />
                        </svg>
                      </button>
                    </div>
                  </div>

                  {/* Enhanced Products Table - Scrollable */}
                  {/* Correction 30: sized to its rows. A fixed 400px floor
                      left about 300px of white space under a
                      single line and pushed the GST box below the
                      fold, which is why it read as missing. The
                      scroller below still caps a long bill. */}
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
                    <HorizontalScrollArea className="overflow-x-auto max-h-[600px] overflow-y-auto">
                      <datalist id="tally-stock-units">
                        {unitSuggestions.map((unit) => (
                          <option key={unit} value={unit} />
                        ))}
                      </datalist>
                      <table className="w-full min-w-[1270px]">
                        <thead className="bg-slate-50 dark:bg-slate-900/60 sticky top-0 z-10">
                          <tr>
                            {inventoryEnabled && (
                              <th className="px-3 py-2 text-left text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-[0.12em] border-b border-slate-200 dark:border-slate-800 min-w-[260px]">
                                Item Name{" "}
                                <span className="text-red-500">*</span>
                              </th>
                            )}
                            <th className="px-3 py-2 text-left text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-[0.12em] border-b border-slate-200 dark:border-slate-800 min-w-[200px]">
                              Item Details
                            </th>
                            {/* HSN was read off every line and stored,
                                but never shown or sent back — so the
                                voucher could only take it from the stock
                                item master, blank whenever the item was
                                unmapped. GSTR-1's HSN summary is built
                                from this field. */}
                            <th className="px-3 py-2 text-left text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-[0.12em] border-b border-slate-200 dark:border-slate-800 min-w-[100px]">
                              HSN / SAC
                            </th>
                            <th className="px-3 py-2 text-left text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-[0.12em] border-b border-slate-200 dark:border-slate-800 min-w-[220px]">
                              Purchase Ledger{" "}
                              <span className="text-red-500">*</span>
                              <ApplyLedgerToAll
                                options={taxLedgerOptions}
                                value={bulkTaxLedgerId}
                                onChange={setBulkTaxLedgerId}
                                onApply={handleTaxLedgerApplyAll}
                                disabled={isLocked}
                                loading={taxLedgersLoading}
                                optionLabelKey="name"
                                optionValueKey="id"
                                placeholder="Select purchase ledger..."
                                searchPlaceholder="Type to search purchase ledgers..."
                              />
                            </th>
                            <th className="px-3 py-2 text-right text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-[0.12em] border-b border-slate-200 dark:border-slate-800 min-w-[100px]">
                              Rate
                            </th>
                            <th className="px-3 py-2 text-center text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-[0.12em] border-b border-slate-200 dark:border-slate-800 min-w-[80px]">
                              Quantity
                            </th>
                            <th className="px-3 py-2 text-center text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-[0.12em] border-b border-slate-200 dark:border-slate-800 min-w-[90px]">
                              Unit
                            </th>
                            <th className="px-3 py-2 text-right text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-[0.12em] border-b border-slate-200 dark:border-slate-800 min-w-[100px]">
                              Amount
                            </th>
                            {/* A discount against this one line, which
                                comes off before GST is worked out on
                                it. Different from the bill-level
                                discount below, which is spread across
                                every line. */}
                            <th className="px-3 py-2 text-right text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-[0.12em] border-b border-slate-200 dark:border-slate-800 min-w-[90px]">
                              Discount
                            </th>
                            <th className="px-3 py-2 text-center text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-[0.12em] border-b border-slate-200 dark:border-slate-800 min-w-[120px]">
                              GST % <span className="text-red-500">*</span>
                            </th>
                            <th className="px-3 py-2 text-center text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-[0.12em] border-b border-slate-200 dark:border-slate-800 min-w-[80px]">
                              Actions
                            </th>
                          </tr>
                        </thead>
                        <tbody className="bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
                          {products.map((product, index) => (
                            <tr
                              key={product.id}
                              /* Top-aligned, because the Amount cell carries a
                                 caption under its input and the others do not.
                                 Cells default to vertical-align: middle, so
                                 that one taller block centred itself and left
                                 its input sitting a few pixels above Rate and
                                 Quantity — the row read as if the figures were
                                 on different lines. */
                              className="hover:bg-slate-50 dark:bg-slate-900/60 transition-colors duration-150 [&>td]:align-top"
                            >
                              {/* Item Name - Only shown when this voucher posts inventory */}
                              {inventoryEnabled && (
                                <td className="px-3 py-2">
                                  <QuickAddGroup
                                    kind="item"
                                    disabled={isLocked}
                                    title="Item not in the list? Create one"
                                    onCreated={handleItemCreated(product.id)}
                                    // Seed the New Item modal with OCR-derived
                                    // fields from this line so the user doesn't retype.
                                    itemDefaultName={
                                      product.item_name || product.item_details || ""
                                    }
                                    itemDefaultGstRate={product.gst || ""}
                                    itemDefaultHsnCode={
                                      product.hsn_code || product.hsn || ""
                                    }
                                    className={`relative ${
                                      !product.item_id && !isLocked
                                        ? "ring-2 ring-rose-300 dark:ring-rose-800 rounded-md"
                                        : ""
                                    }`}
                                  >
                                    <SearchableDropdown
                                      triggerClassName="rounded-r-none"
                                      key={`item-${product.id}-${product.item_id}`}
                                      options={stockItemOptions}
                                      value={product.item_id || null}
                                      onChange={(itemId) =>
                                        handleItemNameSelect(index, itemId)
                                      }
                                      onClear={() => handleItemNameClear(index)}
                                      placeholder="Select item name..."
                                      searchPlaceholder="Type to search stock items..."
                                      optionLabelKey="name"
                                      optionValueKey="id"
                                      loading={mastersLoading}
                                      disabled={isLocked}
                                      renderOption={(stockItem) => (
                                        <div className="flex flex-col py-1">
                                          <div className="font-medium text-slate-900 dark:text-white">
                                            {stockItem.name}
                                          </div>
                                          {stockItem.alias !== "0" &&
                                            stockItem.alias && (
                                              <div className="text-xs text-blue-600">
                                                Alias: {stockItem.alias}
                                              </div>
                                            )}
                                        </div>
                                      )}
                                      className="item-name-dropdown"
                                    />
                                  </QuickAddGroup>
                                </td>
                              )}

                              {/* Item Details */}
                              <td className="px-3 py-2">
                                <textarea
                                  value={product.item_details}
                                  onChange={(e) =>
                                    handleProductChange(
                                      index,
                                      "item_details",
                                      e.target.value,
                                    )
                                  }
                                  placeholder="Enter item details..."
                                  disabled={isLocked}
                                  className={`${CONTROL_TEXTAREA} ${
                                    isLocked
                                      ? "bg-slate-100 dark:bg-slate-800 cursor-not-allowed opacity-60"
                                      : ""
                                  }`}
                                  rows={2}
                                />
                              </td>

                              {/* HSN / SAC */}
                              <td className="px-3 py-2">
                                <input
                                  type="text"
                                  value={product.hsn || ""}
                                  onChange={(e) =>
                                    handleProductChange(
                                      index,
                                      "hsn",
                                      e.target.value,
                                    )
                                  }
                                  placeholder="HSN"
                                  maxLength={16}
                                  disabled={isLocked}
                                  className={`${CONTROL} font-mono ${
                                    isLocked
                                      ? "bg-slate-100 dark:bg-slate-800 cursor-not-allowed opacity-60"
                                      : ""
                                  }`}
                                />
                              </td>

                              {/* Tax Ledger */}
                              <td className="px-3 py-2">
                                <QuickAddGroup
                                  kind="ledger"
                                  disabled={isLocked}
                                  ledgerDefaultParent="Purchase Accounts"
                                  ledgerTitle="Add New Purchase Ledger"
                                  title="Ledger not in the list? Create one"
                                  className={`relative ${
                                    !product.tax_ledger_id && !isLocked
                                      ? "ring-2 ring-rose-300 dark:ring-rose-800 rounded-md"
                                      : ""
                                  }`}
                                >
                                  <SearchableDropdown
                                    triggerClassName="rounded-r-none"
                                    options={taxLedgerOptions}
                                    value={product.tax_ledger_id || null}
                                    onChange={(taxLedgerId) =>
                                      handleTaxLedgerSelect(index, taxLedgerId)
                                    }
                                    onClear={() => handleTaxLedgerClear(index)}
                                    placeholder="Select purchase ledger..."
                                    searchPlaceholder="Type to search purchase ledgers..."
                                    optionLabelKey="name"
                                    optionValueKey="id"
                                    loading={taxLedgersLoading}
                                    disabled={isLocked}
                                    renderOption={(taxLedger) => (
                                      <div className="flex flex-col py-1">
                                        <div className="font-medium text-slate-900 dark:text-white">
                                          {taxLedger.name}
                                        </div>
                                      </div>
                                    )}
                                    className="tax-ledger-dropdown"
                                  />
                                </QuickAddGroup>
                              </td>

                              {/* Price */}
                              <td className="px-3 py-2">
                                <input
                                  type="number"
                                  value={product.price}
                                  onChange={(e) =>
                                    handleProductChange(
                                      index,
                                      "price",
                                      e.target.value,
                                    )
                                  }
                                  placeholder="0.00"
                                  disabled={isLocked}
                                  className={`${CONTROL_NUM} ${
                                    isLocked
                                      ? "bg-slate-100 dark:bg-slate-800 cursor-not-allowed opacity-60"
                                      : ""
                                  }`}
                                  min="0"
                                  step="0.01"
                                />
                              </td>

                              {/* Quantity */}
                              <td className="px-3 py-2">
                                <input
                                  type="number"
                                  value={product.quantity}
                                  onChange={(e) =>
                                    handleProductChange(
                                      index,
                                      "quantity",
                                      e.target.value,
                                    )
                                  }
                                  placeholder="0"
                                  disabled={isLocked}
                                  className={`${CONTROL_NUM} text-center ${
                                    isLocked
                                      ? "bg-slate-100 dark:bg-slate-800 cursor-not-allowed opacity-60"
                                      : ""
                                  }`}
                                  min="0"
                                  step="1"
                                />
                              </td>

                              {/* Unit (Nos, Kg, Pcs...). Already stored on
                                  the line and already sent to Tally — it
                                  was only never shown, so a misread unit
                                  could not be corrected here. */}
                              <td className="px-3 py-2">
                                <input
                                  type="text"
                                  list="tally-stock-units"
                                  value={product.unit || ""}
                                  onChange={(e) =>
                                    handleProductChange(
                                      index,
                                      "unit",
                                      e.target.value,
                                    )
                                  }
                                  placeholder="Nos"
                                  disabled={isLocked}
                                  className={`${CONTROL_NUM} text-center ${
                                    isLocked
                                      ? "bg-slate-100 dark:bg-slate-800 cursor-not-allowed opacity-60"
                                      : ""
                                  }`}
                                />
                              </td>

                              {/* Amount */}
                              <td className="px-3 py-2">
                                {/* Correction 16: with "Lines include GST"
                                    on, this box holds the taxable value
                                    and the gross moves to the caption
                                    below. The stored figure stays the
                                    gross the invoice printed — only the
                                    display is converted, and a typed
                                    value is converted back on its way in
                                    — so nothing is lost by flipping the
                                    switch twice. */}
                                <input
                                  type="number"
                                  value={(() => {
                                    const shown = taxBasis.inclusive
                                      ? grossToTaxable(product)
                                      : product.amount;
                                    return isForeign
                                      ? toInr(shown).toFixed(2)
                                      : shown;
                                  })()}
                                  onChange={(e) => {
                                    // Back through both conversions, in
                                    // reverse: rupees to the billing
                                    // currency, then taxable to gross.
                                    const typed = isForeign
                                      ? fromInr(e.target.value)
                                      : e.target.value;
                                    handleProductChange(
                                      index,
                                      "amount",
                                      taxBasis.inclusive
                                        ? taxableToGross(typed, product.gst)
                                        : typed,
                                    );
                                  }}
                                  placeholder="0.00"
                                  disabled={isLocked}
                                  className={`${CONTROL_NUM} ${
                                    isLocked
                                      ? "bg-slate-100 dark:bg-slate-800 cursor-not-allowed opacity-60"
                                      : ""
                                  }`}
                                  min="0"
                                  step="0.01"
                                />
                                {/* What this line is actually taxed on,
                                    shown only when it differs from the
                                    amount — a pre-tax discount, taxable
                                    freight or MRP pricing all move it,
                                    and the rollup was the only place
                                    that said so. */}
                                {/* The caption's height is reserved whether
                                    or not there is anything to say, so
                                    turning "Lines include GST" on fills
                                    this slot instead of growing the cell
                                    and pushing the amount box out from
                                    under the cursor. */}
                                <div className="mt-1 h-[13px] text-right text-[10px] leading-[13px] text-slate-500 dark:text-slate-400">
                                  {isForeign ? (
                                    /* Currency correction: the box is in
                                       rupees, so the figure the document
                                       printed is kept here or there
                                       would be nothing to check the
                                       bill against. */
                                    `${billingCur}${(parseFloat(product.amount) || 0).toFixed(2)}`
                                  ) : taxBasis.inclusive ? (
                                    `Gross ${cur}${(parseFloat(product.amount) || 0).toFixed(2)}`
                                  ) : (() => {
                                    const taxable = netOfTax(
                                      lineTaxableValue(
                                        netLineAmount(product),
                                        taxBasis.gross,
                                        taxBasis.base,
                                      ),
                                      product.gst,
                                      taxBasis.inclusive,
                                    );
                                    const amount = parseFloat(product.amount) || 0;
                                    if (!amount || Math.abs(taxable - amount) < 0.01)
                                      return null;
                                    return `Taxable ${cur}${taxable.toFixed(2)}`;
                                  })()}
                                </div>
                              </td>

                              {/* Line discount */}
                              <td className="px-3 py-2">
                                <input
                                  type="number"
                                  step="0.01"
                                  max="0"
                                  value={product.discount ?? ""}
                                  onChange={(e) =>
                                    handleProductChange(
                                      index,
                                      "discount",
                                      asDiscount(e.target.value),
                                    )
                                  }
                                  placeholder="0.00"
                                  disabled={isLocked}
                                  title="Comes off this line before GST is charged on it"
                                  className={`${CONTROL_NUM} ${
                                    isLocked
                                      ? "bg-slate-100 dark:bg-slate-800 cursor-not-allowed opacity-60"
                                      : ""
                                  }`}
                                />
                              </td>

                              {/* GST % */}
                              <td className="px-3 py-2">
                                <div
                                  className={`${
                                    !product.gst && !isLocked
                                      ? "ring-2 ring-rose-300 dark:ring-rose-800 rounded-md"
                                      : ""
                                  }`}
                                >
                                  <select
                                    value={product.gst || ""}
                                    onChange={(e) =>
                                      handleProductChange(
                                        index,
                                        "gst",
                                        e.target.value,
                                      )
                                    }
                                    disabled={isLocked}
                                    className={`${CONTROL_SELECT} text-center ${
                                      isLocked
                                        ? "bg-slate-100 dark:bg-slate-800 cursor-not-allowed opacity-60"
                                        : ""
                                    }`}
                                    style={CONTROL_SELECT_ARROW}
                                  >
                                    <option value="">Select GST</option>
                                    {gstRateOptionsFor(
                                      PRODUCT_GST_OPTIONS,
                                      product.gst,
                                      vendorForm.dateIssued,
                                    ).map((r) => (
                                      <option key={r} value={r}>
                                        {gstRateLabel(r)}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </td>

                              {/* Tax ledger column removed — the per-rate
                                  IGST/CGST/SGST breakdown is shown in the
                                  "Tax summary by rate" panel below. */}

                              {/* Actions */}
                              <td className="px-3 py-2 text-center">
                                {products.length > 1 && (
                                  <button
                                    onClick={() => removeProduct(index)}
                                    disabled={isLocked}
                                    className={`inline-flex items-center justify-center w-8 h-8 text-red-600 bg-red-100 rounded-full hover:bg-red-200 transition-colors ${
                                      isLocked
                                        ? "opacity-50 cursor-not-allowed bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                                        : ""
                                    }`}
                                    title={
                                      isConsolidated
                                        ? "Remove consolidated product"
                                        : "Remove Product"
                                    }
                                  >
                                    <svg
                                      className="w-4 h-4"
                                      fill="none"
                                      stroke="currentColor"
                                      viewBox="0 0 24 24"
                                    >
                                      <path
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        strokeWidth={2}
                                        d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                                      />
                                    </svg>
                                  </button>
                                )}
                                {isConsolidated && products.length === 1 && (
                                  <span className="text-xs text-blue-600 font-medium">
                                    Consolidated
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </HorizontalScrollArea>

                    {/* Products Summary */}
                    <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
                      <div className="flex justify-between items-center text-sm">
                        <span className="text-slate-600 dark:text-slate-400">
                          Total Items: {products.length}{" "}
                          {isConsolidated && (
                            <span className="text-blue-600 font-medium ml-2">
                              (Consolidated)
                            </span>
                          )}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          Subtotal: {cur}
                          {products
                            .reduce(
                              (sum, product) =>
                                sum + parseFloat(product.amount || 0),
                              0,
                            )
                            .toLocaleString("en-IN", {
                              minimumFractionDigits: 2,
                            })}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Totals.
                  This one block replaces what used to be two sections —
                  "GST Items" and "Adjustments" — plus a read-only
                  summary underneath them. The same six or seven figures
                  appeared three times on the screen, each time in a
                  different shape, and the operator had to hold them in
                  their head to see whether they agreed.
                  Here each figure appears once, carrying the ledger it
                  will post to, in the order a printed voucher reads. */}
              <div className="px-5 py-5 border-b border-slate-200 dark:border-slate-800">
                {(() => {
                  // Currency correction: converted here, so every figure
                  // in this panel is in rupees at once rather than each
                  // call site remembering to do it.
                  const money = (v) => toInr(v).toFixed(2);
                  const interState = isInterStateSupply;

                  const subtotal = products.reduce(
                    (sum, p) => sum + (parseFloat(p.amount) || 0),
                    0,
                  );
                  // Summed over every line, not over the rate buckets.
                  // ``taxRateRollup`` drops any line whose GST rate is
                  // not set yet, so taking the sub-total from it made
                  // such a line vanish from the sub-total entirely the
                  // moment the inclusive switch was turned on — not
                  // just its tax, its whole amount. A line with no rate
                  // is simply taxed at nothing, so netOfTax returns it
                  // unchanged.
                  const taxable = products.reduce(
                    (sum, p) =>
                      sum +
                      netOfTax(
                        lineTaxableValue(
                          netLineAmount(p),
                          taxBasis.gross,
                          taxBasis.base,
                        ),
                        p.gst,
                        taxBasis.inclusive,
                      ),
                    0,
                  );

                  const rated = taxRateRollup.filter(
                    (b) => Number(b.rate) > 0,
                  );

                  const unmapped = rated
                    .filter((b) =>
                      interState
                        ? !b.igst_ledger_id
                        : !b.cgst_ledger_id || !b.sgst_ledger_id,
                    )
                    .map((b) => `${Number(b.rate)}%`);

                  const ADJUSTMENTS = [
                    {
                      key: "cess",
                      label: "Cess",
                      ledgerId: billSummaryForm.cessLedgerId,
                      onSelect: handleCessLedgerSelect,
                      onClear: handleCessLedgerClear,
                      placeholder: "Cess ledger",
                      needsLedger: isCessLedgerRequired(),
                    },
                    {
                      key: "discount",
                      label: "Discount",
                      taxBase: "discount",
                      ledgerId: billSummaryForm.discountLedgerId,
                      onSelect: handleDiscountLedgerSelect,
                      onClear: handleDiscountLedgerClear,
                      placeholder: "Discount ledger",
                      needsLedger:
                        parseFloat(billSummaryForm.discount || 0) !== 0 &&
                        !billSummaryForm.discountLedgerId &&
                        !isLocked,
                    },
                    {
                      key: "freight",
                      label: "Freight / delivery",
                      taxBase: "freight",
                      ledgerId: billSummaryForm.freightLedgerId,
                      onSelect: handleFreightLedgerSelect,
                      onClear: handleFreightLedgerClear,
                      placeholder: "Freight ledger",
                      needsLedger: isFreightLedgerRequired(),
                    },
                    {
                      key: "round_off",
                      label: "Round off",
                      ledgerId: billSummaryForm.roundOffLedgerId,
                      onSelect: handleRoundOffLedgerSelect,
                      onClear: handleRoundOffLedgerClear,
                      placeholder: "Round-off ledger",
                      needsLedger:
                        parseFloat(billSummaryForm.round_off || 0) !== 0 &&
                        !billSummaryForm.roundOffLedgerId &&
                        !isLocked,
                    },
                  ];

                  // A row with no amount is not part of this bill, so it
                  // shows as an "add" link instead of four empty
                  // controls. Every bill used to carry all four whether
                  // it had them or not.
                  const used = ADJUSTMENTS.filter(
                    (r) =>
                      parseFloat(billSummaryForm[r.key] || 0) !== 0 ||
                      openAdjustments.includes(r.key),
                  );
                  const unused = ADJUSTMENTS.filter(
                    (r) => !used.includes(r),
                  );
                  // One adjustment row. Pulled out of the map so the
                  // pre-tax ones can be rendered above the tax lines
                  // and the rest below, from the same definition.
                  const adjustmentLine = (row) => (
                        <TotalLine
                          key={row.key}
                          label={row.label}
                          // The toggle sits under the ledger: this column
                          // is narrow so the warning fits beside it.
                          control={
                            <>
                              {ledgerPick(row)}
                              {row.taxBase === "discount" ? (
                                <TaxBaseToggle
                                  value={billSummaryForm.discountBeforeTax}
                                  disabled={isLocked}
                                  beforeTitle="Discount comes off the sub-total, then GST is charged on what is left"
                                  afterTitle="GST is charged on the full sub-total, then the discount comes off the total"
                                  onChange={(v) => {
                                    setBillSummaryForm((prev) => ({
                                      ...prev,
                                      discountBeforeTax: v,
                                    }));
                                    setProducts((prev) =>
                                      applyLineTaxes(prev, {
                                        discountBeforeTax: v,
                                      }),
                                    );
                                  }}
                                />
                              ) : row.taxBase === "freight" ? (
                                <TaxBaseToggle
                                  value={billSummaryForm.freightTaxable}
                                  disabled={isLocked}
                                  beforeTitle="Freight is part of the value GST is charged on"
                                  afterTitle="Freight is added to the total after GST"
                                  onChange={(v) => {
                                    setBillSummaryForm((prev) => ({
                                      ...prev,
                                      freightTaxable: v,
                                    }));
                                    setProducts((prev) =>
                                      applyLineTaxes(prev, { freightTaxable: v }),
                                    );
                                  }}
                                />
                              ) : row.key === "round_off" &&
                                !isLocked &&
                                billTotalMatch.hasBillValue &&
                                !billTotalMatch.isMatch ? (
                                <button
                                  type="button"
                                  onClick={handleAutoFillRoundOff}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 ring-1 ring-amber-200 dark:ring-amber-900/60 hover:bg-amber-100 cursor-pointer"
                                  title={`Auto-fill so the total matches the bill (${showCur}${toInr(billTotalMatch.billTotal).toFixed(2)})`}
                                >
                                  Auto-fill
                                </button>
                              ) : null}
                            </>
                          }
                          // Clearing the figure AND the ledger is what
                          // "remove" has to mean here: a row is on the
                          // bill because it carries an amount, so
                          // closing it without zeroing would leave the
                          // amount in the voucher but off the screen.
                          onRemove={
                            isLocked
                              ? undefined
                              : () => {
                                  handleBillSummaryChange(row.key, 0);
                                  row.onClear?.();
                                  setOpenAdjustments((prev) =>
                                    prev.filter((k) => k !== row.key),
                                  );
                                }
                          }
                          removeTitle={`Remove ${row.label}`}
                          amount={
                            <input
                              type="number"
                              step="0.01"
                              value={billSummaryForm[row.key]}
                              onChange={(e) =>
                                handleBillSummaryChange(row.key, e.target.value)
                              }
                              placeholder="0.00"
                              disabled={isLocked}
                              className={TOTALS_AMOUNT}
                            />
                          }
                        />
                  );

                  // A discount taken before GST, or freight that is
                  // taxed, belongs ABOVE the tax lines — that is what
                  // 'Before GST' means, and showing them underneath
                  // said the opposite of the label beside them.
                  const preTax = used.filter(
                    (r) =>
                      (r.key === "discount" &&
                        billSummaryForm.discountBeforeTax) ||
                      (r.key === "freight" &&
                        billSummaryForm.freightTaxable),
                  );
                  const postTax = used.filter(
                    (r) => !preTax.includes(r),
                  );


                  const ledgerPick = (row) => (
                    <div className="min-w-0">
                    <QuickAddGroup
                      kind="ledger"
                      disabled={isLocked}
                      title="Ledger not in the list? Create one"
                      className={
                        row.needsLedger
                          ? "ring-2 ring-rose-300 dark:ring-rose-800 rounded-md"
                          : ""
                      }
                    >
                      <SearchableDropdown
                        options={discountLedgerOptions}
                        value={row.ledgerId || null}
                        onChange={row.onSelect}
                        onClear={row.onClear}
                        placeholder={row.placeholder}
                        searchPlaceholder="Search ledgers…"
                        optionLabelKey="name"
                        optionValueKey="id"
                        loading={purchaseLedgersLoading || expenseLedgersLoading}
                        disabled={isLocked}
                        size="sm"
                        triggerClassName="rounded-r-none"
                      />
                    </QuickAddGroup>
                    <SuggestionChip
                      suggestion={suggestionFor(suggestions, row)}
                      filled={!!row.ledgerId}
                      disabled={isLocked}
                      onApply={(s) => row.onSelect(s.value)}
                    />
                    </div>
                  );

                  // One GST group now holds CGST, SGST and IGST, so
                  // every head is picked from the same list and an IGST
                  // amount could be filed on a ledger named "CGST". The
                  // matching names come first, and a pick that plainly
                  // contradicts its head says so — without removing an
                  // option or blocking the save, because an
                  // organisation may name its ledgers anything.
                  const taxPick = (bucket, taxType, options) => {
                    const mismatch = headMismatch(
                      options,
                      bucket[`${taxType}_ledger_id`] || null,
                      taxType,
                    );
                    return (
                      <div className="min-w-0">
                        <SearchableDropdown
                          options={headFirst(options, taxType)}
                          value={bucket[`${taxType}_ledger_id`] || null}
                          onChange={(id) =>
                            handleSummaryTaxLedgerChange(bucket.rate, taxType, id)
                          }
                          onClear={() =>
                            handleSummaryTaxLedgerChange(bucket.rate, taxType, null)
                          }
                          placeholder={`${taxType.toUpperCase()} ledger`}
                          searchPlaceholder={`Search ${taxType.toUpperCase()} ledgers…`}
                          optionLabelKey="name"
                          optionValueKey="id"
                          disabled={isLocked}
                          size="sm"
                        />
                        {mismatch && (
                          <span className="block mt-0.5 text-[10px] text-amber-600 dark:text-amber-400">
                            {mismatch}
                          </span>
                        )}
                      </div>
                    );
                  };

                  // Reverse charge: the liability row that mirrors a
                  // GST row.
                  //
                  // The server has always built these at sync time and
                  // picked the ledger itself, so turning the switch on
                  // changed nothing on screen and which account the
                  // debt landed in was not the operator's call. Here
                  // the row appears the moment the switch goes on,
                  // carries the same figure by definition, and the
                  // ledger is a dropdown.
                  //
                  // One ledger per tax head rather than per rate: CGST
                  // and SGST are owed to different governments, but
                  // 18% CGST and 5% CGST are owed to the same one.
                  const rcmPick = (taxType) => (
                    <SearchableDropdown
                      options={rcmLedgerOptions}
                      value={rcmLedgerIds[taxType] || null}
                      onChange={(id) =>
                        setRcmLedgerIds((prev) => ({ ...prev, [taxType]: id }))
                      }
                      onClear={() =>
                        setRcmLedgerIds((prev) => ({ ...prev, [taxType]: null }))
                      }
                      placeholder={`${taxType.toUpperCase()} RCM ledger`}
                      searchPlaceholder="Search RCM payable ledgers…"
                      optionLabelKey="name"
                      optionValueKey="id"
                      disabled={isLocked}
                      size="sm"
                    />
                  );

                  const rcmLine = (bucket, taxType) =>
                    vendorForm.reverseCharge &&
                    Number(bucket[taxType] || 0) !== 0 ? (
                      <TotalLine
                        key={`rcm-${taxType}-${bucket.rate}`}
                        label={`${taxType.toUpperCase()} RCM`}
                        rate="payable — reverse charge"
                        cur={showCur}
                        control={rcmPick(taxType)}
                        value={Number(bucket[taxType] || 0).toFixed(2)}
                      />
                    ) : null;

                  const diff = billTotalMatch.diff;
                  const agrees = billTotalMatch.isMatch;

                  return (
                    <div className="flex flex-wrap items-start justify-end gap-4">
                      {/* The column that was blank on every voucher. */}
                      {/* Corrections 6 and 8: the voucher's warnings
                          live here, in the column that was blank on
                          every voucher, rather than under the party
                          where they pushed the bill down the page.
                          Renders nothing when there is nothing to
                          say. */}
                      <div className="min-w-0 flex-1 basis-64 empty:hidden">
                        <VoucherNotices
                          billGst={analysedData?.from?.gst_number}
                          tallyGst={vendorForm.selectedVendor?.gst_in}
                          partyLabel="vendor"
                          source="invoice"
                        />
                      </div>
                      <div className="min-w-0 grow-[3] basis-[430px] max-w-[480px]">
                        <TotalLine
                          label="Sub Total"
                          note={`${products.length} item${products.length === 1 ? "" : "s"}`}
                          cur={showCur}
                          value={money(subtotal)}
                        />

                        {totalLineDiscount(products) > 0 && (
                          <TotalLine
                            label="Line discounts"
                            note="already off each line"
                            cur={showCur}
                            value={`-${money(totalLineDiscount(products))}`}
                          />
                        )}

                        {/* Anything taken before GST is applied comes
                            first, then the value GST is actually worked
                            out on, then the tax. Read in that order the
                            stack proves its own arithmetic; the pre-tax
                            discount used to sit below the tax lines,
                            which said the opposite of its own label. */}
                        {preTax.map(adjustmentLine)}

                        {/* Only on a mixed-rate bill, and only when it
                            differs from the sub-total. On a single-rate
                            bill the tax rows below already say what
                            they were charged on, so this would be the
                            same figure a third time. */}
                        {rated.length > 1 &&
                          (preTax.length > 0 ||
                            billSummaryForm.linesIncludeGst) && (
                          <TotalLine
                            label="Taxable value"
                            note="what GST is charged on"
                            cur={showCur}
                            value={money(taxable)}
                          />
                        )}

                        {rated.length === 0 && (
                          <TotalLine
                            label="GST"
                            note="no taxable lines"
                            cur={showCur}
                            value="0.00"
                          />
                        )}

                      {/* Which heads this bill carries. Extraction
                          guesses from the figures and gets it wrong on
                          a bill that prints CGST and SGST; this is how
                          the operator says so. */}
                      <div className="mb-2 flex flex-wrap items-center justify-end gap-1.5 text-[11px]">
                        <SwitchPill
                          label="Input not eligible"
                          title="The GST on this bill cannot be claimed as input credit."
                        >
                          <Switch
                            value={vendorForm.inputNotEligible}
                            onChange={() =>
                              handleFormChange(
                                "inputNotEligible",
                                !vendorForm.inputNotEligible,
                              )
                            }
                            disabled={isLocked}
                            activeClass="bg-blue-600"
                          />
                        </SwitchPill>
                        <span className="text-slate-500 dark:text-slate-400">
                          GST heads
                        </span>
                        {[
                          { id: "CGST_SGST", label: "CGST + SGST" },
                          { id: "IGST", label: "IGST" },
                        ].map((opt) => {
                          const active =
                            opt.id === (isInterStateSupply ? "IGST" : "CGST_SGST");
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={isLocked}
                              onClick={() => handleGstHeadChange(opt.id)}
                              className={`px-2 py-0.5 rounded-md font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                                active
                                  ? "bg-blue-600 text-white"
                                  : "text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                        {rated.map((b) =>
                          interState ? (
                            <React.Fragment key={`igst-${b.rate}`}>
                            <TotalLine
                              label="IGST"
                              rate={`${Number(b.rate)}% on ${showCur}${toInr(b.taxable || 0).toFixed(2)}`}
                              cur={showCur}
                              onRemove={isLocked ? undefined : () => handleRemoveGstRate(b.rate)}
                              removeTitle={`Remove the ${Number(b.rate)}% IGST row`}
                              control={taxPick(b, "igst", igstLedgerOptions)}
                              amount={
                                <EditableTaxAmount
                                  value={toInr(b.igst || 0)}
                                  disabled={isLocked}
                                  onCommit={(v) =>
                                    handleSummaryTaxAmountChange(
                                      b.rate,
                                      "igst",
                                      fromInr(v),
                                    )
                                  }
                                />
                              }
                            />
                            {rcmLine(b, "igst")}
                            </React.Fragment>
                          ) : (
                            <React.Fragment key={`gst-${b.rate}`}>
                              <TotalLine
                                label="CGST"
                                rate={`${Number(b.rate)}% on ${showCur}${toInr(b.taxable || 0).toFixed(2)}`}
                                cur={showCur}
                                onRemove={isLocked ? undefined : () => handleRemoveGstRate(b.rate)}
                                removeTitle={`Remove the ${Number(b.rate)}% CGST and SGST rows`}
                                control={taxPick(b, "cgst", cgstLedgerOptions)}
                                amount={
                                  <EditableTaxAmount
                                    value={toInr(b.cgst || 0)}
                                    disabled={isLocked}
                                    onCommit={(v) =>
                                      handleSummaryTaxAmountChange(
                                        b.rate,
                                        "cgst",
                                        fromInr(v),
                                      )
                                    }
                                  />
                                }
                              />
                              <TotalLine
                                label="SGST"
                                rate={`${Number(b.rate)}% on ${showCur}${toInr(b.taxable || 0).toFixed(2)}`}
                                cur={showCur}
                                control={taxPick(b, "sgst", sgstLedgerOptions)}
                                amount={
                                  <EditableTaxAmount
                                    value={toInr(b.sgst || 0)}
                                    disabled={isLocked}
                                    onCommit={(v) =>
                                      handleSummaryTaxAmountChange(
                                        b.rate,
                                        "sgst",
                                        fromInr(v),
                                      )
                                    }
                                  />
                                }
                              />
                              {rcmLine(b, "cgst")}
                              {rcmLine(b, "sgst")}
                            </React.Fragment>
                          ),
                        )}

                        {postTax.map(adjustmentLine)}

                        {/* Correction 17: the GST heads join the
                            adjustment "+" links, so a bill whose tax the
                            extractor missed can be completed here
                            instead of line by line. */}
                        {!isLocked && (
                          <div className="flex flex-wrap gap-2 py-2">
                            {rated.length === 0 &&
                              [
                                { head: "CGST_SGST", label: "+ CGST", title: "Add CGST and SGST at 18%" },
                                { head: "CGST_SGST", label: "+ SGST", title: "Add CGST and SGST at 18%" },
                                { head: "IGST", label: "+ IGST", title: "Add IGST at 18%" },
                              ].map((opt) => (
                                <button
                                  key={opt.label}
                                  type="button"
                                  title={opt.title}
                                  onClick={() => handleAddGstHead(opt.head)}
                                  className="text-[11.5px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                                >
                                  {opt.label}
                                </button>
                              ))}
                            {unused.map((row) => (
                              <button
                                key={row.key}
                                type="button"
                                onClick={() =>
                                  setOpenAdjustments((prev) => [...prev, row.key])
                                }
                                className="text-[11.5px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                              >
                                + {row.label}
                              </button>
                            ))}
                          </div>
                        )}

                        <TotalLine
                          grand
                          label="Total"
                          cur={showCur}
                          value={money(billSummaryForm.total)}
                        />

                        {billTotalMatch.hasBillValue && (
                          <>
                            <TotalLine
                              compare
                              label="Printed on the bill"
                              cur={showCur}
                              value={toInr(billTotalMatch.billTotal).toFixed(2)}
                            />
                            <TotalLine
                              compare
                              label="Difference"
                              cur={agrees ? "" : cur}
                              tone={agrees ? "ok" : "bad"}
                              value={
                                agrees
                                  ? "none — matches the bill"
                                  : `${diff > 0 ? "+" : "−"}${Math.abs(diff).toFixed(2)}`
                              }
                            />
                          </>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Notes Section */}
              <div className="p-5">
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <label className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-700 dark:text-slate-300">
                      Notes
                    </label>
                  </div>
                  <textarea
                    value={
                      notes ||
                      `Bill from ${
                        vendorForm.selectedVendor?.name ||
                        analysedData?.from?.name ||
                        tallyAnalysedData?.vendor_name ||
                        "Vendor"
                      } entered via Billmunshi ${
                        window.location.origin
                      }/tally/vendor-bill/${billId}\n\n`
                    }
                    onChange={(e) => setNotes(e.target.value)}
                    disabled={isLocked}
                    className={`${CONTROL_TEXTAREA} h-24 ${
                      isLocked
                        ? "bg-slate-100 dark:bg-slate-800 cursor-not-allowed opacity-60"
                        : ""
                    }`}
                    placeholder="Add notes or comments..."
                    rows={4}
                  />
                </div>
              </div>

            {/* Approval. Renders nothing unless the workspace has
                require_bill_approval on, so this is invisible by default. */}
            <div className="mt-3">
              <ApprovalPanel
                organizationId={selectedOrganization?.id}
                billId={billId}
              />
            </div>

      </BillRecordLayout>


      <CurrencyPanel
        open={isCurrencyOpen}
        onClose={() => setIsCurrencyOpen(false)}
        organizationId={selectedOrganization?.id}
        billId={billId}
        currency={tallyAnalysedData?.currency}
        exchangeRate={tallyAnalysedData?.exchange_rate}
        exchangeRateSource={tallyAnalysedData?.exchange_rate_source}
        exchangeRateReference={tallyAnalysedData?.exchange_rate_reference}
        exchangeRateAt={tallyAnalysedData?.exchange_rate_at}
        disabled={isLocked}
        onChanged={() => refetch()}
      />

      <ActivityPanel
        open={isActivityOpen}
        onClose={() => setIsActivityOpen(false)}
        organizationId={selectedOrganization?.id}
        billId={billId}
      />

      {/* Fullscreen Modal */}
      {isFullscreen && billInfo?.file && (
        <div
          className={BACKDROP_VIEWER}
          onClick={(e) => {
            // Close fullscreen when clicking on the background overlay
            if (e.target === e.currentTarget) {
              toggleFullscreen();
            }
          }}
        >
          <div className="relative w-full h-full flex flex-col">
            {/* Fullscreen Header - Fixed */}
            <div
              className="flex items-center justify-between px-6 py-4 bg-black/70 backdrop-blur-sm flex-shrink-0 z-10"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-4">
                <h3 className="text-white text-lg font-medium">
                  Bill Document -{" "}
                  {billInfo.bill_munshi_name ||
                    analysedData.invoiceNumber ||
                    "Unknown"}
                </h3>
                {!isPDF(billInfo.file) && (
                  <div className="flex items-center gap-2 bg-white/10 rounded-lg px-3 py-2 backdrop-blur-sm">
                    <button
                      onClick={handleZoomOut}
                      className="p-1.5 rounded text-white hover:bg-white/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      title="Zoom Out (Ctrl + -)"
                      disabled={zoomLevel <= 0.25}
                    >
                      <svg
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM13 10H7"
                        />
                      </svg>
                    </button>
                    <span className="text-white text-sm font-medium min-w-[45px] text-center">
                      {Math.round(zoomLevel * 100)}%
                    </span>
                    <button
                      onClick={handleZoomIn}
                      className="p-1.5 rounded text-white hover:bg-white/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      title="Zoom In (Ctrl + +)"
                      disabled={zoomLevel >= 3}
                    >
                      <svg
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7"
                        />
                      </svg>
                    </button>
                    <button
                      onClick={handleResetZoom}
                      className="p-1.5 rounded text-white hover:bg-white/20 transition-colors"
                      title="Reset Zoom (Ctrl + 0)"
                    >
                      <svg
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                        />
                      </svg>
                    </button>
                  </div>
                )}
              </div>
              <button
                onClick={toggleFullscreen}
                className="p-3 rounded-lg bg-red-600 hover:bg-red-700 text-white transition-all duration-200 flex items-center gap-2 shadow-lg hover:shadow-xl hover:scale-105"
                title="Close Fullscreen (Esc or click outside)"
              >
                <svg
                  className="w-5 h-5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
                <span className="text-sm font-medium">Close</span>
              </button>
            </div>

            {/* Fullscreen Content - Scrollable */}
            <div
              className="flex-1 overflow-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {isPDF(billInfo.file) ? (
                <iframe
                  src={billInfo.file}
                  className="w-full h-full border-0"
                  title="Bill PDF Document - Fullscreen"
                />
              ) : (
                <div
                  className="w-full h-full p-8"
                  style={{
                    cursor: zoomLevel > 1 ? "move" : "default",
                    minHeight: "100%",
                    display: "flex",
                    alignItems: zoomLevel <= 1 ? "center" : "flex-start",
                    justifyContent: zoomLevel <= 1 ? "center" : "flex-start",
                  }}
                >
                  <img
                    src={billInfo.file}
                    alt="Bill Document - Fullscreen"
                    className="rounded-lg shadow-2xl transition-transform duration-200 select-none"
                    style={{
                      width: zoomLevel <= 1 ? "auto" : `${zoomLevel * 100}%`,
                      height: zoomLevel <= 1 ? "100%" : "auto",
                      maxWidth: zoomLevel <= 1 ? "100%" : "none",
                      maxHeight: zoomLevel <= 1 ? "100%" : "none",
                      objectFit: "contain",
                    }}
                    draggable="false"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={isTrashOpen}
        onClose={() => setIsTrashOpen(false)}
        onConfirm={handleTrashBill}
        isLoading={isTrashing}
        title="Move this voucher to Trash?"
        message="Kept in Trash — you can restore it or delete it permanently."
        confirmText="Move to Trash"
        variant="danger"
      />
    </div>
  );
};

export default TallyVendorBillDetail;
