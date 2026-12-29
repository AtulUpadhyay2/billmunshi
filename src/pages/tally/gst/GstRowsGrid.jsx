/**
 * The GST grid, built like Bank Transactions: pick the ledgers and the
 * voucher type on each row, tick the rows, and sync them as one batch.
 *
 * A row is one rate line, but an invoice posts as one voucher. So a tick
 * selects every line of the invoice, and Save and Sync count invoices.
 *
 * Save runs the sync gate and queues nothing. Create vouchers makes the
 * vouchers and leaves them to be opened and checked. Sync creates the vouchers
 * that do not exist yet and queues them. A row is locked once it has a
 * voucher; "To Draft" removes that voucher and opens the row again.
 */
import React, { useMemo, useState } from "react";
import { Icon } from "@iconify/react";
import SearchableDropdown from "@/components/ui/SearchableDropdown";
import TablePagination from "@/components/ui/TablePagination";
import ConfirmDialog from "@/components/modals/ConfirmDialog";
import { QuickAddGroup } from "@/components/tally/QuickAddMaster";
import VoucherDateInput from "@/components/tally/VoucherDateInput";
import {
  useCheckGst2ARows,
  useCreateGst2AVouchers,
  useSyncGst2ARows,
  useUnqueueGst2ARows,
  useUpdateGst2ARow,
} from "@/services/tally/tallyGst2AService";
import {
  useGetTallyCgstLedgers,
  useGetTallyExpenseChartOfAccountsLedgers,
  useGetTallyIgstLedgers,
  useGetTallyPaymentModeLedgers,
  useGetTallyPurchaseLedgers,
  useGetTallySgstLedgers,
  useGetTallyVendorLedgers,
} from "@/services/tally/tallyApiService";
import { extractErrorMessage } from "@/utils/apiErrorHandler";
import { globalToast } from "@/utils/toast";
import VoucherLink from "./VoucherLink";
import { btnNeutral, btnPrimary, money, tdBase, thBase } from "./ui";

const VOUCHER_TYPES = ["Purchase", "Payment", "Journal"].map((type) => ({
  value: type,
  label: type,
}));

const VOUCHER_STYLES = {
  Purchase: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400",
  Payment: "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400",
  Journal: "bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-400",
};

const STATE_STYLES = {
  Draft: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
  Analysed: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",
  Verified: "bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-400",
  Queued: "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400",
  Synced: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400",
  "In Trash": "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400",
};

const GST_HEADS = ["igst", "cgst", "sgst"];

const ERROR_RING = "!border-rose-400 dark:!border-rose-500";

const COLUMNS = 15;

const isPurchase = (row) => row.voucher_type === "Purchase";
const isPayment = (row) => row.voucher_type === "Payment";
const isSynced = (row) => row.sync_state === "Synced";

/**
 * The ledgers a row still needs, by field name.
 *
 * Mirrors `missing_ledgers` in the backend's `gst2a/sync.py`. A row that
 * already has a voucher is checked there instead.
 */
const missingFields = (row) => {
  if (row.imported) return [];
  return [
    !row.vendor_ledger && "vendor_ledger",
    !row.expense_ledger && "expense_ledger",
    isPayment(row) && !row.payment_ledger && "payment_ledger",
    ...GST_HEADS.map(
      (head) => Number(row[head]) !== 0 && !row[`${head}_ledger`] && `${head}_ledger`,
    ),
  ].filter(Boolean);
};

const flattenLedgerOptions = (data) =>
  Object.values(data?.grouped_ledgers || {}).flatMap((group) =>
    (group.ledgers || []).map((l) => ({ value: l.id, label: l.name })),
  );

/** One ledger list, ready for a picker. */
const useLedgerList = (useLedgers, organizationId) => {
  const { data, isLoading } = useLedgers(organizationId, { enabled: !!organizationId });
  const options = useMemo(() => flattenLedgerOptions(data), [data]);
  return { options, loading: isLoading };
};

