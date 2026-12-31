/**
 * Bank Transactions — the grid the client specified, in their column
 * order: what the statement said, then what we add.
 *
 *   Select | Status | Date | Description | Deposit | Withdrawal
 *   | Ledger | Voucher | Voucher Date | Enable GST | GST Rate | Taxable Value
 *   | IGST amt+ledger | CGST amt+ledger | SGST amt+ledger | actions
 *
 * Deposit posts as a Receipt, withdrawal as a Payment, and a transfer to
 * another of the org's own accounts as a Contra — the voucher type is
 * shown on the row and can be overridden there.
 *
 * Save runs the sync gate and persists; Sync queues the selection as one
 * batch. Status is a column rather than an icon because the actions
 * column sits off the right edge of this grid, which is why the client
 * saw a successful sync change nothing at all.
 */
import { formatDayLabel } from "@/utils/dateInput";
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { Icon } from "@iconify/react";
import SearchableDropdown from "@/components/ui/SearchableDropdown";
import { QuickAddGroup } from "@/components/tally/QuickAddMaster";
import VoucherDateInput from "@/components/tally/VoucherDateInput";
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
  useSaveBankTransactions,
  useSeedBankingLedger,
  useSyncBankTransactions,
  useUnqueueBankTransactions,
  useUpdateBankTransactions,
} from "@/services/tally/tallyBankingService";

const btnBase =
  "inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-semibold rounded-lg transition-all cursor-pointer disabled:opacity-50";
const btnNeutral = `${btnBase} text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800`;
const btnPrimary = `${btnBase} text-white bg-blue-600 hover:bg-blue-700 shadow-sm shadow-blue-600/20 ring-1 ring-blue-700/20`;
const thBase =
  "px-2 py-1.5 ltr:text-left rtl:text-right text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400 whitespace-nowrap";
const tdBase = "px-2 py-1 text-xs text-slate-700 dark:text-slate-300 align-top";

// The statuses a row can hold, matching the chip in the grid.
const STATUSES = ["Draft", "Synced"].map((state) => ({ id: state, name: state }));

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

const STATE_STYLES = {
  Draft: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
  Queued: "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400",
  // Handed to the bridge, not confirmed back. The feed will not offer it
  // again, so this is the state an operator may have to act on.
  Sent: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",
  Synced: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400",
};

//: States a row can still be pulled back out of.
const REOPENABLE = new Set(["Queued", "Sent"]);

const GST_HEADS = ["igst", "cgst", "sgst"];

//: Parent groups each "+" can create into, and the caches a new ledger
//: has to be seeded into so the box it came from can show its name.
const LEDGER_PARENT_TYPES = [
  "chart_of_accounts_expense_parents",
  "vendor_parents",
  "customer_parents",
  "payment_parents",
];
const GST_PARENT_TYPES = {
  igst: ["igst_parents"],
  cgst: ["cgst_parents"],
  sgst: ["sgst_parents"],
};

const NO_ERRORS = new Set();

const ERROR_RING = "!border-rose-400 dark:!border-rose-500";

const money = (value) =>
  Number(value || 0) === 0 ? "" : Number(value).toFixed(2);

/**
 * The row's empty-but-required pickers, by field name.
 *
 * Mirrors the backend gate in `banking/services/payload.py` so the grid
 * says the same thing the Save and Sync endpoints do — but as the
 * operator types, rather than after they press a button. A GST head
 * carrying nothing needs no ledger, which is why the amount is tested
 * and not merely `enable_gst`.
 */
const rowErrors = (row) => {
  if (row.tally_synced) return NO_ERRORS;
  const missing = new Set();
  if (!row.ledger) missing.add("ledger");
  if (row.enable_gst && row.voucher_type !== "Contra") {
    GST_HEADS.forEach((head) => {
      if (Number(row[head] || 0) !== 0 && !row[`${head}_ledger`]) {
        missing.add(`${head}_ledger`);
      }
    });
  }
  return missing;
};

/** Draft -> Queued -> Synced, with a fallback for a pre-`sync_state` row. */
const syncState = (row) => {
  if (row.sync_state) return row.sync_state;
  if (row.tally_synced) return "Synced";
  if (row.status !== "Synced") return "Draft";
  return row.handed_over_at ? "Sent" : "Queued";
};

