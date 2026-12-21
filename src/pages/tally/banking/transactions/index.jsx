/**
 * Bank Transactions — the grid the client specified, in their column
 * order: what the statement said, then what we add.
 *
 *   Select | Date | Description | Deposit | Withdrawal
 *   | Ledger | Enable GST | GST Rate | Taxable Value
 *   | IGST amt+ledger | CGST amt+ledger | SGST amt+ledger | actions
 *
 * Deposit posts as a Receipt, withdrawal as a Payment, and a transfer to
 * another of the org's own accounts as a Contra — the voucher type is
 * shown on the row and can be overridden there. Sync queues the whole
 * selection as one batch.
 */
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { Icon } from "@iconify/react";
import SearchableDropdown from "@/components/ui/SearchableDropdown";
import { CONTROL_NUM } from "@/constants/ui";
import { GST_RATE_PERCENTS } from "@/constants/gstRates";
import { globalToast } from "@/utils/toast";
import { extractErrorMessage } from "@/utils/apiErrorHandler";
import {
  flattenGroupedLedgers,
  useDeleteBankTransaction,
  useGetBankStatements,
  useGetBankTransactions,
  useLedgersByParentType,
  useSyncBankTransactions,
  useUpdateBankTransactions,
} from "@/services/tally/tallyBankingService";

const btnBase =
  "inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-semibold rounded-lg transition-all cursor-pointer disabled:opacity-50";
const btnNeutral = `${btnBase} text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800`;
const btnPrimary = `${btnBase} text-white bg-blue-600 hover:bg-blue-700 shadow-sm shadow-blue-600/20 ring-1 ring-blue-700/20`;
const thBase =
  "px-2 py-1.5 ltr:text-left rtl:text-right text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400 whitespace-nowrap";
const tdBase = "px-2 py-1 text-xs text-slate-700 dark:text-slate-300 align-top";

const VOUCHER_TYPES = [
  { id: "Receipt", name: "Receipt" },
  { id: "Payment", name: "Payment" },
  { id: "Contra", name: "Contra" },
];

const RATE_OPTIONS = GST_RATE_PERCENTS.map((rate) => ({
  id: `${rate}%`,
  name: `${rate}%`,
}));

const VOUCHER_STYLES = {
  Receipt: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400",
  Payment: "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400",
  Contra: "bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-400",
};

const money = (value) =>
  Number(value || 0) === 0 ? "" : Number(value).toFixed(2);

