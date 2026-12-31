import React, { useState, useEffect, useMemo, useRef } from "react";
import useUnsavedGuard from "@/components/bills/UnsavedGuard";
import { useBillWarnings } from "@/components/bills/BillWarnings";
import ActivityPanel from "@/components/bills/ActivityPanel";
import ApprovalPanel from "@/components/bills/ApprovalPanel";
import BillRecordLayout from "@/components/bills/BillRecordLayout";
import MoveVoucherMenu from "@/components/bills/MoveVoucherMenu";
import SuggestionChip, { suggestionFor } from "@/components/bills/SuggestionChip";
import VoucherNotices from "@/components/bills/VoucherNotices";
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
import { useQuery } from "@tanstack/react-query";
import { Icon } from "@iconify/react";
import { apiFetch } from "@/utils/apiClient";
import { currencySymbol } from "@/utils/currency";
import { useForexRates, useSetBillCurrency } from "@/services/forexService";
import SearchableDropdown from "@/components/ui/SearchableDropdown";
import ApplyLedgerToAll from "@/components/ui/ApplyLedgerToAll";
import Switch from "@/components/ui/Switch";
import useMobileMenu from "@/hooks/useMobileMenu";
import useSidebar from "@/hooks/useSidebar";
import {
  useGetTallyPaymentVoucherDetails,
  useVerifyTallyPaymentVoucher,
  useSyncTallyPaymentVoucher,

  useMoveTallyPaymentVouchers,} from "@/services/tally/tallyPaymentVoucherService";
import {
  useGetTallyVendorLedgers,
  useGetTallyTdsLedgers,
  useGetTallyGstLedgers,
  useGetTallyPurchaseExpenseLedgers,
  useGetTallyRcmLedgers,
} from "@/services/tally/tallyApiService";
import { useSelector } from "react-redux";
import Loading from "@/components/Loading";
import { globalToast } from "@/utils/toast";
import { extractErrorData, extractErrorMessage } from "@/utils/apiErrorHandler";
import { findVendorOption } from "@/utils/vendorMatch";
import { toDateInputValue, todayInputValue } from "@/utils/dateInput";
import { TDS_TCS_RATES, sidedAmount, tdsTcsBase } from "@/utils/tdsTcs";
import { QuickAddGroup } from "@/components/tally/QuickAddMaster";
import { tallySyncWithMastersGuard } from "@/utils/tallySyncGuard";
import useUnsavedEdits from "@/hooks/useUnsavedEdits";
import { BACKDROP_VIEWER, BADGE, BTN_PRIMARY, BTN_SECONDARY, BTN_SOFT, CONTROL, CONTROL_NUM, CONTROL_SELECT, CONTROL_SELECT_ARROW, CONTROL_TEXTAREA, CONTROL_VALIDATED } from "@/constants/ui";
import {
  GST_RATE_PERCENTS,
  gstRateLabel,
  gstRateOptionsFor,
} from "@/constants/gstRates";
import { useDeleteTallyPaymentVoucher } from "@/services/tally/tallyPaymentVoucherService";
import ConfirmDialog from "@/components/modals/ConfirmDialog";

// One shared "nothing here yet" object. A fresh `{}` on every render looks
// like new data to the effect that fills the form, and it refills over
// whatever the user has picked.
const EMPTY_DATA = {};

// A GST row the reverse-charge mirror created. The server marks these
// the same way (``RCM <source rate>``) so both sides agree on which
// rows are liability rows and which are input.
const RCM_RATE_PREFIX = "RCM";
const isRcmLine = (line) => String(line?.rate || "").startsWith(RCM_RATE_PREFIX);

/** Sum of every Credit/Debit item amount — the taxable base for the GST rows. */
const sumItemAmounts = (items) =>
  (items || []).reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0);

/**
 * The share of the subtotal a single GST row posts. A CGST or SGST row
 * carries the combined slab, so those halve; IGST takes the whole slab.
 */
const effectiveGstRate = (line) => {
  const match = String(line?.rate || "").match(/([\d.]+)/);
  const rate = match ? Number(match[1]) : 0;
  if (!rate) return 0;
  return line.tax_type === "IGST" ? rate / 100 : rate / 200;
};


// Client Correction 49: always show amounts with both paise digits
// (62816.10, not 62816.1). Falls back when the value isn't numeric.
const toMoneyString = (value, fallback) => {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n.toFixed(2) : fallback;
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
 * passing the parsed numeric string to the parent.
 *
 * Mirrors the helper used in the tally vendor-bill detail page so both
 * pages have identical typing UX.
 */
const EditableTaxAmount = ({ value, disabled, onCommit, className = "" }) => {
  const formatted = Number(value || 0).toFixed(2);
  const [draft, setDraft] = useState(formatted);
  const [focused, setFocused] = useState(false);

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
      className={
        className ||
        "w-full px-2 py-1.5 text-xs font-mono text-right bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 hover:border-slate-300 disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
      }
    />
  );
};

