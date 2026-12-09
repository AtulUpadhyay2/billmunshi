import React from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "@iconify/react";
import Loading from "@/components/Loading";
import UploadBillModal from "@/components/modals/UploadBillModal";
import InsightsSection from "./InsightsSection";
import { BTN_SECONDARY, CARD_TITLE } from "@/constants/ui";

/* ------------------------------------------------------------------ */
/*  Helpers                                                           */
/* ------------------------------------------------------------------ */

const formatCurrency = (amount) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount || 0);

const formatNumber = (value) =>
  new Intl.NumberFormat("en-IN").format(value || 0);

/* Band above a block: what it is, and the scope every number in it shares. */
const SectionLabel = ({ title, scope, right }) => (
  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-0.5 pt-0.5">
    <div className="flex items-baseline gap-2 min-w-0">
      <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-700 dark:text-slate-300">
        {title}
      </span>
      <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
        {scope}
      </span>
    </div>
    {right}
  </div>
);

/* ------------------------------------------------------------------ */
/*  Stat tile                                                         */
/* ------------------------------------------------------------------ */

const StatTile = ({ label, value, sublabel, icon, accent = "blue" }) => {
  const accentMap = {
    blue: "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 ring-blue-100 dark:ring-blue-900/60",
    emerald:
      "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 ring-emerald-100 dark:ring-emerald-900/60",
    violet:
      "bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-400 ring-violet-100 dark:ring-violet-900/60",
    amber:
      "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 ring-amber-100 dark:ring-amber-900/60",
    rose: "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 ring-rose-100 dark:ring-rose-900/60",
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 flex items-start gap-2.5">
      <span
        className={`shrink-0 w-7 h-7 inline-flex items-center justify-center rounded-md ring-1 ${accentMap[accent]}`}
      >
        <Icon icon={icon} className="text-sm" />
      </span>
      <div className="min-w-0">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
          {label}
        </div>
        <div className="text-base font-bold tracking-tight text-slate-900 dark:text-white leading-tight mt-0.5">
          {value}
        </div>
        {sublabel && (
          // `title` so a sublabel truncated by a narrow tile is still readable on hover.
          <div
            className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate"
            title={sublabel}
          >
            {sublabel}
          </div>
        )}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/*  Module summary card (one per module: Vendor / Expense / Payment)  */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  Recent activity                                                   */
/* ------------------------------------------------------------------ */

// The backend returns four windows measured back from now — 1, 7, 30 and
// 90 days — so they nest. Drawn as a bar chart they read as four periods
// side by side, which they are not; the window names say it instead.
const ACTIVITY_WINDOWS = [
  ["Last 24 hours", "today"],
  ["Last 7 days", "week"],
  ["Last 30 days", "month"],
  ["Last 90 days", "quarter"],
];

const Cell = ({ n }) => (
  <td className="py-1.5 pl-3 text-right tabular-nums text-[12px] text-slate-700 dark:text-slate-300">
    {n ? (
      formatNumber(n)
    ) : (
      <span className="text-slate-300 dark:text-slate-700">–</span>
    )}
  </td>
);

const ActivityTable = ({ rows, uploadColumns, destination }) => {
  if (!rows.length) return null;
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
      <table className="w-full min-w-[560px]">
        <thead>
          <tr className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            <th className="py-2 pl-3.5 text-left font-semibold">
              Recent activity
            </th>
            <th
              colSpan={uploadColumns.length}
              className="py-2 pl-3 text-center font-semibold"
            >
              Uploaded
            </th>
            <th
              colSpan={2}
              className="py-2 pl-3 pr-3.5 text-center font-semibold"
            >
              Processed
            </th>
          </tr>
          <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] text-slate-500 dark:text-slate-400">
            <th className="pb-1.5 pl-3.5 text-left font-medium">
              Counting back from now
            </th>
            {uploadColumns.map(([label]) => (
              <th key={label} className="pb-1.5 pl-3 text-right font-medium">
                {label}
              </th>
            ))}
            <th className="pb-1.5 pl-3 text-right font-medium">Read by AI</th>
            <th className="pb-1.5 pl-3 pr-3.5 text-right font-medium whitespace-nowrap">
              Into {destination}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((r) => (
            <tr key={r.label}>
              <td className="py-1.5 pl-3.5 text-[12px] font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                {r.label}
              </td>
              {r.uploaded.map((n, i) => (
                <Cell key={uploadColumns[i][0]} n={n} />
              ))}
              <Cell n={r.analysed} />
              <td className="py-1.5 pl-3 pr-3.5 text-right tabular-nums text-[12px] font-semibold text-emerald-700 dark:text-emerald-400">
                {r.synced ? (
                  formatNumber(r.synced)
                ) : (
                  <span className="font-normal text-slate-300 dark:text-slate-700">
                    –
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/*  Pipeline                                                          */
/* ------------------------------------------------------------------ */

// Four disjoint buckets that add up to the total — a voucher sits in
// exactly one. The gloss is what the stage name means, said once, in the
// legend; the rows repeat the name only.
const STAGES = [
  {
    key: "pending",
    label: "Pending",
    gloss: "not read yet",
    bar: "bg-slate-300 dark:bg-slate-600",
    dot: "bg-slate-400 dark:bg-slate-500",
    text: "text-slate-500 dark:text-slate-400",
  },
  {
    key: "analysed",
    label: "Analysed",
    gloss: "AI read it, nobody checked",
    bar: "bg-blue-500",
    dot: "bg-blue-500",
    text: "text-blue-700 dark:text-blue-400",
  },
  {
    key: "verified",
    label: "Verified",
    gloss: "checked, not sent yet",
    bar: "bg-amber-500",
    dot: "bg-amber-500",
    text: "text-amber-700 dark:text-amber-400",
  },
  {
    key: "synced",
    label: "Synced",
    gloss: "entry exists in",
    bar: "bg-emerald-500",
    dot: "bg-emerald-500",
    text: "text-emerald-700 dark:text-emerald-400",
  },
];

const PipelineBoard = ({ rows, destination, unit, onUpload, onView }) => {
  if (!rows || rows.length === 0) return null;

  const totals = rows.reduce(
    (acc, r) => {
      STAGES.forEach(({ key }) => {
        acc[key] += r[key];
      });
      acc.uploaded += r.uploaded;
      return acc;
    },
    { pending: 0, analysed: 0, verified: 0, synced: 0, uploaded: 0 },
  );
  const overall =
    totals.uploaded > 0
      ? Math.round((totals.synced / totals.uploaded) * 100)
      : 0;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
      <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-baseline gap-2.5">
          <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-700 dark:text-slate-300">
            Pipeline
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Every {unit} ever uploaded · {formatNumber(totals.synced)} of{" "}
            {formatNumber(totals.uploaded)} now in {destination} ({overall}%)
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
          {STAGES.map((st) => (
            <span
              key={st.key}
              className="inline-flex items-baseline gap-1.5 text-[11px] text-slate-500 dark:text-slate-400"
            >
              <span className={`self-center w-2 h-2 rounded-full ${st.dot}`} />
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {st.label}
              </span>
              <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                {formatNumber(totals[st.key])}
              </span>
              <span>
                — {st.gloss}
                {st.key === "synced" ? ` ${destination}` : ""}
              </span>
            </span>
          ))}
        </div>
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map((r) => {
          const synced =
            r.uploaded > 0 ? Math.round((r.synced / r.uploaded) * 100) : 0;
          return (
            <div key={r.key} className="group px-3.5 py-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onView(r.key)}
                  className="text-xs font-semibold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer truncate"
                >
                  {r.title}
                </button>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {formatNumber(r.synced)} of {formatNumber(r.uploaded)}
                  </span>
                  <span
                    className={`text-xs font-bold tabular-nums ${
                      synced === 0
                        ? "text-slate-400 dark:text-slate-500"
                        : "text-emerald-700 dark:text-emerald-400"
                    }`}
                  >
                    {synced}%
                  </span>
                  {/* Muted rather than hidden. `opacity-0` still takes
                      clicks, so a hover-only control is an invisible
                      button on a touch screen — and Upload is reachable
                      nowhere else on this page. */}
                  <span className="flex items-center gap-1 opacity-60 group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={() => onUpload(r.key)}
                      title={`Upload ${r.title.toLowerCase()}`}
                      className="inline-flex items-center gap-1 h-6 px-2 text-[11px] font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                    >
                      <Icon
                        icon="heroicons:cloud-arrow-up"
                        className="text-xs"
                      />
                      Upload
                    </button>
                    <button
                      type="button"
                      onClick={() => onView(r.key)}
                      className="inline-flex items-center h-6 px-2 text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      View
                    </button>
                  </span>
                </div>
              </div>

              <div className="mt-1.5 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                {STAGES.map((st) => {
                  const value = r[st.key];
                  if (!value) return null;
                  return (
                    <span
                      key={st.key}
                      className={`${st.bar} h-full`}
                      style={{ width: `${(value / r.uploaded) * 100}%` }}
                      title={`${st.label}: ${value}`}
                    />
                  );
                })}
              </div>

              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                {STAGES.map((st) =>
                  r[st.key] ? (
                    <span
                      key={st.key}
                      className={`text-[11px] tabular-nums ${st.text}`}
                    >
                      {st.label} {formatNumber(r[st.key])}
                    </span>
                  ) : null,
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const DashboardLayout = ({
  module = "tally",
  selectedOrganization,
  funnelData,
  overviewData,
  usageData,
  isLoading,
  isError,
  error,
  refetchAll,
  onVendorUpload,
  onExpenseUpload,
  onPaymentUpload,
  onSalesUpload,
  onReceiptUpload,
  insightsData,
  isInsightsLoading,
}) => {
  const navigate = useNavigate();
  /* One upload dialog for the whole dashboard, not one per card.
     Five separate dialogs meant the one you opened was the only voucher
     type you could reach, so the picker the bill lists have was missing
     exactly where people start. The card you clicked just preselects. */
  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [uploadTarget, setUploadTarget] = React.useState("vendor");
  const openUpload = (target) => {
    setUploadTarget(target);
    setUploadOpen(true);
  };

  if (!selectedOrganization) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
        <div className="w-10 h-10 mx-auto mb-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 ring-1 ring-slate-200 dark:ring-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center">
          <Icon icon="heroicons:building-office" className="text-lg" />
        </div>
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
          No workspace selected
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Select a client to view the {module} dashboard.
        </p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {[...Array(4)].map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse"
            />
          ))}
        </div>
        <div className="h-64 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {[...Array(2)].map((_, i) => (
            <div
              key={i}
              className="h-56 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
        <div className="w-10 h-10 mx-auto mb-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 ring-1 ring-rose-100 dark:ring-rose-900/60 text-rose-600 dark:text-rose-400 flex items-center justify-center">
          <Icon icon="heroicons:exclamation-triangle" className="text-lg" />
        </div>
        <p className="text-sm font-semibold text-slate-900 dark:text-white">
          Failed to load dashboard
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4">
          {error?.message ||
            "Something went wrong while fetching dashboard data."}
        </p>
        {refetchAll && (
          <button type="button" onClick={refetchAll} className={BTN_SECONDARY}>
            <Icon icon="heroicons:arrow-path" className="text-sm" />
            Try again
          </button>
        )}
      </div>
    );
  }

  const baseRoute = module === "tally" ? "/tally" : "/zoho";
  const expenseRoute = module === "tally" ? "expense-bill" : "journal-entry";

  // ---------------- derive view-models ---------------------------------
  const fin = overviewData?.financial_summary || {};
  const vBills = overviewData?.vendor_bills || {};
  const eBills = overviewData?.expense_bills || {};
  const recent = overviewData?.recent_activity || {};
  const vendorCount = overviewData?.vendor_count || 0;

  // Payment vouchers are Tally-only — the backend adds ``payment_bills``
  // to the Tally overview and leaves it off the Zoho one, so its presence
  // decides whether the payment tile / card / series are rendered.
  const hasPayments = !!overviewData?.payment_bills;
  const pBills = overviewData?.payment_bills || {};

  // Sales and receipt are Tally-only, and were missing from this page
  // entirely: five voucher types could be uploaded, analysed and synced
  // while the dashboard reported three. Same presence test as payment.
  const hasSales = !!overviewData?.sales_bills;
  const sBills = overviewData?.sales_bills || {};
  const hasReceipts = !!overviewData?.receipt_bills;
  const rBills = overviewData?.receipt_bills || {};

  const periods = usageData?.usage_by_period;

  // Client Correction 52: the Tally dashboard speaks Tally's voucher
  // names — Purchase Voucher / Journal Voucher / Payment Voucher. Zoho keeps
  // its own terms (Vendor bill / Expense).
  const isTally = module === "tally";
  const vendorTitle = isTally ? "Purchase vouchers" : "Vendor bills";
  const expenseLabel = isTally ? "Journal voucher" : "Expense";
  const expenseTitle = isTally ? "Journal vouchers" : "Expense";
  const paymentLabel = "Payment voucher";
  // Short forms for the one-line tile sublabels and the file split.
  const vendorShort = isTally ? "Purchase" : "Vendor";
  const expenseShort = isTally ? "Journal" : "Expense";

  // Correction 13: one row per voucher type for the Pipeline table.
  // Counts come from the funnel endpoint where it answers, because that
  // is the only source that carries the Verified stage; the overview
  // counts stand in for a type the funnel has not returned.
  const listRouteFor = {
    vendor: "vendor-bill",
    expense: expenseRoute,
    payment: "payment-voucher",
    sales: "sales-bill",
    receipt: "receipt-voucher",
  };
  const pipelineRow = (key, title, bills, funnel, enabled) => {
    if (!enabled) return null;
    const f = funnel || {};
    const uploaded = f.total_uploaded ?? bills.total_count ?? 0;
    const analysed = f.analysed ?? bills.analysed_count ?? 0;
    const verified = f.verified ?? bills.verified_count ?? 0;
    const synced = f.synced ?? bills.synced_count ?? 0;
    return {
      key,
      title,
      uploaded,
      analysed,
      verified,
      synced,
      // Whatever has not reached a stage yet. The three named stages
      // are disjoint, so the remainder is the untouched queue; clamped
      // because a count that disagrees with the total should show as
      // nothing left rather than as a negative bar.
      pending: Math.max(uploaded - analysed - verified - synced, 0),
    };
  };
  const pipelineRows = [
    pipelineRow(
      "vendor",
      vendorTitle,
      vBills,
      funnelData?.vendor_bills_funnel,
      true,
    ),
    pipelineRow(
      "expense",
      expenseTitle,
      eBills,
      funnelData?.expense_bills_funnel,
      true,
    ),
    pipelineRow(
      "payment",
      "Payment vouchers",
      pBills,
      funnelData?.payment_bills_funnel,
      hasPayments,
    ),
    pipelineRow(
      "sales",
      "Sales vouchers",
      sBills,
      funnelData?.sales_bills_funnel,
      hasSales,
    ),
    pipelineRow(
      "receipt",
      "Receipt vouchers",
      rBills,
      funnelData?.receipt_bills_funnel,
      hasReceipts,
    ),
  ].filter(Boolean);

  // What was bought, what was sold, and which way the GST falls. Every
  // figure is a lifetime total over the vouchers the AI has read.
  const purchaseSideAmount =
    (Number(fin.total_vendor_amount) || 0) +
    (Number(fin.total_expense_amount) || 0) +
    (Number(fin.total_payment_amount) || 0);
  const salesSideAmount =
    (Number(fin.total_sales_amount) || 0) +
    (Number(fin.total_receipt_amount) || 0);
  const gstNet = Number(insightsData?.gst?.net ?? 0);
  const gstPayable = gstNet > 0;
  // The subtraction the net is, written the way round its sign falls.
  const gstInput = formatCurrency(insightsData?.gst?.input?.tax);
  const gstOutput = formatCurrency(insightsData?.gst?.output?.tax);
  const gstBreakdown = gstPayable
    ? `Output ${gstOutput} − Input ${gstInput}`
    : `Input ${gstInput} − Output ${gstOutput}`;
  const destination = isTally ? "Tally" : "Zoho Books";

  const purchaseBreakdown = [
    `${vendorShort} ${formatCurrency(fin.total_vendor_amount)}`,
    `${isTally ? expenseShort : expenseLabel} ${formatCurrency(fin.total_expense_amount)}`,
    ...(hasPayments
      ? [`Payment ${formatCurrency(fin.total_payment_amount)}`]
      : []),
  ].join(" · ");

  const salesBreakdown =
    [
      ...(hasSales ? [`Sales ${formatCurrency(fin.total_sales_amount)}`] : []),
      ...(hasReceipts
        ? [`Receipt ${formatCurrency(fin.total_receipt_amount)}`]
        : []),
    ].join(" · ") || "No sales-side vouchers yet";

  const lastWeek = (n) => `${formatNumber(n)} uploaded in the last 7 days`;

  const uploadColumns = [
    [vendorShort, "vendor_bills_uploaded"],
    [expenseShort, "expense_bills_uploaded"],
    ...(hasPayments ? [["Payment", "payment_bills_uploaded"]] : []),
    ...(hasSales ? [["Sales", "sales_bills_uploaded"]] : []),
    ...(hasReceipts ? [["Receipt", "receipt_bills_uploaded"]] : []),
  ];
  const activityRows = periods
    ? ACTIVITY_WINDOWS.map(([label, key]) => ({
        label,
        uploaded: uploadColumns.map(([, field]) => periods[key]?.[field] || 0),
        analysed: periods[key]?.bills_analysed || 0,
        synced: periods[key]?.bills_synced || 0,
      }))
    : [];

  // ---------------- handlers ------------------------------------------

  /* Only the voucher types this workspace actually has. A target with
     no uploader behind it would be a dead option in the picker. */
  /* Only the voucher types this workspace actually has. A target with
     no uploader behind it would be a dead option in the picker.

     A plain array, not a memo: this sits below the loading guard above,
     and a hook after an early return changes the hook count between
     renders. Five objects per render is not worth a hook anyway. */
  const uploadTargets = [
    onVendorUpload && {
      value: "vendor",
      label: vendorTitle,
      group: "Purchase",
      upload: onVendorUpload,
    },
    hasPayments &&
      onPaymentUpload && {
        value: "payment",
        label: `${paymentLabel}s`,
        group: "Purchase",
        upload: onPaymentUpload,
      },
    hasSales &&
      onSalesUpload && {
        value: "sales",
        label: "Sales vouchers",
        group: "Sales",
        upload: onSalesUpload,
      },
    hasReceipts &&
      onReceiptUpload && {
        value: "receipt",
        label: "Receipt vouchers",
        group: "Sales",
        upload: onReceiptUpload,
      },
    onExpenseUpload && {
      value: "expense",
      label: expenseTitle,
      group: "Journal",
      upload: onExpenseUpload,
    },
  ].filter(Boolean);

  const handleDashboardUpload = async (formData, targetValue) => {
    const chosen =
      uploadTargets.find((t) => t.value === targetValue) ||
      uploadTargets.find((t) => t.value === uploadTarget);
    if (!chosen) return false;
    await chosen.upload(formData);
    setUploadOpen(false);
    return true;
  };

  return (
    // pb-6: the page sits in an `h-full` wrapper, so the scroller's own
    // bottom padding doesn't apply — without this the Pipeline cards run
    // straight into the footer.
    <div className="space-y-2.5 pb-6">
      <SectionLabel
        title="Totals"
        scope={`Every ${isTally ? "voucher" : "bill"} the AI has read · all time · amounts include GST`}
        right={
          refetchAll && (
            <button
              type="button"
              onClick={refetchAll}
              className="inline-flex items-center gap-1 px-2.5 h-7 text-[11px] font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md transition-all cursor-pointer"
            >
              <Icon icon="heroicons:arrow-path" className="text-sm" />
              Refresh
            </button>
          )
        }
      />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {isTally ? (
          <>
            <StatTile
              label="Bought — purchases & expenses"
              value={formatCurrency(purchaseSideAmount)}
              sublabel={purchaseBreakdown}
              icon="heroicons:arrow-down-tray"
              accent="blue"
            />
            <StatTile
              label="Sold — sales & receipts"
              value={formatCurrency(salesSideAmount)}
              sublabel={salesBreakdown}
              icon="heroicons:arrow-up-tray"
              accent="emerald"
            />
            <StatTile
              label={
                !insightsData
                  ? "GST position"
                  : gstPayable
                    ? "GST payable"
                    : "GST credit in hand"
              }
              value={insightsData ? formatCurrency(Math.abs(gstNet)) : "—"}
              sublabel={insightsData ? gstBreakdown : undefined}
              icon="heroicons:scale"
              accent={gstPayable ? "amber" : "emerald"}
            />
          </>
        ) : (
          <>
            <StatTile
              label="Vendor bills"
              value={formatCurrency(fin.total_vendor_amount)}
              sublabel={lastWeek(recent.vendor_bills_last_7_days)}
              icon="heroicons:arrow-down-tray"
              accent="blue"
            />
            <StatTile
              label="Journal entries"
              value={formatCurrency(fin.total_expense_amount)}
              sublabel={lastWeek(recent.expense_bills_last_7_days)}
              icon="heroicons:book-open"
              accent="emerald"
            />
            <StatTile
              label="Vendors in Zoho Books"
              value={formatNumber(vendorCount)}
              icon="heroicons:building-storefront"
              accent="amber"
            />
          </>
        )}
      </div>

      <PipelineBoard
        rows={pipelineRows}
        destination={destination}
        unit={isTally ? "voucher" : "bill"}
        onUpload={openUpload}
        onView={(key) => navigate(`${baseRoute}/${listRouteFor[key]}`)}
      />

      {/* The analysis the page was missing — GST position and the work
          queue. Tally only: the endpoint behind it is Tally's. */}
      {isTally && (insightsData || isInsightsLoading) && (
        <>
          <InsightsSection data={insightsData} isLoading={isInsightsLoading} />
        </>
      )}

      <ActivityTable
        rows={activityRows}
        uploadColumns={uploadColumns}
        destination={destination}
      />

      {/* `module` decides which backend tree (/tally or /zoho) the
          scanner endpoint hits. Both are wired to the same OpenCV helper. */}
      <UploadBillModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUpload={handleDashboardUpload}
        title={
          uploadTargets.length > 1
            ? "Upload bills"
            : `Upload ${vendorTitle.toLowerCase()}`
        }
        module={module}
        targets={uploadTargets}
        defaultTarget={uploadTarget}
      />
    </div>
  );
};

export default DashboardLayout;
