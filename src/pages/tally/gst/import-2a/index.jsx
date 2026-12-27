import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { Icon } from "@iconify/react";
import SearchableDropdown from "@/components/ui/SearchableDropdown";
import { QuickAddGroup } from "@/components/tally/QuickAddMaster";
import VoucherDateInput from "@/components/tally/VoucherDateInput";
import {
  useCreateGst2AVouchers,
  useDeleteGst2AImport,
  useGetGst2AImports,
  useGetGst2ARows,
  useUpdateGst2ARow,
  useUploadGst2AImport,
} from "@/services/tally/tallyGst2AService";
import {
  useGetTallyCgstLedgers,
  useGetTallyExpenseChartOfAccountsLedgers,
  useGetTallyIgstLedgers,
  useGetTallyPurchaseLedgers,
  useGetTallySgstLedgers,
  useGetTallyVendorLedgers,
} from "@/services/tally/tallyApiService";
import { globalToast } from "@/utils/toast";
import VoucherLink from "../VoucherLink";

const btnBase =
  "inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-semibold rounded-lg transition-all cursor-pointer disabled:opacity-50";
const btnNeutral = `${btnBase} text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800`;
const btnPrimary = `${btnBase} text-white bg-blue-600 hover:bg-blue-700`;

const thBase =
  "px-3 py-2 ltr:text-left rtl:text-right text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400 whitespace-nowrap";
const tdBase = "px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap";

const VOUCHER_TYPES = ["Purchase", "Payment", "Journal"].map((type) => ({
  value: type,
  label: type,
}));

const isPurchase = (row) => row.voucher_type === "Purchase";

const flattenLedgerOptions = (data) => {
  const out = [];
  Object.values(data?.grouped_ledgers || {}).forEach((group) => {
    (group.ledgers || []).forEach((l) => out.push({ value: l.id, label: l.name }));
  });
  return out;
};

const money = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/** A ledger picker with its "+"; ``quickAdd`` says what the "+" creates. */
const LedgerCell = ({
  options, value, valueName, loading, disabled, onPick, quickAdd,
}) => {
  const opts = useMemo(() => {
    if (value && valueName && !options.some((o) => o.value === value)) {
      return [{ value, label: valueName }, ...options];
    }
    return options;
  }, [options, value, valueName]);

  return (
    <QuickAddGroup className="min-w-[13rem]" disabled={disabled} {...quickAdd}>
      <SearchableDropdown
        size="sm"
        options={opts}
        optionLabelKey="label"
        optionValueKey="value"
        value={value || null}
        onChange={(next) => onPick(next || null)}
        onClear={() => onPick(null)}
        placeholder="Select ledger"
        searchPlaceholder="Type to search..."
        loading={loading && !value}
        disabled={disabled}
        triggerClassName="rounded-r-none"
      />
    </QuickAddGroup>
  );
};

