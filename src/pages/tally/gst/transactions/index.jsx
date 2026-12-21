import React, { useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import { Icon } from "@iconify/react";
import { useGetGst2ARows } from "@/services/tally/tallyGst2AService";

const thBase =
  "px-3 py-2 ltr:text-left rtl:text-right text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400 whitespace-nowrap";
const tdBase = "px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap";

const FILTERS = [
  { value: "", label: "All" },
  { value: "pending", label: "Not posted" },
  { value: "imported", label: "Posted" },
];

const money = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const GstTransactions = () => {
  const { selectedOrganization } = useSelector((state) => state.auth);
  const organizationId = selectedOrganization?.id;

  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");

  const { data, isLoading } = useGetGst2ARows({ organizationId, status, search });
  const rows = useMemo(() => (Array.isArray(data) ? data : []), [data]);

  const totals = useMemo(
    () =>
      rows.reduce(
        (acc, row) => ({
          taxable: acc.taxable + Number(row.taxable_value || 0),
          tax:
            acc.tax +
            Number(row.igst || 0) + Number(row.cgst || 0) + Number(row.sgst || 0),
        }),
        { taxable: 0, tax: 0 },
      ),
    [rows],
  );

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
            GST Transactions
          </h1>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {rows.length} rate lines · taxable {money(totals.taxable)} · tax {money(totals.tax)}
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
              placeholder="Invoice, supplier or GSTIN"
              className="h-8 w-56 pl-7 pr-2 text-xs rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div className="flex items-center rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
            {FILTERS.map((filter) => (
              <button
                key={filter.value}
                type="button"
                onClick={() => setStatus(filter.value)}
                className={`h-8 px-2.5 text-xs font-semibold cursor-pointer ${
                  status === filter.value
                    ? "bg-blue-600 text-white"
                    : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300"
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>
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
              <th className={thBase}>Vendor ledger</th>
              <th className={thBase}>Expense ledger</th>
              <th className={thBase}>Journal entry</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {isLoading && (
              <tr>
                <td className={tdBase} colSpan={12}>Loading...</td>
              </tr>
            )}
            {!isLoading && rows.length === 0 && (
              <tr>
                <td className={tdBase} colSpan={12}>
                  Nothing here yet — import a GSTR-2A workbook first.
                </td>
              </tr>
            )}
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                <td className={tdBase}>{row.supplier_gstin}</td>
                <td className={tdBase}>{row.supplier_name}</td>
                <td className={tdBase}>{row.invoice_number}</td>
                <td className={tdBase}>{row.invoice_date}</td>
                <td className={tdBase}>{row.rate}</td>
                <td className={`${tdBase} text-right`}>{money(row.taxable_value)}</td>
                <td className={`${tdBase} text-right`}>{money(row.igst)}</td>
                <td className={`${tdBase} text-right`}>{money(row.cgst)}</td>
                <td className={`${tdBase} text-right`}>{money(row.sgst)}</td>
                <td className={tdBase}>{row.vendor_ledger_name || "—"}</td>
                <td className={tdBase}>{row.expense_ledger_name || "—"}</td>
                <td className={tdBase}>
                  {row.expense_bill ? (
                    <Link
                      className="text-blue-600 dark:text-blue-400 font-semibold"
                      to={`/tally/journal-entry/${row.expense_bill}`}
                    >
                      {row.bill_name}
                    </Link>
                  ) : (
                    <span className="text-slate-400">Not posted</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default GstTransactions;
