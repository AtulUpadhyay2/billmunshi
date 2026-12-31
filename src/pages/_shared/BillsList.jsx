import { formatDayLabel } from "@/utils/dateInput";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { Icon } from "@iconify/react";
import { ACTIONS, useOrgPermissions } from "@/services/approvalService";
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import Modal from "@/components/ui/Modal";
import TablePagination from "@/components/ui/TablePagination";
import UploadBillModal from "@/components/modals/UploadBillModal";
import FileViewerModal from "@/components/modals/FileViewerModal";
import ConfirmDialog from "@/components/modals/ConfirmDialog";
import { globalToast } from "@/utils/toast";
import { notifyUploadResult, notifyUploadError } from "@/utils/uploadFeedback";
import { extractErrorMessage } from "@/utils/apiErrorHandler";
import { CONTROL_SEARCH } from "@/constants/ui";
import {
  MOVE_LABELS,
  MOVE_ICONS,
  moveCost as voucherMoveCost,
  moveTargetsFor,
} from "@/constants/voucherMove";


// One shared button scale for every toolbar in the app: a 28px control row
// that lines up with the 28px icon buttons and the table's 32px rows.
const btnBase =
  "inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-semibold rounded-lg transition-all cursor-pointer disabled:opacity-50";
const btnNeutral =
  `${btnBase} text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800`;
const btnPrimary =
  `${btnBase} text-white bg-blue-600 hover:bg-blue-700 shadow-sm shadow-blue-600/20 ring-1 ring-blue-700/20`;
// In-row action chips — one step down from the toolbar scale so a table row
// stays 32px tall.
const chipBase =
  "inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold";
// Table head / body cell padding, shared so a column can never drift out of
// alignment with its header.
const thBase =
  "px-3 py-1.5 ltr:text-left rtl:text-right text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400 whitespace-nowrap";
const tdBase = "px-3 py-1";

const TABS = [
  { key: "all", label: "All" },
  { key: "draft", label: "Draft" },
  { key: "analysed", label: "Analysed" },
  { key: "synced", label: "Synced" },
];

// Mirrors TRASH_RETENTION_DAYS on the backend. Only used for confirmation
// copy — the Trash page reads the authoritative value off the API response.
const TRASH_RETENTION_DAYS = 30;

// Whether a bill may be moved to Trash. The Tally serializers send
// `can_delete`; the server is the real gate (it answers 409) and this only
// decides whether the control is offered. Zoho serializers don't send the
// field at all, so an undefined value must mean "allowed" — otherwise this
// shared component would silently disable delete across the Zoho pages.
const canTrashBill = (bill) => bill?.can_delete !== false;

const trashBlockedReason = (bill) =>
  bill?.delete_blocked_reason ||
  "Already posted to Tally — cannot be deleted.";

// Only analysed bills produce report rows — a Draft has nothing to export.
// Mirrors the server, which skips bills with no analysed header.
const EXPORTABLE_STATUSES = new Set(["Analysed", "Verified", "Synced"]);

// Fallback for pages that pass no upload targets — a real hook so the
// call in BillsList is unconditional.
const NO_UPLOAD_TARGETS = [];
const useNoUploadTargets = () => NO_UPLOAD_TARGETS;

/*
 * What each module calls its voucher types, and what a move between
 * them costs.
 *
 * These labels were written inline at the two places that needed them,
 * and both copies said "Journal Voucher" while sending `expense`. That
 * is right for Tally, whose expense module *is* the journal entry
 * screen, and wrong for Zoho, which has separate Expense and Journal
 * pages — so picking Journal in Zoho produced an Expense bill, and
 * Zoho's real Journal was unreachable. The third option, Payment, was
 * offered by both and accepted by neither backend.
 *
 * One table per module, read by both the menu and the modal.
 */
/*
 * Stand-in for pages that cannot move bills anywhere (Sales, Receipt).
 * A hook, not a plain object, so the hook-call order below stays the
 * same whether or not the page passes a real one.
 */
const useNoMoveBills = () => ({
  mutateAsync: async () => {
    throw new Error("This voucher type cannot be moved.");
  },
});

// Same reason: pages without a report hook still have to make the same
// number of hook calls as pages with one.
const useNoDownloadReport = () => null;

/*
 * Progress of the upload -> analysis pipeline.
 *
 * The percentage comes from the API (`processing_progress`), derived from
 * the stage the background job last recorded, so the bar moves on real
 * events rather than a timer. Labels live here because they are display
 * copy; the stage keys are the contract.
 */
const STAGE_LABELS = {
  queued: "Queued",
  screening: "Checking document",
  analysing: "Reading bill",
  duplicate_check: "Checking duplicates",
  done: "Done",
  failed: "Failed",
};

const stageLabel = (bill) =>
  STAGE_LABELS[bill?.processing_stage] || "Analysing…";

/*
 * A real bar for a bill the queue is working on.
 *
 * Shown instead of a bare spinner because a spinner says only "something
 * is happening" — which is exactly what left operators pressing Analyse
 * on rows that were already running. Falls back to an indeterminate
 * shimmer if the API has not reported a percentage yet (older rows).
 */
const ProcessingBar = ({ bill }) => {
  const pct = bill?.processing_progress;
  const known = typeof pct === "number" && pct > 0;

  return (
    <div className="mt-1 w-full max-w-[180px]">
      <div className="h-1 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
        <div
          className={`h-full rounded-full bg-blue-500 dark:bg-blue-400 ${
            known ? "transition-all duration-700 ease-out" : "animate-pulse w-1/3"
          }`}
          style={known ? { width: `${Math.min(pct, 100)}%` } : undefined}
        />
      </div>
      <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
        {stageLabel(bill)}
        {known ? ` · ${pct}%` : ""}
      </div>
    </div>
  );
};

// Module scope, not inside BillsList's render: a new function identity on
// every render remounted every row's action cell on each 5s poll, which
// restarted the spinner animation from frame 0 and read as a stutter.
const ActionCell = ({
  bill,
  copy,
  navigate,
  analyzingBills,
  syncingBills,
  onAction,
}) => {
  const { can } = useOrgPermissions();
  const { status } = bill;
  if (status === "Synced" && bill.tally_synced) {
    return (
      <span className={`${chipBase} text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 ring-1 ring-emerald-100 dark:ring-emerald-900/60`}>
        <Icon icon="heroicons:check-circle" className="text-xs" />
        Posted
      </span>
    );
  }
  if (status === "Synced" && !bill.tally_synced) {
    return (
      <button
        type="button"
        onClick={() => navigate(`${copy.detailRoute}/${bill.id}`)}
        className={`${chipBase} text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 ring-1 ring-emerald-100 dark:ring-emerald-900/60 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 cursor-pointer`}
      >
        <Icon icon="heroicons:check-badge" className="text-xs" /> Re-verify
      </button>
    );
  }
  if (status === "Draft") {
    // Three different Draft states used to render the same live
    // "Analyse" button, because the only signal consulted was
    // `analyzingBills` — a local Set that knows about clicks made in
    // THIS tab, in THIS session. A bill already being worked on by the
    // queue looked idle, so operators clicked it again and queued a
    // duplicate run. The server's own `is_processing` is the truth.
    const clickedHere = analyzingBills.has(bill.id);
    const busy = clickedHere || bill.is_processing === true;
    const failed = Boolean(bill.processing_error) && !busy;

    if (busy) {
      // Disabled on purpose: uploads auto-analyse, so there is nothing
      // for the operator to do here but wait. The progress bar under
      // the document name shows how far along it is.
      return (
        <span
          className={`${chipBase} text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800/60 ring-1 ring-slate-200 dark:ring-slate-700 cursor-default`}
          title={stageLabel(bill)}
        >
          <Icon icon="heroicons:arrow-path" className="text-xs animate-spin" />
          {stageLabel(bill)}
        </span>
      );
    }

    return (
      <button
        type="button"
        onClick={() => onAction(bill.id, "analyse")}
        title={failed ? bill.processing_error : undefined}
        className={`${chipBase} ${
          failed
            ? "text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 ring-1 ring-amber-100 dark:ring-amber-900/60 hover:bg-amber-100 dark:hover:bg-amber-950/60"
            : "text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 ring-1 ring-blue-100 dark:ring-blue-900/60 hover:bg-blue-100 dark:hover:bg-blue-950/60"
        } cursor-pointer`}
      >
        <Icon
          icon={failed ? "heroicons:arrow-path" : "heroicons:sparkles"}
          className="text-xs"
        />
        {failed ? "Retry" : "Analyse"}
      </button>
    );
  }
  if (status === "Analysed") {
    return (
      <button
        type="button"
        onClick={() => navigate(`${copy.detailRoute}/${bill.id}`)}
        className={`${chipBase} text-violet-700 dark:text-violet-400 bg-violet-50 dark:bg-violet-950/40 ring-1 ring-violet-100 dark:ring-violet-900/60 hover:bg-violet-100 dark:hover:bg-violet-950/60 cursor-pointer`}
      >
        <Icon icon="heroicons:check-badge" className="text-xs" /> Verify
      </button>
    );
  }
  if (status === "Verified") {
    const isSyncing = syncingBills.has(bill.id);
    // Posting is a Manager/Admin right. An Accountant finishes the bill
    // here and it waits; showing them a button the server refuses would
    // read as a broken product rather than as a boundary.
    if (!can(ACTIONS.SYNC_BILLS)) {
      return (
        <span
          className={`${chipBase} text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800 ring-1 ring-slate-200 dark:ring-slate-700`}
          title="Verified. A Manager or Admin posts it to Tally."
        >
          <Icon icon="heroicons:check-badge" className="text-xs" /> Ready to post
        </span>
      );
    }
    return (
      <button
        type="button"
        onClick={() => onAction(bill.id, "sync")}
        disabled={isSyncing}
        className={`${chipBase} text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 ring-1 ring-slate-200 dark:ring-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-60 disabled:cursor-wait cursor-pointer`}
      >
        <Icon icon={isSyncing ? "heroicons:arrow-path" : "heroicons:arrow-path-rounded-square"} className={`text-xs ${isSyncing ? "animate-spin" : ""}`} />
        {isSyncing ? "Syncing…" : "Sync"}
      </button>
    );
  }
  return <span className="text-[11px] text-slate-400">—</span>;
};