const ImportGst2A = () => {
  const { selectedOrganization } = useSelector((state) => state.auth);
  const organizationId = selectedOrganization?.id;
  const orgEnabled = { enabled: !!organizationId };

  const fileInput = useRef(null);
  const [selectedImport, setSelectedImport] = useState(null);

  const { data: imports, isLoading: importsLoading } = useGetGst2AImports(organizationId);
  const { data: rows, isLoading: rowsLoading } = useGetGst2ARows(
    { organizationId, importId: selectedImport },
    { enabled: !!organizationId && !!selectedImport },
  );

  const { data: vendorLedgers, isLoading: vendorLoading } = useGetTallyVendorLedgers(organizationId, orgEnabled);
  const { data: expenseLedgers, isLoading: expenseLoading } = useGetTallyExpenseChartOfAccountsLedgers(organizationId, orgEnabled);
  const { data: purchaseLedgers, isLoading: purchaseLoading } = useGetTallyPurchaseLedgers(organizationId, orgEnabled);
  const { data: igstLedgers, isLoading: igstLoading } = useGetTallyIgstLedgers(organizationId, orgEnabled);
  const { data: cgstLedgers, isLoading: cgstLoading } = useGetTallyCgstLedgers(organizationId, orgEnabled);
  const { data: sgstLedgers, isLoading: sgstLoading } = useGetTallySgstLedgers(organizationId, orgEnabled);

  const vendorOptions = useMemo(() => flattenLedgerOptions(vendorLedgers), [vendorLedgers]);
  const expenseOptions = useMemo(() => flattenLedgerOptions(expenseLedgers), [expenseLedgers]);
  const purchaseOptions = useMemo(() => flattenLedgerOptions(purchaseLedgers), [purchaseLedgers]);
  const igstOptions = useMemo(() => flattenLedgerOptions(igstLedgers), [igstLedgers]);
  const cgstOptions = useMemo(() => flattenLedgerOptions(cgstLedgers), [cgstLedgers]);
  const sgstOptions = useMemo(() => flattenLedgerOptions(sgstLedgers), [sgstLedgers]);

  const uploadMutation = useUploadGst2AImport();
  const deleteMutation = useDeleteGst2AImport();
  const rowMutation = useUpdateGst2ARow();
  const createMutation = useCreateGst2AVouchers();

  const importList = useMemo(
    () => (Array.isArray(imports) ? imports : []),
    [imports],
  );

  useEffect(() => {
    if (!selectedImport && importList.length) setSelectedImport(importList[0].id);
  }, [importList, selectedImport]);

  const current = importList.find((i) => i.id === selectedImport);
  const rowList = Array.isArray(rows) ? rows : [];
  const pending = rowList.filter((r) => !r.imported);

  const handleUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const result = await uploadMutation.mutateAsync({ organizationId, file });
      setSelectedImport(result.id);
      if (result.already_uploaded) globalToast.info("Already imported");
    } catch (err) {
      globalToast.error(err?.data?.error || err?.message || "Upload failed");
    }
  };

  const handlePick = async (row, field, value) => {
    try {
      await rowMutation.mutateAsync({
        organizationId,
        rowId: row.id,
        [field]: value,
      });
    } catch (err) {
      globalToast.error(err?.data?.error || "Could not save");
    }
  };

  const handleCreate = async () => {
    try {
      const result = await createMutation.mutateAsync({
        organizationId,
        importId: selectedImport,
      });
      if (result.created.length) {
        globalToast.success(`Vouchers created: ${result.created.length}`);
      }
      if (result.skipped?.length) {
        globalToast.info(
          `Not posted: ${result.skipped.length}. Pick the vendor and expense ledger.`,
        );
      }
      if (result.failed?.length) {
        globalToast.error(`${result.failed.length} failed`);
      }
    } catch (err) {
      globalToast.error(err?.data?.error || "Could not create vouchers");
    }
  };

  const handleDelete = async (importId) => {
    try {
      await deleteMutation.mutateAsync({ organizationId, importId });
      if (importId === selectedImport) setSelectedImport(null);
    } catch (err) {
      globalToast.error(err?.data?.error || "Could not delete");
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
    <div className="h-full flex flex-col gap-3">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h1 className="text-base md:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Import GSTR-2A
          </h1>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Upload the portal&apos;s 2A Excel, pick the voucher type and ledgers, then post.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <input
            ref={fileInput}
            type="file"
            accept=".xlsx,.xlsm"
            className="hidden"
            onChange={handleUpload}
          />
          <button
            type="button"
            className={btnPrimary}
            disabled={uploadMutation.isPending}
            onClick={() => fileInput.current?.click()}
          >
            <Icon icon="heroicons:arrow-up-tray" className="text-sm" />
            {uploadMutation.isPending ? "Uploading..." : "Upload 2A Excel"}
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shrink-0">
        <table className="w-full">
          <thead className="bg-slate-50 dark:bg-slate-900/60">
            <tr>
              <th className={thBase}>File</th>
              <th className={thBase}>Invoices</th>
              <th className={thBase}>Rate lines</th>
              <th className={thBase}>Subtotal rows skipped</th>
              <th className={thBase}>Checksum</th>
              <th className={thBase}>Pending</th>
              <th className={thBase}>Status</th>
              <th className={thBase} />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {importsLoading && (
              <tr>
                <td className={tdBase} colSpan={8}>Loading...</td>
              </tr>
            )}
            {!importsLoading && importList.length === 0 && (
              <tr>
                <td className={tdBase} colSpan={8}>No 2A workbooks yet.</td>
              </tr>
            )}
            {importList.map((item) => (
              <tr
                key={item.id}
                onClick={() => setSelectedImport(item.id)}
                className={`cursor-pointer ${
                  item.id === selectedImport
                    ? "bg-blue-50/60 dark:bg-blue-500/10"
                    : "hover:bg-slate-50 dark:hover:bg-slate-900/40"
                }`}
              >
                <td className={`${tdBase} font-semibold`}>{item.original_name}</td>
                <td className={tdBase}>{item.invoice_count}</td>
                <td className={tdBase}>{item.line_count}</td>
                <td className={tdBase}>{item.subtotal_rows_skipped}</td>
                <td className={tdBase}>
                  {item.checksum_mismatches?.length ? (
                    <span
                      className="text-red-600 dark:text-red-400 font-semibold"
                      title={item.checksum_mismatches
                        .map(
                          (m) =>
                            `${m.invoice_number} ${m.field}: lines ${m.lines_total} vs sheet ${m.sheet_total}`,
                        )
                        .join("\n")}
                    >
                      {item.checksum_mismatches.length} mismatch
                    </span>
                  ) : (
                    <span className="text-slate-400">OK</span>
                  )}
                </td>
                <td className={tdBase}>{item.pending_count}</td>
                <td className={tdBase}>
                  {item.status}
                  {item.parse_error ? ` — ${item.parse_error}` : ""}
                </td>
                <td className={tdBase}>
                  <button
                    type="button"
                    className={btnNeutral}
                    onClick={(event) => {
                      event.stopPropagation();
                      handleDelete(item.id);
                    }}
                  >
                    <Icon icon="heroicons:trash" className="text-sm" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {current && (
        <>
          <div className="flex items-center justify-between gap-2 shrink-0">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {pending.length} of {rowList.length} rate lines not yet posted.
            </p>
            <button
              type="button"
              className={btnPrimary}
              disabled={!pending.length || createMutation.isPending}
              onClick={handleCreate}
            >
              <Icon icon="heroicons:bolt" className="text-sm" />
              {createMutation.isPending ? "Working..." : "Analyze transactions"}
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full">
              <thead className="bg-slate-50 dark:bg-slate-900/60 sticky top-0">
                <tr>
                  <th className={thBase}>GSTIN</th>
                  <th className={thBase}>Supplier</th>
                  <th className={thBase}>Invoice</th>
                  <th className={thBase}>Date</th>
                  <th className={thBase}>Rate</th>
                  <th className={thBase}>Taxable</th>
                  <th className={thBase}>IGST</th>
                  <th className={thBase}>CGST</th>
                  <th className={thBase}>SGST</th>
                  <th className={thBase}>Voucher type</th>
                  <th className={thBase}>Voucher date</th>
                  <th className={thBase}>Vendor ledger</th>
                  <th className={thBase}>Expense ledger</th>
                  <th className={thBase}>IGST ledger</th>
                  <th className={thBase}>CGST ledger</th>
                  <th className={thBase}>SGST ledger</th>
                  <th className={thBase}>Voucher</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rowsLoading && (
                  <tr>
                    <td className={tdBase} colSpan={17}>Loading...</td>
                  </tr>
                )}
                {!rowsLoading && rowList.length === 0 && (
                  <tr>
                    <td className={tdBase} colSpan={17}>No rows in this workbook.</td>
                  </tr>
                )}
                {rowList.map((row) => (
                  <tr key={row.id}>
                    <td className={tdBase}>{row.supplier_gstin}</td>
                    <td className={tdBase}>{row.supplier_name}</td>
                    <td className={tdBase}>
                      <span className="inline-flex items-center gap-1.5">
                        {row.invoice_number}
                        {row.duplicate_note && (
                          <span
                            title={row.duplicate_note}
                            className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800"
                          >
                            Also in bank
                          </span>
                        )}
                      </span>
                    </td>
                    <td className={tdBase}>{row.invoice_date}</td>
                    <td className={tdBase}>{row.rate}</td>
                    <td className={`${tdBase} text-right`}>{money(row.taxable_value)}</td>
                    <td className={`${tdBase} text-right`}>{money(row.igst)}</td>
                    <td className={`${tdBase} text-right`}>{money(row.cgst)}</td>
                    <td className={`${tdBase} text-right`}>{money(row.sgst)}</td>
                    <td className={`${tdBase} min-w-[8rem]`}>
                      <SearchableDropdown
                        size="sm"
                        options={VOUCHER_TYPES}
                        value={row.voucher_type}
                        onChange={(type) => handlePick(row, "voucher_type", type)}
                        onClear={() => handlePick(row, "voucher_type", "Journal")}
                        placeholder="Select type"
                        searchPlaceholder="Type to search..."
                        disabled={row.imported}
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
                      <LedgerCell
                        options={vendorOptions}
                        value={row.vendor_ledger}
                        valueName={row.vendor_ledger_name}
                        loading={vendorLoading}
                        disabled={row.imported}
                        onPick={(id) => handlePick(row, "vendor_ledger", id)}
                        quickAdd={{
                          kind: "vendor",
                          vendorDefaultName: row.supplier_name,
                          vendorDefaultGstIn: row.supplier_gstin,
                        }}
                      />
                    </td>
                    <td className={tdBase}>
                      <LedgerCell
                        options={isPurchase(row) ? purchaseOptions : expenseOptions}
                        value={row.expense_ledger}
                        valueName={row.expense_ledger_name}
                        loading={isPurchase(row) ? purchaseLoading : expenseLoading}
                        disabled={row.imported}
                        onPick={(id) => handlePick(row, "expense_ledger", id)}
                        quickAdd={{
                          kind: "ledger",
                          ledgerDefaultParent: isPurchase(row)
                            ? "Purchase Accounts"
                            : "Indirect Expenses",
                        }}
                      />
                    </td>
                    <td className={tdBase}>
                      <LedgerCell
                        options={igstOptions}
                        value={row.igst_ledger}
                        valueName={row.igst_ledger_name}
                        loading={igstLoading}
                        disabled={row.imported || Number(row.igst) === 0}
                        onPick={(id) => handlePick(row, "igst_ledger", id)}
                        quickAdd={{
                          kind: "ledger",
                          ledgerDefaultParent: "Duties & Taxes",
                          ledgerTitle: "Add IGST Ledger",
                        }}
                      />
                    </td>
                    <td className={tdBase}>
                      <LedgerCell
                        options={cgstOptions}
                        value={row.cgst_ledger}
                        valueName={row.cgst_ledger_name}
                        loading={cgstLoading}
                        disabled={row.imported || Number(row.cgst) === 0}
                        onPick={(id) => handlePick(row, "cgst_ledger", id)}
                        quickAdd={{
                          kind: "ledger",
                          ledgerDefaultParent: "Duties & Taxes",
                          ledgerTitle: "Add CGST Ledger",
                        }}
                      />
                    </td>
                    <td className={tdBase}>
                      <LedgerCell
                        options={sgstOptions}
                        value={row.sgst_ledger}
                        valueName={row.sgst_ledger_name}
                        loading={sgstLoading}
                        disabled={row.imported || Number(row.sgst) === 0}
                        onPick={(id) => handlePick(row, "sgst_ledger", id)}
                        quickAdd={{
                          kind: "ledger",
                          ledgerDefaultParent: "Duties & Taxes",
                          ledgerTitle: "Add SGST Ledger",
                        }}
                      />
                    </td>
                    <td className={tdBase}>
                      <VoucherLink row={row} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};

export default ImportGst2A;