const BankTransactions = () => {
  const navigate = useNavigate();
  const { selectedOrganization } = useSelector((state) => state.auth);
  const orgId = selectedOrganization?.id;

  const [statementFilter, setStatementFilter] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [rows, setRows] = useState([]);

  const { data: statementsData } = useGetBankStatements(orgId);
  const { data: transactionsData, isLoading } = useGetBankTransactions({
    organizationId: orgId,
    statementId: statementFilter,
  });

  // Ledger column: the chart of accounts, plus the parties and the org's
  // own bank/cash accounts — the last of those is what makes a Contra
  // selectable at all.
  const { data: coaData } = useLedgersByParentType(orgId, "chart_of_accounts_expense_parents");
  const { data: vendorData } = useLedgersByParentType(orgId, "vendor_parents");
  const { data: customerData } = useLedgersByParentType(orgId, "customer_parents");
  const { data: bankData } = useLedgersByParentType(orgId, "payment_parents");
  const { data: cgstData } = useLedgersByParentType(orgId, "cgst_parents");
  const { data: sgstData } = useLedgersByParentType(orgId, "sgst_parents");
  const { data: igstData } = useLedgersByParentType(orgId, "igst_parents");

  const ledgerOptions = useMemo(() => {
    const merged = [
      ...flattenGroupedLedgers(coaData),
      ...flattenGroupedLedgers(vendorData),
      ...flattenGroupedLedgers(customerData),
      ...flattenGroupedLedgers(bankData),
    ];
    const seen = new Set();
    return merged.filter((l) => !seen.has(l.id) && seen.add(l.id));
  }, [coaData, vendorData, customerData, bankData]);

  const cgstOptions = useMemo(() => flattenGroupedLedgers(cgstData), [cgstData]);
  const sgstOptions = useMemo(() => flattenGroupedLedgers(sgstData), [sgstData]);
  const igstOptions = useMemo(() => flattenGroupedLedgers(igstData), [igstData]);

  const statementOptions = useMemo(
    () =>
      (statementsData?.results || []).map((s) => ({
        id: s.id,
        name: `${s.statement_name} — ${s.bank_ledger_name || ""}`,
      })),
    [statementsData],
  );

  useEffect(() => {
    setRows(transactionsData?.results || []);
  }, [transactionsData]);

  const updateTransactions = useUpdateBankTransactions();
  const deleteTransaction = useDeleteBankTransaction();
  const syncTransactions = useSyncBankTransactions();

  /** Send one row's edit and replace the row with the server's answer. */
  const patchRow = async (id, patch) => {
    try {
      const response = await updateTransactions.mutateAsync({
        organizationId: orgId,
        transactions: [{ id, ...patch }],
      });
      const updated = response?.results?.[0];
      if (updated) {
        setRows((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      }
    } catch (error) {
      globalToast.error(extractErrorMessage(error));
    }
  };

  const toggle = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const syncable = rows.filter((r) => selected.has(r.id) && !r.tally_synced);

  const handleSync = async () => {
    try {
      const result = await syncTransactions.mutateAsync({
        organizationId: orgId,
        transactionIds: syncable.map((r) => r.id),
      });
      setSelected(new Set());
      if (result.blocked?.length) {
        globalToast.error(result.blocked[0].reason);
      }
    } catch (error) {
      globalToast.error(extractErrorMessage(error));
    }
  };

  const handleDelete = async (id) => {
    try {
      await deleteTransaction.mutateAsync({ organizationId: orgId, transactionId: id });
      setRows((prev) => prev.filter((r) => r.id !== id));
    } catch (error) {
      globalToast.error(extractErrorMessage(error));
    }
  };

  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));

  return (
    <div className="h-full flex flex-col gap-2.5">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h1 className="text-base md:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Bank Transactions
          </h1>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Pick a ledger for each line, then sync the batch to Tally.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-56">
            <SearchableDropdown
              options={statementOptions}
              value={statementFilter}
              onChange={(value) => setStatementFilter(value || null)}
              onClear={() => setStatementFilter(null)}
              placeholder="All statements"
              searchPlaceholder="Search statements…"
              optionLabelKey="name"
              optionValueKey="id"
              size="sm"
            />
          </div>
          <button
            type="button"
            className={btnNeutral}
            onClick={() => navigate("/tally/banking/statements")}
          >
            <Icon icon="heroicons:document-text" className="text-sm" />
            Statements
          </button>
          <button
            type="button"
            className={btnPrimary}
            data-testid="sync-batch"
            disabled={syncable.length === 0 || syncTransactions.isPending}
            onClick={handleSync}
          >
            <Icon icon="heroicons:arrow-up-on-square" className="text-sm" />
            Sync ({syncable.length})
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full" data-testid="transactions-table">
          <thead className="bg-slate-50 dark:bg-slate-800/60 sticky top-0 z-10">
            <tr>
              <th className={thBase}>
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={() =>
                    setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))
                  }
                  className="cursor-pointer"
                />
              </th>
              <th className={thBase}>Date</th>
              <th className={thBase}>Description</th>
              <th className={thBase}>Deposit</th>
              <th className={thBase}>Withdrawal</th>
              <th className={thBase}>Ledger</th>
              <th className={thBase}>Voucher</th>
              <th className={thBase}>GST</th>
              <th className={thBase}>Rate</th>
              <th className={thBase}>Taxable</th>
              <th className={thBase}>IGST</th>
              <th className={thBase}>CGST</th>
              <th className={thBase}>SGST</th>
              <th className={thBase} />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {isLoading && (
              <tr>
                <td className={`${tdBase} py-6 text-center`} colSpan={14}>
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading && rows.length === 0 && (
              <tr>
                <td className={`${tdBase} py-6 text-center text-slate-500`} colSpan={14}>
                  No transactions. Analyze a statement first.
                </td>
              </tr>
            )}
            {rows.map((row) => {
              const locked = row.tally_synced;
              const isContra = row.voucher_type === "Contra";
              return (
                <tr
                  key={row.id}
                  data-testid={`txn-row-${row.id}`}
                  className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40"
                >
                  <td className={tdBase}>
                    <input
                      type="checkbox"
                      checked={selected.has(row.id)}
                      onChange={() => toggle(row.id)}
                      disabled={locked}
                      className="cursor-pointer"
                    />
                  </td>
                  <td className={`${tdBase} whitespace-nowrap font-mono`}>
                    {row.txn_date
                      ? new Date(row.txn_date).toLocaleDateString("en-GB")
                      : "—"}
                  </td>
                  <td className={`${tdBase} max-w-[18rem]`}>
                    <span className="block truncate" title={row.description}>
                      {row.description}
                    </span>
                    {row.duplicate_note && (
                      <span
                        title={row.duplicate_note}
                        className="mt-0.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800"
                      >
                        Also in GST 2A
                      </span>
                    )}
                  </td>
                  <td className={`${tdBase} font-mono tabular-nums text-right`}>
                    {money(row.deposit)}
                  </td>
                  <td className={`${tdBase} font-mono tabular-nums text-right`}>
                    {money(row.withdrawal)}
                  </td>
                  <td className={`${tdBase} min-w-[13rem]`}>
                    <SearchableDropdown
                      options={ledgerOptions}
                      value={row.ledger}
                      onChange={(value) => patchRow(row.id, { ledger: value })}
                      onClear={() => patchRow(row.id, { ledger: null })}
                      placeholder="Select ledger…"
                      searchPlaceholder="Search ledgers…"
                      optionLabelKey="name"
                      optionValueKey="id"
                      disabled={locked}
                      size="sm"
                    />
                  </td>
                  <td className={`${tdBase} min-w-[7.5rem]`}>
                    <SearchableDropdown
                      options={VOUCHER_TYPES}
                      value={row.voucher_type}
                      onChange={(value) => patchRow(row.id, { voucher_type: value })}
                      placeholder="—"
                      searchPlaceholder="Search…"
                      optionLabelKey="name"
                      optionValueKey="id"
                      disabled={locked}
                      size="sm"
                      triggerSkin={`w-full h-8 pl-2 flex items-center text-left text-xs rounded-md border border-slate-200 dark:border-slate-700 ${
                        VOUCHER_STYLES[row.voucher_type] || ""
                      }`}
                    />
                  </td>
                  <td className={tdBase}>
                    <input
                      type="checkbox"
                      checked={row.enable_gst}
                      disabled={locked || isContra}
                      title={isContra ? "A Contra carries no GST" : undefined}
                      onChange={(event) =>
                        patchRow(row.id, { enable_gst: event.target.checked })
                      }
                      className="cursor-pointer"
                    />
                  </td>
                  <td className={`${tdBase} min-w-[6rem]`}>
                    <SearchableDropdown
                      options={RATE_OPTIONS}
                      value={row.gst_rate || null}
                      onChange={(value) => patchRow(row.id, { gst_rate: value })}
                      onClear={() => patchRow(row.id, { gst_rate: "" })}
                      placeholder="—"
                      searchPlaceholder="Rate…"
                      optionLabelKey="name"
                      optionValueKey="id"
                      disabled={locked || !row.enable_gst}
                      size="sm"
                    />
                  </td>
                  <td className={`${tdBase} w-24`}>
                    <input
                      type="number"
                      step="0.01"
                      className={CONTROL_NUM}
                      value={row.taxable_value || ""}
                      disabled={locked || !row.enable_gst}
                      onChange={(event) =>
                        setRows((prev) =>
                          prev.map((r) =>
                            r.id === row.id
                              ? { ...r, taxable_value: event.target.value }
                              : r,
                          ),
                        )
                      }
                      onBlur={(event) =>
                        patchRow(row.id, { taxable_value: event.target.value || 0 })
                      }
                    />
                  </td>
                  {[
                    ["igst", igstOptions],
                    ["cgst", cgstOptions],
                    ["sgst", sgstOptions],
                  ].map(([tax, options]) => (
                    <td key={tax} className={`${tdBase} min-w-[11rem]`}>
                      <div className="flex flex-col gap-1">
                        <input
                          type="number"
                          step="0.01"
                          className={CONTROL_NUM}
                          value={row[tax] || ""}
                          disabled={locked || !row.enable_gst}
                          onChange={(event) =>
                            setRows((prev) =>
                              prev.map((r) =>
                                r.id === row.id
                                  ? { ...r, [tax]: event.target.value }
                                  : r,
                              ),
                            )
                          }
                          onBlur={(event) =>
                            patchRow(row.id, { [tax]: event.target.value || 0 })
                          }
                        />
                        <SearchableDropdown
                          options={options}
                          value={row[`${tax}_ledger`]}
                          onChange={(value) => patchRow(row.id, { [`${tax}_ledger`]: value })}
                          onClear={() => patchRow(row.id, { [`${tax}_ledger`]: null })}
                          placeholder="Ledger…"
                          searchPlaceholder="Search…"
                          optionLabelKey="name"
                          optionValueKey="id"
                          disabled={locked || !row.enable_gst}
                          size="sm"
                        />
                      </div>
                    </td>
                  ))}
                  <td className={`${tdBase} whitespace-nowrap text-right`}>
                    {row.tally_synced ? (
                      <Icon
                        icon="heroicons:check-circle"
                        title={row.tally_sync_message || "Posted to Tally"}
                        className="text-base text-emerald-600 dark:text-emerald-400"
                      />
                    ) : (
                      <div className="flex items-center justify-end gap-0.5">
                        {row.status === "Synced" && (
                          <Icon
                            icon="heroicons:clock"
                            title={row.tally_sync_message || "Queued for Tally"}
                            className="text-base text-blue-600 dark:text-blue-400"
                          />
                        )}
                        <button
                          type="button"
                          title="Delete transaction"
                          className="inline-flex items-center justify-center h-7 w-7 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          onClick={() => handleDelete(row.id)}
                        >
                          <Icon icon="heroicons:trash" className="text-sm" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default BankTransactions;