const formatDate = (d) =>
  d ? formatDayLabel(d, undefined, "en-US") : "—";

// `syncPending` — Tally only: the bill was sent to Tally (status "Synced")
// but the connector hasn't confirmed the voucher yet (tally_synced false).
// `syncFailed` — Tally answered with an error (tally_sync_message set).
// A Verified bill reads the same, in its own colour: it is waiting to be sent.
const StatusBadge = ({ status, module = "tally", syncPending = false, syncFailed = false }) => {
  const map = {
    Draft: { bg: "bg-amber-50 dark:bg-amber-950/40", txt: "text-amber-700 dark:text-amber-400", ring: "ring-amber-100 dark:ring-amber-900/60", dot: "bg-amber-500" },
    Analysed: { bg: "bg-blue-50 dark:bg-blue-950/40", txt: "text-blue-700 dark:text-blue-400", ring: "ring-blue-100 dark:ring-blue-900/60", dot: "bg-blue-500" },
    Verified: { bg: "bg-violet-50 dark:bg-violet-950/40", txt: "text-violet-700 dark:text-violet-400", ring: "ring-violet-100 dark:ring-violet-900/60", dot: "bg-violet-500" },
    Synced: { bg: "bg-emerald-50 dark:bg-emerald-950/40", txt: "text-emerald-700 dark:text-emerald-400", ring: "ring-emerald-100 dark:ring-emerald-900/60", dot: "bg-emerald-500" },
    SyncPending: { bg: "bg-orange-50 dark:bg-orange-950/40", txt: "text-orange-700 dark:text-orange-400", ring: "ring-orange-100 dark:ring-orange-900/60", dot: "bg-orange-500" },
    SyncFailed: { bg: "bg-rose-50 dark:bg-rose-950/40", txt: "text-rose-700 dark:text-rose-400", ring: "ring-rose-100 dark:ring-rose-900/60", dot: "bg-rose-500" },
  };
  const isSyncFailed = status === "Synced" && syncFailed;
  const isSyncPending = status === "Synced" && syncPending && !isSyncFailed;
  const c = map[isSyncFailed ? "SyncFailed" : isSyncPending ? "SyncPending" : status] || { bg: "bg-slate-100 dark:bg-slate-800", txt: "text-slate-600 dark:text-slate-400", ring: "ring-slate-200 dark:ring-slate-700", dot: "bg-slate-400" };
  const target = module === "zoho" ? "Zoho" : "Tally";
  const label = status === "Verified"
    ? `Sync pending in ${target}`
    : isSyncFailed
      ? "Tally sync failed"
      : isSyncPending
        ? "Sync pending in Tally"
        : status;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ring-1 whitespace-nowrap ${c.bg} ${c.txt} ${c.ring}`}
      title={
        isSyncFailed
          ? "Tally rejected this entry — open it to see why"
          : isSyncPending
            ? "Sent to Tally — waiting for the entry to be created in Tally"
            : status === "Verified"
              ? `Verified — not sent to ${target} yet`
              : status
      }
    >
      <span className={`w-1.5 h-1.5 rounded-full ${c.dot}`} />
      {label}
    </span>
  );
};

// Tally serializers expose `bill_munshi_name` (snake_case); Zoho serializers
// expose `billmunshiName` (camelCase). Read whichever the API returned.
const getBillName = (bill) =>
  bill?.bill_munshi_name || bill?.billmunshiName || "";

const getTallySyncState = (bill) => {
  if (bill.tally_synced) return "success";
  if (bill.tally_sync_message && !bill.tally_synced) return "failed";
  return null;
};

const BillsList = ({
  variant, // "vendor" | "expense"
  // "tally" | "zoho" — chooses which backend tree the scanner endpoint hits
  module = "tally",
  copy,    // labels: { title, subtitle, billLabel, moveTargetLabel, detailRoute, uploadTitle }
  // Optional. A hook returning every voucher type this module can upload
  // into: [{ value, label, group, upload }]. When given, the upload dialog
  // shows a voucher picker and one button serves all of them. Omitted, the
  // page uploads only into its own type, exactly as before.
  useUploadTargets,
  uploadTargetValue,   // this page's own value within that list
  // hooks (from the per-page service file)
  useGetBills,
  useUpdateBill,
  useDeleteBill,
  useUploadBills,
  useAnalyzeBill,
  useSyncBill,
  useMoveBills,
  // Optional: XLSX report download hook — when supplied, a "Download
  // Excel" button appears on the Analysed / Verified / Synced tabs.
  useDownloadReport,
  // direction args for the move endpoint
  moveFrom,
  moveTo,
  // Optional. The voucher types this page can move into, as module keys
  // (["vendor", "journal"]). Omitted, every type this module supports is
  // offered except the page's own.
  moveTargets,
  // Moving a voucher between types only makes sense inside one side of
  // the ledger. A sales invoice has a customer and revenue ledgers; a
  // purchase bill has a vendor and expense ledgers, and the move would
  // carry neither across. Sales and Receipt pass false.
  allowMove = true,
  // Which side of the ledger this page sits on. The party column held
  // the same name on every list, so a sales invoice showed its customer
  // under "Vendor name". The field behind it is unchanged — only what
  // the operator is told it is.
  partySide = "vendor",
}) => {
  const navigate = useNavigate();
  const { selectedOrganization } = useSelector((state) => state.auth);
  const { can } = useOrgPermissions();

  // One place decides what a move is called and what it costs, so the
  // menu, the modal and the toast cannot disagree.
  const moveLabels = MOVE_LABELS[module] || MOVE_LABELS.zoho;
  const labelFor = (key) => moveLabels[key] || copy.moveTargetLabel;
  const resolvedMoveTargets = moveTargetsFor(module, moveFrom, moveTargets);
  const moveCost = (key) => voucherMoveCost(moveFrom, key);

  const [activeTab, setActiveTab] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  useEffect(() => {
    setPage(1);
    setSearchQuery("");
  }, [activeTab]);

  // Debounced copy of the search box. The server does the filtering now, so
  // this throttles requests instead of re-filtering an in-memory array.
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 350);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // A narrower search can leave the current page past the end of the new
  // result set, which would render an empty table on e.g. page 7 of 2.
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, pageSize]);

  const queryParams = useMemo(() => {
    const params = {
      organizationId: selectedOrganization?.id,
      page,
      pageSize,
    };
    if (activeTab !== "all") params.status = activeTab;
    if (debouncedSearch) params.search = debouncedSearch;
    return params;
  }, [activeTab, selectedOrganization?.id, page, pageSize, debouncedSearch]);

  const {
    data: billsData,
    error,
    isLoading,
    refetch,
    isFetching,
  } = useGetBills(queryParams, {
    enabled: !!selectedOrganization?.id,
    // Auto-poll while any row on the current page is still being
    // processed in the background (Draft / is_processing / Analysed but
    // waiting on Tally confirmation). Otherwise a user just uploaded a
    // bill and stares at "Draft" until they hit Refresh — the client
    // reported that as confusing and hit the Analyse button instead.
    refetchInterval: (q) => {
      const rows = q?.state?.data?.results || [];
      const stillProcessing = rows.some(
        (b) =>
          b?.is_processing === true ||
          // A Draft only counts as in-flight while nothing has gone
          // wrong. A Draft that already carries an error is terminal
          // until someone presses Retry — polling it every 5s forever
          // was pure load for a row that cannot change on its own.
          (b?.status === "Draft" && !b?.processing_error) ||
          (b?.status === "Synced" && b?.tally_synced === false),
      );
      return stillProcessing ? 5000 : false;
    },
    // Don't pause the poll when the tab is backgrounded — a photo can
    // take 20-40s to process and the user is likely looking at another
    // tab in the meantime.
    refetchIntervalInBackground: true,
  });

  // Counts for the tab badges. Only `count` is read, so ask for a single row
  // per status instead of pulling four full pages of bills on every render.
  const countQuery = { organizationId: selectedOrganization?.id, pageSize: 1 };
  // Also poll counts while anything is still processing so the tab
  // badges (Draft / Analysed / Synced) update in-place.
  // Same in-flight test as the list poll above — kept identical so the
  // tab badges and the rows never disagree about whether work is running.
  const anyRowProcessing = (billsData?.results || []).some(
    (b) =>
      b?.is_processing === true ||
      (b?.status === "Draft" && !b?.processing_error) ||
      (b?.status === "Synced" && b?.tally_synced === false),
  );
  // The four badge counts are cosmetic, so they poll at a third of the
  // list's rate and stop entirely while the tab is in the background.
  // Previously all five queries ran every 5s, in background too — roughly
  // one request a second per open tab for the whole of a batch upload.
  const countOpts = {
    enabled: !!selectedOrganization?.id,
    refetchInterval: anyRowProcessing ? 15000 : false,
    refetchIntervalInBackground: false,
  };

  const { data: allCountData, refetch: refetchAllCount } = useGetBills(
    countQuery, countOpts
  );
  const { data: draftCountData, refetch: refetchDraftCount } = useGetBills(
    { ...countQuery, status: "draft" }, countOpts
  );
  const { data: analysedCountData, refetch: refetchAnalysedCount } = useGetBills(
    { ...countQuery, status: "analysed" }, countOpts
  );
  const { data: syncedCountData, refetch: refetchSyncedCount } = useGetBills(
    { ...countQuery, status: "synced" }, countOpts
  );

  // Correction 31: the tab badges have to move when a row does.
  //
  // They poll only while something is still processing, and a bill that
  // has just posted to Tally is not processing — so the counts stopped
  // refreshing at the moment they went stale. The list showed one row
  // reading "Synced · Posted" above badges still reading "Analysed 1,
  // Synced 0", which is what the client read as the bill not being
  // linked to anything.
  //
  // Keyed on the list's own payload, so the badges are recounted
  // whenever the rows change for any reason — sync, verify, move,
  // delete or a manual refresh — rather than each of those having to
  // remember to invalidate four more queries.
  const countsKey = JSON.stringify(
    (billsData?.results || []).map((b) => [b.id, b.status, b.tally_synced]),
  );
  useEffect(() => {
    if (!selectedOrganization?.id) return;
    refetchAllCount();
    refetchDraftCount();
    refetchAnalysedCount();
    refetchSyncedCount();
    // The refetch functions are stable for a given query key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countsKey, selectedOrganization?.id]);

  const counts = {
    all: allCountData?.count ?? 0,
    draft: draftCountData?.count ?? 0,
    analysed: analysedCountData?.count ?? 0,
    synced: syncedCountData?.count ?? 0,
  };

  const { mutateAsync: updateBill } = useUpdateBill();
  const { mutateAsync: deleteBill } = useDeleteBill();
  const { mutateAsync: uploadBills } = useUploadBills();
  // Always a hook call, never a conditional one: the prop is a static
  // import at every call site, so the fallback keeps hook order stable.
  const uploadTargets = (useUploadTargets || useNoUploadTargets)();
  // The button no longer belongs to one voucher type once it can reach
  // several, so the label stops naming this page's type.
  const uploadButtonLabel =
    uploadTargets.length > 1 ? "Upload bill" : `Upload ${copy.billLabel}`;
  const { mutateAsync: analyzeBill } = useAnalyzeBill();
  const { mutateAsync: syncBill } = useSyncBill();
  const { mutateAsync: moveBills } = (useMoveBills || useNoMoveBills)();

  // Download-report hook is optional. When the parent page doesn't
  // pass one, ``downloadReport`` is a no-op and the button stays hidden.
  const downloadReportMutation = (useDownloadReport || useNoDownloadReport)();
  // Shown wherever exportable rows can be selected. Restricting it to the
  // Analysed tab left Synced bills with no screen to export from at all,
  // even though the backend accepts them. Draft and Trash still hide it.
  const canDownloadReport =
    Boolean(useDownloadReport) &&
    ["analysed", "synced", "all"].includes(activeTab);
  const isDownloadingReport = downloadReportMutation?.isPending || false;

  const handleDownloadReport = async () => {
    if (!downloadReportMutation || exportableIds.length === 0) return;
    try {
      const filename = await downloadReportMutation.mutateAsync({
        organizationId: selectedOrganization?.id,
        ids: exportableIds,
      });
      globalToast.success(
        `Exported ${exportableIds.length} ${copy.billLabel}${exportableIds.length > 1 ? "s" : ""}` +
          (filename ? ` to ${filename}` : ""),
      );
    } catch (err) {
      globalToast.error(
        extractErrorMessage(err, "Failed to download report"),
      );
    }
  };

  // UI state
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isFileViewerOpen, setIsFileViewerOpen] = useState(false);
  // Was a boolean toggle. Now an object `{to: 'vendor'|'expense'|'payment'}`
  // so the shared MoveModal can send bills to any of the three voucher
  // types (per the client-requested Move dropdown).
  const [isMoveModalOpen, setIsMoveModalOpen] = useState(false);
  const [isDuplicateModalOpen, setIsDuplicateModalOpen] = useState(false);
  const [isExternalBillModalOpen, setIsExternalBillModalOpen] = useState(false);
  const [isSyncStatusModalOpen, setIsSyncStatusModalOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState({ url: "", name: "" });
  const [selectedDuplicateBill, setSelectedDuplicateBill] = useState(null);
  const [selectedExternalBill, setSelectedExternalBill] = useState(null);
  const [selectedSyncBill, setSelectedSyncBill] = useState(null);
  const [isErrorModalOpen, setIsErrorModalOpen] = useState(false);
  const [selectedErrorBill, setSelectedErrorBill] = useState(null);
  const [analyzingBills, setAnalyzingBills] = useState(new Set());
  const [syncingBills, setSyncingBills] = useState(new Set());
  const [deletingBills, setDeletingBills] = useState(new Set());
  const [selectedBills, setSelectedBills] = useState(new Set());
  const [deleteConfirmBillId, setDeleteConfirmBillId] = useState(null);
  // Bulk action modals
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [isBulkSyncOpen, setIsBulkSyncOpen] = useState(false);
  const [isBulkActing, setIsBulkActing] = useState(false);
  // Frozen when a bulk dialog opens. The lists below are derived from the
  // polled page, so without this the dialog's counts (and the ids acted on)
  // change under the user while they are reading the confirmation.
  const [bulkSnapshot, setBulkSnapshot] = useState(null);
  const bulkActingRef = useRef(false);

  // `results` is already the requested page, filtered and sized by the
  // server — no client-side slicing. Slicing here was the reason a 118-bill
  // list only ever showed the paginator's first 25 rows.
  const paged = billsData?.results || [];
  // The Zoho lists share this table and carry no voucher date, so there
  // the column was a heading over a column of dashes. Driven off the
  // rows, not the module, so it goes wherever the feed stops sending one.
  const showVoucherDate = paged.some((b) => b.voucher_date);
  // Correction 32: the extra columns the client's format asks for.
  // Driven off the rows, like the voucher date, so the Zoho lists —
  // which share this table and send none of them — are not given five
  // headings over five columns of dashes.
  const showBillFacts = paged.some(
    (b) =>
      b.vendor_name ||
      b.invoice_no ||
      b.invoice_amount ||
      b.gst_amount ||
      b.ledger_name,
  );
  const extraCols = (showVoucherDate ? 1 : 0) + (showBillFacts ? 5 : 0);
  const money = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n)
      ? n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : null;
  };

  // Total across the whole result set, not just this page. Falls back to the
  // page length so a non-paginated response still renders sensibly.
  const totalCount = billsData?.count ?? paged.length;

  // Selection only ever covers rows currently on screen, so drop it when the
  // visible set changes — otherwise the bulk-action counter keeps totalling
  // bills the user can no longer see.
  useEffect(() => {
    setSelectedBills(new Set());
  }, [page, pageSize, debouncedSearch, activeTab]);

  // All bills on the current page are selectable — bulk actions
  // decide per-bill eligibility (Sync only fires on Verified, Delete
  // works on any status, Move keeps its original per-page semantics).
  const selectableIds = useMemo(() => paged.map((b) => b.id), [paged]);

  // Selection is scoped to the visible page. Bills on other pages aren't in
  // memory, so a stale id from a previous page simply drops out here rather
  // than being acted on blind.
  const selectedBillObjs = useMemo(
    () => paged.filter((b) => selectedBills.has(b.id)),
    [paged, selectedBills],
  );
  // Bulk-sync eligibility: any Verified bill, plus previously-Synced
  // bills whose backend flag (``tally_synced``) still says the sync
  // never actually landed in Tally.
  const bulkSyncableIds = useMemo(
    () =>
      selectedBillObjs
        .filter(
          (b) =>
            b.status === "Verified" ||
            (b.status === "Synced" && !b.tally_synced),
        )
        .map((b) => b.id),
    [selectedBillObjs],
  );
  // Bulk-delete eligibility: bills already posted to Tally are excluded, so
  // selecting a whole page and hitting delete quietly skips them instead of
  // firing requests the server will refuse with 409.
  const bulkTrashableIds = useMemo(
    () => selectedBillObjs.filter(canTrashBill).map((b) => b.id),
    [selectedBillObjs],
  );
  const bulkBlockedCount = selectedBillObjs.length - bulkTrashableIds.length;

  // What the open confirm dialog shows: the frozen snapshot if there is one,
  // otherwise the live figures.
  const bulkDeleteCount = bulkSnapshot?.ids?.length ?? bulkTrashableIds.length;
  const bulkDeleteBlocked = bulkSnapshot?.blocked ?? bulkBlockedCount;
  const bulkSyncCount = bulkSnapshot?.ids?.length ?? bulkSyncableIds.length;
  const bulkSyncSelected = bulkSnapshot?.selected ?? selectedBills.size;

  // Excel export covers exactly the ticked rows. Un-analysed selections are
  // dropped here so the user never receives a spreadsheet with fewer rows
  // than they selected without being told why.
  const exportableIds = useMemo(
    () =>
      selectedBillObjs
        .filter((b) => EXPORTABLE_STATUSES.has(b.status))
        .map((b) => b.id),
    [selectedBillObjs],
  );
  const unexportableCount = selectedBillObjs.length - exportableIds.length;

  const allSelectablePicked =
    selectableIds.length > 0 && selectableIds.every((id) => selectedBills.has(id));

  const toggleAll = () => {
    setSelectedBills((prev) => {
      const next = new Set(prev);
      if (allSelectablePicked) {
        selectableIds.forEach((id) => next.delete(id));
      } else {
        selectableIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const toggleOne = (id) =>
    setSelectedBills((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  // Handlers
  const handleAction = async (billId, action) => {
    try {
      if (action === "analyse") {
        if (analyzingBills.has(billId)) return;
        setAnalyzingBills((p) => new Set([...p, billId]));
        try {
          await analyzeBill({ organizationId: selectedOrganization?.id, billId });
          globalToast.success("Bill analysis started…");
          refetch();
        } finally {
          setAnalyzingBills((p) => {
            const n = new Set(p);
            n.delete(billId);
            return n;
          });
        }
      } else if (action === "sync") {
        if (syncingBills.has(billId)) return;
        setSyncingBills((p) => new Set([...p, billId]));
        try {
          await syncBill({ organizationId: selectedOrganization?.id, billId });
          globalToast.success(
            module === "tally"
              ? "Bill sent to Tally — sync pending in Tally"
              : "Bill synced",
          );
          refetch();
        } finally {
          setSyncingBills((p) => {
            const n = new Set(p);
            n.delete(billId);
            return n;
          });
        }
      } else if (action === "verify") {
        await updateBill({ organizationId: selectedOrganization?.id, id: billId, status: "Verified" });
        globalToast.success("Bill verified");
        refetch();
      } else if (action === "delete") {
        setDeleteConfirmBillId(billId);
      }
    } catch (err) {
      globalToast.error(extractErrorMessage(err, `Failed to ${action} bill`));
    }
  };

  const handleDeleteConfirm = async () => {
    const billId = deleteConfirmBillId;
    setDeleteConfirmBillId(null);
    if (!billId) return;
    setDeletingBills((p) => new Set([...p, billId]));
    try {
      await deleteBill({ organizationId: selectedOrganization?.id, id: billId });
      globalToast.success("Moved to Trash");
      refetch();
    } catch (err) {
      globalToast.error(extractErrorMessage(err, "Failed to move bill to Trash"));
    } finally {
      setDeletingBills((p) => {
        const n = new Set(p);
        n.delete(billId);
        return n;
      });
    }
  };

  // Returns true only when the upload actually went through, so the modal
  // keeps the staged files on screen after a failure instead of closing and
  // making the user re-pick every one of them.
  const handleUpload = async (formData, targetValue) => {
    // The dialog can send the files to a voucher type other than this
    // page's. Fall back to this page's own uploader when it doesn't.
    const chosen = uploadTargets.find((t) => t.value === targetValue);
    const send = chosen?.upload || uploadBills;
    const sameList = !chosen || chosen.value === uploadTargetValue;

    try {
      const result = await send({
        organizationId: selectedOrganization?.id,
        formData,
      });
      notifyUploadResult(
        result,
        sameList
          ? "Bills uploaded — processing in background…"
          : `Uploaded to ${chosen.label} — processing in background…`,
      );
      setIsUploadModalOpen(false);
      // Only this page's own list changed; another voucher's list is
      // refetched when the user navigates to it.
      if (sameList) refetch();
      return true;
    } catch (err) {
      notifyUploadError(err, "Failed to upload");
      return false;
    }
  };

  const handleMoveSelected = async () => {
    if (selectedBills.size === 0) return;
    // The dropdown now carries the chosen destination on the modal state
    // object (`{to: 'vendor'|'expense'|'payment'}`); fall back to legacy
    // `moveTo` prop when the modal was opened without an explicit choice.
    const targetTo =
      (isMoveModalOpen && typeof isMoveModalOpen === "object" && isMoveModalOpen.to) ||
      moveTo;
    try {
      const result = await moveBills({
        organizationId: selectedOrganization?.id,
        from: moveFrom,
        to: targetTo,
        bill_ids: Array.from(selectedBills),
      });
      // The server reports per-bill outcomes: a selection can part
      // succeed, and a move can complete while leaving line items or
      // the party mapping behind. Reporting only the count would call
      // all of that a plain success.
      const moved = result?.successful_moves ?? selectedBills.size;
      const failed = result?.failed_moves ?? 0;
      if (moved) {
        globalToast.success(`${moved} bill(s) moved to ${labelFor(targetTo)}`);
      }
      if (result?.warning) globalToast.warning(result.warning);
      if (failed) {
        const why = result?.errors?.[0]?.error;
        globalToast.error(
          `${failed} bill(s) could not be moved${why ? `: ${why}` : "."}`,
        );
      }
      setIsMoveModalOpen(false);
      setSelectedBills(new Set());
      refetch();
    } catch (err) {
      globalToast.error(extractErrorMessage(err, "Move failed"));
    }
  };

  const handleBulkDelete = async () => {
    const ids = bulkSnapshot?.ids ?? bulkTrashableIds;
    const skipped = bulkSnapshot?.blocked ?? bulkBlockedCount;
    if (ids.length === 0 || bulkActingRef.current) return;
    bulkActingRef.current = true;
    setIsBulkActing(true);
    let ok = 0;
    let failed = 0;
    // No dedicated bulk endpoint — fan out per-bill trash calls in
    // parallel so a slow/failed one doesn't block the rest.
    const results = await Promise.allSettled(
      ids.map((id) =>
        deleteBill({ organizationId: selectedOrganization?.id, id }),
      ),
    );
    results.forEach((r) => (r.status === "fulfilled" ? ok++ : failed++));
    bulkActingRef.current = false;
    setIsBulkActing(false);
    setIsBulkDeleteOpen(false);
    setBulkSnapshot(null);
    setSelectedBills(new Set());
    if (ok) globalToast.success(`Moved ${ok} bill${ok > 1 ? "s" : ""} to Trash`);
    if (failed) globalToast.error(`Failed to move ${failed} bill${failed > 1 ? "s" : ""} to Trash`);
    // Say what was left behind rather than letting the count quietly differ
    // from what the user selected.
    if (skipped)
      globalToast.warning(
        `Skipped ${skipped} synced bill${skipped > 1 ? "s" : ""} — already posted to Tally`,
      );
    refetch();
  };

  const handleBulkSync = async () => {
    const ids = bulkSnapshot?.ids ?? bulkSyncableIds;
    if (ids.length === 0 || bulkActingRef.current) return;
    bulkActingRef.current = true;
    setIsBulkActing(true);
    let ok = 0;
    let failed = 0;
    const results = await Promise.allSettled(
      ids.map((billId) =>
        syncBill({ organizationId: selectedOrganization?.id, billId }),
      ),
    );
    results.forEach((r) => (r.status === "fulfilled" ? ok++ : failed++));
    bulkActingRef.current = false;
    setIsBulkActing(false);
    setIsBulkSyncOpen(false);
    setBulkSnapshot(null);
    setSelectedBills(new Set());
    if (ok) globalToast.success(`Queued ${ok} bill${ok > 1 ? "s" : ""} for sync`);
    if (failed) globalToast.error(`Failed to sync ${failed} bill${failed > 1 ? "s" : ""}`);
    refetch();
  };


  if (!selectedOrganization?.id) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center">
        <div className="w-10 h-10 rounded-xl bg-slate-50 dark:bg-slate-900/60 ring-1 ring-slate-200 dark:ring-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center mb-2.5">
          <Icon icon="heroicons:building-office" className="text-lg" />
        </div>
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">No workspace selected</p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">Please select an organization to view {copy.billLabel}s.</p>
      </div>
    );
  }

  return (
    // Plain `h-full`, not a `calc(100dvh - chrome)` guess: the Layout shell is
    // now viewport-locked and hands this page a definite height, so measuring
    // the chrome here would subtract it twice and leave a dead gap under the
    // card. The card body below is the only scroller.
    <div className="h-full flex flex-col gap-2.5">
      {/* Page header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h1 className="text-base md:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            {copy.title}
          </h1>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{copy.subtitle}</p>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {selectedBills.size > 0 && (
            <>
              {/* Single Move dropdown — Journal / Payment / Trash — replaces
                  the two-button pair per the client spec. Sync stays a
                  standalone action alongside. Options shown depend on the
                  current voucher (can't move to yourself).

                  Styled through `btnNeutral` so it keeps the same 32px box as
                  every other toolbar button instead of the 38px it shipped
                  with. */}
              {allowMove && (
              <Menu as="div" className="relative">
                <MenuButton className={btnNeutral}>
                  <Icon icon="heroicons:arrow-right-circle" className="text-sm" />
                  Move ({selectedBills.size})
                  <Icon icon="heroicons:chevron-down" className="text-[10px] opacity-70" />
                </MenuButton>
                <MenuItems
                  anchor="bottom end"
                  className="mt-1 w-52 z-50 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg dark:shadow-black/40 focus:outline-none py-1"
                >
                  {resolvedMoveTargets.map((key) => (
                      <MenuItem key={key}>
                        {({ focus }) => (
                          <button
                            type="button"
                            onClick={() => setIsMoveModalOpen({ to: key })}
                            className={`w-full text-left px-2.5 py-1.5 text-xs font-medium flex items-start gap-2 ${focus ? "bg-slate-50 dark:bg-slate-800" : ""} text-slate-900 dark:text-white`}
                          >
                            <Icon
                              icon={MOVE_ICONS[key] || "heroicons:arrow-right-circle"}
                              className="text-sm text-blue-600 mt-0.5 shrink-0"
                            />
                            {/* Correction 22: the cost line under each
                                option is gone. The confirm modal still
                                spells out what a move drops, so the
                                warning is not lost — it is just not
                                repeated on every row of the menu. */}
                            <span className="min-w-0">Move to {labelFor(key)}</span>
                          </button>
                        )}
                      </MenuItem>
                  ))}
                  {bulkTrashableIds.length > 0 && (
                    <>
                      <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                      <MenuItem>
                        {({ focus }) => (
                          <button
                            type="button"
                            onClick={() => {
                              setBulkSnapshot({
                                ids: bulkTrashableIds,
                                blocked: bulkBlockedCount,
                              });
                              setIsBulkDeleteOpen(true);
                            }}
                            disabled={isBulkActing}
                            title={
                              bulkBlockedCount > 0
                                ? `${bulkBlockedCount} selected bill(s) already posted to Tally will be skipped`
                                : "Move selected bills to Trash"
                            }
                            className={`w-full text-left px-2.5 py-1.5 text-xs font-medium flex items-center gap-2 ${focus ? "bg-rose-50 dark:bg-rose-950/40" : ""} text-rose-700 dark:text-rose-400`}
                          >
                            <Icon icon="heroicons:trash" className="text-sm" />
                            Move to Trash ({bulkTrashableIds.length})
                          </button>
                        )}
                      </MenuItem>
                    </>
                  )}
                </MenuItems>
              </Menu>
              )}
              {bulkSyncableIds.length > 0 && can(ACTIONS.SYNC_BILLS) && (
                <button
                  type="button"
                  onClick={() => {
                    setBulkSnapshot({
                      ids: bulkSyncableIds,
                      selected: selectedBills.size,
                    });
                    setIsBulkSyncOpen(true);
                  }}
                  disabled={isBulkActing}
                  title="Sync selected Verified bills to Tally"
                  className={`${btnBase} text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 hover:bg-blue-100 dark:hover:bg-blue-950/60 disabled:cursor-wait`}
                >
                  <Icon icon="heroicons:arrow-up-on-square" className="text-sm" />
                  Sync ({bulkSyncableIds.length})
                </button>
              )}
              {/* No standalone Trash button any more — Move to Trash lives in
                  the Move dropdown above. */}
            </>
          )}
          {canDownloadReport && (
            <button
              type="button"
              onClick={handleDownloadReport}
              disabled={isDownloadingReport || exportableIds.length === 0}
              title={
                selectedBillObjs.length === 0
                  ? `Select ${copy.billLabel}s to export`
                  : exportableIds.length === 0
                  ? `Selected ${copy.billLabel}s have no analysed data to export yet`
                  : unexportableCount > 0
                  ? `Export ${exportableIds.length} selected — ${unexportableCount} un-analysed will be skipped`
                  : `Export ${exportableIds.length} selected ${copy.billLabel}${exportableIds.length > 1 ? "s" : ""} as Excel`
              }
              className={`${btnBase} text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 disabled:cursor-not-allowed disabled:hover:bg-emerald-50 dark:disabled:hover:bg-emerald-950/40`}
            >
              <Icon
                icon={isDownloadingReport ? "heroicons:arrow-path" : "heroicons:arrow-down-tray"}
                className={`text-sm ${isDownloadingReport ? "animate-spin" : ""}`}
              />
              {isDownloadingReport
                ? "Preparing…"
                : exportableIds.length > 0
                ? `Download Excel (${exportableIds.length})`
                : "Download Excel"}
            </button>
          )}
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isLoading || isFetching}
            className={btnNeutral}
          >
            <Icon icon="heroicons:arrow-path" className={`text-sm ${(isLoading || isFetching) ? "animate-spin" : ""}`} />
            Refresh
          </button>
          {can(ACTIONS.UPLOAD_BILLS) && (
            <button
              type="button"
              onClick={() => setIsUploadModalOpen(true)}
              className={btnPrimary}
            >
              <Icon icon="heroicons:arrow-up-tray" className="text-sm" />
              {uploadButtonLabel}
            </button>
          )}
        </div>
      </div>

      {/* Table card — the only thing on the page that scrolls */}
      <div className="flex-1 min-h-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden flex flex-col">
        {/* Toolbar */}
        <div className="px-3 md:px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-2 shrink-0">
          <div className="relative w-full md:max-w-xs">
            <Icon icon="heroicons:magnifying-glass" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search by name, status, uploader…"
              className={CONTROL_SEARCH}
            />
          </div>
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/60 self-start md:self-auto overflow-x-auto">
            {TABS.map((t) => {
              const isActive = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setActiveTab(t.key)}
                  className={`inline-flex items-center gap-1 px-2.5 h-7 rounded-md text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    isActive
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {t.label}
                  <span
                    className={`inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full text-[9px] font-bold ${
                      isActive
                        ? "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 ring-1 ring-blue-100 dark:ring-blue-900/60"
                        : "bg-slate-200/60 dark:bg-slate-700/60 text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    {counts[t.key] ?? 0}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-auto">
          {isLoading ? (
            <div className="px-3 md:px-4 py-2.5 space-y-2">
              {[...Array(10)].map((_, i) => (
                <div key={i} className="h-8 rounded-lg bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
              ))}
            </div>
          ) : error ? (
            <div className="text-center py-10 px-4">
              <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/40 ring-1 ring-rose-100 dark:ring-rose-900/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto mb-2.5">
                <Icon icon="heroicons:exclamation-triangle" className="text-lg" />
              </div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Failed to load {copy.billLabel}s
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 mb-3">
                {error?.data?.message || error?.message || "An error occurred while fetching bills."}
              </p>
              <button type="button" onClick={() => refetch()} className={btnNeutral}>
                <Icon icon="heroicons:arrow-path" className="text-sm" />
                Try again
              </button>
            </div>
          ) : (
            <table className="min-w-full">
              <thead className="bg-slate-50 dark:bg-slate-900/60 sticky top-0 z-10">
                <tr>
                  <th className={`${thBase} w-8`}>
                    {selectableIds.length > 0 && (
                      <input
                        type="checkbox"
                        checked={allSelectablePicked}
                        onChange={toggleAll}
                        className="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 focus:ring-offset-0 cursor-pointer"
                      />
                    )}
                  </th>
                  <th className={`${thBase} w-10`}>#</th>
                  <th className={`${thBase} min-w-[380px]`}>Document</th>
                  <th className={`${thBase} hidden lg:table-cell`}>Uploaded by</th>
                  {/* The date Tally posts the voucher under. The column
                      used to carry the bill's own date and was named for
                      it — "Invoice date" on some lists, "Bill date" on
                      others — which left two different dates sharing one
                      word once a real voucher date existed. One date,
                      one name. The next column is when the file was
                      uploaded here, which is our own bookkeeping. */}
                  {showVoucherDate && (
                    <th className={`${thBase} hidden md:table-cell`}>Voucher date</th>
                  )}
                  <th className={`${thBase} hidden md:table-cell`}>Uploaded on</th>
                  {showBillFacts && (
                    <>
                      <th className={`${thBase} hidden xl:table-cell`}>
                        {partySide === "customer" ? "Customer name" : "Vendor name"}
                      </th>
                      <th className={`${thBase} hidden xl:table-cell`}>Invoice no.</th>
                      <th className={`${thBase} hidden lg:table-cell ltr:text-right rtl:text-left`}>
                        Invoice amount
                      </th>
                      <th className={`${thBase} hidden xl:table-cell ltr:text-right rtl:text-left`}>
                        GST amount
                      </th>
                      <th className={`${thBase} hidden 2xl:table-cell`}>Ledger</th>
                    </>
                  )}
                  <th className={thBase}>Action</th>
                  <th className={`${thBase} ltr:text-right rtl:text-left w-20`}>Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paged.length === 0 ? (
                  <tr>
                    <td colSpan={7 + extraCols} className="px-3 py-10 text-center">
                      <div className="w-10 h-10 rounded-xl bg-slate-50 dark:bg-slate-900/60 ring-1 ring-slate-200 dark:ring-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center mx-auto mb-2.5">
                        <Icon icon={searchQuery ? "heroicons:magnifying-glass" : "heroicons:document-text"} className="text-lg" />
                      </div>
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {searchQuery ? "No bills match your search" : `No ${copy.billLabel}s yet`}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        {searchQuery
                          ? "Try a different keyword or clear the search."
                          : `Upload your first ${copy.billLabel} to get started.`}
                      </p>
                      {!searchQuery && can(ACTIONS.UPLOAD_BILLS) && (
                        <button
                          type="button"
                          onClick={() => setIsUploadModalOpen(true)}
                          className={`mt-3 ${btnPrimary}`}
                        >
                          <Icon icon="heroicons:arrow-up-tray" className="text-sm" />
                          {uploadButtonLabel}
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  paged.map((bill, idx) => {
                    const serial = (page - 1) * pageSize + idx + 1;
                    // Any status is now selectable — bulk actions gate
                    // themselves by status (Sync only on Verified, etc.).
                    const canSelect = true;
                    const isSelected = selectedBills.has(bill.id);
                    const tallyState = getTallySyncState(bill);
                    return (
                      <tr
                        key={bill.id}
                        className={`group transition-colors ${
                          isSelected
                            ? "bg-blue-50/60 dark:bg-blue-950/20"
                            : "hover:bg-slate-50 dark:hover:bg-slate-800/40"
                        }`}
                      >
                        <td className={tdBase}>
                          {canSelect && (
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleOne(bill.id)}
                              className="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 focus:ring-offset-0 cursor-pointer"
                            />
                          )}
                        </td>
                        <td className={`${tdBase} text-[11px] font-mono text-slate-400 dark:text-slate-500`}>
                          {String(serial).padStart(3, "0")}
                        </td>
                        <td className={tdBase}>
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="shrink-0 w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 ring-1 ring-blue-100 dark:ring-blue-900/60 flex items-center justify-center">
                              <Icon icon="heroicons:document-text" className="text-sm" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                {getBillName(bill) || "—"}
                              </div>
                              {/* One line, never wrapped: a wrapping chip row
                                  made every row a different height. Past the
                                  cap the row scrolls instead. */}
                              <div className="flex items-center flex-nowrap gap-1 mt-0.5 max-w-[320px] overflow-x-auto [&>*]:shrink-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                                <StatusBadge
                                  status={bill.status}
                                  module={module}
                                  syncPending={module === "tally" && bill.tally_synced === false}
                                  syncFailed={
                                    module === "tally" &&
                                    bill.tally_synced === false &&
                                    !!bill.tally_sync_message
                                  }
                                />
                                {bill.file && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedFile({ url: bill.file, name: getBillName(bill) || copy.billLabel });
                                      setIsFileViewerOpen(true);
                                    }}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 ring-1 ring-blue-100 dark:ring-blue-900/60 hover:bg-blue-100 dark:hover:bg-blue-950/60 cursor-pointer"
                                  >
                                    <Icon icon="heroicons:eye" className="text-[11px]" /> File
                                  </button>
                                )}
                                {bill.is_duplicate && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedDuplicateBill(bill);
                                      setIsDuplicateModalOpen(true);
                                    }}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 ring-1 ring-amber-100 dark:ring-amber-900/60 hover:bg-amber-100 dark:hover:bg-amber-950/60 cursor-pointer"
                                  >
                                    <Icon icon="heroicons:exclamation-triangle" className="text-[11px]" /> Duplicate
                                  </button>
                                )}
                                {bill.bill_belong_your_org === false &&
                                  ["Analysed", "Verified", "Synced"].includes(bill.status) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedExternalBill(bill);
                                      setIsExternalBillModalOpen(true);
                                    }}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 ring-1 ring-rose-100 dark:ring-rose-900/60 hover:bg-rose-100 dark:hover:bg-rose-950/60 cursor-pointer"
                                  >
                                    <Icon icon="heroicons:building-storefront" className="text-[11px]" /> External
                                  </button>
                                )}
                                {tallyState === "success" && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedSyncBill(bill);
                                      setIsSyncStatusModalOpen(true);
                                    }}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 ring-1 ring-emerald-100 dark:ring-emerald-900/60 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 cursor-pointer"
                                  >
                                    <Icon icon="heroicons:check" className="text-[11px]" /> Tally
                                  </button>
                                )}
                                {tallyState === "failed" && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedSyncBill(bill);
                                      setIsSyncStatusModalOpen(true);
                                    }}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 ring-1 ring-rose-100 dark:ring-rose-900/60 hover:bg-rose-100 dark:hover:bg-rose-950/60 cursor-pointer"
                                  >
                                    <Icon icon="heroicons:x-mark" className="text-[11px]" /> Tally
                                  </button>
                                )}
                                {/* Clickable, like every badge beside it.
                                    This was a bare <span>: the reason was
                                    already in `processing_error` and sent
                                    down by the API, but there was no way
                                    to read it, so "Error" told the
                                    operator nothing they could act on. */}
                                {bill.processing_error &&
                                  !["Analysed", "Verified", "Synced"].includes(
                                    bill.status,
                                  ) && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedErrorBill(bill);
                                        setIsErrorModalOpen(true);
                                      }}
                                      title={bill.processing_error}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 ring-1 ring-rose-100 dark:ring-rose-900/60 hover:bg-rose-100 dark:hover:bg-rose-950/60 cursor-pointer"
                                    >
                                      <Icon icon="heroicons:exclamation-circle" className="text-[11px]" /> Error
                                    </button>
                                  )}
                              </div>
                              {/* Progress for a bill the queue is actively
                                  working on. Sits under the badges so the
                                  row grows only while something is running. */}
                              {bill.is_processing === true && (
                                <ProcessingBar bill={bill} />
                              )}
                            </div>
                          </div>
                        </td>
                        <td className={`${tdBase} hidden lg:table-cell text-[11px] text-slate-700 dark:text-slate-300 truncate max-w-40`}>
                          {bill.uploaded_by_name || "—"}
                        </td>
                        {showVoucherDate && (
                        <td className={`${tdBase} hidden md:table-cell`}>
                          <div className="inline-flex items-center gap-1 text-[11px] whitespace-nowrap">
                            <Icon icon="heroicons:document-text" className="text-xs text-slate-400" />
                            {bill.voucher_date ? (
                              <span className="text-slate-800 dark:text-slate-200">
                                {formatDate(bill.voucher_date)}
                              </span>
                            ) : (
                              <span className="text-slate-400 dark:text-slate-600">—</span>
                            )}
                          </div>
                        </td>
                        )}
                        <td className={`${tdBase} hidden md:table-cell`}>
                          <div className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            <Icon icon="heroicons:calendar" className="text-xs text-slate-400" />
                            {formatDate(bill.created_at)}
                          </div>
                        </td>
                        {showBillFacts && (
                          <>
                            <td className={`${tdBase} hidden xl:table-cell text-[11px] text-slate-700 dark:text-slate-300 truncate max-w-44`}>
                              {bill.vendor_name || (
                                <span className="text-slate-400 dark:text-slate-600">—</span>
                              )}
                            </td>
                            <td className={`${tdBase} hidden xl:table-cell text-[11px] font-mono text-slate-700 dark:text-slate-300 truncate max-w-32`}>
                              {bill.invoice_no || (
                                <span className="text-slate-400 dark:text-slate-600">—</span>
                              )}
                            </td>
                            <td className={`${tdBase} hidden lg:table-cell text-[11px] tabular-nums ltr:text-right rtl:text-left text-slate-800 dark:text-slate-200 whitespace-nowrap`}>
                              {money(bill.invoice_amount) || (
                                <span className="text-slate-400 dark:text-slate-600">—</span>
                              )}
                            </td>
                            <td className={`${tdBase} hidden xl:table-cell text-[11px] tabular-nums ltr:text-right rtl:text-left text-slate-600 dark:text-slate-400 whitespace-nowrap`}>
                              {money(bill.gst_amount) || (
                                <span className="text-slate-400 dark:text-slate-600">—</span>
                              )}
                            </td>
                            <td className={`${tdBase} hidden 2xl:table-cell text-[11px] text-slate-700 dark:text-slate-300 truncate max-w-44`}>
                              {bill.ledger_name || (
                                <span className="text-slate-400 dark:text-slate-600">—</span>
                              )}
                            </td>
                          </>
                        )}
                        <td className={tdBase}>
                          <ActionCell
                            bill={bill}
                            copy={copy}
                            navigate={navigate}
                            analyzingBills={analyzingBills}
                            syncingBills={syncingBills}
                            onAction={handleAction}
                          />
                        </td>
                        <td className={`${tdBase} ltr:text-right rtl:text-left`}>
                          <div className="inline-flex items-center gap-0.5">
                            {["Analysed", "Verified", "Synced"].includes(bill.status) && (
                              <button
                                type="button"
                                onClick={() => navigate(`${copy.detailRoute}/${bill.id}`)}
                                className="inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-700 dark:hover:text-blue-400 transition-colors cursor-pointer"
                                title="View bill details"
                              >
                                <Icon icon="heroicons:eye" className="text-sm" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleAction(bill.id, "delete")}
                              disabled={
                                deletingBills.has(bill.id) || !canTrashBill(bill)
                              }
                              className={
                                canTrashBill(bill)
                                  ? "inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-500 dark:text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-700 dark:hover:text-rose-400 disabled:opacity-50 transition-colors cursor-pointer"
                                  : "inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-300 dark:text-slate-700 cursor-not-allowed"
                              }
                              title={
                                canTrashBill(bill)
                                  ? "Move to Trash"
                                  : trashBlockedReason(bill)
                              }
                            >
                              {deletingBills.has(bill.id) ? (
                                <Icon icon="heroicons:arrow-path" className="text-sm animate-spin" />
                              ) : canTrashBill(bill) ? (
                                <Icon icon="heroicons:trash" className="text-sm" />
                              ) : (
                                <Icon icon="heroicons:lock-closed" className="text-sm" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        {!isLoading && !error && totalCount > 0 && (
          <TablePagination
            page={page}
            pageSize={pageSize}
            total={totalCount}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            pageSizeOptions={[10, 15, 25, 50, 100]}
          />
        )}
      </div>

      {/* Modals */}
      <UploadBillModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        onUpload={handleUpload}
        title={uploadTargets.length > 1 ? "Upload bills" : copy.uploadTitle}
        module={module}
        targets={uploadTargets}
        defaultTarget={uploadTargetValue}
      />

      <FileViewerModal
        isOpen={isFileViewerOpen}
        onClose={() => setIsFileViewerOpen(false)}
        fileUrl={selectedFile.url}
        fileName={selectedFile.name}
      />

      {/* Move modal — target label reflects the destination chosen from
          the dropdown ({to: 'vendor'|'expense'|'payment'}). */}
      {(() => {
        const chosenTo =
          (isMoveModalOpen && typeof isMoveModalOpen === "object" && isMoveModalOpen.to) ||
          moveTo;
        const chosenLabel = labelFor(chosenTo);
        return (
      <Modal
        activeModal={!!isMoveModalOpen}
        onClose={() => setIsMoveModalOpen(false)}
        title={`Move to ${chosenLabel}`}
        className="max-w-md"
      >
        <div className="space-y-3 p-1">
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-blue-50/60 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/60">
            <Icon icon="heroicons:arrow-right-circle" className="text-blue-600 dark:text-blue-400 text-base shrink-0 mt-0.5" />
            <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              You're about to move{" "}
              <span className="font-semibold">{selectedBills.size}</span> bill
              {selectedBills.size > 1 ? "s" : ""} to{" "}
              <span className="font-semibold">{chosenLabel}</span>.
            </div>
          </div>
          {/* What the move cannot carry, before it happens. The move
              deletes the source, so this is the last point at which the
              operator can decide it is not what they wanted. */}
          {(() => {
            const cost = moveCost(chosenTo);
            if (!cost.dropsLines && !cost.dropsParty) return null;
            return (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/60">
                <Icon
                  icon="heroicons:exclamation-triangle"
                  className="text-amber-600 dark:text-amber-500 text-base shrink-0 mt-0.5"
                />
                <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {cost.dropsLines && (
                    <div>
                      A {chosenLabel} holds no line items, so the bill's
                      lines and their ledger mapping will not be carried
                      over.
                    </div>
                  )}
                  {cost.dropsParty && (
                    <div className={cost.dropsLines ? "mt-1" : undefined}>
                      This moves the bill to the other side of the ledger,
                      so the vendor or customer selection will be cleared
                      and needs choosing again.
                    </div>
                  )}
                  <div className="mt-1 font-semibold">
                    The analysis and every other mapping are kept.
                  </div>
                </div>
              </div>
            );
          })()}
          <div className="flex justify-end gap-2 pt-2.5 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setIsMoveModalOpen(false)}
              className={btnNeutral}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleMoveSelected}
              className={btnPrimary}
            >
              <Icon icon="heroicons:arrow-right" className="text-sm" />
              Move {selectedBills.size} bill{selectedBills.size > 1 ? "s" : ""}
            </button>
          </div>
        </div>
      </Modal>
        );
      })()}

      {/* Duplicate modal */}
      <Modal
        activeModal={isDuplicateModalOpen}
        onClose={() => setIsDuplicateModalOpen(false)}
        title="Duplicate detected"
        className="max-w-2xl"
      >
        {selectedDuplicateBill && (
          <div className="space-y-3 p-1">
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50/60 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/60">
              <Icon icon="heroicons:exclamation-triangle" className="text-amber-600 dark:text-amber-400 text-base shrink-0 mt-0.5" />
              <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                <p className="font-semibold text-amber-800 dark:text-amber-300">Possible duplicate</p>
                <p className="mt-1">
                  Bill{" "}
                  <span className="font-mono font-semibold">
                    {getBillName(selectedDuplicateBill)}
                  </span>{" "}
                  may match an existing bill in this workspace.
                </p>
                {selectedDuplicateBill.duplicate_score != null && (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Similarity score: <span className="font-semibold">{selectedDuplicateBill.duplicate_score}%</span>
                  </p>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2.5 border-t border-slate-200 dark:border-slate-800">
              {canTrashBill(selectedDuplicateBill) && (
                <button
                  type="button"
                  onClick={() => {
                    setIsDuplicateModalOpen(false);
                    setDeleteConfirmBillId(selectedDuplicateBill.id);
                  }}
                  className={`${btnBase} text-rose-700 dark:text-rose-400 bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40`}
                >
                  Move to Trash
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setIsDuplicateModalOpen(false);
                  navigate(`${copy.detailRoute}/${selectedDuplicateBill.id}`);
                }}
                className={btnPrimary}
              >
                Proceed anyway
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* External bill modal */}
      <Modal
        activeModal={isExternalBillModalOpen}
        onClose={() => setIsExternalBillModalOpen(false)}
        title="External bill"
        className="max-w-2xl"
      >
        {selectedExternalBill && (
          <div className="space-y-3 p-1">
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50/60 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/60">
              <Icon icon="heroicons:building-storefront" className="text-rose-600 dark:text-rose-400 text-base shrink-0 mt-0.5" />
              <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                <p className="font-semibold text-rose-800 dark:text-rose-300">
                  This bill wasn't issued to your organization
                </p>
                <p className="mt-1">
                  Issued to:{" "}
                  <span className="font-semibold">
                    {selectedExternalBill.analysed_data?.to?.name || "Unknown"}
                  </span>
                </p>
                {/* Correction 10: the flag was reported without the name
                    it was compared against. */}
                <p className="mt-0.5">
                  Your organization:{" "}
                  <span className="font-semibold">
                    {selectedOrganization?.name || "—"}
                  </span>
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2.5 border-t border-slate-200 dark:border-slate-800">
              {canTrashBill(selectedExternalBill) && (
                <button
                  type="button"
                  onClick={() => {
                    setIsExternalBillModalOpen(false);
                    setDeleteConfirmBillId(selectedExternalBill.id);
                  }}
                  className={`${btnBase} text-rose-700 dark:text-rose-400 bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40`}
                >
                  Move to Trash
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setIsExternalBillModalOpen(false);
                  navigate(`${copy.detailRoute}/${selectedExternalBill.id}`);
                }}
                className={btnPrimary}
              >
                Proceed anyway
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Analysis error modal.
          The reason a bill stopped was always stored and always sent to
          the browser — it just had nowhere to be read. Retry re-runs the
          same action the Analyse button triggers, so a transient failure
          (queue down, model timeout) is one click to recover from. */}
      <Modal
        activeModal={isErrorModalOpen}
        onClose={() => {
          setIsErrorModalOpen(false);
          setSelectedErrorBill(null);
        }}
        title="Why this bill stopped"
        className="max-w-xl"
      >
        {selectedErrorBill && (
          <div className="space-y-3 p-1">
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50/60 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/60">
              <Icon
                icon="heroicons:exclamation-circle"
                className="text-rose-600 dark:text-rose-400 text-base shrink-0 mt-0.5"
              />
              <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed min-w-0">
                <p className="font-semibold text-rose-800 dark:text-rose-300">
                  {selectedErrorBill.bill_munshi_name || "This bill"}
                </p>
                <p className="mt-1 whitespace-pre-wrap break-words">
                  {selectedErrorBill.processing_error}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsErrorModalOpen(false);
                  setSelectedErrorBill(null);
                }}
                className="h-8 px-3 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = selectedErrorBill.id;
                  setIsErrorModalOpen(false);
                  setSelectedErrorBill(null);
                  handleAction(id, "analyse");
                }}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm shadow-blue-600/20 cursor-pointer"
              >
                <Icon icon="heroicons:arrow-path" className="text-sm" />
                Retry analysis
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Sync status modal */}
      <Modal
        activeModal={isSyncStatusModalOpen}
        onClose={() => {
          setIsSyncStatusModalOpen(false);
          // Clear the payload so the next open on a different bill
          // never flashes the previous bill's error message.
          setSelectedSyncBill(null);
        }}
        title="Tally sync status"
        className="max-w-xl"
      >
        {selectedSyncBill && (
          <div className="space-y-3 p-1">
            {getTallySyncState(selectedSyncBill) === "success" ? (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/60">
                <Icon icon="heroicons:check-circle" className="text-emerald-600 dark:text-emerald-400 text-base shrink-0 mt-0.5" />
                <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  <p className="font-semibold text-emerald-800 dark:text-emerald-300">Synced successfully</p>
                  {selectedSyncBill.tally_sync_message && (
                    <p className="mt-1 text-xs whitespace-pre-wrap">
                      {selectedSyncBill.tally_sync_message}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50/60 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/60">
                <Icon icon="heroicons:x-circle" className="text-rose-600 dark:text-rose-400 text-base shrink-0 mt-0.5" />
                <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  <p className="font-semibold text-rose-800 dark:text-rose-300">Sync failed</p>
                  {/* Tally callback often echoes the same error message
                      multiple times when one ledger is referenced from
                      several rows. Split → trim → dedupe so the user
                      sees each distinct reason once. */}
                  {(() => {
                    const raw = selectedSyncBill.tally_sync_message || "";
                    const seen = new Set();
                    const lines = raw
                      .split(/\r?\n/)
                      .map((l) => l.trim())
                      .filter((l) => {
                        if (!l || seen.has(l)) return false;
                        seen.add(l);
                        return true;
                      });
                    if (lines.length === 0) {
                      return (
                        <p className="mt-1 text-xs">
                          No error message provided by Tally.
                        </p>
                      );
                    }
                    return (
                      <ul className="mt-1 text-xs list-disc pl-4 space-y-0.5">
                        {lines.map((l, i) => (
                          <li key={i}>{l}</li>
                        ))}
                      </ul>
                    );
                  })()}
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2.5 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setIsSyncStatusModalOpen(false);
                  setSelectedSyncBill(null);
                }}
                className={btnNeutral}
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = `${copy.detailRoute}/${selectedSyncBill.id}`;
                  setIsSyncStatusModalOpen(false);
                  setSelectedSyncBill(null);
                  navigate(target);
                }}
                className={btnPrimary}
              >
                Open bill
                <Icon icon="heroicons:arrow-right" className="text-sm" />
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteConfirmBillId}
        onClose={() => setDeleteConfirmBillId(null)}
        onConfirm={handleDeleteConfirm}
        title="Move this bill to Trash?"
        message={
          `This ${copy.billLabel} will be moved to Trash. You can restore it ` +
          `from there within ${TRASH_RETENTION_DAYS} days, after which it is ` +
          `deleted permanently.`
        }
        confirmText="Move to Trash"
        variant="danger"
      />

      <ConfirmDialog
        open={isBulkDeleteOpen}
        isLoading={isBulkActing}
        onClose={() => {
          if (isBulkActing) return;
          setIsBulkDeleteOpen(false);
          setBulkSnapshot(null);
        }}
        onConfirm={handleBulkDelete}
        title={`Move ${bulkDeleteCount} bill${bulkDeleteCount > 1 ? "s" : ""} to Trash?`}
        message={
          `You're about to move ${bulkDeleteCount} ` +
          `${copy.billLabel}${bulkDeleteCount > 1 ? "s" : ""} to Trash. You ` +
          `can restore them from there within ${TRASH_RETENTION_DAYS} days, ` +
          `after which they are deleted permanently.` +
          (bulkDeleteBlocked > 0
            ? ` ${bulkDeleteBlocked} selected bill${bulkDeleteBlocked > 1 ? "s are" : " is"} ` +
              `already posted to Tally and will be skipped.`
            : "")
        }
        confirmText={isBulkActing ? "Moving…" : `Move ${bulkDeleteCount} to Trash`}
        variant="danger"
      />

      <ConfirmDialog
        open={isBulkSyncOpen}
        isLoading={isBulkActing}
        onClose={() => {
          if (isBulkActing) return;
          setIsBulkSyncOpen(false);
          setBulkSnapshot(null);
        }}
        onConfirm={handleBulkSync}
        title={`Sync ${bulkSyncCount} bill${bulkSyncCount > 1 ? "s" : ""} to Tally?`}
        message={
          bulkSyncSelected > bulkSyncCount
            ? `Only ${bulkSyncCount} of the ${bulkSyncSelected} selected ` +
              `bills are eligible for sync (Verified, or Synced-but-not-posted). ` +
              `Ineligible bills will be skipped.`
            : `The ${bulkSyncCount} selected bill${bulkSyncCount > 1 ? "s" : ""} ` +
              `will be posted to Tally.`
        }
        confirmText={isBulkActing ? "Syncing…" : `Yes, sync ${bulkSyncCount}`}
      />
    </div>
  );
};

export default BillsList;