const TallyPaymentVoucherDetail = () => {
  const [mobileMenu, setMobileMenu] = useMobileMenu();
  const [collapsed, setMenuCollapsed] = useSidebar();
  const navigate = useNavigate();
  const [isActivityOpen, setIsActivityOpen] = useState(false);
  // Which tab of the record is showing, and whether the scan pane is
  // open. Both are view state only.
  const [scanOpen, setScanOpen] = useState(true);
  const [isCurrencyOpen, setIsCurrencyOpen] = useState(false);
  const { id: billId } = useParams();
  const { selectedOrganization } = useSelector((state) => state.auth);

  // Changing the currency goes through the forex endpoint, not the
  // verify payload: that endpoint is what freezes the rate the voucher
  // posts at.
  const { data: forexData } = useForexRates(selectedOrganization?.id, {
    enabled: Boolean(selectedOrganization?.id),
  });
  const { mutateAsync: setBillCurrency, isPending: currencySaving } =
    useSetBillCurrency(selectedOrganization?.id, billId);
  const currencyOptions = forexData?.currencies?.length
    ? forexData.currencies
    : [{ code: "INR", label: "Indian Rupee" }];

  // Form state for bill information
  const [billForm, setBillForm] = useState({
    billNumber: "",
    billDate: "",
    voucherDate: "",
    dueDate: "",
    vendorName: "",
    companyId: "",
    totalAmount: "",
    selectedVendor: null,
    vendorGST: "",
    // Payment Mode — the Bank/Cash ledger the payment is actually made
    // through (Correction 26). Distinct from `selectedVendor` above,
    // which is now a plain vendor identification picker.
    selectedPaymentMode: null,
    paymentModeName: "",
  });

  // State for managing expense items
  const [expenseItems, setExpenseItems] = useState([]);

  // Ledger chosen in the column header for "Apply all"
  const [bulkLedgerId, setBulkLedgerId] = useState(null);

  // State for consolidate toggle.
  //
  // Correction 28: payment vouchers default to NOT consolidated. This file was
  // copied from the journal-entry page, where the product requirement is the
  // opposite (Correction 6), and the default came along with it.
  const [isConsolidated, setIsConsolidated] = useState(false);
  // Line amounts that already hold their GST — MRP pricing on a retail
  // or pharmacy document. Off unless the bill says otherwise, exactly
  // as on the purchase and sales vouchers.
  const [linesIncludeGst, setLinesIncludeGst] = useState(false);

  // Reverse charge. The server owns the arithmetic — it mirrors each
  // input GST line into a liability line against the RCM payable
  // ledger — so this is only the switch and what it shows.
  const [isReverseCharge, setIsReverseCharge] = useState(false);
  const [inputNotEligible, setInputNotEligible] = useState(false);

  // Rows as they were before the last "consolidate ON", so switching back OFF
  // restores exactly what the user was looking at. Needed because a payment
  // voucher often has no backend-built ``products`` array to fall back to.
  const preConsolidateRowsRef = useRef(null);

  // Form state for tax summary.
  //
  // Tax is deducted at source on a payment voucher: the payer withholds TDS
  // and settles the rest. The amount, its ledger and its Dr/Cr side are all
  // posted to Tally as their own ledger line, so all three are editable here.
  const [taxSummaryForm, setTaxSummaryForm] = useState({
    igst: "",
    cgst: "",
    sgst: "",
    tds: "",
    // The rate (%) behind the amount, chosen from the dropdown. Not a
    // backend field — it is re-derived on load from tds / subtotal, so a
    // rate that doesn't reproduce the stored amount is simply not claimed.
    tdsRate: 0,
    // "TDS" or "TCS". A voucher has one of the two; the amount, rate,
    // ledger and side of either sit in the ``tds*`` keys.
    tdsType: "TDS",
    igstLedgerId: null,
    cgstLedgerId: null,
    sgstLedgerId: null,
    tdsLedgerId: null,
    igstDebitCredit: "debit",
    cgstDebitCredit: "debit",
    sgstDebitCredit: "debit",
    // Withholding reduces what leaves the bank, so the default side is the
    // credit one; the stored side always wins over this on load.
    tdsDebitCredit: "credit",
    vendorDebitCredit: "credit",
    vendorAmount: "",
    other_adjustment: "0.00",
    other_adjustment_debit_or_credit: "debit",
    other_adjustment_taxes: null,
    round_off: "0.00",
    round_off_debit_or_credit: "debit",
    round_off_taxes: null,
  });

  // Multi-rate GST entries for Journal voucher. Each item:
  //   { id, rate: "18%", tax_type: "CGST"|"SGST"|"IGST",
  //     amount: "4500.00", ledger_id: <uuid|null>,
  //     debit_or_credit: "debit"|"credit" }
  // Replaces the old single CGST/SGST/IGST rows. Hydrated from
  // ``analyzed_bill.gst_lines`` and sent back in the verify payload.
  const [gstLines, setGstLines] = useState([]);

  // State for notes
  const [notes, setNotes] = useState("");

  // State for date validation errors
  const [dateErrors, setDateErrors] = useState({
    billDate: "",
    voucherDate: "",
    dueDate: "",
  });

  // State for image zoom and viewing
  const [zoomLevel, setZoomLevel] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // State for verification loading
  const verifyInFlightRef = useRef(false);
  const syncInFlightRef = useRef(false);
  // Goes up by one after each successful save, to refill the form with what
  // the server stored even when the saved bill came back unchanged.
  const [savedCount, setSavedCount] = useState(0);
  // Sync posts the SAVED bill, so it has to know about edits made since.
  const { hasEdits, reset: resetEdits } = useUnsavedEdits(() =>
    transformToVerifyFormat(),
  );
  const [isVerifying, setIsVerifying] = useState(false);

  // State for error alert
  const [errorAlert, setErrorAlert] = useState({
    show: false,
    message: "",
    details: "",
  });

  // State to track if user manually cleared vendor selection
  const [vendorManuallyCleared, setVendorManuallyCleared] = useState(false);
  // Same guard for the Payment Mode dropdown (Correction 26) — mirrors
  // the vendor-clear pattern so hydration never fights a manual clear.
  const [paymentModeManuallyCleared, setPaymentModeManuallyCleared] =
    useState(false);

  // State for sync operation
  const [isSyncing, setIsSyncing] = useState(false);

  // Fetch payment voucher details
  const {
    data: expenseBillData,
    error,
    isLoading,
    // `isLoading` is `isPending && isFetching` in react-query v5, so it
    // is false once the bill has loaded once. `isFetching` is the flag
    // that stays true for a manual refetch — the Refresh spinner needs
    // that one, not `isLoading`.
    isFetching,
    refetch,
  } = useGetTallyPaymentVoucherDetails(
    { organizationId: selectedOrganization?.id, billId },
    { enabled: !!selectedOrganization?.id && !!billId },
  );

  // Fetch expense chart of accounts ledgers for Chart of Accounts dropdown
  const { data: ledgersData, isLoading: ledgersLoading } =
    useGetTallyPurchaseExpenseLedgers(selectedOrganization?.id, {
      enabled: !!selectedOrganization?.id,
    });

  // Fetch vendor ledgers for vendor selection dropdown
  const { data: vendorLedgersData, isLoading: vendorLedgersLoading } =
    useGetTallyVendorLedgers(selectedOrganization?.id, {
      enabled: !!selectedOrganization?.id,
      // Each vendor's remembered default line ledger, for the fill below.
      withDefaults: true,
    });

  // Fetch Payment Mode ledgers (Correction 26) — ledgers whose parent is
  // in TallyConfig.payment_parents (Bank Accounts / Cash In Hand). Same
  // generic `configs/ledgers/?parent_type=...` endpoint the other
  // ledger dropdowns on this page use; called directly with apiFetch
  // since a dedicated hook for this parent_type doesn't exist yet in
  // tallyApiService.js.
  const { data: paymentModeLedgersData, isLoading: paymentModeLedgersLoading } =
    useQuery({
      queryKey: ["tallyPaymentModeLedgers", selectedOrganization?.id],
      queryFn: () =>
        apiFetch(
          `tally/org/${selectedOrganization.id}/configs/ledgers/?parent_type=payment_parents`,
          { method: "GET", headers: { "Content-Type": "application/json" } },
        ),
      enabled: !!selectedOrganization?.id,
    });

  // The TDS ledger, scoped by `tds_parents`. Only the TDS picker reads
  // these — CGST/SGST/IGST have their own dedicated queries below — so the
  // generic chart-of-accounts roster is deliberately not used here: a TDS
  // ledger does not live under the purchase group.
  const { data: tdsLedgersData, isLoading: tdsLedgersLoading } =
    useGetTallyTdsLedgers(selectedOrganization?.id, {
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

  // Fetch RCM payable ledgers for the reverse-charge liability rows
  const { data: rcmLedgersData, isLoading: rcmLedgersLoading } =
    useGetTallyRcmLedgers(selectedOrganization?.id, {
      enabled: !!selectedOrganization?.id,
    });

  // Verify mutation
  const { mutateAsync: verifyExpenseBill } = useVerifyTallyPaymentVoucher();

  // Sync mutation
  const { mutateAsync: syncExpenseBill } = useSyncTallyPaymentVoucher();

  // Extract data from the API response
  const billInfo = expenseBillData || {};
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
  const analysedData = billInfo?.analysed_data || EMPTY_DATA;
  const tallyAnalysedData = billInfo?.analyzed_bill || EMPTY_DATA;
  // Correction N3: what this organisation picks for this party, for the
  // fields this voucher has left empty. The server sends nothing for a
  // field that already carries a value.
  const suggestions = billInfo?.suggestions || {};

  // Every figure below is printed in the bill's own currency. This was
  // a hardcoded ₹ in about twenty places per page, so a dollar invoice
  // rendered its totals labelled as rupees.
  const cur = currencySymbol(tallyAnalysedData?.currency);

  // Currency correction: the screen shows rupees on a foreign bill.
  // The amounts are stored in the currency the document was raised in
  // and the sync payload already converts them for Tally, so the
  // operator was reading one figure while Tally received another.
  // Only the display converts; what is stored stays in the billing
  // currency, so correcting the rate later re-states the voucher.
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
  const { mutateAsync: trashThisBill, isPending: isTrashing } = useDeleteTallyPaymentVoucher();

  const handleTrashBill = async () => {
    try {
      await trashThisBill({
        organizationId: selectedOrganization?.id,
        id: billId,
      });
      globalToast.success("Moved to Trash");
      setIsTrashOpen(false);
      navigate("/tally/payment-voucher");
    } catch (err) {
      globalToast.error(extractErrorMessage(err, "Could not move to Trash"));
    }
  };

  // Bill-image vs user-edited tax reconciliation. ``analysed_data``
  // carries the raw CGST/SGST/IGST values extracted from the original
  // bill image before any user edits. The user can edit the Tax & Other
  // Items rows freely, which silently changes the tax totals. We compare
  // the two sides so the operator gets an explicit warning when the
  // verified bill no longer matches what was printed on the invoice.
  // Informational only — never blocks verification (mirrors the badge
  // pattern used on the tally vendor-bill page).
  const billTaxMatch = useMemo(() => {
    const TOL = 1; // ±₹1 — same tolerance the backend treats as a warning
    const billValues = {
      cgst: parseFloat(analysedData?.cgst) || 0,
      sgst: parseFloat(analysedData?.sgst) || 0,
      igst: parseFloat(analysedData?.igst) || 0,
    };
    // Sum the multi-rate gstLines per tax type. CGST = sum of all CGST
    // entries across rates (e.g. 18% + 28%), same for SGST + IGST.
    const sumLines = (taxType) =>
      gstLines
        // Input rows only. An RCM mirror carries the same figure on the
        // liability side; summing it here would report twice the GST
        // the bill actually has, and the balance check downstream reads
        // these rollups.
        .filter((l) => l.tax_type === taxType && !isRcmLine(l))
        .reduce((s, l) => s + (parseFloat(l.amount) || 0), 0);
    const editedValues = {
      cgst: sumLines("CGST"),
      sgst: sumLines("SGST"),
      igst: sumLines("IGST"),
    };
    const haveBillValues =
      billValues.cgst > 0 || billValues.sgst > 0 || billValues.igst > 0;
    if (!haveBillValues) {
      return { hasBillValues: false };
    }
    const diffs = {
      cgst: Number((editedValues.cgst - billValues.cgst).toFixed(2)),
      sgst: Number((editedValues.sgst - billValues.sgst).toFixed(2)),
      igst: Number((editedValues.igst - billValues.igst).toFixed(2)),
    };
    const mismatches = ["cgst", "sgst", "igst"].filter(
      (k) => Math.abs(diffs[k]) > TOL,
    );
    return {
      hasBillValues: true,
      billValues,
      editedValues,
      diffs,
      mismatches,
      isMatch: mismatches.length === 0,
    };
  }, [
    analysedData?.cgst,
    analysedData?.sgst,
    analysedData?.igst,
    gstLines,
  ]);

  // Invoice-total reconciliation for the Payment voucher.
  //
  // Correction 46: what the invoice total is checked against. Note this one
  // DOES block verification — unlike `billTaxMatch`, which stays advisory.
  //
  //   Line item subtotal + GST subtotal + Round off + Other Adjustment
  //     = Total Invoice Amount
  //
  // TDS has no term of its own here because it is not part of what the
  // invoice came to — it is withheld out of the settlement. It is restored
  // below, where the settled figure is converted back into an invoice total.
  //
  // This used to compare `billForm.totalAmount` against `analysedData.total`.
  // With the total pinned to the OCR figure that is a value against itself, so
  // it reported "matches bill total" no matter what the rows added up to.
  // The figure the voucher actually settles through the Bank/Cash ledger.
  //
  // This is the balancing amount the double-entry effect below maintains,
  // which for the default sides works out to the formula above less any TDS
  // withheld. Reading it from there rather than recomputing the sum keeps the
  // Amount Paid row, the invoice check and the `vendor_amount` that gets
  // posted from ever disagreeing — a plain "+" of its own would drift the
  // moment someone flipped a row to the credit side.
  const amountPaidComputed = Number(
    (parseFloat(taxSummaryForm.vendorAmount) || 0).toFixed(2),
  );

  // What the invoice itself came to, which on a voucher carrying TDS is not
  // what gets paid. Withholding on the credit side keeps that much in the
  // payer's hands, so it is added back to recover the invoice figure; a TDS
  // booked to the debit side inflated the settlement and comes off instead.
  // Comparing the settled amount directly against the invoice total would
  // read the withheld amount as a mismatch and block verification.
  // TCS is charged on the invoice itself, so there it is already in.
  const invoiceTotalComputed = Number(
    (
      amountPaidComputed +
      (taxSummaryForm.tdsType === "TCS"
        ? 0
        : -sidedAmount(taxSummaryForm.tds, taxSummaryForm.tdsDebitCredit))
    ).toFixed(2),
  );

  // Under reverse charge the self-assessed tax may or may not be part of
  // what the invoice came to: a bill that charged GST prints it in the
  // total, a bill that did not prints neither side. The two figures
  // differ by exactly the mirror, so either agreeing is agreement.
  const rcmMirrorTotal = isReverseCharge
    ? (gstLines || [])
        .filter(isRcmLine)
        .reduce((sum, line) => sum + (parseFloat(line.amount) || 0), 0)
    : 0;
  const totalAgrees = (diff, tol) =>
    Math.abs(diff) <= tol || Math.abs(Math.abs(diff) - rcmMirrorTotal) <= tol;

  const billTotalMatch = useMemo(() => {
    const TOL = 0.01; // paise-accurate; Round Off (auto) closes the gap
    const billTotal = parseFloat(billForm.totalAmount);
    if (!billTotal || Number.isNaN(billTotal)) {
      return { hasBillValue: false };
    }
    const diff = Number((invoiceTotalComputed - billTotal).toFixed(2));
    return {
      hasBillValue: true,
      billTotal,
      currentTotal: invoiceTotalComputed,
      diff,
      isMatch: totalAgrees(diff, TOL),
    };
  }, [billForm.totalAmount, invoiceTotalComputed, rcmMirrorTotal]);

  // Validation helper functions
  const isVendorRequired = !billForm.selectedVendor;
  // Payment Mode (Correction 26) — required alongside Vendor for both
  // verify and sync.
  const isPaymentModeRequired = !billForm.selectedPaymentMode;
  const getItemsWithoutCOA = () =>
    expenseItems.filter((item) => !item.chart_of_accounts_id);

  // Tax ledger validation helpers.
  //
  // Validated against the GST Lines table — NOT ``taxSummaryForm.*LedgerId``.
  // The bill-level CGST/SGST/IGST ledger dropdowns were removed when GST
  // moved to the multi-rate GST Lines table, so the old bill-level check
  // could only be satisfied by backend auto-match: picking a ledger in the
  // UI left the warning banner stuck on screen with nothing left to fix.
  // A liability row left blank is filled by the server from the RCM
  // ledger group, so it is not something to block verify on.
  const gstLinesOfTypeWithoutLedger = (taxType) =>
    (gstLines || []).filter(
      (line) =>
        line.tax_type === taxType &&
        !isRcmLine(line) &&
        parseFloat(line.amount || 0) !== 0 &&
        !line.ledger_id &&
        !line.ledger,
    );

  const isCgstLedgerRequired = () =>
    gstLinesOfTypeWithoutLedger("CGST").length > 0;

  const isSgstLedgerRequired = () =>
    gstLinesOfTypeWithoutLedger("SGST").length > 0;

  const isIgstLedgerRequired = () =>
    gstLinesOfTypeWithoutLedger("IGST").length > 0;

  // A withheld amount has to land somewhere nameable in Tally, so the
  // ledger is only mandatory once there is an amount to post.
  const isTdsLedgerRequired = () => {
    const tdsAmount = parseFloat(taxSummaryForm.tds || 0);
    return tdsAmount > 0 && !taxSummaryForm.tdsLedgerId;
  };

  const isOtherAdjustmentLedgerRequired = () => {
    const otherAdjustmentAmount = parseFloat(
      taxSummaryForm.other_adjustment || 0,
    );
    // Non-zero, not "> 0" — a negative adjustment posts to a ledger exactly
    // like a positive one, and `> 0` quietly stopped asking for it.
    return otherAdjustmentAmount !== 0 && !taxSummaryForm.other_adjustment_taxes;
  };

  // Round-off ledger required whenever round_off != 0 (can be negative).
  const isRoundOffLedgerRequired = () => {
    const roundOffAmount = parseFloat(taxSummaryForm.round_off || 0);
    return roundOffAmount !== 0 && !taxSummaryForm.round_off_taxes;
  };

  // Removed: a "subtotal cannot exceed total" guard.
  //
  // `isTotalOutOfBalance` already enforces the exact identity
  // (line items + GST + round off + other adjustment = invoice total), which
  // is strictly stronger. All the inequality added on top was a false positive
  // whenever the adjustments were net negative — a legitimate discount.

  const getGstLinesWithoutLedger = () =>
    (gstLines || []).filter(
      (line) =>
        !isRcmLine(line) &&
        parseFloat(line.amount || 0) !== 0 &&
        !line.ledger_id &&
        !line.ledger,
    );

  const isBalanceOff = () => {
    const debit = expenseItems
      .filter((i) => i.debit_or_credit === "debit")
      .reduce((s, i) => s + parseFloat(i.amount || 0), 0);
    const credit = expenseItems
      .filter((i) => i.debit_or_credit === "credit")
      .reduce((s, i) => s + parseFloat(i.amount || 0), 0);
    let tDr = 0, tCr = 0;
    for (const line of gstLines || []) {
      const amt = parseFloat(line.amount || 0);
      if (!amt) continue;
      (line.debit_or_credit === "credit" ? (tCr += amt) : (tDr += amt));
    }
    // Signed, matching the vendor-amount computation — mismatched conventions
    // would raise a phantom "does not balance" on any negative round-off.
    const push = (v, dc) => {
      const a = parseFloat(v || 0) || 0;
      if (!a) return;
      (dc === "credit" ? (tCr += a) : (tDr += a));
    };
    push(taxSummaryForm.tds, taxSummaryForm.tdsDebitCredit);
    push(taxSummaryForm.other_adjustment, taxSummaryForm.other_adjustment_debit_or_credit);
    push(taxSummaryForm.round_off, taxSummaryForm.round_off_debit_or_credit);
    push(taxSummaryForm.vendorAmount, taxSummaryForm.vendorDebitCredit);
    return Math.abs(debit + tDr - credit - tCr) > 0.01;
  };

  // Correction 46: the invoice total must agree with the parts that make it up.
  const isTotalOutOfBalance = () =>
    billTotalMatch.hasBillValue && !billTotalMatch.isMatch;

  const hasValidationErrors = () =>
    isVendorRequired ||
    isPaymentModeRequired ||
    getItemsWithoutCOA().length > 0 ||
    expenseItems.length === 0 ||
    isCgstLedgerRequired() ||
    isSgstLedgerRequired() ||
    isIgstLedgerRequired() ||
    isTdsLedgerRequired() ||
    isOtherAdjustmentLedgerRequired() ||
    isRoundOffLedgerRequired() ||
    getGstLinesWithoutLedger().length > 0 ||
    isBalanceOff() ||
    isTotalOutOfBalance();

  // Get specific validation error messages
  const getValidationErrorMessages = () => {
    const errors = [];
    if (isVendorRequired) errors.push("Please select a Vendor");
    if (isPaymentModeRequired) errors.push("Please select a Payment Mode");
    if (getItemsWithoutCOA().length > 0) {
      errors.push(
        `${getItemsWithoutCOA().length} expense item(s) are missing Expense Ledger`,
      );
    }
    if (expenseItems.length === 0)
      errors.push("At least one expense item is required");
    // "Select a CGST ledger for the 18% GST line" — names the rate so the
    // operator knows which row of the GST Lines table to fix.
    const missingGstLedgerMessage = (taxType) => {
      const rates = Array.from(
        new Set(
          gstLinesOfTypeWithoutLedger(taxType)
            .map((line) => line.rate)
            .filter(Boolean),
        ),
      );
      const where = rates.length
        ? ` for the ${rates.join(", ")} GST line${rates.length > 1 ? "s" : ""}`
        : "";
      return `Select a ${taxType} ledger${where} in the GST Lines table`;
    };
    if (isCgstLedgerRequired()) errors.push(missingGstLedgerMessage("CGST"));
    if (isSgstLedgerRequired()) errors.push(missingGstLedgerMessage("SGST"));
    if (isIgstLedgerRequired()) errors.push(missingGstLedgerMessage("IGST"));
    if (isTdsLedgerRequired())
      errors.push(
        `${taxSummaryForm.tdsType} ledger is required when ${taxSummaryForm.tdsType} amount > 0`,
      );
    if (isOtherAdjustmentLedgerRequired())
      errors.push(
        "Other adjustment ledger is required when adjustment amount > 0",
      );
    if (isRoundOffLedgerRequired())
      errors.push("Round-off ledger is required when round-off amount is set");
    // Any remaining ledger-less GST line not already reported by the
    // per-tax-type messages above (e.g. an unexpected tax_type).
    const noLedgerLines = getGstLinesWithoutLedger().filter(
      (line) => !["CGST", "SGST", "IGST"].includes(line.tax_type),
    );
    if (noLedgerLines.length > 0) {
      errors.push(
        `${noLedgerLines.length} GST line(s) with non-zero amount are missing a ledger`,
      );
    }
    if (isBalanceOff())
      errors.push(
        "Debits and credits do not balance",
      );
    if (isTotalOutOfBalance())
      errors.push(
        `Lines plus tax come to ${cur}${billTotalMatch.currentTotal.toFixed(2)}; ` +
          `the invoice says ${showCur}${toInr(billTotalMatch.billTotal).toFixed(2)}`,
      );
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
    if (name === "billDate") {
      // The due date trails the bill date while nothing else is in it:
      // blank, or still equal to the bill date it was defaulted from. A
      // due date the invoice supplied, or one typed here, is kept.
      setBillForm((prev) => ({
        ...prev,
        billDate: value,
        dueDate:
          !prev.dueDate || prev.dueDate === prev.billDate
            ? value
            : prev.dueDate,
      }));
    } else {
      handleFormChange(name, value);
    }

    if (!value) {
      setDateErrors((prev) => ({ ...prev, [name]: "" }));
      return;
    }
    if (validateDateInput(value)) {
      setDateErrors((prev) => ({ ...prev, [name]: "" }));
      return;
    }
    // Only emit an error if it parses as a full YYYY-MM-DD — that means
    // the user finished typing and the result is genuinely out-of-range.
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

  // Process ledgers data for dropdown (Chart of Accounts)
  const processLedgers = () => {
    if (!ledgersData?.grouped_ledgers) return [];

    const ledgers = [];
    Object.values(ledgersData.grouped_ledgers).forEach((group) => {
      if (group.ledgers && Array.isArray(group.ledgers)) {
        group.ledgers.forEach((ledger) => {
          ledgers.push({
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
    return ledgers;
  };

  // Memoised because the ledger-matching effects below take these arrays as
  // dependencies. Rebuilt inline on every render they were a fresh array
  // reference each time, so those effects fired after *every* state change
  // instead of only when the ledger data actually arrived.
  const ledgerOptions = useMemo(() => processLedgers(), [ledgersData]);

  // Process vendor ledgers data for dropdown
  const processVendorLedgers = () => {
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
            default_ledger_id: ledger.default_ledger_id || null,
            default_ledger_name: ledger.default_ledger_name || null,
          });
        });
      }
    });
    return vendors;
  };

  const vendorOptions = useMemo(
    () => processVendorLedgers(),
    [vendorLedgersData],
  );

  // Process Payment Mode ledgers — the real bank / cash ledgers the org
  // has configured (HDFC Bank, ICICI Bank, Petty Cash …), grouped under
  // their parent (Bank Accounts / Bank OD A/c / Cash-in-Hand).
  //
  // An earlier revision collapsed this to a fixed two-entry "Bank / Cash"
  // dropdown and posted whichever ledger happened to be first under each
  // group. That silently picked the wrong bank account on any org with
  // more than one, so the operator now picks the exact ledger again.
  // The plain-terms Bank/Cash *category* is still derived server-side
  // from the chosen ledger's parent group for the sync payload's
  // <payment_mode> tag — see _classify_payment_mode in payment_bills.py.
  const processPaymentModeLedgers = () => {
    if (!paymentModeLedgersData?.grouped_ledgers) return [];

    const modes = [];
    Object.values(paymentModeLedgersData.grouped_ledgers).forEach((group) => {
      if (group.ledgers && Array.isArray(group.ledgers)) {
        group.ledgers.forEach((ledger) => {
          modes.push({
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
    return modes;
  };

  const paymentModeOptions = useMemo(
    () => processPaymentModeLedgers(),
    [paymentModeLedgersData],
  );

  // Process TDS ledgers data for dropdown
  const processTdsLedgers = () => {
    if (!tdsLedgersData?.grouped_ledgers) return [];

    const taxLedgers = [];
    Object.values(tdsLedgersData.grouped_ledgers).forEach((group) => {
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
  };

  const tdsLedgerOptions = useMemo(
    () => processTdsLedgers(),
    [tdsLedgersData],
  );

  // Process CGST ledgers data for dropdown
  const processCgstLedgers = () => {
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
  };

  // Process SGST ledgers data for dropdown
  const processSgstLedgers = () => {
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
  };

  // Process IGST ledgers data for dropdown
  const processIgstLedgers = () => {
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
  };

  const cgstLedgerOptions = useMemo(
    () => processCgstLedgers(),
    [cgstLedgersData],
  );
  const sgstLedgerOptions = useMemo(
    () => processSgstLedgers(),
    [sgstLedgersData],
  );
  const igstLedgerOptions = useMemo(
    () => processIgstLedgers(),
    [igstLedgersData],
  );

  const rcmLedgerOptions = useMemo(() => {
    const groups = rcmLedgersData?.grouped_ledgers || {};
    return Object.values(groups).flatMap((group) =>
      (group.ledgers || []).map((ledger) => ({
        ...ledger,
        parent_name: group.parent_name,
      })),
    );
  }, [rcmLedgersData]);

  // Update form when data is loaded
  const hasExpenseBillData = Boolean(
    expenseBillData && Object.keys(expenseBillData).length > 0,
  );
  useEffect(() => {
    if (hasExpenseBillData) {
      resetEdits();
      const data = analysedData;
      const tally = tallyAnalysedData;

      setBillForm({
        billNumber:
          tally?.bill_no || data?.invoiceNumber || data?.billNumber || "",
        // TZ-safe normalizer (see expense/vendor detail for rationale).
        billDate: (() => {
          const raw = tally?.bill_date || data?.dateIssued;
          if (!raw) return "";
          const s = String(raw);
          if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
          const m = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
          if (m) return `${m[3]}-${m[2]}-${m[1]}`;
          const d = new Date(s);
          if (Number.isNaN(d.getTime())) return "";
          return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
        })(),
        // Correction 2: the date Tally posts the voucher under. Today
        // until somebody chooses otherwise, and frozen once Tally has
        // confirmed the voucher — never the bill's own date, which is
        // the invoice's and is left exactly as the OCR read it.
        voucherDate:
          toDateInputValue(tally?.voucher_date) || todayInputValue(),
        dueDate: (() => {
          const raw =
            tally?.due_date ||
            data?.dueDate ||
            tally?.bill_date ||
            data?.dateIssued;
          if (!raw) return "";
          const s = String(raw);
          if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
          const m = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
          if (m) return `${m[3]}-${m[2]}-${m[1]}`;
          const d = new Date(s);
          if (Number.isNaN(d.getTime())) return "";
          return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
        })(),
        vendorName: tally?.vendor_name || data?.from?.name || "",
        companyId: tally?.company_id || "",
        totalAmount: tally?.total || data?.total || "",
        selectedVendor: null, // Will be set in the next useEffect
        vendorGST: "",
        selectedPaymentMode: null, // Will be set in the payment-mode hydration effect
        paymentModeName: tally?.payment_mode_name || tally?.payment_mode?.name || "",
      });

      // Initialize Tax Summary Form
      setTaxSummaryForm({
        igst: tally?.igst || data?.igst || "",
        cgst: tally?.cgst || data?.cgst || "",
        sgst: tally?.sgst || data?.sgst || "",
        tds: tally?.tds || data?.tds || "",
        // Placeholder — replaced below once the line rows, and so the
        // subtotal the rate is derived against, are known.
        tdsRate: 0,
        tdsType: tally?.tds_tcs_type || "TDS",
        igstLedgerId: tally?.igst_taxes || null,
        cgstLedgerId: tally?.cgst_taxes || null,
        sgstLedgerId: tally?.sgst_taxes || null,
        tdsLedgerId: tally?.tds_taxes || null,
        igstDebitCredit: tally?.igst_debit_or_credit || "debit",
        cgstDebitCredit: tally?.cgst_debit_or_credit || "debit",
        sgstDebitCredit: tally?.sgst_debit_or_credit || "debit",
        tdsDebitCredit: tally?.tds_debit_or_credit || "credit",
        vendorDebitCredit: tally?.vendor_debit_or_credit || "credit",
        vendorAmount: tally?.vendor_amount || tally?.total || data?.total || "",
        other_adjustment: tally?.other_adjustment || "0.00",
        other_adjustment_debit_or_credit:
          tally?.other_adjustment_debit_or_credit || "debit",
        other_adjustment_taxes: tally?.other_adjustment_taxes || null,
        round_off: tally?.round_off || "0.00",
        round_off_debit_or_credit:
          tally?.round_off_debit_or_credit || "debit",
        round_off_taxes: tally?.round_off_taxes || null,
      });

      // Initialize multi-rate GST lines from API. Each backend row
      // becomes one ``gstLines`` entry. If the backend hasn't sent
      // anything (very old bills migrated in-flight, or fresh AI bills
      // before verify), we seed from the legacy bill-level CGST/SGST/
      // IGST values so the UI doesn't start empty.
      const apiGstLines = Array.isArray(tally?.gst_lines)
        ? tally.gst_lines
        : [];
      if (apiGstLines.length > 0) {
        setGstLines(
          apiGstLines.map((line) => ({
            id: line.id || `gst-${Date.now()}-${Math.random()}`,
            rate: line.rate || "",
            tax_type: line.tax_type || "CGST",
            amount: line.amount != null ? String(line.amount) : "",
            ledger_id: line.ledger || null,
            debit_or_credit: line.debit_or_credit || "debit",
          })),
        );
      } else {
        // Seed from legacy bill-level fields so the operator sees the
        // OCR-extracted GST instead of an empty table on first open.
        const seeded = [];
        const seedRate = "18%"; // default slab; user re-picks on first edit
        const cgst = parseFloat(tally?.cgst || 0);
        const sgst = parseFloat(tally?.sgst || 0);
        const igst = parseFloat(tally?.igst || 0);
        if (cgst > 0) {
          seeded.push({
            id: `gst-seed-cgst-${Date.now()}`,
            rate: seedRate,
            tax_type: "CGST",
            amount: String(cgst),
            ledger_id: tally?.cgst_taxes || null,
            debit_or_credit: tally?.cgst_debit_or_credit || "debit",
          });
        }
        if (sgst > 0) {
          seeded.push({
            id: `gst-seed-sgst-${Date.now()}`,
            rate: seedRate,
            tax_type: "SGST",
            amount: String(sgst),
            ledger_id: tally?.sgst_taxes || null,
            debit_or_credit: tally?.sgst_debit_or_credit || "debit",
          });
        }
        if (igst > 0) {
          seeded.push({
            id: `gst-seed-igst-${Date.now()}`,
            rate: seedRate,
            tax_type: "IGST",
            amount: String(igst),
            ledger_id: tally?.igst_taxes || null,
            debit_or_credit: tally?.igst_debit_or_credit || "debit",
          });
        }
        setGstLines(seeded);
      }

      // Initialize notes
      setNotes(tally?.note || "");

      // Initialize consolidate status from analyzed data.
      //
      // Correction 28: payment vouchers open UN-consolidated. A bill saved
      // earlier with an explicit ``consolidate`` value still wins; only
      // ``undefined``/``null`` falls through to the off default.
      const consolidateStatus =
        tally?.consolidate === undefined || tally?.consolidate === null
          ? false
          : Boolean(tally.consolidate);
      setIsConsolidated(consolidateStatus);
      setLinesIncludeGst(Boolean(tally?.lines_include_gst));
      setIsReverseCharge(Boolean(tally?.is_reverse_charge));
      setInputNotEligible(Boolean(tally?.input_not_eligible));

      // Initialize expense items from consolidate_prod or expense_items based on consolidate status
      let sourceItems = [];

      // Line items straight off the AI payload, whichever key it used.
      // `expenses` is what the prompt emits; the others are older spellings.
      const rawAnalysedItems =
        [data?.expenses, data?.payments, data?.items].find(
          (list) => Array.isArray(list) && list.length > 0,
        ) || [];

      if (consolidateStatus && tally?.consolidate_prod?.length > 0) {
        // Use consolidated data - properly handle chart_of_accounts mapping
        sourceItems = tally.consolidate_prod.map((item, index) => {
          // Check if chart_of_accounts looks like a UUID (for ID) or is a name
          let chartOfAccountsName = "No COA Ledger";
          let chartOfAccountsId = item.chart_of_accounts_id || null;

          if (
            item.chart_of_accounts &&
            item.chart_of_accounts !== "No COA Ledger"
          ) {
            // If it's a UUID-like string, it's probably an ID
            const uuidRegex =
              /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
            if (uuidRegex.test(item.chart_of_accounts)) {
              chartOfAccountsId = item.chart_of_accounts;
              // We'll set the name later when ledger options are available
            } else {
              chartOfAccountsName = item.chart_of_accounts;
            }
          }

          return {
            id: item.id || index,
            item_id: item.id || null,
            item_details: item.item_details || "",
            chart_of_accounts: chartOfAccountsName,
            chart_of_accounts_id: chartOfAccountsId,
            amount: item.amount ? toMoneyString(item.amount, item.amount) : "",
            debit_or_credit: item.debit_or_credit || "debit",
          };
        });
      } else if (tally?.products && tally.products.length > 0) {
        // Use individual products from analyzed data - properly handle chart_of_accounts mapping
        sourceItems = tally.products.map((item, index) => {
          // Check if chart_of_accounts looks like a UUID (for ID) or is a name
          let chartOfAccountsName =
            item.chart_of_accounts_name || "No COA Ledger";
          let chartOfAccountsId = null;

          if (
            item.chart_of_accounts &&
            item.chart_of_accounts !== "No COA Ledger"
          ) {
            // If it's a UUID-like string, it's probably an ID
            const uuidRegex =
              /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
            if (uuidRegex.test(item.chart_of_accounts)) {
              chartOfAccountsId = item.chart_of_accounts;
              // Use chart_of_accounts_name if available
              if (item.chart_of_accounts_name) {
                chartOfAccountsName = item.chart_of_accounts_name;
              }
            } else {
              chartOfAccountsName = item.chart_of_accounts;
            }
          }

          return {
            id: item.id || index,
            item_id: item.id || null,
            item_details: item.item_details || "",
            chart_of_accounts: chartOfAccountsName,
            chart_of_accounts_id: chartOfAccountsId,
            amount: item.amount ? toMoneyString(item.amount, item.amount) : "",
            debit_or_credit: item.debit_or_credit || "debit",
          };
        });
      } else if (rawAnalysedItems.length > 0) {
        // Fallback to the raw AI payload when no product rows exist.
        // Payment vouchers are analysed with the expense prompt, so items
        // arrive as {description, category, amount} under `expenses` — the
        // old code read `data.items` and `price * quantity`, the vendor-bill
        // shape, which is never present here and always yielded "".
        sourceItems = rawAnalysedItems.map((item, index) => ({
          id: Date.now() + index,
          item_id: null,
          item_details: item.description || "",
          chart_of_accounts: "",
          chart_of_accounts_id: null,
          amount:
            item.amount != null
              ? item.amount
              : (item.price || 0) * (item.quantity || 0) || "",
          debit_or_credit: "debit",
        }));
      } else {
        // Initialize with empty expense item if no items exist
        sourceItems = [
          {
            id: Date.now(),
            item_id: null,
            item_details: "",
            chart_of_accounts: "",
            chart_of_accounts_id: null,
            amount: "",
            debit_or_credit: "debit",
          },
        ];
      }

      setExpenseItems(sourceItems);

      // Re-derive the rate dropdown from the loaded amount: the rate is a
      // control, not a stored field, so on reload it is reconstructed from
      // tds / subtotal * 100 and snapped to the nearest offered option.
      //
      // The snap is only accepted when it reproduces the stored amount to
      // the paise. An OCR-extracted figure that is not a round percentage
      // of the subtotal would otherwise be snapped to a neighbouring rate
      // and then immediately recomputed from it by the sync effect below,
      // silently replacing an extracted amount with a made-up one. Rate
      // "None" leaves the amount exactly as it was stored.
      const seededSubtotal = sourceItems.reduce(
        (s, r) => s + (parseFloat(r.amount) || 0),
        0,
      );
      const seededTds = parseFloat(tally?.tds || data?.tds || 0);
      const supportedTdsRates = [0, 1, 2, 5, 10];
      let derivedTdsRate = 0;
      if (seededSubtotal > 0 && seededTds > 0) {
        const rawRate = (seededTds / seededSubtotal) * 100;
        const nearest = supportedTdsRates.reduce(
          (closest, r) =>
            Math.abs(r - rawRate) < Math.abs(closest - rawRate) ? r : closest,
          0,
        );
        const impliedTds = Number(
          ((seededSubtotal * nearest) / 100).toFixed(2),
        );
        if (Math.abs(impliedTds - seededTds) <= 0.01) derivedTdsRate = nearest;
      }
      // The TCS rate is saved, so it is read back rather than worked out.
      if (tally?.tds_tcs_type === "TCS")
        derivedTdsRate = Number(tally?.tcs_rate) || 0;
      setTaxSummaryForm((prev) => ({ ...prev, tdsRate: derivedTdsRate }));
    }
    // Only the bill's own content refills the form. The bill object itself
    // is new on every refetch (its file link is re-signed each time), and
    // depending on it threw away unsaved picks whenever the page refetched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasExpenseBillData, billId, savedCount, analysedData, tallyAnalysedData]);

  // The party's remembered default line ledger, applied to the rows that
  // have no account. On a payment voucher the party is blank when the
  // document is analysed, so the server's own recall never fires; the
  // vendor only arrives when it is picked here, and so does the fill.
  //
  // "Has no account" is not just an empty id: a saved voucher's rows come
  // back carrying the ledger *name* with the id still unresolved until the
  // matching effect below runs, and overwriting those would throw away the
  // operator's own posting. A row the operator cleared stays cleared.
  const applyVendorDefaultLedger = (vendor) => {
    const defaultId = vendor?.default_ledger_id;
    if (!defaultId) return;
    const defaultName =
      vendor.default_ledger_name ||
      ledgerOptions.find((l) => l.id === defaultId)?.name ||
      "";
    setExpenseItems((prev) => {
      let changed = false;
      const next = prev.map((row) => {
        if (
          row.chart_of_accounts_cleared ||
          row.chart_of_accounts_id ||
          (row.chart_of_accounts && row.chart_of_accounts !== "No COA Ledger")
        ) {
          return row;
        }
        changed = true;
        return {
          ...row,
          chart_of_accounts: defaultName,
          chart_of_accounts_id: defaultId,
        };
      });
      return changed ? next : prev;
    });
  };

  // Payment vouchers: "Vendor" (Correction 26 — formerly labelled
  // "Payable / Paid via (Bank / Cash)") holds a vendor ledger; Bank/Cash
  // now lives in the separate Payment Mode field. Rehydrate a saved
  // selection first. Correction 50: with nothing saved, pick the vendor
  // whose GSTIN or name (case-insensitive, exact — no fuzzy guessing)
  // matches the bill, so an existing vendor isn't reported as missing.
  useEffect(() => {
    if (
      vendorOptions.length > 0 &&
      !billForm.selectedVendor &&
      !vendorManuallyCleared
    ) {
      // Detail endpoint returns vendor as UUID string; verify endpoint
      // returns it as {id, name, ...} — accept both shapes.
      const savedId =
        typeof tallyAnalysedData?.vendor === "object"
          ? tallyAnalysedData.vendor?.id
          : tallyAnalysedData?.vendor;
      const matchedVendor = savedId
        ? vendorOptions.find((v) => v.id === savedId)
        : findVendorOption(vendorOptions, {
            name: analysedData?.from?.name,
            gst: analysedData?.from?.gst_number,
          });
      if (matchedVendor) {
        setBillForm((prev) => ({
          ...prev,
          selectedVendor: matchedVendor,
          vendorName: matchedVendor.name || prev.vendorName,
          vendorGST: matchedVendor.gst_in || "",
        }));
        applyVendorDefaultLedger(matchedVendor);
      }
    }
  }, [
    vendorOptions,
    tallyAnalysedData,
    analysedData,
    billForm.selectedVendor,
    vendorManuallyCleared,
  ]);

  // Payment Mode (Correction 26) — same rehydrate-only pattern as the
  // Vendor effect above: only restore an existing saved selection on
  // reload, never guess from analysed OCR data (there is no OCR source
  // for this field anyway — it's purely a user pick).
  useEffect(() => {
    if (
      paymentModeOptions.length > 0 &&
      tallyAnalysedData?.payment_mode &&
      !billForm.selectedPaymentMode &&
      !paymentModeManuallyCleared
    ) {
      // Detail endpoint returns payment_mode as a UUID string; verify
      // endpoint returns it as {id, name, ...} — accept both shapes.
      const savedId =
        typeof tallyAnalysedData.payment_mode === "object"
          ? tallyAnalysedData.payment_mode?.id
          : tallyAnalysedData.payment_mode;
      const matchedMode = paymentModeOptions.find((m) => m.id === savedId);
      if (matchedMode) {
        setBillForm((prev) => ({
          ...prev,
          selectedPaymentMode: matchedMode,
          paymentModeName: matchedMode.name || prev.paymentModeName,
        }));
      }
    }
  }, [
    paymentModeOptions,
    tallyAnalysedData,
    billForm.selectedPaymentMode,
    paymentModeManuallyCleared,
  ]);

  // Match tax ledgers from API response when both are available
  useEffect(() => {
    if (
      cgstLedgerOptions.length > 0 &&
      sgstLedgerOptions.length > 0 &&
      igstLedgerOptions.length > 0 &&
      tallyAnalysedData
    ) {
      // ``userClearedLedgersRef`` lets the user actually clear a
      // ledger via the dropdown × — without this guard, the effect
      // would immediately re-fill the field from the backend value.
      const cleared = userClearedLedgersRef.current;

      // Match CGST ledger by ID first, then by name
      if (
        tallyAnalysedData.cgst_taxes &&
        !taxSummaryForm.cgstLedgerId &&
        !cleared.has("cgst")
      ) {
        const matchedCgstLedger = cgstLedgerOptions.find(
          (ledger) => ledger.id === tallyAnalysedData.cgst_taxes,
        );
        if (matchedCgstLedger) {
          setTaxSummaryForm((prev) => ({
            ...prev,
            cgstLedgerId: matchedCgstLedger.id,
          }));
        }
      }

      // Match SGST ledger by ID first, then by name
      if (
        tallyAnalysedData.sgst_taxes &&
        !taxSummaryForm.sgstLedgerId &&
        !cleared.has("sgst")
      ) {
        const matchedSgstLedger = sgstLedgerOptions.find(
          (ledger) => ledger.id === tallyAnalysedData.sgst_taxes,
        );
        if (matchedSgstLedger) {
          setTaxSummaryForm((prev) => ({
            ...prev,
            sgstLedgerId: matchedSgstLedger.id,
          }));
        }
      }

      // Match IGST ledger by ID first, then by name
      if (
        tallyAnalysedData.igst_taxes &&
        !taxSummaryForm.igstLedgerId &&
        !cleared.has("igst")
      ) {
        const matchedIgstLedger = igstLedgerOptions.find(
          (ledger) => ledger.id === tallyAnalysedData.igst_taxes,
        );
        if (matchedIgstLedger) {
          setTaxSummaryForm((prev) => ({
            ...prev,
            igstLedgerId: matchedIgstLedger.id,
          }));
        }
      }

      // Match TDS ledger by ID
      if (
        tallyAnalysedData.tds_taxes &&
        !taxSummaryForm.tdsLedgerId &&
        !cleared.has("tds")
      ) {
        const matchedTdsLedger = tdsLedgerOptions.find(
          (ledger) => ledger.id === tallyAnalysedData.tds_taxes,
        );
        if (matchedTdsLedger) {
          setTaxSummaryForm((prev) => ({
            ...prev,
            tdsLedgerId: matchedTdsLedger.id,
          }));
        }
      }

      // Match Other Adjustment ledger by ID
      if (
        tallyAnalysedData.other_adjustment_taxes &&
        !taxSummaryForm.other_adjustment_taxes &&
        !cleared.has("other_adjustment")
      ) {
        const matchedOtherAdjustmentLedger = ledgerOptions.find(
          (ledger) => ledger.id === tallyAnalysedData.other_adjustment_taxes,
        );
        if (matchedOtherAdjustmentLedger) {
          setTaxSummaryForm((prev) => ({
            ...prev,
            other_adjustment_taxes: matchedOtherAdjustmentLedger.id,
          }));
        }
      }

      // Match Round Off ledger by ID
      if (
        tallyAnalysedData.round_off_taxes &&
        !taxSummaryForm.round_off_taxes &&
        !cleared.has("round_off")
      ) {
        const matchedRoundOffLedger = ledgerOptions.find(
          (ledger) => ledger.id === tallyAnalysedData.round_off_taxes,
        );
        if (matchedRoundOffLedger) {
          setTaxSummaryForm((prev) => ({
            ...prev,
            round_off_taxes: matchedRoundOffLedger.id,
          }));
        }
      }
    }
  }, [
    cgstLedgerOptions,
    sgstLedgerOptions,
    igstLedgerOptions,
    tdsLedgerOptions,
    ledgerOptions,
    tallyAnalysedData,
    taxSummaryForm.cgstLedgerId,
    taxSummaryForm.sgstLedgerId,
    taxSummaryForm.igstLedgerId,
    taxSummaryForm.tdsLedgerId,
    taxSummaryForm.other_adjustment_taxes,
    taxSummaryForm.round_off_taxes,
  ]);

  // Match chart of accounts ledgers from API response. ``hasRows`` covers a
  // voucher opened when the ledger list was already loaded: the first run
  // then happens before there are any rows to match.
  const hasRows = expenseItems.length > 0;
  useEffect(() => {
    if (
      ledgerOptions.length > 0 &&
      (tallyAnalysedData?.products || tallyAnalysedData?.consolidate_prod) &&
      expenseItems.length > 0
    ) {
      // Use consolidate_prod if consolidation is enabled, otherwise use products
      const sourceProducts = isConsolidated
        ? tallyAnalysedData?.consolidate_prod
        : tallyAnalysedData?.products;

      const updatedItems = expenseItems.map((item, index) => {
        // Leave rows the user cleared alone.
        if (item.chart_of_accounts_cleared) {
          return item;
        }

        // If item already has chart_of_accounts_id selected and a proper name, don't override
        if (
          item.chart_of_accounts_id &&
          item.chart_of_accounts !== "No COA Ledger"
        ) {
          // But we might need to update the name if it's not set properly
          const matchedLedger = ledgerOptions.find(
            (ledger) => ledger.id === item.chart_of_accounts_id,
          );
          if (matchedLedger && item.chart_of_accounts === "No COA Ledger") {
            return {
              ...item,
              chart_of_accounts: matchedLedger.name,
            };
          }
          return item;
        }

        // Find corresponding item in analyzed_bill
        const analyzedItem =
          sourceProducts?.[index] ||
          sourceProducts?.find((p) => p.item_details === item.item_details);

        if (
          analyzedItem &&
          (analyzedItem.chart_of_accounts_id || analyzedItem.chart_of_accounts)
        ) {
          let matchedLedger = null;

          // Prefer explicit UUID from the backend when available; only fall
          // back to name matching for legacy rows.
          if (analyzedItem.chart_of_accounts_id) {
            matchedLedger = ledgerOptions.find(
              (ledger) => ledger.id === analyzedItem.chart_of_accounts_id,
            );
          }
          if (
            !matchedLedger &&
            analyzedItem.chart_of_accounts &&
            analyzedItem.chart_of_accounts !== "No COA Ledger"
          ) {
            matchedLedger = ledgerOptions.find(
              (ledger) => ledger.id === analyzedItem.chart_of_accounts,
            );
            if (!matchedLedger) {
              matchedLedger = ledgerOptions.find(
                (ledger) => ledger.name === analyzedItem.chart_of_accounts,
              );
            }
          }

          if (matchedLedger) {
            return {
              ...item,
              chart_of_accounts: matchedLedger.name,
              chart_of_accounts_id: matchedLedger.id,
            };
          }
        }

        return item;
      });

      // Only update if there are actual changes
      const hasChanges = updatedItems.some(
        (item, index) =>
          item.chart_of_accounts_id !==
          expenseItems[index].chart_of_accounts_id,
      );

      if (hasChanges) {
        setExpenseItems(updatedItems);
      }
    }
    // ``expenseItems`` intentionally NOT in deps (matching the expense-bill
    // page). This effect writes to it, and re-running after every row edit
    // made a newly added blank row look "unmatched", so it inherited the
    // ledger of whatever analysed row sat at the same index.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ledgerOptions, tallyAnalysedData, isConsolidated, hasRows]);

  // Calculate vendor amount using double-entry accounting principle (Total Debit = Total Credit)
  useEffect(() => {
    // Calculate total debit amount from all expense items
    let totalExpenseDebit = expenseItems
      .filter((item) => item.debit_or_credit === "debit")
      .reduce((sum, item) => sum + parseFloat(item.amount || 0), 0);

    // Calculate total credit amount from all expense items
    let totalExpenseCredit = expenseItems
      .filter((item) => item.debit_or_credit === "credit")
      .reduce((sum, item) => sum + parseFloat(item.amount || 0), 0);

    // Calculate total tax debit amounts
    let totalTaxDebit = 0;
    let totalTaxCredit = 0;

    // Multi-rate GST lines — sum each entry into DR or CR depending on
    // its own ``debit_or_credit`` flag. Replaces the old single
    // CGST/SGST/IGST bill-level fields.
    for (const line of gstLines) {
      const amt = parseFloat(line.amount || 0);
      if (!amt) continue;
      if (line.debit_or_credit === "credit") {
        totalTaxCredit += amt;
      } else {
        totalTaxDebit += amt;
      }
    }

    // The line amounts ARE the taxable values while
    // `linesIncludeGst` is on — the toggle rewrote them — so
    // nothing is subtracted here. Subtracting again would take
    // the tax off twice.

    // TDS is one side of the entry like any other adjustment — the backend's
    // balance check counts it (payment_bills.py), so the screen has to as
    // well or the two would disagree on whether the voucher balances.
    if (taxSummaryForm.tds) {
      const tdsAmount = parseFloat(taxSummaryForm.tds || 0);
      if (taxSummaryForm.tdsDebitCredit === "debit") {
        totalTaxDebit += tdsAmount;
      } else {
        totalTaxCredit += tdsAmount;
      }
    }

    // Correction 46: signed, not absolute. `Math.abs()` here flipped every
    // negative entry — a round-off of -0.28 on the debit side landed as
    // +0.28, moving the paid amount by twice the figure. The debit/credit
    // selector already carries the direction.
    const signedAdjustment = (value) => parseFloat(value || 0) || 0;

    const otherAmt = signedAdjustment(taxSummaryForm.other_adjustment);
    if (otherAmt) {
      if (taxSummaryForm.other_adjustment_debit_or_credit === "credit") {
        totalTaxCredit += otherAmt;
      } else {
        totalTaxDebit += otherAmt;
      }
    }

    const roundAmt = signedAdjustment(taxSummaryForm.round_off);
    if (roundAmt) {
      if (taxSummaryForm.round_off_debit_or_credit === "credit") {
        totalTaxCredit += roundAmt;
      } else {
        totalTaxDebit += roundAmt;
      }
    }

    // Calculate total debit and credit amounts including taxes
    const grandTotalDebit = totalExpenseDebit + totalTaxDebit;
    const grandTotalCredit = totalExpenseCredit + totalTaxCredit;

    // Calculate vendor amount to balance the equation (Total Debit = Total Credit)
    // In payment vouchers: Expenses (Debit) + Taxes (Debit/Credit) = Vendor Payable (Credit)
    let vendorAmount = 0;

    if (taxSummaryForm.vendorDebitCredit === "credit") {
      // If vendor is credit (typical case for payment vouchers):
      // Total Debit = Total Credit + Vendor Amount
      // Vendor Amount = Total Debit - Total Credit
      vendorAmount = grandTotalDebit - grandTotalCredit;
    } else {
      // If vendor is debit:
      // Total Debit + Vendor Amount = Total Credit
      // Vendor Amount = Total Credit - Total Debit
      vendorAmount = grandTotalCredit - grandTotalDebit;
    }

    // A negative balancing figure means the entry does not balance in the
    // direction currently selected. Math.abs() used to hide that and ship a
    // positive amount on the wrong side. Flip the side instead, so the
    // voucher actually balances and the DR/CR selector shows what changed.
    let vendorSide = taxSummaryForm.vendorDebitCredit;
    if (vendorAmount < 0) {
      vendorAmount = Math.abs(vendorAmount);
      vendorSide = vendorSide === "credit" ? "debit" : "credit";
    }

    setTaxSummaryForm((prev) => ({
      ...prev,
      vendorAmount: vendorAmount.toFixed(2),
      vendorDebitCredit: vendorSide,
    }));
  }, [
    expenseItems,
    gstLines,
    taxSummaryForm.tds,
    taxSummaryForm.tdsDebitCredit,
    taxSummaryForm.other_adjustment,
    taxSummaryForm.other_adjustment_debit_or_credit,
    taxSummaryForm.round_off,
    taxSummaryForm.round_off_debit_or_credit,
    taxSummaryForm.vendorDebitCredit,
  ]);

  const taxableForTds = tdsTcsBase({
    type: taxSummaryForm.tdsType,
    items: expenseItems,
    gstLines: (gstLines || []).filter((line) => !isRcmLine(line)),
    reverseCharge: isReverseCharge,
    form: taxSummaryForm,
  });

  // Keep the computed TDS amount in step with what it is charged on while a rate
  // is selected. Guarded on rate > 0 so an amount that came from OCR and has
  // no matching rate — the dropdown left at "None" — is never overwritten.
  useEffect(() => {
    const rate = parseFloat(taxSummaryForm.tdsRate || 0);
    if (!rate) return;
    const computedTds = Number(
      ((taxableForTds * rate) / 100).toFixed(2),
    ).toString();
    setTaxSummaryForm((prev) =>
      prev.tds === computedTds ? prev : { ...prev, tds: computedTds },
    );
  }, [taxableForTds, taxSummaryForm.tdsRate]);

  // Correction 46: the total is the invoice's own figure and stays put.
  // An effect here used to drag it toward the auto-balanced vendor amount,
  // which walked it away from the invoice and made a mismatch invisible.

  // Handle form input changes
  const handleFormChange = (name, value) => {
    setBillForm((prev) => ({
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
      setBillForm((prev) => ({
        ...prev,
        selectedVendor: vendor,
        vendorName: vendor.name || "",
        vendorGST: vendor.gst_in || "",
      }));
      applyVendorDefaultLedger(vendor);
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
    setBillForm((prev) => ({
      ...prev,
      selectedVendor: vendor,
      vendorName: vendor.name || "",
      vendorGST: vendor.gst_in || "",
    }));
    applyVendorDefaultLedger(vendor);
    setVendorManuallyCleared(false);
    setPendingVendorId(null);
  }, [pendingVendorId, vendorOptions]);

  // Handle vendor deselection. Filled line accounts are deliberately left
  // standing: once a row carries an account it is indistinguishable from one
  // the operator typed, and re-picking a party only fills what is still empty.
  const handleVendorClear = () => {
    setBillForm((prev) => ({
      ...prev,
      selectedVendor: null,
      vendorName: analysedData?.from?.name || "",
      vendorGST: "",
    }));
    setVendorManuallyCleared(true); // Flag that user manually cleared vendor
  };

  // Handle Payment Mode selection (Correction 26)
  const handlePaymentModeSelect = (paymentModeId) => {
    if (paymentModeId === null || paymentModeId === "") {
      handlePaymentModeClear();
      return;
    }

    const mode = paymentModeOptions.find((m) => m.id === paymentModeId);
    if (mode) {
      setBillForm((prev) => ({
        ...prev,
        selectedPaymentMode: mode,
        paymentModeName: mode.name || "",
      }));
      setPaymentModeManuallyCleared(false);
    }
  };

  // Handle Payment Mode deselection
  const handlePaymentModeClear = () => {
    setBillForm((prev) => ({
      ...prev,
      selectedPaymentMode: null,
      paymentModeName: "",
    }));
    setPaymentModeManuallyCleared(true);
  };

  // Handle Chart of Accounts selection
  const handleChartOfAccountsSelect = (itemIndex, ledgerId) => {
    const ledger = ledgerOptions.find((l) => l.id === ledgerId);
    if (ledger) {
      setExpenseItems((prev) => {
        const updated = [...prev];
        updated[itemIndex] = {
          ...updated[itemIndex],
          chart_of_accounts: ledger.name,
          chart_of_accounts_id: ledger.id,
          // An explicit pick releases the "user cleared this" hold.
          chart_of_accounts_cleared: false,
        };
        return updated;
      });
    }
  };

  // Apply the header-picked ledger to every line, overwriting what is there.
  const handleChartOfAccountsApplyAll = (ledgerId) => {
    if (!ledgerId) return;
    expenseItems.forEach((_, index) =>
      handleChartOfAccountsSelect(index, ledgerId),
    );
  };

  // Handle Chart of Accounts deselection
  //
  // ``chart_of_accounts_cleared`` is what makes the clear stick — the
  // auto-match effect reads a null id as "not matched yet" and would re-apply
  // the ledger from the analysed bill. The flag lives on the row itself, not
  // in an index-keyed ref, so it survives adding/removing/reordering rows.
  const handleChartOfAccountsClear = (itemIndex) => {
    setExpenseItems((prev) => {
      const updated = [...prev];
      updated[itemIndex] = {
        ...updated[itemIndex],
        chart_of_accounts: "",
        chart_of_accounts_id: null,
        chart_of_accounts_cleared: true,
      };
      return updated;
    });
  };

  // Handle Tax Summary form changes
  const handleTaxSummaryChange = (name, value) => {
    // A round off the operator typed is theirs. The auto-fill above
    // only ever writes into a field nobody has touched.
    if (name === "round_off" || name === "round_off_debit_or_credit") {
      roundOffTouchedRef.current = true;
    }
    setTaxSummaryForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  // Helper function to get calculation summary for display
  const getCalculationSummary = () => {
    // Calculate total debit amount from all expense items
    const totalExpenseDebit = expenseItems
      .filter((item) => item.debit_or_credit === "debit")
      .reduce((sum, item) => sum + parseFloat(item.amount || 0), 0);

    // Calculate total credit amount from all expense items
    const totalExpenseCredit = expenseItems
      .filter((item) => item.debit_or_credit === "credit")
      .reduce((sum, item) => sum + parseFloat(item.amount || 0), 0);

    // Calculate total tax debit amounts
    let totalTaxDebit = 0;
    let totalTaxCredit = 0;

    // CGST calculation
    if (taxSummaryForm.cgst) {
      const cgstAmount = parseFloat(taxSummaryForm.cgst || 0);
      if (taxSummaryForm.cgstDebitCredit === "debit") {
        totalTaxDebit += cgstAmount;
      } else {
        totalTaxCredit += cgstAmount;
      }
    }

    // SGST calculation
    if (taxSummaryForm.sgst) {
      const sgstAmount = parseFloat(taxSummaryForm.sgst || 0);
      if (taxSummaryForm.sgstDebitCredit === "debit") {
        totalTaxDebit += sgstAmount;
      } else {
        totalTaxCredit += sgstAmount;
      }
    }

    // IGST calculation
    if (taxSummaryForm.igst) {
      const igstAmount = parseFloat(taxSummaryForm.igst || 0);
      if (taxSummaryForm.igstDebitCredit === "debit") {
        totalTaxDebit += igstAmount;
      } else {
        totalTaxCredit += igstAmount;
      }
    }

    const grandTotalDebit = totalExpenseDebit + totalTaxDebit;
    const grandTotalCredit = totalExpenseCredit + totalTaxCredit;
    const vendorAmount = parseFloat(taxSummaryForm.vendorAmount || 0);

    return {
      expenseItems: {
        debit: totalExpenseDebit,
        credit: totalExpenseCredit,
      },
      taxItems: {
        debit: totalTaxDebit,
        credit: totalTaxCredit,
      },
      totals: {
        debit: grandTotalDebit,
        credit: grandTotalCredit,
      },
      vendor: {
        amount: vendorAmount,
        type: taxSummaryForm.vendorDebitCredit,
      },
      finalTotals: {
        debit:
          grandTotalDebit +
          (taxSummaryForm.vendorDebitCredit === "debit" ? vendorAmount : 0),
        credit:
          grandTotalCredit +
          (taxSummaryForm.vendorDebitCredit === "credit" ? vendorAmount : 0),
      },
      isBalanced: function () {
        const finalDebit = this.finalTotals.debit;
        const finalCredit = this.finalTotals.credit;
        return Math.abs(finalDebit - finalCredit) < 0.01; // Allow for rounding differences
      },
    };
  };

  // ------------------------------------------------------------------
  // GST Lines (multi-rate Journal voucher GST)
  // ------------------------------------------------------------------
  // Each ``gstLines`` row represents one ``<ledger>`` posting in the
  // Tally Journal voucher: a (rate, tax_type, ledger, amount, DR/CR)
  // tuple. Mixed-rate bills have 2–N rows; a single-rate intrastate
  // has 2 rows (CGST + SGST); interstate has 1 row (IGST).
  const GST_RATE_OPTIONS = [
    ...GST_RATE_PERCENTS.filter((r) => r > 0).map((r) => `${r}%`),
    "Exempted",
    "N/A",
  ];


  // Switching off is a clean undo, done here rather than in the effect
  // below: an effect that strips rows runs once more with the previous
  // flag right after a bill loads, and that run threw away the liability
  // rows the bill was saved with — ledger included.
  const handleReverseChargeToggle = () => {
    if (isReverseCharge) {
      setGstLines((prev) =>
        prev.filter(
          (l) => !isRcmLine(l) && !String(l.id || "").startsWith("rcm-seed-"),
        ),
      );
    }
    setIsReverseCharge((on) => !on);
  };

  // Reverse charge: the liability rows, where the operator can see them.
  //
  // The server has always built these — one credit row per input GST
  // row, against the RCM payable ledger — but only on save, and it
  // picked the ledger itself. So turning the switch on changed nothing
  // on screen, and which ledger the liability landed in was not the
  // operator's call. The client asked for both: duplicate the rows as
  // soon as the switch goes on, carry the same amount, and let the
  // ledger be chosen.
  //
  // The rate string carries the marker the server uses
  // (``RCM <source rate>``) so these are recognisably the same rows.
  // ``sync_rcm_lines`` counts what is already there and creates only
  // the shortfall, so rows saved from here are left alone — including
  // the ledger chosen for them.
  useEffect(() => {
    if (isLocked) return;
    if (!isReverseCharge) return;
    setGstLines((prev) => {
      let working = prev;

      // A bill that prints no GST: the supplier never charged it, so we
      // raise the input side ourselves and the mirror loop pairs it.
      // 18% is the default slab; both columns stay editable.
      const hasInput = prev.some(
        (l) => !isRcmLine(l) && (parseFloat(l.amount || 0) || 0) !== 0,
      );
      if (!hasInput) {
        const taxable = sumItemAmounts(expenseItems);
        if (taxable > 0) {
          const splitSupply = tallyAnalysedData?.gst_type === "CGST_SGST";
          const types = splitSupply ? ["CGST", "SGST"] : ["IGST"];
          const seeded = types.map((taxType, i) => {
            const line = { rate: "18%", tax_type: taxType };
            return {
              id: `rcm-seed-${Date.now()}-${i}`,
              rate: "18%",
              tax_type: taxType,
              amount: (taxable * effectiveGstRate(line)).toFixed(2),
              ledger_id: null,
              debit_or_credit: "debit",
            };
          });
          working = [...prev.filter((l) => !isRcmLine(l)), ...seeded];
        }
      }

      const inputs = working.filter(
        (l) => !isRcmLine(l) && (parseFloat(l.amount || 0) || 0) !== 0,
      );
      const needed = [];
      const spare = [...working.filter(isRcmLine)];
      for (const input of inputs) {
        const wantRate = `${RCM_RATE_PREFIX} ${input.rate || ""}`.trim();
        const i = spare.findIndex(
          (m) =>
            m.tax_type === input.tax_type &&
            String(m.rate || "") === wantRate &&
            (parseFloat(m.amount || 0) || 0) ===
              (parseFloat(input.amount || 0) || 0),
        );
        if (i >= 0) {
          spare.splice(i, 1);
          continue;
        }
        needed.push({
          id: `rcm-${input.id}-${Date.now()}`,
          rate: wantRate,
          tax_type: input.tax_type,
          amount: input.amount,
          // Blank on purpose: this is the one the operator picks.
          ledger_id: null,
          debit_or_credit: "credit",
        });
      }

      if (working === prev && !needed.length && !spare.length) return prev;
      const keep = working.filter((l) => !spare.includes(l));
      return [...keep, ...needed];
    });
  }, [isReverseCharge, isLocked, gstLines.length, expenseItems, tallyAnalysedData?.gst_type]);

  const handleGstLineAdd = () => {
    setGstLines((prev) => [
      ...prev,
      {
        id: `gst-${Date.now()}-${Math.random()}`,
        rate: "18%",
        // Default tax type based on what's already there — if existing
        // rows are CGST/SGST, add an IGST so the user can flip; if
        // existing rows are IGST, add another IGST. Falls back to CGST.
        tax_type: prev.some((l) => l.tax_type === "IGST")
          ? "IGST"
          : prev.some((l) => l.tax_type === "SGST")
            ? "CGST"
            : prev.some((l) => l.tax_type === "CGST")
              ? "SGST"
              : "CGST",
        amount: "0.00",
        ledger_id: null,
        debit_or_credit: "debit",
      },
    ]);
  };

  const handleGstLineRemove = (lineId) => {
    setGstLines((prev) => prev.filter((l) => l.id !== lineId));
  };

  const handleGstLineChange = (lineId, field, value) => {
    setGstLines((prev) =>
      prev.map((l) => (l.id === lineId ? { ...l, [field]: value } : l)),
    );
  };

  // Tracks which adjustment ledgers the user has explicitly CLEARED in
  // this session. Without this, the auto-match useEffect would
  // immediately re-fill the field from ``tallyAnalysedData`` because
  // its condition is ``backendValue && !currentValue`` — clearing sets
  // current to null and the effect re-applies the backend value,
  // defeating the × click.
  const userClearedLedgersRef = useRef(new Set());

  // Auto round off, computed where the operator can see it.
  //
  // The backend fills round_off at analysis and at verify. In between —
  // the whole time the voucher is open and being corrected — the
  // Difference line is recomputed live from the form while Round Off
  // stays whatever was stored. So a bill analysed before that backend
  // fix, or one whose lines have just been edited, shows a stated
  // difference of a few paise beside a Round Off of 0.00 and no way to
  // close it. A client reported exactly that.
  //
  // Same rule as ``_journal_round_off`` on the server, deliberately:
  // only inside ₹1, and the round off rides on the party row's side
  // when the lines came to more than the bill says. Anything larger is
  // an extraction error and must stay visible.
  //
  // Never fights the operator: it fills a blank field once, and a
  // round off they cleared or typed themselves is left alone.
  const roundOffTouchedRef = useRef(false);
  useEffect(() => {
    if (isLocked || roundOffTouchedRef.current) return;
    if (!billTotalMatch.hasBillValue || billTotalMatch.isMatch) return;
    if (parseFloat(taxSummaryForm.round_off || 0) !== 0) return;

    const diff = billTotalMatch.diff;
    if (!diff || Math.abs(diff) >= 1) return;

    const partySide = taxSummaryForm.vendorDebitCredit || "credit";
    const other = partySide === "credit" ? "debit" : "credit";
    setTaxSummaryForm((prev) => ({
      ...prev,
      round_off: Math.abs(diff).toFixed(2),
      round_off_debit_or_credit: diff > 0 ? partySide : other,
    }));
  }, [
    isLocked,
    billTotalMatch.hasBillValue,
    billTotalMatch.isMatch,
    billTotalMatch.diff,
    taxSummaryForm.round_off,
    taxSummaryForm.vendorDebitCredit,
  ]);


  // Handle tax ledger selections. Selecting any value removes the
  // "user cleared" mark so the auto-match doesn't fight the choice;
  // clearing adds it so the auto-match doesn't re-fill from backend.
  const handleCgstLedgerSelect = (ledgerId) => {
    userClearedLedgersRef.current.delete("cgst");
    setTaxSummaryForm((prev) => ({
      ...prev,
      cgstLedgerId: ledgerId,
    }));
  };

  const handleSgstLedgerSelect = (ledgerId) => {
    userClearedLedgersRef.current.delete("sgst");
    setTaxSummaryForm((prev) => ({
      ...prev,
      sgstLedgerId: ledgerId,
    }));
  };

  const handleIgstLedgerSelect = (ledgerId) => {
    userClearedLedgersRef.current.delete("igst");
    setTaxSummaryForm((prev) => ({
      ...prev,
      igstLedgerId: ledgerId,
    }));
  };

  const handleCgstLedgerClear = () => {
    userClearedLedgersRef.current.add("cgst");
    setTaxSummaryForm((prev) => ({
      ...prev,
      cgstLedgerId: null,
    }));
  };

  const handleSgstLedgerClear = () => {
    userClearedLedgersRef.current.add("sgst");
    setTaxSummaryForm((prev) => ({
      ...prev,
      sgstLedgerId: null,
    }));
  };

  const handleIgstLedgerClear = () => {
    userClearedLedgersRef.current.add("igst");
    setTaxSummaryForm((prev) => ({
      ...prev,
      igstLedgerId: null,
    }));
  };

  const handleOtherAdjustmentLedgerSelect = (ledgerId) => {
    userClearedLedgersRef.current.delete("other_adjustment");
    setTaxSummaryForm((prev) => ({
      ...prev,
      other_adjustment_taxes: ledgerId,
    }));
  };

  const handleOtherAdjustmentLedgerClear = () => {
    userClearedLedgersRef.current.add("other_adjustment");
    setTaxSummaryForm((prev) => ({ ...prev, other_adjustment_taxes: null }));
  };

  const handleTdsLedgerSelect = (ledgerId) => {
    userClearedLedgersRef.current.delete("tds");
    setTaxSummaryForm((prev) => ({ ...prev, tdsLedgerId: ledgerId }));
  };

  const handleTdsLedgerClear = () => {
    userClearedLedgersRef.current.add("tds");
    setTaxSummaryForm((prev) => ({ ...prev, tdsLedgerId: null }));
  };

  // Picking a rate is how the amount is entered — it is withheld as a
  // percentage of what is being paid, never typed in rupees. The companion
  // effect above keeps it true as the line amounts change afterwards, so
  // this only has to answer for the rate itself.
  const handleTdsRateChange = (rateValue) => {
    const numRate = parseFloat(rateValue) || 0;
    const computedTds = Number(((taxableForTds * numRate) / 100).toFixed(2));
    setTaxSummaryForm((prev) => ({
      ...prev,
      tdsRate: numRate,
      tds: computedTds.toString(),
    }));
  };

  // The two have different rates, ledgers and sides, so switching starts
  // clean: TDS is withheld from the vendor, TCS is added to what we pay.
  const handleTdsTypeChange = (type) => {
    if (type === taxSummaryForm.tdsType) return;
    userClearedLedgersRef.current.add("tds");
    setTaxSummaryForm((prev) => ({
      ...prev,
      tdsType: type,
      tdsRate: 0,
      tds: "0",
      tdsLedgerId: null,
      tdsDebitCredit: type === "TCS" ? "debit" : "credit",
    }));
  };

  const handleRoundOffLedgerSelect = (ledgerId) => {
    userClearedLedgersRef.current.delete("round_off");
    setTaxSummaryForm((prev) => ({
      ...prev,
      round_off_taxes: ledgerId,
    }));
  };

  const handleRoundOffLedgerClear = () => {
    userClearedLedgersRef.current.add("round_off");
    setTaxSummaryForm((prev) => ({ ...prev, round_off_taxes: null }));
  };

  // Expense item manipulation functions
  const handleExpenseItemChange = (index, field, value) => {
    setExpenseItems((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const addExpenseItem = () => {
    setExpenseItems((prev) => [
      ...prev,
      {
        id: Date.now(),
        item_id: null,
        item_details: "",
        chart_of_accounts: "",
        chart_of_accounts_id: null,
        amount: "",
        debit_or_credit: "debit",
      },
    ]);
  };

  const removeExpenseItem = (index) => {
    if (expenseItems.length > 1) {
      setExpenseItems((prev) => prev.filter((_, i) => i !== index));
    }
  };

  // Handle consolidate toggle — preserve prior COA picks so a toggle does
  // not wipe user selections that never came from OCR.
  //
  // Correction 28: the toggle was a dead click whenever the backend hadn't
  // built the dataset it wanted to switch to. The first attempt at a fix made
  // it bail out early, which kept the chip and the rows in sync but still left
  // the user clicking a switch that visibly did nothing — and on payment
  // vouchers ``consolidate_prod`` is frequently absent, so that was the normal
  // case, not the edge case.
  //
  // It now always switches. The backend's arrays are used when present;
  // otherwise the rows on screen are consolidated locally by grouping on
  // (ledger, debit/credit) and summing the amounts. Grouping only ever merges
  // rows that post to the same ledger on the same side, so the debit and
  // credit totals — and therefore the double-entry check below — are
  // unchanged. The pre-consolidation rows are stashed so switching back OFF
  // restores them even with no ``products`` array to rebuild from.
  const consolidateRowsLocally = (rows) => {
    const groups = new Map();
    rows.forEach((row) => {
      const key = `${row.chart_of_accounts_id || "no-ledger"}|${
        row.debit_or_credit || "debit"
      }`;
      const existing = groups.get(key);
      if (existing) {
        existing.amount = (
          (parseFloat(existing.amount) || 0) + (parseFloat(row.amount) || 0)
        ).toFixed(2);
        // Keep the labels distinguishable rather than dropping them silently.
        if (row.item_details && !existing._labels.includes(row.item_details)) {
          existing._labels.push(row.item_details);
        }
      } else {
        groups.set(key, {
          ...row,
          amount: (parseFloat(row.amount) || 0).toFixed(2),
          _labels: row.item_details ? [row.item_details] : [],
        });
      }
    });
    return Array.from(groups.values()).map((row, index) => {
      const { _labels, ...rest } = row;
      const merged = _labels.length > 1;
      return {
        ...rest,
        // `id` doubles as the React key AND as the `item_id` sent at verify, so
        // a merged row gets a synthetic key plus `_synthetic` to stop that key
        // being posted as if it were a real backend row id.
        id: merged ? `consolidated-${index}` : rest.id,
        _synthetic: merged,
        item_details: _labels.join(", ") || rest.item_details || "",
      };
    });
  };

  const handleLinesIncludeGstToggle = () => {
    const next = !linesIncludeGst;
    setLinesIncludeGst(next);

    // Turning this on rewrites the line AMOUNTS to their taxable value.
    //
    // The earlier attempt left the amounts alone and quietly subtracted
    // the tax from the running balance instead. Nothing on screen moved
    // when the switch was flipped, so it read as a dead control — which
    // is exactly how it was reported. It was also the wrong shape: what
    // has to post is the line ledger at its NET and the GST rows at the
    // tax, and the amount box is where the operator reads the net.
    //
    // The gross is kept on the row, so switching back restores the
    // figures the document actually prints rather than a value derived
    // twice.
    const tax = (gstLines || []).reduce(
      (sum, line) => sum + (parseFloat(line.amount || 0) || 0),
      0,
    );

    // Correction 20: the GST rows have to come down with the lines.
    //
    // They were left at the figure worked out on the gross, so turning
    // the switch on produced a voucher whose lines said 59,322.03 and
    // whose tax still said 12,600 — ₹10,677.97 adrift from the bill it
    // is meant to match. Extracting tax from an inclusive amount
    // divides both by the same (1 + rate), so the rows scale together.
    setGstLines((prev) => {
      if (!prev || !prev.length) return prev;
      if (!next) {
        return prev.map((line) =>
          line.amount_gross === undefined || line.amount_gross === null
            ? line
            : { ...line, amount: line.amount_gross, amount_gross: undefined },
        );
      }
      const grossLines = expenseItems.reduce(
        (sum, item) => sum + (parseFloat(item.amount || 0) || 0),
        0,
      );
      if (!grossLines || !tax) return prev;
      const rate = tax / grossLines;
      return prev.map((line) => {
        const amount = parseFloat(line.amount || 0) || 0;
        if (!amount) return line;
        return {
          ...line,
          amount_gross: line.amount,
          amount: (amount / (1 + rate)).toFixed(2),
        };
      });
    });

    setExpenseItems((prev) => {
      if (!prev.length) return prev;

      if (!next) {
        return prev.map((item) =>
          item.amount_gross === undefined || item.amount_gross === null
            ? item
            : { ...item, amount: item.amount_gross, amount_gross: undefined },
        );
      }

      const gross = prev.reduce(
        (sum, item) => sum + (parseFloat(item.amount || 0) || 0),
        0,
      );
      if (!gross || !tax) return prev;

      // Correction 20: extract the tax, do not subtract it.
      //
      // The GST rows were worked out as a percentage OF the gross —
      // 18% of 70,000 is 12,600 — so taking them off the gross left
      // 57,400. But if the line already contains its GST then 70,000
      // IS the tax-inclusive figure, and the taxable value is
      // 70,000 / 1.18 = 59,322.03. The old arithmetic understated
      // every inclusive line, and by more the higher the rate.
      //
      // The rate is read back off the figures already on the voucher
      // rather than from a rate field, because a voucher can carry
      // several rates at once and this keeps the two in step whatever
      // the operator has entered.
      const rate = tax / gross;

      // Apportioned by share, because a voucher can carry several
      // ledger lines under one tax figure and a flat split would move
      // money between them.
      return prev.map((item) => {
        const amount = parseFloat(item.amount || 0) || 0;
        const taxable = amount / (1 + rate);
        return {
          ...item,
          amount_gross: item.amount,
          amount: taxable.toFixed(2),
        };
      });
    });
  };

  const handleConsolidateToggle = () => {
    const newConsolidateStatus = !isConsolidated;
    const tally = tallyAnalysedData;

    setIsConsolidated(newConsolidateStatus);

    const prevByKey = new Map();
    expenseItems.forEach((row) => {
      const key = row.item_id || row.item_details;
      if (key) prevByKey.set(key, row);
    });
    const resolveCOA = (item) => {
      const prev = prevByKey.get(item.id || item.item_details);
      return {
        chart_of_accounts:
          prev?.chart_of_accounts || item.chart_of_accounts || "",
        chart_of_accounts_id:
          prev?.chart_of_accounts_id || item.chart_of_accounts_id || null,
      };
    };
    const fromTally = (item, index) => ({
      id: item.id || index,
      item_id: item.id || null,
      item_details: item.item_details || "",
      ...resolveCOA(item),
      amount: item.amount ? toMoneyString(item.amount, item.amount) : "",
      debit_or_credit: item.debit_or_credit || "debit",
    });

    if (newConsolidateStatus) {
      preConsolidateRowsRef.current = expenseItems;
      if (tally?.consolidate_prod?.length > 0) {
        setExpenseItems(tally.consolidate_prod.map(fromTally));
      } else {
        setExpenseItems(consolidateRowsLocally(expenseItems));
      }
    } else if (preConsolidateRowsRef.current?.length > 0) {
      setExpenseItems(preConsolidateRowsRef.current);
      preConsolidateRowsRef.current = null;
    } else if (tally?.products?.length > 0) {
      setExpenseItems(tally.products.map(fromTally));
    }
  };

  // Transform form data to API format
  const transformToVerifyFormat = () => {
    // Helper function to ensure proper decimal formatting
    const formatDecimal = (value) => {
      const num = parseFloat(value) || 0;
      return parseFloat(num.toFixed(2)); // Convert to string with 2 decimals then back to number
    };

    // Get vendor ledger information
    const selectedVendor = billForm.selectedVendor;

    // Get tax ledger information for the legacy bill-level ``taxes`` block.
    //
    // ``gst_lines`` is authoritative; this block is kept for older backend
    // readers. Its ledger is derived from the GST Lines table (the line
    // carrying the largest amount wins when rates use different ledgers)
    // because the bill-level dropdowns no longer exist —
    // ``taxSummaryForm.*LedgerId`` is only ever set by backend auto-match.
    const dominantGstLineLedgerId = (taxType) => {
      const byLedger = {};
      (gstLines || []).forEach((line) => {
        if (line.tax_type !== taxType) return;
        const amount = parseFloat(line.amount || 0);
        if (amount <= 0 || !line.ledger_id) return;
        byLedger[line.ledger_id] = (byLedger[line.ledger_id] || 0) + amount;
      });
      const ranked = Object.entries(byLedger).sort((a, b) => b[1] - a[1]);
      return ranked.length > 0 ? ranked[0][0] : null;
    };
    const findTaxLedger = (options, taxType, fallbackId) =>
      options.find((ledger) => ledger.id === dominantGstLineLedgerId(taxType)) ||
      options.find((ledger) => ledger.id === fallbackId);

    const cgstLedger = findTaxLedger(
      cgstLedgerOptions,
      "CGST",
      taxSummaryForm.cgstLedgerId,
    );
    const sgstLedger = findTaxLedger(
      sgstLedgerOptions,
      "SGST",
      taxSummaryForm.sgstLedgerId,
    );
    const igstLedger = findTaxLedger(
      igstLedgerOptions,
      "IGST",
      taxSummaryForm.igstLedgerId,
    );
    const tdsLedger = tdsLedgerOptions.find(
      (ledger) => ledger.id === taxSummaryForm.tdsLedgerId,
    );
    const otherAdjustmentLedger = ledgerOptions.find(
      (ledger) => ledger.id === taxSummaryForm.other_adjustment_taxes,
    );
    const roundOffLedger = ledgerOptions.find(
      (ledger) => ledger.id === taxSummaryForm.round_off_taxes,
    );

    const transformedData = {
      bill_id: billId,
      analyzed_bill: expenseBillData?.analyzed_bill?.id || null,
      analyzed_data: {
        name: billForm.vendorName || "Unknown",
        // Explicit vendor ledger UUID — backend prefers this over
        // name lookup (which could pick wrong ledger on collision).
        vendor_id: billForm.selectedVendor?.id || null,
        // Payment Mode (Correction 26) — the Bank/Cash ledger actually
        // used to pay this voucher; required for verify + sync and
        // emitted as the Bank/Cash posting in the sync XML.
        payment_mode_id: billForm.selectedPaymentMode?.id || null,
        voucher: billForm.billNumber || "",
        bill_no: billForm.billNumber || "",
        bill_date: billForm.billDate || "",
        voucher_date: billForm.voucherDate || "",
        due_date: billForm.dueDate || "",
        total: formatDecimal(billForm.totalAmount),
        company_id: selectedVendor?.company || billForm.companyId || "Unknown",
        vendor_debit_or_credit: taxSummaryForm.vendorDebitCredit || "credit",
        vendor_amount: formatDecimal(taxSummaryForm.vendorAmount),
        // Multi-rate GST as a flat array — one entry per (rate, ledger)
        // bucket. Backend wipes + recreates ``TallyExpenseGstLine``
        // rows from this list on verify. The legacy ``taxes.cgst/sgst/
        // igst`` block is still sent below (as rollup sums) for old
        // backend readers; the backend prioritises gst_lines when
        // present.
        gst_lines: gstLines.map((line) => ({
          rate: line.rate || "",
          tax_type: line.tax_type,
          amount: formatDecimal(line.amount),
          ledger: line.ledger_id || null,
          debit_or_credit: line.debit_or_credit || "debit",
        })),
        taxes: {
          igst: {
            amount: formatDecimal(
              gstLines
                .filter((l) => l.tax_type === "IGST" && !isRcmLine(l))
                .reduce((s, l) => s + (parseFloat(l.amount) || 0), 0),
            ),
            ledger: igstLedger?.name || "",
            ledger_id: igstLedger?.id || null,
            debit_or_credit: taxSummaryForm.igstDebitCredit || "debit",
          },
          cgst: {
            amount: formatDecimal(
              gstLines
                .filter((l) => l.tax_type === "CGST" && !isRcmLine(l))
                .reduce((s, l) => s + (parseFloat(l.amount) || 0), 0),
            ),
            ledger: cgstLedger?.name || "",
            ledger_id: cgstLedger?.id || null,
            debit_or_credit: taxSummaryForm.cgstDebitCredit || "debit",
          },
          sgst: {
            amount: formatDecimal(
              gstLines
                .filter((l) => l.tax_type === "SGST" && !isRcmLine(l))
                .reduce((s, l) => s + (parseFloat(l.amount) || 0), 0),
            ),
            ledger: sgstLedger?.name || "",
            ledger_id: sgstLedger?.id || null,
            debit_or_credit: taxSummaryForm.sgstDebitCredit || "debit",
          },
          // Tax deducted at source on this payment. All three parts travel:
          // the backend stores them on the analysed row and the sync payload
          // emits the ledger line under Current Liabilities from them. This
          // block used to be a hard zero, which wiped any extracted figure
          // the moment the voucher was verified.
          tds: {
            amount: formatDecimal(taxSummaryForm.tds),
            ledger: tdsLedger?.name || "",
            ledger_id: tdsLedger?.id || null,
            debit_or_credit: taxSummaryForm.tdsDebitCredit || "credit",
            type: taxSummaryForm.tdsType,
            // Saved for TCS. The TDS rate is worked out again on load
            // from tds / subtotal.
            rate: parseFloat(taxSummaryForm.tdsRate) || 0,
          },
          other_adjustment: {
            amount: formatDecimal(taxSummaryForm.other_adjustment),
            ledger: otherAdjustmentLedger?.name || "",
            ledger_id: otherAdjustmentLedger?.id || null,
            debit_or_credit:
              taxSummaryForm.other_adjustment_debit_or_credit || "debit",
          },
          round_off: {
            amount: formatDecimal(taxSummaryForm.round_off),
            ledger: roundOffLedger?.name || "",
            ledger_id: roundOffLedger?.id || null,
            debit_or_credit:
              taxSummaryForm.round_off_debit_or_credit || "debit",
          },
        },
        // BE reads `payment_items`, not `expense_items` — the old key
        // caused every individual-mode verify to silently drop line
        // updates on the backend.
        payment_items: expenseItems.map((item) => {
          const coaLedger = ledgerOptions.find(
            (ledger) => ledger.id === item.chart_of_accounts_id,
          );
          return {
            // A locally merged row (consolidate toggled on with no
            // backend-built `consolidate_prod`) has no single source row, so it
            // must not post its synthetic React key as a backend id.
            item_id: item._synthetic ? null : item.id,
            item_details: item.item_details || "",
            // UUID first — backend prefers `chart_of_accounts_id` and only falls back to name.
            chart_of_accounts_id: item.chart_of_accounts_id || null,
            chart_of_accounts: coaLedger?.name || "",
            amount: formatDecimal(item.amount),
            debit_or_credit: item.debit_or_credit || "debit",
          };
        }),
        consolidate: isConsolidated,
        lines_include_gst: linesIncludeGst,
        is_reverse_charge: isReverseCharge,
        input_not_eligible: inputNotEligible,
        ...(isConsolidated
          ? {
              consolidate_prod: expenseItems.map((item) => {
                const coaLedger = ledgerOptions.find(
                  (ledger) => ledger.id === item.chart_of_accounts_id,
                );
                return {
                  item_details: item.item_details || "",
                  chart_of_accounts_id: item.chart_of_accounts_id || null,
                  chart_of_accounts: coaLedger?.name || "",
                  amount: formatDecimal(item.amount),
                  debit_or_credit: item.debit_or_credit || "debit",
                };
              }),
            }
          : {}),
      },
    };

    return transformedData;
  };

  // Save function. Resolves to whether it saved.
  const handleSave = async () => {
    if (verifyInFlightRef.current) return false;
    try {
      // Validation before verification
      if (hasValidationErrors()) {
        const errorMessages = getValidationErrorMessages();
        const errorText =
          errorMessages.length > 1
            ? `Please fix the following issues:\n${errorMessages.map((msg, idx) => `${idx + 1}. ${msg}`).join("\n")}`
            : errorMessages[0];
        globalToast.error(errorText);
        return false;
      }

      verifyInFlightRef.current = true;
      setIsVerifying(true);

      // Transform data to the required API format
      const verifyData = transformToVerifyFormat();

      // Call the verify API
      await verifyExpenseBill({
        organizationId: selectedOrganization?.id,
        ...verifyData,
      });

      globalToast.success("Payment voucher verified successfully");

      // Navigate to payment voucher list after successful verification
      // navigate('/tally/payment-voucher');

      // Refill the form from the saved bill.
      const { isError } = await refetch();
      if (!isError) setSavedCount((n) => n + 1);
      return true;
    } catch (error) {
      console.error("Failed to verify payment voucher:", error);

      const errorMessage = extractErrorMessage(error, "Failed to verify payment voucher");
      const errorDetails = extractErrorData(error).details || "";

      setErrorAlert({
        show: true,
        message: errorMessage,
        details: errorDetails,
      });
      return false;
    } finally {
      setIsVerifying(false);
      verifyInFlightRef.current = false;
    }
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
      if (hasEdits() && !(await handleSave())) return;

      const guarded = await tallySyncWithMastersGuard(() =>
        syncExpenseBill({ organizationId: selectedOrganization?.id, billId }),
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
        globalToast.success("Payment voucher synced to Tally");
      } else if (pendingCount > 0) {
        globalToast.info(
          `Queued. Tally will import ${pendingCount} new master${pendingCount > 1 ? "s" : ""} first.`,
        );
      } else {
        globalToast.info(
          "Payment voucher queued for Tally. Waiting for Tally to confirm.",
        );
      }
      refetch();
    } catch (error) {
      console.error("Failed to sync payment voucher:", error);
      globalToast.error(extractErrorMessage(error, "Failed to sync payment voucher to Tally"));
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
    // Navigate back to payment voucher list
    navigate("/tally/payment-voucher");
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
          Failed to load payment voucher
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4">
          {error?.data?.message ||
            error?.message ||
            "An error occurred while fetching payment voucher details."}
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
            title="Back to payment vouchers"
          >
            <Icon icon="heroicons:arrow-left" className="text-sm" />
          </button>
          <div className="min-w-0">
            {/* Correction 33: the document number alone does not say
                 which kind of voucher this is. */}
            <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">
              Payment voucher
            </div>
            <h1 className="text-base md:text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {billInfo?.bill_munshi_name || "Payment voucher"}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {billInfo?.status ? `Status: ${billInfo.status === "Synced" && billInfo?.tally_synced === false ? (billInfo?.tally_sync_message ? "Tally sync failed" : "Sync pending in Tally") : billInfo.status}` : "Payment voucher detail"}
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
          {/* Quick-add masters moved out of this toolbar — each "+"
              now sits on the label / column header of the dropdown
              it feeds. */}
          <button
            type="button"
            onClick={() => guard(() => navigate(`/tally/payment-voucher/${expenseBillData?.previous_bill}`))}
            disabled={!expenseBillData?.previous_bill}
            className={BTN_SECONDARY}
            title={expenseBillData?.previous_bill ? "Go to previous bill" : "No previous bill"}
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
          {/* Correction 15: filing a voucher under the wrong type is
              something you notice while reading it, not while scanning
              the list. Locked once posted, like Trash. */}
          <MoveVoucherMenu
            billId={billId}
            module="tally"
            from="payment"
            useMoveBills={useMoveTallyPaymentVouchers}
            disabled={isLocked}
            onMoved={() => navigate("/tally/payment-voucher")}
          />
          <button
            type="button"
            onClick={() => guard(() => navigate(`/tally/payment-voucher/${expenseBillData?.next_bill}`))}
            disabled={!expenseBillData?.next_bill}
            className={BTN_SECONDARY}
            title={expenseBillData?.next_bill ? "Go to next bill" : "No next bill"}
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
                    ? "Resolve validation issues before verifying"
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

      {/* Verification error alert */}
      {errorAlert.show && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/60">
          <Icon icon="heroicons:exclamation-triangle" className="text-rose-600 dark:text-rose-400 text-base shrink-0 mt-0.5" />
          <div className="flex-1 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            <p className="font-semibold text-rose-800 dark:text-rose-300">Verification error</p>
            <p className="mt-1 text-xs">{errorAlert.message}</p>
            {errorAlert.details && (
              <div className="mt-2 p-2 rounded-md bg-white dark:bg-slate-900 border border-rose-100 dark:border-rose-900/60 text-xs text-rose-700/80 dark:text-rose-400/80">
                {errorAlert.details}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setErrorAlert({ show: false, message: "", details: "" })}
            className="shrink-0 text-rose-500 hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
            aria-label="Dismiss alert"
          >
            <Icon icon="heroicons:x-mark" className="text-lg" />
          </button>
        </div>
      )}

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
                      <div className="w-full h-full">
                        <iframe
                          src={billInfo.file}
                          className="w-full h-full border-0"
                          title="Bill PDF Document"
                        />
                      </div>
                    ) : (
                      // Image Viewer with Zoom
                      <div
                        className={`w-full min-h-full flex ${
                          zoomLevel === 1
                            ? "items-center justify-center"
                            : "items-start justify-start"
                        } p-4`}
                        style={{ cursor: zoomLevel > 1 ? "move" : "default" }}
                      >
                        <img
                          src={billInfo.file}
                          alt="Bill Document"
                          className="h-auto"
                          style={{ width: `${zoomLevel * 100}%` }}
                          onError={(e) => {
                            e.target.style.display = "none";
                            e.target.nextSibling.style.display = "flex";
                          }}
                        />
                        <div
                          style={{ display: "none" }}
                          className="flex flex-col items-center"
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
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-visible">
              {/* The voucher opens the way the paper does: the party
                  on the left, what it comes to on the right. The name
                  IS the picker — the same control, dressed as the
                  document's title. */}
              <div className="px-5 pt-4 pb-3 flex flex-wrap items-start justify-between gap-4">
                {/* Correction 9.3: sized to its content, as the purchase
                    page already is. `flex-1` stretched this column to
                    fill the row, which dragged the party picker out to
                    the full width of the card. */}
                <div className="min-w-0">
                  <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500 mb-1">
                    Paid to
                  
                    {/* The party is required on every voucher; the
                        label says so rather than waiting for verify
                        to reject the bill. */}
                    <span aria-hidden="true" title="Required" className="text-rose-500 dark:text-rose-400">*</span>
                  </div>
                  <QuickAddGroup
                    kind="vendor"
                    onCreated={handleVendorCreated}
                    disabled={isLocked}
                    title="Vendor ledger not in the list? Create one"
                    // Correction 30: seed from the bill's OCR data, not
                    // from `billForm.vendorName` — that holds the matched
                    // Tally vendor once one is selected.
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
                      value={billForm.selectedVendor?.id || null}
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
                          <div className="font-medium text-slate-900 dark:text-white text-sm">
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
                  {/* {billForm.selectedVendor &&
                    billForm.selectedVendor.organization_id !==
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
                  {/* Correction 5, same gap as the receipt voucher: the
                      party's GSTIN sits beside the party, as on the
                      purchase page, not in the details grid. */}
                  <div className="mt-0.5 flex items-center gap-2 flex-wrap">
                    <input
                      type="text"
                      name="vendorGST"
                      value={billForm.vendorGST}
                      onChange={(e) =>
                        handleFormChange("vendorGST", e.target.value)
                      }
                      placeholder="GSTIN not on the voucher"
                      aria-label="GST number"
                      disabled={isLocked}
                      readOnly={
                        billForm.selectedVendor &&
                        billForm.selectedVendor.gst_in &&
                        !isLocked
                      }
                      className={`${FLAT_FIELD} font-mono text-xs! font-normal! w-[22ch]`}
                    />
                  </div>
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500 mb-1">
                    Payment total
                  </div>
                  <div className="text-2xl font-black tabular-nums tracking-tight text-slate-900 dark:text-white">
                    {cur}
                    {Number(parseFloat(billForm.totalAmount) || 0).toFixed(2)}
                  </div>
                </div>
              </div>

              {/* The fields of the voucher. No heading and no icon: the
                  fields below say what they hold. */}
              <div className="px-5 pb-4 border-b border-t border-slate-200 dark:border-slate-800 pt-3">
                <FieldGrid>
                  <FieldCell label="Bill number">
                    <input
                      type="text"
                      value={billForm.billNumber}
                      onChange={(e) =>
                        handleFormChange("billNumber", e.target.value)
                      }
                      placeholder="not on the bill"
                      disabled={isLocked}
                      className={FLAT_FIELD}
                    />
                  </FieldCell>

                  <FieldCell label="Bill date" error={dateErrors.billDate}>
                    <input
                      type="date"
                      value={billForm.billDate}
                      onChange={(e) =>
                        handleDateChange("billDate", e.target.value)
                      }
                      min="1900-01-01"
                      max="2100-12-31"
                      disabled={isLocked}
                      className={FLAT_FIELD}
                    />
                  </FieldCell>

                  <FieldCell label="Voucher date">
                    <input
                      type="date"
                      value={billForm.voucherDate}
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
                      value={billForm.dueDate}
                      onChange={(e) =>
                        handleDateChange("dueDate", e.target.value)
                      }
                      min="1900-01-01"
                      max="2100-12-31"
                      disabled={isLocked}
                      className={FLAT_FIELD}
                    />
                  </FieldCell>

                  <FieldCell
                    label="Payment Mode"
                    required
                    missing={isPaymentModeRequired}
                    hint="The Bank or Cash ledger this actually posts to"
                  >
                    <SearchableDropdown
                      options={paymentModeOptions}
                      value={billForm.selectedPaymentMode?.id || null}
                      onChange={handlePaymentModeSelect}
                      onClear={handlePaymentModeClear}
                      placeholder="Select…"
                      searchPlaceholder="Search ledgers…"
                      optionLabelKey="name"
                      optionValueKey="id"
                      disabled={isLocked}
                      size="sm"
                    />
                    <SuggestionChip
                      suggestion={suggestions.payment_mode}
                      filled={!!billForm.selectedPaymentMode}
                      disabled={isLocked}
                      onApply={(s) => handlePaymentModeSelect(s.value)}
                    />
                  </FieldCell>

                  {/* Currency correction: two boxes, not one. The
                      accounting currency is always the rupee — that is
                      what posts to Tally — while the billing currency
                      is whatever the document was raised in. */}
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
                        ? `1 ${tallyAnalysedData.currency} = ${tallyAnalysedData.exchange_rate} INR`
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
                          globalToast.error(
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
                </FieldGrid>
              </div>

              {/* Line Items Section */}
              <div className="relative p-5 border-b border-slate-200 dark:border-slate-800">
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
                      {/* The same pills, in the same order, as every
                          other voucher. They were a different height
                          here (px-2.5 py-1 rounded-md against the h-8
                          rounded-lg used elsewhere) and reverse charge
                          was amber while every other switch is blue —
                          which read as a warning rather than a
                          setting. */}
                      {/* Lines that already hold their GST.
                          The purchase and sales vouchers have had this
                          since migration 0046; a receipt or payment can
                          be raised against an MRP-priced document just
                          as easily, and without the switch the operator
                          had to restate every line by hand. */}
                      <SwitchPill label="Lines include GST">
                        <Switch
                          value={linesIncludeGst}
                          onChange={handleLinesIncludeGstToggle}
                          disabled={isLocked}
                          activeClass="bg-blue-600"
                        />
                      </SwitchPill>

                      <SwitchPill
                        label="Reverse charge"
                        title="You pay the GST instead of the supplier."
                      >
                        <Switch
                          value={isReverseCharge}
                          onChange={handleReverseChargeToggle}
                          disabled={isLocked}
                          activeClass="bg-blue-600"
                        />
                      </SwitchPill>
                      <SwitchPill label="Consolidate Items">
                        <Switch
                          value={isConsolidated}
                          onChange={handleConsolidateToggle}
                          disabled={isLocked}
                          activeClass="bg-blue-600"
                        />
                      </SwitchPill>
                      <button
                        onClick={addExpenseItem}
                        disabled={isLocked}
                        className={`inline-flex items-center justify-center h-8 w-8 p-0 text-xs font-semibold text-white bg-green-600 border border-transparent rounded-lg shadow-sm hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-green-500 transition-all duration-200 ${
                          isLocked
                            ? "opacity-50 cursor-not-allowed bg-gray-400 hover:bg-gray-400"
                            : ""
                        }`}
                        title={
                          isConsolidated ? "Add consolidated item" : "Add item"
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

                  {/* Enhanced Expense Items Table - Scrollable */}
                  {/* Correction 30: sized to its rows. A fixed 400px floor
                      left about 300px of white space under a
                      single line and pushed the GST box below the
                      fold, which is why it read as missing. The
                      scroller below still caps a long bill. */}
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
                    <div className="overflow-x-auto">
                      <div className="max-h-[600px] overflow-y-auto">
                        <table className="w-full min-w-[800px]">
                          <thead className="bg-slate-50 dark:bg-slate-900/60 sticky top-0 z-10">
                            <tr>
                              <th className="px-3 py-2 text-left text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-[0.12em] border-b border-slate-200 dark:border-slate-800 min-w-[300px]">
                                Item Details
                              </th>
                              <th className="px-3 py-2 text-left text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-[0.12em] border-b border-slate-200 dark:border-slate-800 min-w-[200px]">
                                Expense Ledger{" "}
                                <span className="text-red-500">*</span>
                                <ApplyLedgerToAll
                                  options={ledgerOptions}
                                  value={bulkLedgerId}
                                  onChange={setBulkLedgerId}
                                  onApply={handleChartOfAccountsApplyAll}
                                  disabled={isLocked}
                                  loading={ledgersLoading}
                                  optionLabelKey="name"
                                  optionValueKey="id"
                                  placeholder="Select expense ledger..."
                                  searchPlaceholder="Type to search expense ledgers..."
                                />
                              </th>
                              <th className="px-3 py-2 text-right text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-[0.12em] border-b border-slate-200 dark:border-slate-800 min-w-[120px]">
                                Amount
                              </th>
                              <th className="px-3 py-2 text-center text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-[0.12em] border-b border-slate-200 dark:border-slate-800 min-w-[120px]">
                                Type
                              </th>
                              <th className="px-3 py-2 text-center text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-[0.12em] border-b border-slate-200 dark:border-slate-800 min-w-[80px]">
                                Actions
                              </th>
                            </tr>
                          </thead>
                          <tbody className="bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
                            {expenseItems.map((item, index) => (
                              <tr
                                key={item.id}
                                className="hover:bg-slate-50 dark:bg-slate-900/60 transition-colors duration-150 [&>td]:align-top"
                              >
                                {/* Item Details */}
                                <td className="px-3 py-2">
                                  {/* Correction 41: item details are
                                      optional — no required ring. */}
                                  <div>
                                    <textarea
                                      value={item.item_details}
                                      onChange={(e) =>
                                        handleExpenseItemChange(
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
                                      rows={3}
                                    />
                                  </div>
                                </td>

                                <td className="px-3 py-2">
                                  <QuickAddGroup
                                    kind="ledger"
                                    disabled={isLocked}
                                    // Line-item column = Expense Ledger. Was
                                    // wired to Bank / Cash by mistake so the
                                    // + icon opened the wrong modal.
                                    ledgerDefaultParent="Indirect Expenses"
                                    ledgerTitle="Add New Expense Ledger"
                                    title="Ledger not in the list? Create one"
                                    className={`${
                                      !item.chart_of_accounts_id && !isLocked
                                        ? "ring-2 ring-rose-300 dark:ring-rose-800 rounded-md"
                                        : ""
                                    }`}
                                  >
                                    <SearchableDropdown
                                      triggerClassName="rounded-r-none"
                                      options={ledgerOptions}
                                      value={item.chart_of_accounts_id || null}
                                      onChange={(ledgerId) =>
                                        handleChartOfAccountsSelect(
                                          index,
                                          ledgerId,
                                        )
                                      }
                                      onClear={() =>
                                        handleChartOfAccountsClear(index)
                                      }
                                      placeholder="Select expense ledger..."
                                      searchPlaceholder="Type to search expense ledgers..."
                                      optionLabelKey="name"
                                      optionValueKey="id"
                                      loading={ledgersLoading}
                                      disabled={isLocked}
                                      renderOption={(ledger) => (
                                        <div className="flex flex-col py-1">
                                          <div className="font-medium text-slate-900 dark:text-white text-sm">
                                            {ledger.name}
                                          </div>
                                        </div>
                                      )}
                                    />
                                  </QuickAddGroup>
                                </td>

                                <td className="px-3 py-2">
                                  <input
                                    type="number"
                                    value={item.amount}
                                    onChange={(e) =>
                                      handleExpenseItemChange(
                                        index,
                                        "amount",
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
                                  {/* Correction 16: the box holds the
                                      taxable value while "Lines include
                                      GST" is on, so the figure printed
                                      on the document would otherwise
                                      vanish from the screen and there
                                      would be nothing left to reconcile
                                      against. The slot keeps its height
                                      either way, so the row does not
                                      move when the switch is flipped. */}
                                  <div className="mt-1 h-[13px] text-right text-[10px] leading-[13px] text-slate-500 dark:text-slate-400">
                                    {item.amount_gross
                                      ? `Gross ${cur}${(parseFloat(item.amount_gross) || 0).toFixed(2)}`
                                      : null}
                                  </div>
                                </td>

                                {/* Debit/Credit Type */}
                                <td className="px-3 py-2">
                                  <select
                                    value={item.debit_or_credit}
                                    onChange={(e) =>
                                      handleExpenseItemChange(
                                        index,
                                        "debit_or_credit",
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
                                    <option value="debit">Debit</option>
                                    <option value="credit">Credit</option>
                                  </select>
                                </td>

                                {/* Actions */}
                                <td className="px-3 py-2 text-center">
                                  {expenseItems.length > 1 && (
                                    <button
                                      onClick={() => removeExpenseItem(index)}
                                      disabled={isLocked}
                                      className={`inline-flex items-center justify-center w-8 h-8 text-red-600 bg-red-100 rounded-full hover:bg-red-200 transition-colors ${
                                        isLocked
                                          ? "opacity-50 cursor-not-allowed bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                                          : ""
                                      }`}
                                      title="Remove Item"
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
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Expense Items Summary */}
                      <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
                        <div className="flex justify-between items-center text-sm">
                          <span className="text-slate-600 dark:text-slate-400">
                            Total Items: {expenseItems.length}{" "}
                            {isConsolidated && (
                              <span className="text-blue-600 font-medium ml-2">
                                (Consolidated)
                              </span>
                            )}
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-white">
                            Subtotal: {cur}
                            {expenseItems
                              .reduce(
                                (sum, item) =>
                                  sum + parseFloat(item.amount || 0),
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
              </div>

              {/* Tax and the other postings. No heading: the tables
                  below name themselves, and a heading over them made
                  the GST table read as a sub-part of something rather
                  than as part of the voucher. */}
              <div className="p-5 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2 mb-3 flex-wrap">

                  {/* Bill-image reconciliation badge — informational only.
                      Flags drift between the values printed on the original
                      invoice and the user-edited tax values. Mismatch
                      shows in AMBER (warning), not red (error) — it does
                      NOT block verification. Hidden when the bill image
                      had no tax values to extract. */}
                  {billTaxMatch.hasBillValues && (
                    <span
                      className={`ml-auto inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold uppercase tracking-wide ring-1 ${
                        billTaxMatch.isMatch
                          ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 ring-emerald-200 dark:ring-emerald-900/60"
                          : "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 ring-amber-200 dark:ring-amber-900/60"
                      }`}
                    >
                      <Icon
                        icon={
                          billTaxMatch.isMatch
                            ? "heroicons:check-circle"
                            : "heroicons:information-circle"
                        }
                        className="text-[12px]"
                      />
                      {billTaxMatch.isMatch
                        ? "Matches bill"
                        : `Differs from bill · ${billTaxMatch.mismatches
                            .map((k) => k.toUpperCase())
                            .join(" + ")}`}
                    </span>
                  )}
                </div>

                {/* Detail row on bill mismatch — informational warning,
                    NOT an error. The operator can verify regardless;
                    this surfaces the gap so they can sanity-check. */}
                {billTaxMatch.hasBillValues && !billTaxMatch.isMatch && (
                  <div className="mb-3 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/30 px-3 py-2">
                    <div className="flex items-start gap-2">
                      <Icon
                        icon="heroicons:information-circle"
                        className="text-amber-600 dark:text-amber-400 text-base mt-0.5 shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        {/* Correction 45: only the tax types that actually differ.
                            A row like "IGST Line ₹0.00 · Bill ₹0.00" is
                            not a discrepancy and reading it as one
                            sent people hunting for a problem that
                            was never there. */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[11px]">
                          {billTaxMatch.mismatches.map((k) => {
                            return (
                              <div
                                key={k}
                                className="rounded-md px-2 py-1.5 ring-1 bg-white dark:bg-slate-900 ring-amber-200 dark:ring-amber-900/60"
                              >
                                <div className="font-bold uppercase text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">
                                  {k}
                                </div>
                                <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                                  Edited {cur}{billTaxMatch.editedValues[k].toFixed(2)} · Bill {cur}
                                  {billTaxMatch.billValues[k].toFixed(2)}
                                </div>
                                <div className="font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-400 mt-0.5">
                                  Δ {billTaxMatch.diffs[k] > 0 ? "+" : ""}{cur}
                                  {billTaxMatch.diffs[k].toFixed(2)}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* ──────────────────────────────────────────────────
                    GST Lines table — multi-rate Journal voucher GST.
                    Each row maps 1:1 to a <ledger> entry in the sync
                    XML. A single-rate intrastate bill has 2 rows
                    (CGST + SGST); interstate has 1 (IGST); mixed-rate
                    bills can have N rows.
                    ────────────────────────────────────────────────── */}
                {(() => {
                  const gstSelectCls =
                    "w-full px-2 py-1.5 text-xs text-slate-900 dark:text-white bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60 disabled:cursor-not-allowed appearance-none cursor-pointer";
                  // Per-row ledger pool depends on tax_type.
                  const optionsForType = (taxType) => {
                    if (taxType === "CGST") return cgstLedgerOptions;
                    if (taxType === "SGST") return sgstLedgerOptions;
                    if (taxType === "IGST") return igstLedgerOptions;
                    return [];
                  };
                  // A liability row posts to the RCM payable group, not
                  // to the input-credit ledgers: the same account on both
                  // sides would cancel the credit out.
                  const optionsForLine = (line) => {
                    if (!isRcmLine(line)) return optionsForType(line.tax_type);
                    const needle = (line.tax_type || "").toLowerCase();
                    const narrowed = rcmLedgerOptions.filter((l) =>
                      (l.name || "").toLowerCase().includes(needle),
                    );
                    return narrowed.length ? narrowed : rcmLedgerOptions;
                  };
                  const loadingForType = (taxType) => {
                    if (taxType === "CGST") return cgstLedgersLoading;
                    if (taxType === "SGST") return sgstLedgersLoading;
                    if (taxType === "IGST") return igstLedgersLoading;
                    return false;
                  };
                  const loadingForLine = (line) =>
                    isRcmLine(line) ? rcmLedgersLoading : loadingForType(line.tax_type);

                  return (
                    <div className="mb-4">
                      <div className="flex flex-wrap items-center justify-end gap-2 mb-2">
                        <SwitchPill
                          label="Input not eligible"
                          title="The GST on this bill cannot be claimed as input credit."
                        >
                          <Switch
                            value={inputNotEligible}
                            onChange={() => setInputNotEligible((on) => !on)}
                            disabled={isLocked}
                            activeClass="bg-blue-600"
                          />
                        </SwitchPill>
                        <button
                          type="button"
                          onClick={handleGstLineAdd}
                          disabled={isLocked}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Icon icon="heroicons:plus" className="text-[12px]" />
                          Add GST line
                        </button>
                      </div>

                      <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                        {/* Header */}
                        <div className="hidden md:grid grid-cols-[80px_80px_110px_minmax(180px,1fr)_100px_40px] gap-2 px-2 py-2 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 rounded-t-lg">
                          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">Rate</span>
                          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">Type</span>
                          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400 text-right">Amount ({cur})</span>
                          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">Ledger</span>
                          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">DR/CR</span>
                          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400 text-center">×</span>
                        </div>

                        {gstLines.length === 0 ? (
                          <div className="px-3 py-4 text-center text-[12px] italic text-slate-500 dark:text-slate-400">
                            No GST lines.
                          </div>
                        ) : (
                          <div className="divide-y divide-slate-100 dark:divide-slate-800">
                            {gstLines.map((line) => {
                              const amountVal = parseFloat(line.amount || 0);
                              // Must use the same non-zero test as
                              // `getGstLinesWithoutLedger`. A ring that
                              // disagrees with the gate is how Correction 47
                              // happened: blocked on verify, nothing on screen
                              // pointing at the field to fix.
                              const missingLedger =
                                amountVal !== 0 &&
                                !line.ledger_id &&
                                !isLocked;
                              return (
                                <div
                                  key={line.id}
                                  className="grid grid-cols-[80px_80px_110px_minmax(180px,1fr)_100px_40px] gap-2 px-2 py-2 items-center"
                                >
                                  {/* Rate */}
                                  <select
                                    value={line.rate}
                                    onChange={(e) =>
                                      handleGstLineChange(
                                        line.id,
                                        "rate",
                                        e.target.value,
                                      )
                                    }
                                    disabled={isLocked}
                                    className={gstSelectCls}
                                  >
                                    {gstRateOptionsFor(
                                      GST_RATE_OPTIONS,
                                      line.rate,
                                      billForm.billDate,
                                    ).map((r) => (
                                      <option key={r} value={r}>
                                        {gstRateLabel(r)}
                                      </option>
                                    ))}
                                  </select>

                                  {/* Tax type */}
                                  <select
                                    value={line.tax_type}
                                    onChange={(e) => {
                                      // Type change ⇒ clear ledger (the
                                      // dropdown pool is type-specific).
                                      handleGstLineChange(
                                        line.id,
                                        "tax_type",
                                        e.target.value,
                                      );
                                      handleGstLineChange(
                                        line.id,
                                        "ledger_id",
                                        null,
                                      );
                                    }}
                                    disabled={isLocked}
                                    className={gstSelectCls}
                                  >
                                    <option value="CGST">CGST</option>
                                    <option value="SGST">SGST</option>
                                    <option value="IGST">IGST</option>
                                  </select>

                                  {/* Amount — typing-friendly editable */}
                                  <EditableTaxAmount
                                    value={line.amount}
                                    disabled={isLocked}
                                    onCommit={(v) =>
                                      handleGstLineChange(line.id, "amount", v)
                                    }
                                  />

                                  {/* Ledger */}
                                  <div
                                    className={`relative ${
                                      missingLedger
                                        ? "ring-2 ring-rose-300 dark:ring-rose-800 rounded-md"
                                        : ""
                                    }`}
                                  >
                                    <SearchableDropdown
                                      options={optionsForLine(line)}
                                      value={line.ledger_id || null}
                                      onChange={(id) =>
                                        handleGstLineChange(
                                          line.id,
                                          "ledger_id",
                                          id,
                                        )
                                      }
                                      onClear={() =>
                                        handleGstLineChange(
                                          line.id,
                                          "ledger_id",
                                          null,
                                        )
                                      }
                                      placeholder={`Select ${line.tax_type} ledger…`}
                                      searchPlaceholder={`Search ${line.tax_type} ledgers…`}
                                      optionLabelKey="name"
                                      optionValueKey="id"
                                      loading={loadingForLine(line)}
                                      disabled={isLocked}
                                      size="sm"
                                    />
                                  </div>

                                  {/* DR/CR */}
                                  <select
                                    value={line.debit_or_credit}
                                    onChange={(e) =>
                                      handleGstLineChange(
                                        line.id,
                                        "debit_or_credit",
                                        e.target.value,
                                      )
                                    }
                                    disabled={isLocked}
                                    className={gstSelectCls}
                                  >
                                    <option value="debit">Debit</option>
                                    <option value="credit">Credit</option>
                                  </select>

                                  {/* Delete */}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleGstLineRemove(line.id)
                                    }
                                    disabled={isLocked}
                                    title="Remove this GST line"
                                    className="inline-flex items-center justify-center w-7 h-7 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-40 disabled:cursor-not-allowed"
                                  >
                                    <Icon
                                      icon="heroicons:trash"
                                      className="text-[14px]"
                                    />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {(() => {
                  const amountCls =
                    "w-full px-2 py-1.5 text-left text-[13px] font-mono font-semibold text-slate-900 dark:text-white bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60 disabled:cursor-not-allowed [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none";

                  const selectCls =
                    "w-full px-2 py-1.5 text-xs text-slate-900 dark:text-white bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60 disabled:cursor-not-allowed appearance-none cursor-pointer";

                  // CGST/SGST/IGST rows REMOVED — multi-rate GST is now
                  // managed via the dedicated GST Lines table rendered
                  // above this Adjustments block.
                  //
                  // TDS is rendered on its own below rather than through
                  // ``rows``: it needs a rate control the generic row
                  // template has no slot for.
                  const tdsType = taxSummaryForm.tdsType;
                  const tdsBaseLabel =
                    tdsType !== "TCS"
                      ? "Items Subtotal"
                      : isReverseCharge
                        ? "Total without GST (reverse charge)"
                        : "Total with GST";
                  const tdsRateOptions = [
                    { label: "None", value: 0 },
                    ...TDS_TCS_RATES[tdsType].map((rate) => ({
                      label: `${rate}%`,
                      value: rate,
                    })),
                  ];
                  const rows = [
                    {
                      key: "other_adjustment",
                      label: "Other Adjustment",
                      amountField: "other_adjustment",
                      typeField: "other_adjustment_debit_or_credit",
                      defaultType: "debit",
                      missing: isOtherAdjustmentLedgerRequired(),
                      required:
                        parseFloat(taxSummaryForm.other_adjustment || 0) !== 0,
                      options: ledgerOptions,
                      ledgerId: taxSummaryForm.other_adjustment_taxes,
                      onSelect: handleOtherAdjustmentLedgerSelect,
                      onClear: handleOtherAdjustmentLedgerClear,
                      loading: ledgersLoading,
                      placeholder: "Expense ledger",
                    },
                    {
                      key: "round_off",
                      label: "Round Off",
                      hint: "auto",
                      hintTitle:
                        "Auto-computed at verify to balance the journal.",
                      amountField: "round_off",
                      typeField: "round_off_debit_or_credit",
                      defaultType: "debit",
                      // Correction 47: `isRoundOffLedgerRequired()` has always
                      // blocked verification, but this row was hard-coded to
                      // `false` — so the ledger was mandatory with nothing on
                      // screen saying so. No ring, no asterisk, just a blocked
                      // Verify button and no clue which field to fix.
                      missing: isRoundOffLedgerRequired(),
                      required: parseFloat(taxSummaryForm.round_off || 0) !== 0,
                      options: ledgerOptions,
                      ledgerId: taxSummaryForm.round_off_taxes,
                      onSelect: handleRoundOffLedgerSelect,
                      onClear: handleRoundOffLedgerClear,
                      loading: ledgersLoading,
                      placeholder: "Round-off ledger",
                    },
                    {
                      // Correction 46 — the Bank/Cash side of the voucher.
                      // Amount is derived, never typed:
                      //   line items + GST + round off + other adjustment
                      key: "amount_paid",
                      suggestField: "payment_mode",
                      label: "Amount Paid",
                      hint: "auto",
                      hintTitle:
                        "Line item subtotal + GST subtotal + Round off + Other Adjustment, less any TDS withheld, plus any TCS charged.",
                      readOnlyAmount: amountPaidComputed.toFixed(2),
                      // The real posting side, not a field of its own — a
                      // separate one would render a control that changed
                      // nothing. Already defaults to credit: money leaves the
                      // bank or cash ledger.
                      typeField: "vendorDebitCredit",
                      defaultType: "credit",
                      missing: isPaymentModeRequired,
                      required: true,
                      options: paymentModeOptions,
                      // Same ledger as the Payment Mode picker at the top of
                      // the form — one bank/cash line, shown where the money
                      // actually leaves.
                      ledgerId: billForm.selectedPaymentMode?.id || null,
                      onSelect: handlePaymentModeSelect,
                      onClear: handlePaymentModeClear,
                      loading: paymentModeLedgersLoading,
                      placeholder: "Bank / Cash ledger",
                      // No "+" here. This roster is scoped to the Payment
                      // parent ledgers configured in Settings → Tally
                      // Integration (Bank Accounts / Bank OD A/c /
                      // Cash-in-Hand). A ledger quick-added from this screen
                      // would land under a different parent and never show
                      // up in the list. New bank/cash accounts are added in
                      // Tally (or Chart of Accounts) and sync in. The Payment
                      // Mode picker at the top has no quick-add for the same
                      // reason.
                      noQuickAdd: true,
                    },
                  ];

                  return (
                    // overflow-visible (not -hidden) so the inline ledger
                    // dropdown panels can render outside the card without
                    // getting clipped.
                    <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                      {/* Header */}
                      <div className="hidden md:grid grid-cols-[140px_140px_1fr_120px] gap-3 px-3 py-2 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 rounded-t-lg">
                        <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">Other items</span>
                        <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">Amount ({cur})</span>
                        <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">Ledger account</span>
                        <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">Type</span>
                      </div>

                      {/* Tax / adjustment rows */}
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {/* The amount cell carries both the rate picker and
                            the figure it produces, so the row still lines up
                            under the shared four-column grid. The figure is
                            not typeable: TDS is a percentage of what is being
                            paid, and a hand-typed amount could disagree with
                            the rate shown beside it. */}
                        <div className="grid grid-cols-[140px_140px_1fr_120px] gap-3 px-3 py-2 items-center">
                          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-3">
                            {["TDS", "TCS"].map((type) => (
                              <label
                                key={type}
                                className={`inline-flex items-center gap-1.5 ${
                                  isLocked ? "cursor-not-allowed" : "cursor-pointer"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={tdsType === type}
                                  onChange={() => handleTdsTypeChange(type)}
                                  disabled={isLocked}
                                  className="h-3.5 w-3.5 accent-blue-600"
                                />
                                {type}
                              </label>
                            ))}
                            {parseFloat(taxSummaryForm.tds || 0) > 0 && (
                              <span className="text-rose-500">*</span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <select
                              value={taxSummaryForm.tdsRate ?? 0}
                              onChange={(e) =>
                                handleTdsRateChange(e.target.value)
                              }
                              disabled={isLocked}
                              title={`Amount = ${tdsBaseLabel} × rate`}
                              className="w-14 shrink-0 px-1 py-1.5 text-xs text-slate-900 dark:text-white bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60 disabled:cursor-not-allowed appearance-none cursor-pointer"
                            >
                              {tdsRateOptions.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <span
                              className="flex-1 min-w-0 truncate px-2 py-1.5 text-left text-[13px] font-mono font-semibold text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 rounded-md"
                              title={`Auto-computed: ${tdsBaseLabel} (${cur}${taxableForTds.toFixed(2)}) × ${taxSummaryForm.tdsRate || 0}%`}
                            >
                              {cur}{(parseFloat(taxSummaryForm.tds) || 0).toFixed(2)}
                            </span>
                          </div>
                          <div className="min-w-0">
                          <QuickAddGroup
                            kind="ledger"
                            disabled={isLocked}
                            ledgerDefaultParent="Duties & Taxes"
                            ledgerTitle={`Add New ${tdsType} Ledger`}
                            title="Ledger not in the list? Create one"
                            className={`relative ${
                              isTdsLedgerRequired() && !isLocked
                                ? "ring-2 ring-rose-300 dark:ring-rose-800 rounded-md"
                                : ""
                            }`}
                          >
                            <SearchableDropdown
                              triggerClassName="rounded-r-none"
                              options={tdsLedgerOptions}
                              value={taxSummaryForm.tdsLedgerId || null}
                              onChange={handleTdsLedgerSelect}
                              onClear={handleTdsLedgerClear}
                              placeholder={
                                parseFloat(taxSummaryForm.tds || 0) > 0
                                  ? `Select ${tdsType} ledger*`
                                  : `Select ${tdsType} ledger`
                              }
                              searchPlaceholder={`Search ${tdsType} ledger…`}
                              optionLabelKey="name"
                              optionValueKey="id"
                              loading={tdsLedgersLoading}
                              disabled={isLocked}
                              renderOption={(ledger) => (
                                <div className="flex flex-col py-1">
                                  <div className="font-medium text-slate-900 dark:text-white text-sm">
                                    {ledger.name}
                                  </div>
                                </div>
                              )}
                              size="sm"
                            />
                          </QuickAddGroup>
                          <SuggestionChip
                            suggestion={
                              tdsType === "TDS" ? suggestions.tds_taxes : null
                            }
                            filled={!!taxSummaryForm.tdsLedgerId}
                            disabled={isLocked}
                            onApply={(hit) => handleTdsLedgerSelect(hit.value)}
                          />
                          </div>
                          <select
                            value={taxSummaryForm.tdsDebitCredit || "credit"}
                            onChange={(e) =>
                              handleTaxSummaryChange(
                                "tdsDebitCredit",
                                e.target.value,
                              )
                            }
                            disabled={isLocked}
                            className={selectCls}
                            style={{
                              backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke='%236b7280'%3E%3Cpath stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M19 9l-7 7-7-7'%3E%3C/path%3E%3C/svg%3E")`,
                              backgroundPosition: "right 0.4rem center",
                              backgroundRepeat: "no-repeat",
                              backgroundSize: "1rem 1rem",
                              paddingRight: "1.75rem",
                            }}
                          >
                            <option value="debit">Debit</option>
                            <option value="credit">Credit</option>
                          </select>
                        </div>

                        {rows.map((r) => (
                          <div
                            key={r.key}
                            className="grid grid-cols-[140px_140px_1fr_120px] gap-3 px-3 py-2 items-center"
                          >
                            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                              {r.label}
                              {r.required && <span className="text-rose-500">*</span>}
                              {r.hint && (
                                <span
                                  className="text-[10px] text-slate-500 dark:text-slate-400"
                                  title={r.hintTitle}
                                >
                                  ({r.hint})
                                </span>
                              )}
                            </label>
                            {r.readOnlyAmount !== undefined ? (
                              <span
                                className={`${amountCls} inline-flex items-center bg-slate-50 dark:bg-slate-900/60 cursor-default`}
                                title={r.hintTitle}
                              >
                                {r.readOnlyAmount}
                              </span>
                            ) : (
                              <EditableTaxAmount
                                value={taxSummaryForm[r.amountField]}
                                disabled={isLocked}
                                onCommit={(v) =>
                                  handleTaxSummaryChange(r.amountField, v)
                                }
                                className={amountCls}
                              />
                            )}
                            {(() => {
                              const picker = (
                              <SearchableDropdown
                                triggerClassName={
                                  r.noQuickAdd ? "" : "rounded-r-none"
                                }
                                options={r.options}
                                value={r.ledgerId || null}
                                onChange={r.onSelect}
                                onClear={r.onClear}
                                placeholder={
                                  r.required ? `Select ${r.placeholder}*` : `Select ${r.placeholder}`
                                }
                                searchPlaceholder={`Search ${r.placeholder.toLowerCase()}…`}
                                optionLabelKey="name"
                                optionValueKey="id"
                                loading={r.loading}
                                disabled={isLocked}
                                renderOption={(ledger) => (
                                  <div className="flex flex-col py-1">
                                    <div className="font-medium text-slate-900 dark:text-white text-sm">
                                      {ledger.name}
                                    </div>
                                  </div>
                                )}
                                size="sm"
                              />
                              );
                              const ringed =
                                r.missing && !isLocked
                                  ? "ring-2 ring-rose-300 dark:ring-rose-800 rounded-md"
                                  : "";
                              const chip = (
                                <SuggestionChip
                                  suggestion={suggestionFor(suggestions, r)}
                                  filled={!!r.ledgerId}
                                  disabled={isLocked}
                                  onApply={(hit) => r.onSelect(hit.value)}
                                />
                              );
                              return r.noQuickAdd ? (
                                <div className="min-w-0">
                                  <div className={ringed}>{picker}</div>
                                  {chip}
                                </div>
                              ) : (
                                <div className="min-w-0">
                                <QuickAddGroup
                                  kind="ledger"
                                  disabled={isLocked}
                                  ledgerDefaultParent={
                                    r.quickAddParent || "Indirect Expenses"
                                  }
                                  ledgerTitle={`Add New ${r.label} Ledger`}
                                  title="Ledger not in the list? Create one"
                                  className={`relative ${ringed}`}
                                >
                                  {picker}
                                </QuickAddGroup>
                                {chip}
                                </div>
                              );
                            })()}
                            <select
                              value={taxSummaryForm[r.typeField] || r.defaultType}
                              onChange={(e) =>
                                handleTaxSummaryChange(r.typeField, e.target.value)
                              }
                              disabled={isLocked}
                              className={selectCls}
                              style={{
                                backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke='%236b7280'%3E%3Cpath stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M19 9l-7 7-7-7'%3E%3C/path%3E%3C/svg%3E")`,
                                backgroundPosition: "right 0.4rem center",
                                backgroundRepeat: "no-repeat",
                                backgroundSize: "1rem 1rem",
                                paddingRight: "1.75rem",
                              }}
                            >
                              <option value="debit">Debit</option>
                              <option value="credit">Credit</option>
                            </select>
                          </div>
                        ))}

                        {/* Payable / Paid row REMOVED.
                            Its ledger dropdown duplicated the "Payable /
                            Paid via (Bank / Cash)" field at the top of the
                            form, and its amount was never user-editable —
                            an effect recomputes it on every change so
                            debits equal credits. That balancing still runs;
                            the figure is simply shown once, as Total
                            amount, instead of twice. */}
                      </div>

                      {/* Totals, bottom-right like the printed voucher
                          and like every other voucher in the product.
                          This was a blue band with the figure in an
                          input and the agreement as a caption beside
                          it — a different shape for the same job. */}
                      {(() => {
                        // Currency correction: converted here, so every
                        // figure in this panel is in rupees at once.
                        const money = (v) => toInr(v).toFixed(2);
                        const lines = expenseItems.reduce(
                          (sum, it) => sum + (parseFloat(it.amount) || 0),
                          0,
                        );
                        // From the GST lines above, netted by side. The
                        // bill-level figures are only what was read off the
                        // bill, and do not follow an edit or the
                        // "Lines include GST" switch.
                        const gst = (gstLines || []).reduce(
                          (sum, l) =>
                            sum +
                            (parseFloat(l.amount) || 0) *
                              (l.debit_or_credit === "credit" ? -1 : 1),
                          0,
                        );
                        const agrees = billTotalMatch.isMatch;
                        return (
                          <div className="flex flex-wrap items-start justify-end gap-4 px-3 pt-4 pb-3">
                            {/* The column that was blank on every voucher. */}
                            {/* Corrections 6 and 8: the voucher's
                                warnings live here, in the column that
                                was blank on every voucher, rather than
                                under the party. Renders nothing when
                                there is nothing to say. */}
                            <div className="min-w-0 flex-1 basis-72 empty:hidden">
                              <VoucherNotices
                                billGst={analysedData?.from?.gst_number}
                                tallyGst={billForm.selectedVendor?.gst_in}
                                partyLabel="vendor"
                                source="voucher"
                              />
                            </div>
                            <div className="min-w-0 basis-full sm:basis-[340px]">
                              <TotalLine
                                label="Line items"
                                note={`${expenseItems.length} item${expenseItems.length === 1 ? "" : "s"}`}
                                cur={showCur}
                                value={money(lines)}
                              />
                              {gst !== 0 && (
                                <TotalLine
                                  label="GST"
                                  cur={showCur}
                                  value={money(gst)}
                                />
                              )}
                              {parseFloat(taxSummaryForm.other_adjustment) ? (
                                <TotalLine
                                  label="Other adjustment"
                                  note={
                                    taxSummaryForm.other_adjustment_debit_or_credit
                                  }
                                  cur={showCur}
                                  value={money(
                                    taxSummaryForm.other_adjustment,
                                  )}
                                />
                              ) : null}
                              {parseFloat(taxSummaryForm.round_off) ? (
                                <TotalLine
                                  label="Round off"
                                  cur={showCur}
                                  value={money(taxSummaryForm.round_off)}
                                />
                              ) : null}
                              {/* Correction 12: the grand line below already
                                  drops by the withheld amount, but nothing said
                                  why — the rows above added up to a different
                                  figure and the TDS appeared nowhere. */}
                              {parseFloat(taxSummaryForm.tds) ? (
                                <TotalLine
                                  label={taxSummaryForm.tdsType}
                                  note={`${taxSummaryForm.tdsRate || 0}% ${taxSummaryForm.tdsDebitCredit || "credit"}`}
                                  cur={showCur}
                                  value={money(taxSummaryForm.tds)}
                                />
                              ) : null}
                              <TotalLine
                                grand
                                label="Amount paid"
                                cur={showCur}
                                value={money(amountPaidComputed)}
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
                                        : `${billTotalMatch.diff > 0 ? "+" : "−"}${Math.abs(billTotalMatch.diff).toFixed(2)}`
                                    }
                                  />
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  );
                })()}
              </div>

              {/* Notes Section */}
              <div className="p-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                    Notes
                  </label>
                  <textarea
                    value={
                      notes ||
                      `Bill from ${
                        billForm.selectedVendor?.name ||
                        analysedData?.from?.name ||
                        tallyAnalysedData?.vendor_name ||
                        "Vendor"
                      } entered via Billmunshi ${
                        window.location.origin
                      }/tally/payment-voucher/${billId}\n\n`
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
            {/* Fullscreen Header */}
            <div
              className="flex items-center justify-between px-6 py-4 bg-gradient-to-b from-black/80 to-transparent backdrop-blur-md border-b border-white/10 flex-shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-4">
                <h3 className="text-white text-lg font-semibold drop-shadow-lg">
                  Bill Document -{" "}
                  {billInfo.bill_munshi_name ||
                    analysedData.billNumber ||
                    "Unknown"}
                </h3>
                {!isPDF(billInfo.file) && (
                  <div className="flex items-center gap-2 bg-white/10 backdrop-blur-md rounded-lg px-3 py-1.5 border border-white/20">
                    <button
                      onClick={handleZoomOut}
                      className="p-1 rounded text-white hover:bg-white/20 transition-all disabled:opacity-30 disabled:cursor-not-allowed"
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
                      className="p-1 rounded text-white hover:bg-white/20 transition-all disabled:opacity-30 disabled:cursor-not-allowed"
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
                      className="p-1 rounded text-white hover:bg-white/20 transition-all"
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

            {/* Fullscreen Content */}
            <div
              className="flex-1 overflow-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {isPDF(billInfo.file) ? (
                <div className="w-full h-full p-4">
                  <iframe
                    src={billInfo.file}
                    className="w-full h-full border-0 rounded-lg shadow-2xl"
                    title="Bill PDF Document - Fullscreen"
                  />
                </div>
              ) : (
                <div
                  className={`w-full min-h-full flex ${
                    zoomLevel === 1
                      ? "items-center justify-center"
                      : "items-start justify-start"
                  } p-6`}
                  style={{ cursor: zoomLevel > 1 ? "move" : "default" }}
                >
                  <img
                    src={billInfo.file}
                    alt="Bill Document - Fullscreen"
                    className="h-auto rounded-lg shadow-2xl"
                    style={{ width: `${zoomLevel * 100}%` }}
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

export default TallyPaymentVoucherDetail;