const BankTransactions = () => {
  const navigate = useNavigate();
  const { selectedOrganization } = useSelector((state) => state.auth);
  const orgId = selectedOrganization?.id;

  const [statementFilter, setStatementFilter] = useState(null);
  const [statusFilter, setStatusFilter] = useState(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(new Set());
  const [rows, setRows] = useState([]);

  const { data: statementsData } = useGetBankStatements(orgId);
  const { data: transactionsData, isLoading } = useGetBankTransactions({
    organizationId: orgId,
    statementId: statementFilter,
    status: statusFilter,
    search,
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
  const saveTransactions = useSaveBankTransactions();
  const syncTransactions = useSyncBankTransactions();
  const unqueueTransactions = useUnqueueBankTransactions();
  const seedBankingLedger = useSeedBankingLedger();

  /** Replace the rows the server just spoke about, leave the rest alone. */
  const applyResults = (results) => {
    if (!results?.length) return;
    const byId = new Map(results.map((r) => [r.id, r]));
    setRows((prev) => prev.map((r) => byId.get(r.id) || r));
  };

  /** Send one row's edit and replace the row with the server's answer. */
  const patchRow = async (id, patch) => {
    try {
      const response = await updateTransactions.mutateAsync({
        organizationId: orgId,
        transactions: [{ id, ...patch }],
      });
      applyResults(response?.results);
    } catch (error) {
      globalToast.error(extractErrorMessage(error));
    }
  };

  /**
   * Select the ledger the "+" just created into the box it came from.
   *
   * Keyed on the row **id**, never on its index: the grid re-sorts and
   * re-filters under the operator, and an index-keyed callback has
   * already written one row's pick onto another in this codebase.
   */
  const handleLedgerCreated = (rowId, field, parentTypes, ledger) => {
    if (!ledger?.id) return;
    seedBankingLedger(orgId, parentTypes, ledger);
    patchRow(rowId, { [field]: ledger.id });
  };

  const toggle = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const errorsByRow = useMemo(() => {
    const map = new Map();
    rows.forEach((row) => map.set(row.id, rowErrors(row)));
    return map;
  }, [rows]);

  const syncable = rows.filter((r) => selected.has(r.id) && !r.tally_synced);
  const incomplete = syncable.filter((r) => errorsByRow.get(r.id)?.size);
  const blocked = incomplete.length > 0;
  const busy =
    saveTransactions.isPending ||
    syncTransactions.isPending ||
    unqueueTransactions.isPending;

  /**
   * Save — the Verify of this grid: persist, gate, queue nothing.
   *
   * The money fields ride along explicitly because they live in local
   * state until they lose focus; Save is the operator's way of flushing
   * a figure they are still inside.
   */
  const handleSave = async () => {
    try {
      const result = await saveTransactions.mutateAsync({
        organizationId: orgId,
        transactions: syncable.map((r) => ({
          id: r.id,
          taxable_value: r.taxable_value || 0,
          igst: r.igst || 0,
          cgst: r.cgst || 0,
          sgst: r.sgst || 0,
        })),
      });
      applyResults(result.results);
      if (result.blocked?.length) globalToast.error(result.blocked[0].reason);
      else globalToast.success("Saved");
    } catch (error) {
      globalToast.error(extractErrorMessage(error));
    }
  };

  const handleSync = async () => {
    try {
      const result = await syncTransactions.mutateAsync({
        organizationId: orgId,
        transactionIds: syncable.map((r) => r.id),
      });
      applyResults(result.results);
      setSelected(new Set());
      if (result.blocked?.length) globalToast.error(result.blocked[0].reason);
      else globalToast.success(`Queued ${result.queued}`);
    } catch (error) {
      globalToast.error(extractErrorMessage(error));
    }
  };

  /** Take a queued row out of the feed again, while Tally has not posted it. */
  const handleUnqueue = async (id) => {
    try {
      const result = await unqueueTransactions.mutateAsync({
        organizationId: orgId,
        transactionIds: [id],
      });
      applyResults(result.results);
      if (result.blocked?.length) globalToast.error(result.blocked[0].reason);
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
          <div className="relative">
            <Icon
              icon="heroicons:magnifying-glass"
              className="absolute left-2 top-1/2 -translate-y-1/2 text-sm text-slate-400"
            />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Description or ledger"
              className="h-8 w-52 pl-7 pr-2 text-xs rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div className="w-32">
            <SearchableDropdown
              options={STATUSES}
              value={statusFilter}
              onChange={(value) => setStatusFilter(value || null)}
              onClear={() => setStatusFilter(null)}
              placeholder="All status"
              searchPlaceholder="Search…"
              optionLabelKey="name"
              optionValueKey="id"
              size="sm"
            />
          </div>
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
            className={btnNeutral}
            data-testid="save-batch"
            disabled={syncable.length === 0 || blocked || busy}
            onClick={handleSave}
            title={blocked ? "Pick the missing ledgers" : "Save"}
          >
            <Icon icon="heroicons:check-badge" className="text-sm" />
            Save ({syncable.length})
          </button>
          <button
            type="button"
            className={btnPrimary}
            data-testid="sync-batch"
            disabled={syncable.length === 0 || blocked || busy}
            onClick={handleSync}
            title={blocked ? "Pick the missing ledgers" : "Sync"}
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
              <th className={thBase}>Status</th>
              <th className={thBase}>Date</th>
              <th className={thBase}>Description</th>
              <th className={thBase}>Deposit</th>
              <th className={thBase}>Withdrawal</th>
              <th className={thBase}>Ledger *</th>
              <th className={thBase}>Voucher</th>
              <th className={thBase}>Voucher date</th>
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
                <td className={`${tdBase} py-6 text-center`} colSpan={16}>
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading && rows.length === 0 && (
              <tr>
                <td className={`${tdBase} py-6 text-center text-slate-500`} colSpan={16}>
                  No transactions. Analyze a statement first.
                </td>
              </tr>
            )}
            {rows.map((row) => {
              // The lock is `tally_synced` and nothing else. Queued stays
              // editable, as every other feed in this product decides it
              // — see the re-verification rule in the vendor-bill view.
              // The connector does not call `transactions/tally_status/`
              // for banking yet, so a queue-state lock would strand every
              // queued row with no way back.
              const locked = row.tally_synced;
              const state = syncState(row);
              const missing = errorsByRow.get(row.id) || NO_ERRORS;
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
                  <td className={`${tdBase} whitespace-nowrap`}>
                    <span
                      data-testid={`txn-state-${row.id}`}
                      title={
                        row.tally_sync_message ||
                        (state === "Sent"
                          ? "Sent to Tally, not confirmed back"
                          : undefined)
                      }
                      className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${STATE_STYLES[state]}`}
                    >
                      {state}
                    </span>
                    {REOPENABLE.has(state) && (
                      <button
                        type="button"
                        onClick={() => handleUnqueue(row.id)}
                        disabled={busy}
                        className="mt-0.5 block text-[10px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer disabled:opacity-50"
                      >
                        To Draft
                      </button>
                    )}
                  </td>
                  <td className={`${tdBase} whitespace-nowrap font-mono`}>
                    {row.txn_date
                      ? formatDayLabel(row.txn_date, { day: "2-digit", month: "2-digit", year: "numeric" }, "en-GB")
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
                  <td className={`${tdBase} min-w-[15rem]`}>
                    <QuickAddGroup
                      kind="ledger"
                      disabled={locked}
                      ledgerDefaultParent="Indirect Expenses"
                      onCreated={(ledger) =>
                        handleLedgerCreated(row.id, "ledger", LEDGER_PARENT_TYPES, ledger)
                      }
                    >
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
                        triggerClassName={`rounded-r-none ${
                          missing.has("ledger") ? ERROR_RING : ""
                        }`}
                      />
                    </QuickAddGroup>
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
                    {/* A row queued without a date posts under the
                        statement's own. */}
                    <VoucherDateInput
                      value={row.voucher_date}
                      fallback={state === "Draft" ? null : row.txn_date}
                      disabled={locked}
                      onCommit={(date) => patchRow(row.id, { voucher_date: date })}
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
                    <td key={tax} className={`${tdBase} min-w-[13rem]`}>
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
                        <QuickAddGroup
                          kind="ledger"
                          disabled={locked || !row.enable_gst}
                          ledgerDefaultParent="Duties & Taxes"
                          ledgerTitle={`Add ${tax.toUpperCase()} Ledger`}
                          onCreated={(ledger) =>
                            handleLedgerCreated(
                              row.id, `${tax}_ledger`, GST_PARENT_TYPES[tax], ledger,
                            )
                          }
                        >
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
                            triggerClassName={`rounded-r-none ${
                              missing.has(`${tax}_ledger`) ? ERROR_RING : ""
                            }`}
                          />
                        </QuickAddGroup>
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