/** A ledger picker with its "+"; ``quickAdd`` says what the "+" creates. */
const LedgerCell = ({ list, row, field, onPick, quickAdd }) => {
  const value = row[field];
  const valueName = row[`${field}_name`];
  const options = useMemo(() => {
    if (value && valueName && !list.options.some((o) => o.value === value)) {
      return [{ value, label: valueName }, ...list.options];
    }
    return list.options;
  }, [list.options, value, valueName]);
  const isMissing = missingFields(row).includes(field);

  return (
    <QuickAddGroup className="min-w-[13rem]" disabled={row.imported} {...quickAdd}>
      <SearchableDropdown
        size="sm"
        options={options}
        optionLabelKey="label"
        optionValueKey="value"
        value={value || null}
        onChange={(next) => onPick(row, field, next || null)}
        onClear={() => onPick(row, field, null)}
        placeholder="Select ledger"
        searchPlaceholder="Type to search..."
        loading={list.loading && !value}
        disabled={row.imported}
        triggerClassName={`rounded-r-none ${isMissing ? ERROR_RING : ""}`}
      />
    </QuickAddGroup>
  );
};

const GstRowsGrid = ({
  organizationId,
  rows,
  isLoading,
  emptyText,
  heading,
  actions,
}) => {
  const [selected, setSelected] = useState(new Set());
  // invoice_key -> why the last Save or Sync left it out.
  const [reasons, setReasons] = useState({});
  const [reopening, setReopening] = useState(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const vendors = useLedgerList(useGetTallyVendorLedgers, organizationId);
  const expenses = useLedgerList(useGetTallyExpenseChartOfAccountsLedgers, organizationId);
  const purchases = useLedgerList(useGetTallyPurchaseLedgers, organizationId);
  const banks = useLedgerList(useGetTallyPaymentModeLedgers, organizationId);
  const taxes = {
    igst: useLedgerList(useGetTallyIgstLedgers, organizationId),
    cgst: useLedgerList(useGetTallyCgstLedgers, organizationId),
    sgst: useLedgerList(useGetTallySgstLedgers, organizationId),
  };

  const updateRow = useUpdateGst2ARow();
  const checkRows = useCheckGst2ARows();
  const createVouchers = useCreateGst2AVouchers();
  const syncRows = useSyncGst2ARows();
  const unqueueRows = useUnqueueGst2ARows();
  const busy =
    checkRows.isPending ||
    createVouchers.isPending ||
    syncRows.isPending ||
    unqueueRows.isPending;

  const lastPage = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, lastPage);
  const visible = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const chosen = rows.filter((r) => selected.has(r.invoice_key) && !isSynced(r));
  const invoiceCount = new Set(chosen.map((r) => r.invoice_key)).size;
  const unposted = chosen.filter((r) => !r.imported);
  const unpostedCount = new Set(unposted.map((r) => r.invoice_key)).size;
  const incomplete = chosen.some((r) => missingFields(r).length);
  const cannotSend = !invoiceCount || incomplete || busy;

  const selectable = visible.filter((r) => !isSynced(r));
  const allSelected =
    selectable.length > 0 && selectable.every((r) => selected.has(r.invoice_key));

  const setTicked = (keys, ticked) =>
    setSelected((prev) => {
      const next = new Set(prev);
      keys.forEach((key) => (ticked ? next.add(key) : next.delete(key)));
      return next;
    });

  const handlePick = async (row, field, value) => {
    try {
      await updateRow.mutateAsync({ organizationId, rowId: row.id, [field]: value });
    } catch (error) {
      globalToast.error(extractErrorMessage(error, "Could not save"));
    }
  };

  /** Run a bulk action, then say what it did and what it left out. */
  const run = async (mutation, targets, success) => {
    try {
      const result = await mutation.mutateAsync({
        organizationId,
        rowIds: targets.map((r) => r.id),
      });
      const blocked = result.blocked || [];
      setReasons(Object.fromEntries(blocked.map((b) => [b.invoice_key, b.reason])));
      const message = success(result);
      if (message) globalToast.success(message);
      if (blocked.length) {
        const more = blocked.length > 1 ? ` (+${blocked.length - 1} more)` : "";
        globalToast.error(`${blocked[0].invoice_number}: ${blocked[0].reason}${more}`);
      }
      return blocked;
    } catch (error) {
      globalToast.error(extractErrorMessage(error));
      return null;
    }
  };

  const handleSave = () =>
    run(checkRows, chosen, (r) => (r.blocked.length ? "" : "Saved"));

  const handleCreate = async () => {
    try {
      const { created, failed } = await createVouchers.mutateAsync({
        organizationId,
        rowIds: unposted.map((r) => r.id),
      });
      if (created.length) globalToast.success(`Vouchers created: ${created.length}`);
      if (failed.length) globalToast.error(`${failed.length} failed`);
      setReasons(Object.fromEntries(failed.map((f) => [f.invoice_key, f.error])));
    } catch (error) {
      globalToast.error(extractErrorMessage(error, "Could not create vouchers"));
    }
  };

  const handleSync = async () => {
    const blocked = await run(syncRows, chosen, (r) =>
      r.queued ? `Queued ${r.queued}` : "",
    );
    // What was left out stays ticked, ready for another try.
    if (blocked) setSelected(new Set(blocked.map((b) => b.invoice_key)));
  };

  const handleReopen = async () => {
    await run(unqueueRows, [reopening], (r) => (r.unqueued ? "Moved to Draft" : ""));
    setReopening(null);
  };

  const sendTitle = (label) => (incomplete ? "Pick the missing ledgers" : label);

  return (
    <>
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 shrink-0">
        <div className="min-w-0">{heading}</div>
        <div className="flex flex-wrap items-center md:justify-end gap-1.5">
          {actions}
          <button
            type="button"
            className={btnNeutral}
            data-testid="create-vouchers"
            disabled={cannotSend || !unpostedCount}
            onClick={handleCreate}
            title={sendTitle("Create the vouchers without sending them to Tally")}
          >
            <Icon icon="heroicons:bolt" className="text-sm" />
            Create vouchers ({unpostedCount})
          </button>
          <button
            type="button"
            className={btnNeutral}
            data-testid="save-batch"
            disabled={cannotSend}
            onClick={handleSave}
            title={sendTitle("Save")}
          >
            <Icon icon="heroicons:check-badge" className="text-sm" />
            Save ({invoiceCount})
          </button>
          <button
            type="button"
            className={btnPrimary}
            data-testid="sync-batch"
            disabled={cannotSend}
            onClick={handleSync}
            title={sendTitle("Sync")}
          >
            <Icon icon="heroicons:arrow-up-on-square" className="text-sm" />
            {syncRows.isPending ? "Syncing..." : `Sync (${invoiceCount})`}
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex-1 min-h-0 overflow-auto">
          <table className="w-full" data-testid="gst-table">
            <thead className="bg-slate-50 dark:bg-slate-800 sticky top-0 z-10">
              <tr>
                <th className={thBase}>
                  <input
                    type="checkbox"
                    aria-label="Select all"
                    checked={allSelected}
                    disabled={!selectable.length}
                    onChange={() =>
                      setTicked(selectable.map((r) => r.invoice_key), !allSelected)
                    }
                    className="cursor-pointer"
                  />
                </th>
                <th className={thBase}>Status</th>
                <th className={thBase}>Date</th>
                <th className={thBase}>Supplier</th>
                <th className={thBase}>Invoice</th>
                <th className={thBase}>Rate</th>
                <th className={`${thBase} !text-right`}>Taxable</th>
                <th className={thBase}>Vendor ledger *</th>
                <th className={thBase}>Expense ledger *</th>
                <th className={thBase}>Voucher</th>
                <th className={thBase}>Voucher date</th>
                <th className={thBase}>Bank ledger</th>
                {GST_HEADS.map((head) => (
                  <th key={head} className={thBase}>{head}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(isLoading || !rows.length) && (
                <tr>
                  <td className={`${tdBase} py-6 text-center`} colSpan={COLUMNS}>
                    {isLoading ? "Loading…" : emptyText}
                  </td>
                </tr>
              )}
              {visible.map((row) => {
                const reason = reasons[row.invoice_key];
                return (
                  <tr
                    key={row.id}
                    data-testid={`gst-row-${row.id}`}
                    className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40"
                  >
                    <td className={tdBase}>
                      <input
                        type="checkbox"
                        aria-label={`Select ${row.invoice_number}`}
                        checked={selected.has(row.invoice_key) && !isSynced(row)}
                        disabled={isSynced(row)}
                        onChange={(event) =>
                          setTicked([row.invoice_key], event.target.checked)
                        }
                        className="cursor-pointer"
                      />
                    </td>
                    <td className={tdBase}>
                      <span
                        data-testid={`gst-state-${row.id}`}
                        title={row.tally_sync_message || undefined}
                        className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${STATE_STYLES[row.sync_state] || STATE_STYLES.Draft}`}
                      >
                        {row.sync_state}
                      </span>
                      {row.bill && (
                        <div className="mt-0.5 text-[10px]">
                          <VoucherLink row={row} />
                        </div>
                      )}
                      {row.imported && !isSynced(row) && (
                        <button
                          type="button"
                          onClick={() => setReopening(row)}
                          disabled={busy}
                          className="mt-0.5 block text-[10px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer disabled:opacity-50"
                        >
                          To Draft
                        </button>
                      )}
                      {reason && (
                        <p className="mt-0.5 max-w-[11rem] whitespace-normal text-[10px] text-rose-600 dark:text-rose-400">
                          {reason}
                        </p>
                      )}
                    </td>
                    <td className={`${tdBase} font-mono`}>{row.invoice_date}</td>
                    <td className={tdBase}>
                      <span className="block max-w-[15rem] truncate" title={row.supplier_name}>
                        {row.supplier_name}
                      </span>
                      <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                        {row.supplier_gstin}
                      </span>
                    </td>
                    <td className={tdBase}>
                      {row.invoice_number}
                      {row.duplicate_note && (
                        <span
                          title={row.duplicate_note}
                          className="mt-0.5 block w-fit rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800"
                        >
                          Also in bank
                        </span>
                      )}
                    </td>
                    <td className={tdBase}>{row.rate}</td>
                    <td className={`${tdBase} font-mono tabular-nums text-right`}>
                      {money(row.taxable_value)}
                    </td>
                    <td className={tdBase}>
                      <LedgerCell
                        list={vendors}
                        row={row}
                        field="vendor_ledger"
                        onPick={handlePick}
                        quickAdd={{
                          kind: "vendor",
                          vendorDefaultName: row.supplier_name,
                          vendorDefaultGstIn: row.supplier_gstin,
                        }}
                      />
                    </td>
                    <td className={tdBase}>
                      <LedgerCell
                        list={isPurchase(row) ? purchases : expenses}
                        row={row}
                        field="expense_ledger"
                        onPick={handlePick}
                        quickAdd={{
                          kind: "ledger",
                          ledgerDefaultParent: isPurchase(row)
                            ? "Purchase Accounts"
                            : "Indirect Expenses",
                        }}
                      />
                    </td>
                    <td className={`${tdBase} min-w-[7.5rem]`}>
                      <SearchableDropdown
                        size="sm"
                        options={VOUCHER_TYPES}
                        value={row.voucher_type}
                        onChange={(type) => handlePick(row, "voucher_type", type)}
                        onClear={() => handlePick(row, "voucher_type", "Journal")}
                        placeholder="Select type"
                        searchPlaceholder="Type to search..."
                        disabled={row.imported}
                        triggerSkin={`w-full h-8 pl-2 flex items-center text-left text-xs rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-60 disabled:cursor-not-allowed ${
                          VOUCHER_STYLES[row.voucher_type] || ""
                        }`}
                      />
                    </td>
                    <td className={tdBase}>
                      {row.imported ? (
                        row.voucher_date || "—"
                      ) : (
                        <VoucherDateInput
                          value={row.voucher_date}
                          onCommit={(date) => handlePick(row, "voucher_date", date)}
                        />
                      )}
                    </td>
                    <td className={tdBase}>
                      {isPayment(row) ? (
                        <LedgerCell
                          list={banks}
                          row={row}
                          field="payment_ledger"
                          onPick={handlePick}
                          quickAdd={{
                            kind: "ledger",
                            ledgerDefaultParent: "Bank Accounts",
                            ledgerTitle: "Add Bank Ledger",
                          }}
                        />
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    {GST_HEADS.map((head) => (
                      <td key={head} className={tdBase}>
                        {Number(row[head]) === 0 ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <div className="flex flex-col gap-1">
                            <span className="font-mono tabular-nums text-right">
                              {money(row[head])}
                            </span>
                            <LedgerCell
                              list={taxes[head]}
                              row={row}
                              field={`${head}_ledger`}
                              onPick={handlePick}
                              quickAdd={{
                                kind: "ledger",
                                ledgerDefaultParent: "Duties & Taxes",
                                ledgerTitle: `Add ${head.toUpperCase()} Ledger`,
                              }}
                            />
                          </div>
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.length > 0 && (
          <TablePagination
            page={currentPage}
            pageSize={pageSize}
            total={rows.length}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        )}
      </div>

      <ConfirmDialog
        open={!!reopening}
        onClose={() => setReopening(null)}
        onConfirm={handleReopen}
        isLoading={unqueueRows.isPending}
        variant="warning"
        title={`Move ${reopening?.invoice_number || "invoice"} to Draft?`}
        message={`Voucher ${reopening?.bill_name || ""} will be deleted, with any changes made on it. You can then edit this row and sync it again.`}
        confirmText="Move to Draft"
      />
    </>
  );
};

export default GstRowsGrid;
