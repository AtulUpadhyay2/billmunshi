/**
 * Import GST Report: upload the portal's GST Excel and analyze it.
 *
 * Laid out like Bank Statements: one row per file. Analyze puts the file's
 * rows into GST Transactions, where the ledgers are picked and posted.
 */
import React, { useRef, useState } from "react";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { Icon } from "@iconify/react";
import {
  useAnalyzeGst2AImport,
  useDeleteGst2AImport,
  useGetGst2AImports,
  useUploadGst2AImport,
} from "@/services/tally/tallyGst2AService";
import ConfirmDialog from "@/components/modals/ConfirmDialog";
import FileType from "@/components/ui/FileType";
import { extractErrorMessage } from "@/utils/apiErrorHandler";
import { formatDayLabel } from "@/utils/dateInput";
import { globalToast } from "@/utils/toast";
import { btnNeutral, btnPrimary, btnSoft, tdBase, thBase } from "../ui";

// The server's word for each step, and the one Bank Statements uses for it.
const STATUS = {
  Parsed: {
    label: "Draft",
    style: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  },
  Imported: {
    label: "Analysed",
    style: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400",
  },
  Failed: {
    label: "Failed",
    style: "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400",
  },
};

const COLUMNS = 8;

const mismatchText = (mismatches) =>
  mismatches
    .map(
      (m) =>
        `${m.invoice_number} ${m.field}: lines ${m.lines_total} vs sheet ${m.sheet_total}`,
    )
    .join("\n");

const ImportGstReport = () => {
  const navigate = useNavigate();
  const { selectedOrganization } = useSelector((state) => state.auth);
  const organizationId = selectedOrganization?.id;

  const fileInput = useRef(null);
  const [busyId, setBusyId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const { data, isLoading } = useGetGst2AImports(organizationId);
  const reports = Array.isArray(data) ? data : [];

  const uploadReport = useUploadGst2AImport();
  const analyzeReport = useAnalyzeGst2AImport();
  const deleteReport = useDeleteGst2AImport();

  const handleUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const result = await uploadReport.mutateAsync({ organizationId, file });
      if (result.already_uploaded) globalToast.info("Already uploaded");
    } catch (error) {
      globalToast.error(extractErrorMessage(error, "Upload failed"));
    }
  };

  const handleAnalyze = async (report) => {
    setBusyId(report.id);
    try {
      const result = await analyzeReport.mutateAsync({
        organizationId,
        importId: report.id,
      });
      globalToast.success(`${result.created} transactions added`);
    } catch (error) {
      globalToast.error(extractErrorMessage(error, "Could not analyze"));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    try {
      await deleteReport.mutateAsync({ organizationId, importId: deleteTarget.id });
      setDeleteTarget(null);
    } catch (error) {
      globalToast.error(extractErrorMessage(error, "Could not delete"));
    }
  };

  if (!organizationId) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center">
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          No workspace selected
        </p>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col gap-2.5">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h1 className="text-base md:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Import GST Report
          </h1>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Upload the GST portal&apos;s Excel and analyze its transactions.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className={btnNeutral}
            onClick={() => navigate("/tally/gst/transactions")}
          >
            <Icon icon="heroicons:table-cells" className="text-sm" />
            Transactions
          </button>
          <button
            type="button"
            className={btnPrimary}
            data-testid="upload-report"
            disabled={uploadReport.isPending}
            onClick={() => fileInput.current?.click()}
          >
            <Icon icon="heroicons:arrow-up-tray" className="text-sm" />
            {uploadReport.isPending ? "Uploading..." : "Upload report"}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".xlsx,.xlsm"
            className="hidden"
            onChange={handleUpload}
          />
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full" data-testid="reports-table">
          <thead className="bg-slate-50 dark:bg-slate-800/60 sticky top-0">
            <tr>
              <th className={thBase}>Report</th>
              <th className={thBase}>Type</th>
              <th className={thBase}>Invoices</th>
              <th className={thBase}>Rows</th>
              <th className={thBase}>Uploaded on</th>
              <th className={thBase}>Uploaded by</th>
              <th className={thBase}>Status</th>
              <th className={thBase} />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(isLoading || !reports.length) && (
              <tr>
                <td className={`${tdBase} py-6 text-center`} colSpan={COLUMNS}>
                  {isLoading ? "Loading…" : "No reports yet."}
                </td>
              </tr>
            )}
            {reports.map((report) => {
              const status = STATUS[report.status] || STATUS.Parsed;
              const mismatches = report.checksum_mismatches || [];
              // Its rows are in the grid by then, so both actions close.
              const analysed = report.status === "Imported";
              return (
                <tr
                  key={report.id}
                  className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40"
                >
                  <td className={`${tdBase} !align-middle`}>
                    <span
                      className="block max-w-[24rem] truncate font-semibold text-slate-900 dark:text-white"
                      title={report.original_name}
                    >
                      {report.original_name}
                    </span>
                    {mismatches.length > 0 && (
                      <span
                        className="inline-flex items-center gap-1 mt-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400"
                        title={mismatchText(mismatches)}
                      >
                        <Icon icon="heroicons:exclamation-triangle" className="text-xs" />
                        {mismatches.length} total mismatch
                      </span>
                    )}
                  </td>
                  <td className={`${tdBase} !align-middle`}>
                    <FileType name={report.original_name} />
                  </td>
                  <td className={`${tdBase} !align-middle font-mono tabular-nums`}>
                    {report.invoice_count}
                  </td>
                  <td className={`${tdBase} !align-middle font-mono tabular-nums`}>
                    {report.line_count}
                  </td>
                  <td className={`${tdBase} !align-middle`}>
                    {formatDayLabel(
                      report.created_at,
                      { day: "2-digit", month: "2-digit", year: "numeric" },
                      "en-GB",
                    )}
                  </td>
                  <td className={`${tdBase} !align-middle`}>
                    <span
                      className="block truncate max-w-[12rem]"
                      title={report.uploaded_by_name || undefined}
                    >
                      {report.uploaded_by_name || "—"}
                    </span>
                  </td>
                  <td className={`${tdBase} !align-middle`}>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold ${status.style}`}
                    >
                      {status.label}
                    </span>
                    {report.parse_error && (
                      <span className="block mt-0.5 text-[10px] text-rose-600 dark:text-rose-400 max-w-[20rem] whitespace-normal">
                        {report.parse_error}
                      </span>
                    )}
                  </td>
                  <td
                    className={`${tdBase} !align-middle sticky right-0 bg-white dark:bg-slate-900 text-right`}
                  >
                    <button
                      type="button"
                      className={btnSoft}
                      data-testid={`analyze-${report.id}`}
                      disabled={report.status !== "Parsed" || busyId === report.id}
                      title={analysed ? "Already analysed" : undefined}
                      onClick={() => handleAnalyze(report)}
                    >
                      <Icon icon="heroicons:sparkles" className="text-sm" />
                      <span>
                        Analyze<span className="hidden 2xl:inline"> transactions</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={analysed}
                      title={
                        analysed ? "An analysed report cannot be deleted" : "Delete report"
                      }
                      className="ml-1.5 inline-flex items-center justify-center h-8 w-8 rounded-lg text-rose-600 enabled:hover:bg-rose-50 dark:enabled:hover:bg-rose-950/40 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      onClick={() => setDeleteTarget(report)}
                    >
                      <Icon icon="heroicons:trash" className="text-sm" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        isLoading={deleteReport.isPending}
        title="Delete report?"
        message={`${deleteTarget?.original_name || "The report"} and its rows will be deleted.`}
        confirmText="Delete"
      />
    </div>
  );
};

export default ImportGstReport;
