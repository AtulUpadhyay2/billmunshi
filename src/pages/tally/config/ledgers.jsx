import React, { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { Icon } from "@iconify/react";
import TablePagination from "@/components/ui/TablePagination";
import SearchableDropdown from "@/components/ui/SearchableDropdown";
import PartyDetailsModal from "@/components/modals/PartyDetailsModal";
import {
  useGetTallyConfig,
  useGetTallyExpenseChartOfAccountsLedgers,
  useGetTallyLedgers,
  useGetTallyMasters,
  useGetTallyPurchaseLedgers,
  useGetTallySalesLedgers,
  useSetTallyLedgerDefault,
} from "@/services/tally/tallyApiService";
import { useGetPartyDetails } from "@/services/tally/tallyPartyDetailService";
import { useOrgPermissions } from "@/services/approvalService";
import { BTN_SECONDARY_SM, CONTROL_SEARCH } from "@/constants/ui";
import { isImpersonating } from "@/utils/impersonation";
import { globalToast } from "@/utils/toast";

const TABS = [
  { id: "vendors", label: "Vendors", icon: "heroicons:building-storefront" },
  { id: "customers", label: "Customers", icon: "heroicons:users" },
  { id: "other", label: "Other ledgers", icon: "heroicons:book-open" },
];

/**
 * Which tab a parent group's ledgers sit under. The group's own name
 * decides; the vendor/customer groups picked in Tally setup cover a
 * workspace that files its parties under a name of its own.
 */
const tabFor = (parentName, isVendorGroup, isCustomerGroup) => {
  if (/creditor/i.test(parentName)) return "vendors";
  if (/debtor/i.test(parentName)) return "customers";
  if (isVendorGroup) return "vendors";
  return isCustomerGroup ? "customers" : "other";
};

const flattenLedgerOptions = (data) => {
  const out = [];
  Object.values(data?.grouped_ledgers || {}).forEach((group) => {
    (group.ledgers || []).forEach((l) =>
      out.push({ value: l.id, label: l.name }),
    );
  });
  return out;
};

const btnBase =
  "inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-semibold rounded-lg transition-all cursor-pointer disabled:opacity-50";
const btnNeutral =
  `${btnBase} text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800`;

const thBase =
  "px-3 py-2 ltr:text-left rtl:text-right text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400 whitespace-nowrap";
const tdBase = "px-3 py-1.5";

/**
 * One inline default picker. The row's saved value is prepended as an
 * option when the option list does not carry it — a ledger that has
 * since moved out of the configured parent group would otherwise render
 * as an empty box and read as "nothing set".
 */
const DefaultPicker = ({
  options,
  value,
  valueName,
  onPick,
  loading,
  saving,
  placeholder,
}) => {
  const opts = useMemo(() => {
    if (value && valueName && !options.some((o) => o.value === value)) {
      return [{ value, label: valueName }, ...options];
    }
    return options;
  }, [options, value, valueName]);

  return (
    <SearchableDropdown
      size="sm"
      options={opts}
      value={value || null}
      onChange={(next) => onPick(next || null)}
      onClear={() => onPick(null)}
      placeholder={placeholder}
      searchPlaceholder="Type to search..."
      // A saving row is only dimmed, not put back into "Loading…" —
      // the point of saving on the pick is that the new value stays on
      // screen while it goes.
      loading={loading && !value}
      disabled={saving}
    />
  );
};

/** The masked bank and contact details of one party, or the way to add them. */
const PartyDetailCell = ({ detail, onOpen }) => {
  if (detail?.unreadable) {
    return (
      <span className="text-[11px] text-rose-600 dark:text-rose-400">
        Can&apos;t be read. Contact support.
      </span>
    );
  }
  if (!detail) {
    return (
      <button type="button" onClick={onOpen} className={BTN_SECONDARY_SM}>
        <Icon icon="heroicons:plus" className="text-xs" />
        Add details
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onOpen}
      title="Open bank and contact details"
      className={`${BTN_SECONDARY_SM} font-mono`}
    >
      <Icon icon="heroicons:lock-closed" className="text-xs" />
      {detail.account_number || detail.phone || "Saved"}
    </button>
  );
};

const Ledgers = () => {
  const { selectedOrganization } = useSelector((state) => state.auth);
  const {
    data: ledgersData,
    error,
    isLoading,
    refetch,
  } = useGetTallyLedgers(selectedOrganization?.id, {
    enabled: !!selectedOrganization?.id,
    // Correction 28: this page is the one that shows the usage columns.
    withUsage: true,
    // …and the one that edits the party-level defaults.
    withDefaults: true,
  });

  const orgEnabled = { enabled: !!selectedOrganization?.id };
  const { data: configResponse } = useGetTallyConfig(
    selectedOrganization?.id,
    orgEnabled,
  );
  const config = configResponse?.data;

  // Bank and contact details are the account admin's alone. The server
  // refuses everybody else; this only keeps the column off their screen.
  const { role } = useOrgPermissions();
  const canSeePartyDetails = role === "ADMIN" && !isImpersonating();
  const {
    data: partyDetails,
    isLoading: partyDetailsLoading,
    isError: partyDetailsError,
  } = useGetPartyDetails(selectedOrganization?.id, {
    enabled: !!selectedOrganization?.id && canSeePartyDetails,
  });
  const [detailLedger, setDetailLedger] = useState(null);

  // Line-ledger options, per side. A customer offered a purchase account
  // posts revenue to the wrong side of the books, so the creditor rows
  // and the debtor rows are offered different lists.
  const { data: purchaseLedgersData, isLoading: purchaseLedgersLoading } =
    useGetTallyPurchaseLedgers(selectedOrganization?.id, orgEnabled);
  const { data: expenseLedgersData, isLoading: expenseLedgersLoading } =
    useGetTallyExpenseChartOfAccountsLedgers(
      selectedOrganization?.id,
      orgEnabled,
    );
  const { data: salesLedgersData, isLoading: salesLedgersLoading } =
    useGetTallySalesLedgers(selectedOrganization?.id, orgEnabled);
  const { data: mastersData, isLoading: mastersLoading } = useGetTallyMasters(
    selectedOrganization?.id,
    orgEnabled,
  );

  const purchaseOptions = useMemo(() => {
    const seen = new Set();
    return [
      ...flattenLedgerOptions(purchaseLedgersData),
      ...flattenLedgerOptions(expenseLedgersData),
    ].filter((o) => (seen.has(o.value) ? false : seen.add(o.value)));
  }, [purchaseLedgersData, expenseLedgersData]);

  const salesOptions = useMemo(
    () => flattenLedgerOptions(salesLedgersData),
    [salesLedgersData],
  );

  const itemOptions = useMemo(
    () =>
      (mastersData?.stock_items || []).map((i) => ({
        value: i.id,
        label: i.name,
      })),
    [mastersData],
  );

  const ledgerOptionsLoading =
    purchaseLedgersLoading || expenseLedgersLoading || salesLedgersLoading;

  const setDefaultMutation = useSetTallyLedgerDefault();
  // Values shown ahead of the server's answer, and rolled back if it
  // never comes. Keyed by ledger id; cleared once the response has been
  // written into the query cache.
  const [optimistic, setOptimistic] = useState({});
  const [savingIds, setSavingIds] = useState([]);

  const [activeTab, setActiveTab] = useState("vendors");
  const [searchQuery, setSearchQuery] = useState("");
  const [parentFilter, setParentFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  useEffect(() => {
    setPage(1);
  }, [activeTab, searchQuery, parentFilter, pageSize]);

  // Ledger ids are not shared across organizations; a leftover optimistic
  // value would otherwise sit on whatever row happens to collide.
  useEffect(() => {
    setOptimistic({});
    setSavingIds([]);
    setDetailLedger(null);
    setParentFilter("ALL");
  }, [selectedOrganization?.id]);

  const asArray = (v) => (Array.isArray(v) ? v : v ? [v] : []);
  const vendorParents = useMemo(
    () => new Set(asArray(config?.vendor_parents)),
    [config],
  );
  const customerParents = useMemo(
    () => new Set(asArray(config?.customer_parents)),
    [config],
  );

  // Flatten grouped ledgers into a single list with parent_name attached
  const flatLedgers = useMemo(() => {
    const grouped = ledgersData?.grouped_ledgers || {};
    const rows = [];
    Object.values(grouped).forEach((group) => {
      const name = group.parent_name || "";
      const isCustomer =
        customerParents.has(group.parent_id) || /debtor/i.test(name);
      const isVendor =
        vendorParents.has(group.parent_id) || /creditor/i.test(name);
      const tab = tabFor(name, isVendor, isCustomer);
      (group.ledgers || []).forEach((l) => {
        rows.push({
          ...l,
          ...(optimistic[l.id] || {}),
          parent_name: group.parent_name,
          parent_id: group.parent_id,
          tab,
          // Creditors win a tie: a group configured on both sides is a
          // purchase group as far as a bill is concerned.
          side: isVendor || !isCustomer ? "purchase" : "sales",
        });
      });
    });
    return rows.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  }, [ledgersData, optimistic, vendorParents, customerParents]);

  const parentList = useMemo(() => {
    const parents = new Map();
    flatLedgers.forEach((l) => {
      if (l.tab !== activeTab) return;
      const parent = parents.get(l.parent_id);
      if (parent) parent.count += 1;
      else parents.set(l.parent_id, { id: l.parent_id, name: l.parent_name, count: 1 });
    });
    return [...parents.values()].sort((a, b) =>
      (a.name || "").localeCompare(b.name || ""),
    );
  }, [flatLedgers, activeTab]);

  const stats = useMemo(() => {
    const grouped = ledgersData?.grouped_ledgers || {};
    const totalLedgers = ledgersData?.total_ledgers || flatLedgers.length;
    const totalParents = ledgersData?.total_parents || Object.keys(grouped).length;
    const withGst = flatLedgers.filter((l) => l.gst_in && l.gst_in.trim() !== "").length;
    return { totalLedgers, totalParents, withGst };
  }, [ledgersData, flatLedgers]);

  // Searched across every tab, so the tab counts show where a name is.
  const matches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return flatLedgers;
    return flatLedgers.filter(
      (l) =>
        l.name?.toLowerCase().includes(q) ||
        l.alias?.toLowerCase().includes(q) ||
        l.parent_name?.toLowerCase().includes(q) ||
        l.gst_in?.toLowerCase().includes(q) ||
        l.company?.toLowerCase().includes(q),
    );
  }, [flatLedgers, searchQuery]);

  const tabCounts = useMemo(() => {
    const counts = { vendors: 0, customers: 0, other: 0 };
    matches.forEach((l) => {
      counts[l.tab] += 1;
    });
    return counts;
  }, [matches]);

  const filtered = useMemo(
    () =>
      matches.filter(
        (l) =>
          l.tab === activeTab &&
          (parentFilter === "ALL" || l.parent_id === parentFilter),
      ),
    [matches, activeTab, parentFilter],
  );

  const paged = useMemo(() => {
    const startIdx = (page - 1) * pageSize;
    return filtered.slice(startIdx, startIdx + pageSize);
  }, [filtered, page, pageSize]);

  // Saves on the pick itself. The cell shows the new value straight away
  // and goes back to the old one if the save fails.
  const handleSetDefault = async (ledger, half, optionId, optionName) => {
    const patch =
      half === "ledger"
        ? { default_ledger_id: optionId, default_ledger_name: optionName }
        : { default_item_id: optionId, default_item_name: optionName };
    const before = optimistic[ledger.id];

    setOptimistic((prev) => ({
      ...prev,
      [ledger.id]: { ...prev[ledger.id], ...patch, default_source: "manual" },
    }));
    setSavingIds((prev) => [...prev, ledger.id]);

    try {
      await setDefaultMutation.mutateAsync({
        organizationId: selectedOrganization.id,
        ledgerId: ledger.id,
        ...(half === "ledger"
          ? { ledger_id: optionId }
          : { stock_item_id: optionId }),
      });
      // The response is already in the query cache.
      setOptimistic((prev) => {
        const { [ledger.id]: _done, ...rest } = prev;
        return rest;
      });
    } catch (err) {
      setOptimistic((prev) => {
        const next = { ...prev };
        if (before) next[ledger.id] = before;
        else delete next[ledger.id];
        return next;
      });
      globalToast.error(
        err?.data?.message ||
          err?.data?.detail ||
          err?.message ||
          "Failed to save default",
      );
    } finally {
      setSavingIds((prev) => prev.filter((id) => id !== ledger.id));
    }
  };

  const isPartyTab = activeTab !== "other";
  const showDetailColumn = isPartyTab && canSeePartyDetails;
  const isFiltered = Boolean(searchQuery.trim()) || parentFilter !== "ALL";
  const activeTabLabel = TABS.find((t) => t.id === activeTab).label.toLowerCase();

  if (!selectedOrganization?.id) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center">
        <div className="w-10 h-10 rounded-xl bg-slate-50 dark:bg-slate-900/60 ring-1 ring-slate-200 dark:ring-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center mb-2.5">
          <Icon icon="heroicons:building-office" className="text-lg" />
        </div>
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          No workspace selected
        </p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
          Please select an organization to view chart of accounts.
        </p>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col gap-3">
      {/* Page header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h1 className="text-base md:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Chart of accounts
          </h1>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Ledgers synced from Tally for{" "}
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              {selectedOrganization?.name}
            </span>
            .
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isLoading}
            className={btnNeutral}
          >
            <Icon icon="heroicons:arrow-path" className={`text-sm ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Compact stats */}
      <div className="grid grid-cols-3 gap-2 shrink-0">
        {[
          { label: "Total ledgers", value: stats.totalLedgers, icon: "heroicons:book-open" },
          { label: "Parent groups", value: stats.totalParents, icon: "heroicons:rectangle-group" },
          { label: "With GSTIN", value: stats.withGst, icon: "heroicons:identification" },
        ].map((s, i) => (
          <div
            key={i}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center gap-2"
          >
            <span className="shrink-0 w-7 h-7 inline-flex items-center justify-center rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 ring-1 ring-blue-100 dark:ring-blue-900/60">
              <Icon icon={s.icon} className="text-xs" />
            </span>
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                {s.label}
              </div>
              <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-white leading-none mt-0.5">
                {isLoading ? "—" : s.value}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Table card — the only thing on the page that scrolls */}
      <div className="flex-1 min-h-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden flex flex-col">
        {/* Tabs */}
        <div className="px-3 md:px-4 pt-2.5 shrink-0 overflow-x-auto">
          <div
            role="tablist"
            aria-label="Ledger type"
            className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg"
          >
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    setActiveTab(tab.id);
                    // A parent group belongs to one tab only.
                    setParentFilter("ALL");
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 h-7 text-[11px] font-semibold rounded-md transition-all cursor-pointer whitespace-nowrap ${
                    isActive
                      ? "bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-400 ring-1 ring-blue-100 dark:ring-blue-900/60 shadow-sm"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-slate-800/40"
                  }`}
                >
                  <Icon icon={tab.icon} className="text-xs" />
                  {tab.label}
                  <span className="font-mono tabular-nums opacity-70">
                    {isLoading ? "" : tabCounts[tab.id]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Toolbar */}
        <div className="px-3 md:px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-2 shrink-0">
          <div className="relative w-full md:max-w-xs">
            <Icon icon="heroicons:magnifying-glass" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by ledger, alias, parent, GSTIN…"
              className={CONTROL_SEARCH}
            />
          </div>

          {parentList.length > 1 && (
            <div className="relative">
              <Icon icon="heroicons:funnel" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none" />
              <select
                value={parentFilter}
                onChange={(e) => setParentFilter(e.target.value)}
                className={`${CONTROL_SEARCH} pr-8 cursor-pointer appearance-none md:max-w-xs`}
              >
                <option value="ALL">All parent groups ({parentList.length})</option>
                {parentList.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.count})
                  </option>
                ))}
              </select>
              <Icon icon="heroicons:chevron-down" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none" />
            </div>
          )}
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
              <p className="text-xs font-semibold text-slate-900 dark:text-white">Failed to load ledgers</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 mb-3">
                {error?.message || "An error occurred while fetching ledgers."}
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
                  <th className={thBase}>Ledger</th>
                  <th className={`${thBase} hidden md:table-cell`}>Parent group</th>
                  {/* The two editable columns sit next to the party they
                      belong to; the descriptive columns were pushed one
                      breakpoint right to make room. */}
                  {isPartyTab && (
                    <>
                      <th className={`${thBase} w-[13rem]`}>Default ledger</th>
                      <th className={`${thBase} hidden md:table-cell w-[13rem]`}>Default item</th>
                    </>
                  )}
                  {showDetailColumn && <th className={thBase}>Bank &amp; contact</th>}
                  {/* Correction 28 */}
                  <th className={`${thBase} hidden lg:table-cell ltr:text-right rtl:text-left`}>
                    Vouchers
                  </th>
                  <th className={`${thBase} hidden xl:table-cell`}>GSTIN</th>
                  <th className={`${thBase} hidden 2xl:table-cell`}>Expense ledger</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paged.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-10 text-center">
                      <div className="w-10 h-10 rounded-xl bg-slate-50 dark:bg-slate-900/60 ring-1 ring-slate-200 dark:ring-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center mx-auto mb-2.5">
                        <Icon
                          icon={isFiltered ? "heroicons:magnifying-glass" : "heroicons:book-open"}
                          className="text-lg"
                        />
                      </div>
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {isFiltered ? `No ${activeTabLabel} match your filters` : `No ${activeTabLabel} yet`}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        {isFiltered
                          ? "Try a different keyword, or check the other tabs."
                          : "Sync from Tally to populate the chart of accounts."}
                      </p>
                    </td>
                  </tr>
                ) : (
                  paged.map((ledger) => {
                    const showAlias = ledger.alias && ledger.alias !== "0";
                    const saving = savingIds.includes(ledger.id);
                    const ledgerOptions =
                      ledger.side === "sales" ? salesOptions : purchaseOptions;
                    return (
                      <tr
                        key={ledger.id}
                        className="group hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className={`${tdBase} max-w-[16rem]`}>
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="shrink-0 w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 ring-1 ring-blue-100 dark:ring-blue-900/60 flex items-center justify-center">
                              <Icon icon="heroicons:book-open" className="text-sm" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                {ledger.name}
                              </div>
                              {showAlias && (
                                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                  Alias: <span className="font-mono">{ledger.alias}</span>
                                </div>
                              )}
                              <div className="md:hidden text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                {ledger.parent_name}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className={`${tdBase} hidden md:table-cell`}>
                          <span className="inline-flex items-center px-1.5 py-0.5 text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-md ring-1 ring-slate-200 dark:ring-slate-700">
                            {ledger.parent_name}
                          </span>
                        </td>
                        {isPartyTab && (
                          <>
                            <td className={`${tdBase} align-middle`}>
                              <div className="flex items-center gap-1.5">
                                <div className="min-w-0 flex-1">
                                  <DefaultPicker
                                    options={ledgerOptions}
                                    value={ledger.default_ledger_id}
                                    valueName={ledger.default_ledger_name}
                                    loading={ledgerOptionsLoading}
                                    saving={saving}
                                    placeholder="Set ledger"
                                    onPick={(next) =>
                                      handleSetDefault(
                                        ledger,
                                        "ledger",
                                        next,
                                        ledgerOptions.find((o) => o.value === next)
                                          ?.label || null,
                                      )
                                    }
                                  />
                                </div>
                                {ledger.default_source === "learned" && (
                                  <span className="shrink-0 inline-flex items-center gap-0.5 px-1 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 ring-1 ring-slate-200 dark:ring-slate-700">
                                    <Icon icon="heroicons:sparkles" className="text-[10px]" />
                                    Auto
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className={`${tdBase} hidden md:table-cell align-middle`}>
                              <DefaultPicker
                                options={itemOptions}
                                value={ledger.default_item_id}
                                valueName={ledger.default_item_name}
                                loading={mastersLoading}
                                saving={saving}
                                placeholder="Set item"
                                onPick={(next) =>
                                  handleSetDefault(
                                    ledger,
                                    "item",
                                    next,
                                    itemOptions.find((o) => o.value === next)
                                      ?.label || null,
                                  )
                                }
                              />
                            </td>
                          </>
                        )}
                        {showDetailColumn && (
                          <td className={`${tdBase} whitespace-nowrap`}>
                            {partyDetailsLoading || partyDetailsError ? (
                              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                                {partyDetailsError ? "Could not load" : "Loading…"}
                              </span>
                            ) : (
                              <PartyDetailCell
                                detail={partyDetails?.details?.[ledger.id]}
                                onOpen={() => setDetailLedger(ledger)}
                              />
                            )}
                          </td>
                        )}
                        {/* Correction 28: how many vouchers have gone
                            through this ledger, counted once per
                            voucher however many lines touched it. */}
                        <td className={`${tdBase} hidden lg:table-cell ltr:text-right rtl:text-left`}>
                          {ledger.voucher_count > 0 ? (
                            <span className="text-xs font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                              {ledger.voucher_count}
                            </span>
                          ) : (
                            <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">0</span>
                          )}
                        </td>
                        <td className={`${tdBase} hidden xl:table-cell`}>
                          {ledger.gst_in && ledger.gst_in.trim() !== "" ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-700 dark:text-slate-300">
                              <Icon icon="heroicons:identification" className="text-xs text-slate-400" />
                              {ledger.gst_in}
                            </span>
                          ) : (
                            <span className="text-[10px] italic text-slate-400 dark:text-slate-500">
                              Not provided
                            </span>
                          )}
                        </td>
                        <td className={`${tdBase} hidden 2xl:table-cell`}>
                          {ledger.is_expense_ledger ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-100 dark:ring-emerald-900/60">
                              <Icon icon="heroicons:check" className="text-[11px]" />
                              Yes
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400 dark:text-slate-500">—</span>
                          )}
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
        {!isLoading && !error && filtered.length > 0 && (
          <TablePagination
            page={page}
            pageSize={pageSize}
            total={filtered.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            pageSizeOptions={[10, 15, 25, 50, 100]}
          />
        )}
      </div>

      {detailLedger && (
        <PartyDetailsModal
          key={detailLedger.id}
          organizationId={selectedOrganization.id}
          ledger={detailLedger}
          masked={partyDetails?.details?.[detailLedger.id]}
          onClose={() => setDetailLedger(null)}
        />
      )}
    </div>
  );
};

export default Ledgers;
