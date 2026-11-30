import React from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "@iconify/react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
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

const tooltipStyle = {
  backgroundColor: "rgb(255 255 255)",
  border: "1px solid rgb(226 232 240)",
  borderRadius: "8px",
  fontSize: "12px",
  boxShadow: "0 8px 24px -8px rgba(15, 23, 42, 0.10)",
  padding: "6px 10px",
};

/* ------------------------------------------------------------------ */
/*  Charts                                                            */
/* ------------------------------------------------------------------ */

// Series colours, shared by the trend bars, the pie and its legend chips.
const SERIES_COLORS = {
  vendor: "#2563eb",
  expense: "#7c3aed",
  payment: "#d97706",
  sales: "#059669",
  receipt: "#0891b2",
};

const TrendsChart = ({
  data,
  vendorLabel = "Vendor",
  expenseLabel = "Expense",
  // Only the Tally dashboard has payment vouchers; omit to hide the series.
  paymentLabel,
}) => (
  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 lg:col-span-2">
    <div className="flex items-center justify-between mb-3">
      <div className="flex items-center gap-2">
        <span className="inline-flex w-7 h-7 items-center justify-center rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 ring-1 ring-blue-100 dark:ring-blue-900/60">
          <Icon icon="heroicons:chart-bar-square" className="text-sm" />
        </span>
        <h3 className={CARD_TITLE}>
          Usage trends
        </h3>
      </div>
      <span className="text-[10px] text-slate-500 dark:text-slate-400">
        Today · Week · Month · Quarter
      </span>
    </div>
    <div className="h-60">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
          <XAxis
            dataKey="name"
            stroke="#64748b"
            fontSize={11}
            tickLine={false}
            axisLine={{ stroke: "#e2e8f0" }}
          />
          <YAxis
            stroke="#64748b"
            fontSize={11}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "rgba(59,130,246,0.06)" }} />
          <Legend
            iconType="circle"
            wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
          />
          <Bar dataKey="vendor" name={vendorLabel} fill={SERIES_COLORS.vendor} radius={[3, 3, 0, 0]} maxBarSize={28} />
          <Bar dataKey="expense" name={expenseLabel} fill={SERIES_COLORS.expense} radius={[3, 3, 0, 0]} maxBarSize={28} />
          {paymentLabel && (
            <Bar dataKey="payment" name={paymentLabel} fill={SERIES_COLORS.payment} radius={[3, 3, 0, 0]} maxBarSize={28} />
          )}
          <Bar dataKey="analysed" name="Analysed" fill="#0891b2" radius={[3, 3, 0, 0]} maxBarSize={28} />
          <Bar dataKey="synced" name="Synced" fill="#10b981" radius={[3, 3, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  </div>
);

// Correction 13 — the pipeline, drawn rather than tabulated.
//
// The page used to print the same five counts four times over: a stat
// tile per type, a summary card per type, a funnel card per type and a
// file-distribution strip. They are one board now, and the stages are
// read off a bar instead of a row of digits.
//
// The four stages are disjoint buckets that add up to the total — a
// voucher sits in exactly one of them — so one bar per type, split by
// how many are in each, is the honest shape. Reading down the board
// tells you which voucher type is holding up the books, which is the
// question the page exists to answer.
const STAGES = [
  { key: "pending", label: "Pending", bar: "bg-slate-300 dark:bg-slate-600", dot: "bg-slate-400 dark:bg-slate-500", text: "text-slate-500 dark:text-slate-400" },
  { key: "analysed", label: "Analysed", bar: "bg-blue-500", dot: "bg-blue-500", text: "text-blue-700 dark:text-blue-400" },
  { key: "verified", label: "Verified", bar: "bg-amber-500", dot: "bg-amber-500", text: "text-amber-700 dark:text-amber-400" },
  { key: "synced", label: "Synced", bar: "bg-emerald-500", dot: "bg-emerald-500", text: "text-emerald-700 dark:text-emerald-400" },
];

const PipelineBoard = ({ rows, destination, onUpload, onView }) => {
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
    totals.uploaded > 0 ? Math.round((totals.synced / totals.uploaded) * 100) : 0;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-baseline gap-2.5">
          <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-700 dark:text-slate-300">
            Pipeline
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {formatNumber(totals.synced)} of {formatNumber(totals.uploaded)} in{" "}
            {destination} · {overall}%
          </span>
        </div>
        <div className="flex items-center gap-3">
          {STAGES.map((st) => (
            <span
              key={st.key}
              className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400"
            >
              <span className={`w-2 h-2 rounded-full ${st.dot}`} />
              {st.label}
              <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                {formatNumber(totals[st.key])}
              </span>
            </span>
          ))}
        </div>
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map((r) => {
          const synced = r.uploaded > 0 ? Math.round((r.synced / r.uploaded) * 100) : 0;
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
                  <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    {formatNumber(r.synced)}/{formatNumber(r.uploaded)}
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
                      <Icon icon="heroicons:cloud-arrow-up" className="text-xs" />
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

const TREND_PERIODS = [
  ["Today", "today"],
  ["Week", "week"],
  ["Month", "month"],
  ["Quarter", "quarter"],
];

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
          {error?.message || "Something went wrong while fetching dashboard data."}
        </p>
        {refetchAll && (
          <button
            type="button"
            onClick={refetchAll}
            className={BTN_SECONDARY}
          >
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
  const trendData = periods
    ? TREND_PERIODS.map(([name, key]) => ({
        name,
        vendor: periods[key].vendor_bills_uploaded,
        expense: periods[key].expense_bills_uploaded,
        payment: periods[key].payment_bills_uploaded || 0,
        analysed: periods[key].bills_analysed,
        synced: periods[key].bills_synced,
      }))
    : [];

  // Client Correction 52: the Tally dashboard speaks Tally's voucher
  // names — Purchase Voucher / Journal Voucher / Payment Voucher. Zoho keeps
  // its own terms (Vendor bill / Expense).
  const isTally = module === "tally";
  const vendorLabel = isTally ? "Purchase voucher" : "Vendor bill";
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
    pipelineRow("vendor", vendorTitle, vBills, funnelData?.vendor_bills_funnel, true),
    pipelineRow("expense", expenseTitle, eBills, funnelData?.expense_bills_funnel, true),
    pipelineRow("payment", "Payment vouchers", pBills, funnelData?.payment_bills_funnel, hasPayments),
    pipelineRow("sales", "Sales vouchers", sBills, funnelData?.sales_bills_funnel, hasSales),
    pipelineRow("receipt", "Receipt vouchers", rBills, funnelData?.receipt_bills_funnel, hasReceipts),
  ].filter(Boolean);

  // Correction 13: the headline is the three figures an accountant
  // states first — what was bought, what was sold, and which way the
  // GST falls — not a voucher count, which the Pipeline board below
  // already carries and shows the shape of.
  const purchaseSideAmount =
    (Number(fin.total_vendor_amount) || 0) +
    (Number(fin.total_expense_amount) || 0) +
    (Number(fin.total_payment_amount) || 0);
  const salesSideAmount =
    (Number(fin.total_sales_amount) || 0) +
    (Number(fin.total_receipt_amount) || 0);
  const gstNet = Number(insightsData?.gst?.net ?? 0);
  const gstPayable = gstNet > 0;
  // The two figures the net is the difference of, rather than a second
  // sentence saying what the label above already says.
  const gstBreakdown = `Input ${formatCurrency(
    insightsData?.gst?.input?.tax,
  )} · Output ${formatCurrency(insightsData?.gst?.output?.tax)}`;
  const destination = isTally ? "Tally" : "Zoho Books";

  // Split the way a set of books is: what went out against what came
  // in. One combined "total amount" added the two sides together and
  // so meant nothing on its own.
  const purchaseBreakdown = [
    `${vendorShort} ${formatCurrency(fin.total_vendor_amount)}`,
    `${isTally ? expenseShort : expenseLabel} ${formatCurrency(fin.total_expense_amount)}`,
    ...(hasPayments ? [`Payment ${formatCurrency(fin.total_payment_amount)}`] : []),
  ].join(" · ");

  const salesBreakdown = [
    ...(hasSales ? [`Sales ${formatCurrency(fin.total_sales_amount)}`] : []),
    ...(hasReceipts ? [`Receipt ${formatCurrency(fin.total_receipt_amount)}`] : []),
  ].join(" · ") || "No sales-side vouchers yet";

  // Tally's own voucher abbreviations (Pur / Jrnl / Pymt); Zoho keeps V / E.
  const recentBreakdown = [
    `Last 7d · ${isTally ? "Pur" : "V"} ${formatNumber(recent.vendor_bills_last_7_days)}`,
    `${isTally ? "Jrnl" : "E"} ${formatNumber(recent.expense_bills_last_7_days)}`,
    ...(hasPayments ? [`${isTally ? "Pymt" : "P"} ${formatNumber(recent.payment_bills_last_7_days)}`] : []),
    ...(hasSales ? [`Sales ${formatNumber(recent.sales_bills_last_7_days)}`] : []),
    ...(hasReceipts ? [`Rcpt ${formatNumber(recent.receipt_bills_last_7_days)}`] : []),
  ].join(" · ");

  // ---------------- handlers ------------------------------------------

  /* Only the voucher types this workspace actually has. A target with
     no uploader behind it would be a dead option in the picker. */
  /* Only the voucher types this workspace actually has. A target with
     no uploader behind it would be a dead option in the picker.

     A plain array, not a memo: this sits below the loading guard above,
     and a hook after an early return changes the hook count between
     renders. Five objects per render is not worth a hook anyway. */
  const uploadTargets = [
    onVendorUpload && { value: "vendor", label: vendorTitle, group: "Purchase", upload: onVendorUpload },
    hasPayments && onPaymentUpload && { value: "payment", label: `${paymentLabel}s`, group: "Purchase", upload: onPaymentUpload },
    hasSales && onSalesUpload && { value: "sales", label: "Sales vouchers", group: "Sales", upload: onSalesUpload },
    hasReceipts && onReceiptUpload && { value: "receipt", label: "Receipt vouchers", group: "Sales", upload: onReceiptUpload },
    onExpenseUpload && { value: "expense", label: expenseTitle, group: "Journal", upload: onExpenseUpload },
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
      {/* The section headers are gone. Each said in a title and a
          subtitle what the cards beneath it already say — "Pipeline /
          Upload → Analysed → Verified → Synced" above five cards that
          print those four words themselves. Five of them cost about
          250px of page to repeat the content. Refresh was the only
          thing in them worth keeping, so it stays, on its own. */}
      <div className="flex justify-end">
        {refetchAll && (
            <button
              type="button"
              onClick={refetchAll}
              className="inline-flex items-center gap-1 px-2.5 h-7 text-[11px] font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md transition-all cursor-pointer"
            >
            <Icon icon="heroicons:arrow-path" className="text-sm" />
            Refresh
          </button>
        )}
      </div>
      {/* Correction 13: what an accountant reads first. Purchases
          against sales, then which way the GST falls — the sign is
          said in words as well as colour, because a figure that is
          merely red does not tell anyone which way it points. */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <StatTile
          label="Purchase side"
          value={formatCurrency(purchaseSideAmount)}
          sublabel={purchaseBreakdown}
          icon="heroicons:arrow-down-tray"
          accent="blue"
        />
        <StatTile
          label="Sales side"
          value={formatCurrency(salesSideAmount)}
          sublabel={salesBreakdown}
          icon="heroicons:arrow-up-tray"
          accent="emerald"
        />
        {isTally && insightsData ? (
          <StatTile
            label={gstPayable ? "GST payable" : "GST credit in hand"}
            value={formatCurrency(Math.abs(gstNet))}
            sublabel={gstBreakdown}
            icon="heroicons:scale"
            accent={gstPayable ? "amber" : "emerald"}
          />
        ) : (
          <StatTile
            label="Vendors"
            value={formatNumber(vendorCount)}
            sublabel={recentBreakdown}
            icon="heroicons:building-storefront"
            accent="amber"
          />
        )}
      </div>

      <PipelineBoard
        rows={pipelineRows}
        destination={destination}
        onUpload={openUpload}
        onView={(key) => navigate(`${baseRoute}/${listRouteFor[key]}`)}
      />

      {/* The analysis the page was missing — GST position and the work
          queue. Tally only: the endpoint behind it is Tally's. */}
      {isTally && (insightsData || isInsightsLoading) && (
        <>
          <InsightsSection
            data={insightsData}
            isLoading={isInsightsLoading}
            onOpenModule={(mod, billId) => {
              const route = {
                purchase: "vendor-bill",
                journal: expenseRoute,
                payment: "payment-voucher",
                sales: "sales-bill",
                receipt: "receipt-voucher",
              }[mod];
              // A bill id lands on the bill; without one, its list.
              if (route) navigate(`${baseRoute}/${route}${billId ? `/${billId}` : ""}`);
            }}
          />
        </>
      )}

      {/* Correction 13: the trends chart keeps the full width it was
          sharing with a file-distribution strip that printed the same
          five counts as the Pipeline table. The five funnel cards are
          gone for the same reason — a funnel is a row of that table. */}
      <TrendsChart
        data={trendData}
        vendorLabel={isTally ? vendorLabel : "Vendor"}
        expenseLabel={expenseLabel}
        paymentLabel={hasPayments ? paymentLabel : undefined}
      />

      {/* `module` decides which backend tree (/tally or /zoho) the
          scanner endpoint hits. Both are wired to the same OpenCV helper. */}
      <UploadBillModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUpload={handleDashboardUpload}
        title={uploadTargets.length > 1 ? "Upload bills" : `Upload ${vendorTitle.toLowerCase()}`}
        module={module}
        targets={uploadTargets}
        defaultTarget={uploadTarget}
      />
    </div>
  );
};

export default DashboardLayout;
