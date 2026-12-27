import React, { useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { Icon } from "@iconify/react";
import SearchableDropdown from "@/components/ui/SearchableDropdown";
import { useGetGst2AImports, useGetGst2ARows } from "@/services/tally/tallyGst2AService";
import GstRowsGrid from "../GstRowsGrid";
import { btnNeutral, money } from "../ui";

const STATES = ["Draft", "Analysed", "Verified", "Queued", "Synced"].map((state) => ({
  id: state,
  name: state,
}));

const GstTransactions = () => {
  const navigate = useNavigate();
  const { selectedOrganization } = useSelector((state) => state.auth);
  const organizationId = selectedOrganization?.id;

  const [state, setState] = useState(null);
  const [importId, setImportId] = useState(null);
  const [search, setSearch] = useState("");

  const { data: imports } = useGetGst2AImports(organizationId);
  const { data, isLoading } = useGetGst2ARows({ organizationId, importId, search });
  const rows = useMemo(
    () =>
      (Array.isArray(data) ? data : []).filter((r) => !state || r.sync_state === state),
    [data, state],
  );
  const importOptions = useMemo(
    () =>
      (Array.isArray(imports) ? imports : []).map((i) => ({
        id: i.id,
        name: i.original_name,
      })),
    [imports],
  );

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
    <div className="h-full flex flex-col gap-2.5">
      <GstRowsGrid
        organizationId={organizationId}
        rows={rows}
        isLoading={isLoading}
        emptyText="No transactions. Import a GSTR-2A workbook first."
        heading={
          <>
            <h1 className="text-base md:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              GST Transactions
            </h1>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {rows.length} rate lines · taxable {money(totals.taxable)} · tax {money(totals.tax)}
            </p>
          </>
        }
        actions={
          <>
            <div className="relative">
              <Icon
                icon="heroicons:magnifying-glass"
                className="absolute left-2 top-1/2 -translate-y-1/2 text-sm text-slate-400"
              />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Invoice, supplier or GSTIN"
                className="h-8 w-52 pl-7 pr-2 text-xs rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="w-32">
              <SearchableDropdown
                options={STATES}
                value={state}
                onChange={(value) => setState(value || null)}
                onClear={() => setState(null)}
                placeholder="All status"
                searchPlaceholder="Search…"
                optionLabelKey="name"
                optionValueKey="id"
                size="sm"
              />
            </div>
            <div className="w-44">
              <SearchableDropdown
                options={importOptions}
                value={importId}
                onChange={(value) => setImportId(value || null)}
                onClear={() => setImportId(null)}
                placeholder="All 2A files"
                searchPlaceholder="Search files…"
                optionLabelKey="name"
                optionValueKey="id"
                size="sm"
              />
            </div>
            <button
              type="button"
              className={btnNeutral}
              onClick={() => navigate("/tally/gst/import-2a")}
            >
              <Icon icon="heroicons:arrow-up-tray" className="text-sm" />
              Import 2A
            </button>
          </>
        }
      />
    </div>
  );
};

export default GstTransactions;
