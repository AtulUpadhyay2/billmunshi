/**
 * Bank Statements — upload a bank's own Excel/CSV/PDF export, map its columns
 * once, analyse it into transactions.
 *
 * Listed like the purchase-bill dashboard: one row per file, its status,
 * and the action that moves it on. The mapping dialog only appears when
 * this export shape has never been mapped before — the second statement
 * from the same bank goes straight to Analyze.
 */
import { formatDayLabel } from "@/utils/dateInput";
import React, { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { Icon } from "@iconify/react";
import FileType from "@/components/ui/FileType";
import Modal from "@/components/ui/Modal";
import SearchableDropdown from "@/components/ui/SearchableDropdown";
import { globalToast } from "@/utils/toast";
import { extractErrorMessage } from "@/utils/apiErrorHandler";
import {
  downloadStatementTemplate,
  flattenGroupedLedgers,
  useAnalyzeBankStatement,
  useDeleteBankStatement,
  useGetBankStatements,
  useLedgersByParentType,
  useStatementPreview,
  useUploadBankStatement,
} from "@/services/tally/tallyBankingService";

const btnBase =
  "inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-semibold rounded-lg transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed";
const btnNeutral = `${btnBase} text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800`;
const btnPrimary = `${btnBase} text-white bg-blue-600 hover:bg-blue-700 shadow-sm shadow-blue-600/20 ring-1 ring-blue-700/20`;
const thBase =
  "px-3 py-1.5 ltr:text-left rtl:text-right text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400 whitespace-nowrap";
const tdBase = "px-3 py-1 text-xs text-slate-700 dark:text-slate-300";

const MAP_FIELDS = [
  { key: "date", label: "Date" },
  { key: "description", label: "Description" },
  { key: "deposit", label: "Deposit" },
  { key: "withdrawal", label: "Withdrawal" },
];

const STATUS_STYLES = {
  Draft: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  Analysed: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400",
};

const fmtDate = (value) =>
  value
    ? formatDayLabel(value, { day: "2-digit", month: "2-digit", year: "numeric" }, "en-GB")
    : "—";

// Its transactions are in the grid by then, so Analyze closes: running it
// again would duplicate every row. Delete stays open — a wrongly analysed
// statement has to have a way out — and the server refuses it only once a
// transaction has been posted to Tally.
const isAnalysed = (statement) => statement.status === "Analysed";

const BankStatements = () => {
  const navigate = useNavigate();
  const { selectedOrganization } = useSelector((state) => state.auth);
  const orgId = selectedOrganization?.id;

  const fileInputRef = useRef(null);
  const [pendingFile, setPendingFile] = useState(null);
  const [uploadBank, setUploadBank] = useState(null);
  const [mapping, setMapping] = useState(null); // {statement, headers, rows, columnMap}
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const { data: statementsData, isLoading } = useGetBankStatements(orgId);
  const { data: bankLedgersData } = useLedgersByParentType(orgId, "payment_parents");
  const { data: receiptLedgersData } = useLedgersByParentType(orgId, "receipt_parents");

  const bankOptions = useMemo(() => {
    const merged = [
      ...flattenGroupedLedgers(bankLedgersData),
      ...flattenGroupedLedgers(receiptLedgersData),
    ];
    const seen = new Set();
    return merged.filter((l) => !seen.has(l.id) && seen.add(l.id));
  }, [bankLedgersData, receiptLedgersData]);

  const statements = statementsData?.results || [];

  const uploadStatement = useUploadBankStatement();
  const previewStatement = useStatementPreview();
  const analyzeStatement = useAnalyzeBankStatement();
  const deleteStatement = useDeleteBankStatement();

  const handleFilePicked = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) setPendingFile(file);
  };

  const handleUpload = async () => {
    if (!pendingFile || !uploadBank) return;
    try {
      await uploadStatement.mutateAsync({
        organizationId: orgId,
        file: pendingFile,
        bankLedgerId: uploadBank,
      });
      setPendingFile(null);
    } catch (error) {
      globalToast.error(extractErrorMessage(error));
    }
  };

  /**
   * Analyze. Asks for the column mapping only when this export shape has
   * not been mapped before; a remembered mapping is applied silently.
   */
  const handleAnalyze = async (statement) => {
    setBusyId(statement.id);
    try {
      const preview = await previewStatement.mutateAsync({
        organizationId: orgId,
        statementId: statement.id,
      });
      if (preview.column_map_source === "remembered") {
        const result = await analyzeStatement.mutateAsync({
          organizationId: orgId,
          statementId: statement.id,
          columnMap: preview.column_map,
        });
        globalToast.success(`${result.created} transactions added`);
        return;
      }
      setMapping({
        statement,
        headers: preview.headers || [],
        rows: preview.rows || [],
        columnMap: preview.column_map || {},
      });
    } catch (error) {
      globalToast.error(extractErrorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmMapping = async () => {
    if (!mapping) return;
    try {
      const result = await analyzeStatement.mutateAsync({
        organizationId: orgId,
        statementId: mapping.statement.id,
        columnMap: mapping.columnMap,
      });
      setMapping(null);
      globalToast.success(`${result.created} transactions added`);
    } catch (error) {
      globalToast.error(extractErrorMessage(error));
    }
  };

  const handleDelete = async () => {
    try {
      await deleteStatement.mutateAsync({
        organizationId: orgId,
        statementId: deleteTarget.id,
      });
      setDeleteTarget(null);
    } catch (error) {
      globalToast.error(extractErrorMessage(error));
    }
  };

  const columnOptions = useMemo(
    () =>
      (mapping?.headers || []).map((header, index) => ({
        id: String(index),
        name: header || `Column ${index + 1}`,
      })),
    [mapping],
  );

  const mappingReady =
    mapping &&
    mapping.columnMap.date != null &&
    mapping.columnMap.description != null &&
    (mapping.columnMap.deposit != null || mapping.columnMap.withdrawal != null);

  return (
    <div className="h-full flex flex-col gap-2.5">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h1 className="text-base md:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Bank Statements
          </h1>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Upload your bank's Excel, CSV or PDF export and analyze its transactions.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className={btnNeutral}
            onClick={() => downloadStatementTemplate(orgId)}
          >
            <Icon icon="heroicons:arrow-down-tray" className="text-sm" />
            Template
          </button>
          <button
            type="button"
            className={btnNeutral}
            onClick={() => navigate("/tally/banking/transactions")}
          >
            <Icon icon="heroicons:table-cells" className="text-sm" />
            Transactions
          </button>
          <button
            type="button"
            className={btnPrimary}
            data-testid="upload-statement"
            onClick={() => fileInputRef.current?.click()}
          >
            <Icon icon="heroicons:arrow-up-tray" className="text-sm" />
            Upload statement
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,.pdf"
            className="hidden"
            onChange={handleFilePicked}
          />
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full" data-testid="statements-table">
          <thead className="bg-slate-50 dark:bg-slate-800/60 sticky top-0">
            <tr>
              <th className={thBase}>Statement</th>
              <th className={thBase}>Type</th>
              <th className={thBase}>Bank account</th>
              <th className={thBase}>Period</th>
              <th className={thBase}>Rows</th>
              <th className={thBase}>Uploaded on</th>
              <th className={thBase}>Uploaded by</th>
              <th className={thBase}>Status</th>
              <th className={thBase} />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {isLoading && (
              <tr>
                <td className={`${tdBase} py-6 text-center`} colSpan={9}>
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading && statements.length === 0 && (
              <tr>
                <td className={`${tdBase} py-6 text-center text-slate-500`} colSpan={9}>
                  No statements yet.
                </td>
              </tr>
            )}
            {statements.map((statement) => (
              <tr key={statement.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                <td className={tdBase}>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {statement.statement_name}
                  </span>
                  <span className="block text-[10px] text-slate-400 truncate max-w-[18rem]">
                    {statement.original_filename}
                  </span>
                  {statement.is_duplicate && (
                    <span className="inline-flex items-center gap-1 mt-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                      <Icon icon="heroicons:exclamation-triangle" className="text-xs" />
                      {statement.duplicate_description}
                    </span>
                  )}
                </td>
                <td className={tdBase}>
                  <FileType name={statement.original_filename || statement.file} />
                </td>
                <td className={tdBase}>{statement.bank_ledger_name || "—"}</td>
                <td className={tdBase}>
                  {statement.period_start
                    ? `${fmtDate(statement.period_start)} – ${fmtDate(statement.period_end)}`
                    : "—"}
                </td>
                <td className={`${tdBase} font-mono tabular-nums`}>
                  {statement.transaction_count}
                  {statement.duplicate_row_count > 0 && (
                    <span className="text-slate-400">
                      {" "}
                      (+{statement.duplicate_row_count} dup)
                    </span>
                  )}
                </td>
                <td className={`${tdBase} whitespace-nowrap`}>{fmtDate(statement.created_at)}</td>
                <td className={tdBase}>
                  <span
                    className="block truncate max-w-[12rem]"
                    title={statement.uploaded_by_name || undefined}
                  >
                    {statement.uploaded_by_name || "—"}
                  </span>
                </td>
                <td className={tdBase}>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                      STATUS_STYLES[statement.status] || STATUS_STYLES.Draft
                    }`}
                  >
                    {statement.status}
                  </span>
                  {statement.processing_error && (
                    <span className="block mt-0.5 text-[10px] text-rose-600 dark:text-rose-400 max-w-[20rem]">
                      {statement.processing_error}
                    </span>
                  )}
                </td>
                <td className={`${tdBase} sticky right-0 bg-white dark:bg-slate-900 text-right whitespace-nowrap`}>
                  <button
                    type="button"
                    className={`${btnBase} text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 enabled:hover:bg-blue-100`}
                    data-testid={`analyze-${statement.id}`}
                    disabled={isAnalysed(statement) || busyId === statement.id}
                    title={isAnalysed(statement) ? "Already analysed" : undefined}
                    onClick={() => handleAnalyze(statement)}
                  >
                    <Icon icon="heroicons:sparkles" className="text-sm" />
                    <span>
                      Analyze<span className="hidden 2xl:inline"> transactions</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    title="Delete statement"
                    className="ml-1.5 inline-flex items-center justify-center h-8 w-8 rounded-lg text-rose-600 enabled:hover:bg-rose-50 dark:enabled:hover:bg-rose-950/40 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    onClick={() => setDeleteTarget(statement)}
                  >
                    <Icon icon="heroicons:trash" className="text-sm" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Upload — pick the bank account the statement belongs to */}
      <Modal
        activeModal={!!pendingFile}
        onClose={() => setPendingFile(null)}
        title="Upload statement"
        className="max-w-md"
      >
        <div className="space-y-3 p-1">
          <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
            {pendingFile?.name}
          </p>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500 mb-1">
              Bank account
            </label>
            <SearchableDropdown
              options={bankOptions}
              value={uploadBank}
              onChange={(value) => setUploadBank(value || null)}
              onClear={() => setUploadBank(null)}
              placeholder="Select bank or cash account…"
              searchPlaceholder="Search accounts…"
              optionLabelKey="name"
              optionValueKey="id"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button type="button" className={btnNeutral} onClick={() => setPendingFile(null)}>
              Cancel
            </button>
            <button
              type="button"
              className={btnPrimary}
              data-testid="confirm-upload"
              disabled={!uploadBank || uploadStatement.isPending}
              onClick={handleUpload}
            >
              Upload
            </button>
          </div>
        </div>
      </Modal>

      {/* Column mapping — asked once per bank export shape */}
      <Modal
        activeModal={!!mapping}
        onClose={() => setMapping(null)}
        title="Which column is which?"
        className="max-w-3xl"
      >
        {mapping && (
          <div className="space-y-3 p-1">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {MAP_FIELDS.map((field) => (
                <div key={field.key}>
                  <label className="block text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500 mb-1">
                    {field.label}
                  </label>
                  <SearchableDropdown
                    options={columnOptions}
                    value={
                      mapping.columnMap[field.key] == null
                        ? null
                        : String(mapping.columnMap[field.key])
                    }
                    onChange={(value) =>
                      setMapping((prev) => ({
                        ...prev,
                        columnMap: { ...prev.columnMap, [field.key]: Number(value) },
                      }))
                    }
                    onClear={() =>
                      setMapping((prev) => {
                        const next = { ...prev.columnMap };
                        delete next[field.key];
                        return { ...prev, columnMap: next };
                      })
                    }
                    placeholder="Select column…"
                    searchPlaceholder="Search columns…"
                    optionLabelKey="name"
                    optionValueKey="id"
                    size="sm"
                  />
                </div>
              ))}
            </div>

            <div className="overflow-auto max-h-64 rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full">
                <thead className="bg-slate-50 dark:bg-slate-800/60">
                  <tr>
                    {mapping.headers.map((header, index) => (
                      <th key={index} className={thBase}>
                        {header || `Column ${index + 1}`}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {mapping.rows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {row.map((cell, cellIndex) => (
                        <td key={cellIndex} className={`${tdBase} whitespace-nowrap`}>
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button type="button" className={btnNeutral} onClick={() => setMapping(null)}>
                Cancel
              </button>
              <button
                type="button"
                className={btnPrimary}
                data-testid="confirm-mapping"
                disabled={!mappingReady || analyzeStatement.isPending}
                onClick={handleConfirmMapping}
              >
                Analyze
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        activeModal={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete statement"
        className="max-w-md"
      >
        <div className="space-y-3 p-1">
          <p className="text-xs text-slate-700 dark:text-slate-300">
            Delete {deleteTarget?.statement_name} and its transactions?
            Transactions already posted to Tally stop the delete.
          </p>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button type="button" className={btnNeutral} onClick={() => setDeleteTarget(null)}>
              Cancel
            </button>
            <button
              type="button"
              className={`${btnBase} text-white bg-rose-600 hover:bg-rose-700`}
              onClick={handleDelete}
            >
              Delete
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default BankStatements;
