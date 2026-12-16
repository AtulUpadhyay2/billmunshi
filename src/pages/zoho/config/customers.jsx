import React from "react";
import ZohoSyncTable from "@/pages/_shared/ZohoSyncTable";
import { useGetCustomers, useSyncCustomers } from "@/services/zoho/zohoApiService";
import useDefaultAccountColumn from "./useDefaultAccountColumn";

const monoCell = (value) => (
  <span className="font-mono text-slate-700 dark:text-slate-300">{value || "—"}</span>
);

// This is the screen that edits the defaults, so it is the one that asks
// for them.
const useCustomersWithDefaults = (organizationId, options) =>
  useGetCustomers(organizationId, { ...options, withDefaults: true });

const Customers = () => {
  const defaultAccountColumn = useDefaultAccountColumn("customers");

  return (
    <ZohoSyncTable
      title="Customers"
      subtitle="Customer contacts synced from Zoho Books."
      icon="heroicons:user-group"
      itemLabel="customer"
      useGet={useCustomersWithDefaults}
      useSync={useSyncCustomers}
      columns={[
        { key: "contactId", label: "Contact ID", render: (r) => monoCell(r.contactId) },
        { key: "companyName", label: "Company" },
        defaultAccountColumn,
        {
          key: "gstNo",
          label: "GSTIN",
          render: (r) =>
            r.gstNo ? (
              monoCell(r.gstNo)
            ) : (
              <span className="text-xs italic text-slate-400 dark:text-slate-500">Not provided</span>
            ),
        },
        // Zoho picks IGST vs CGST+SGST on an invoice from the customer's
        // place of supply, so it belongs on the master, not just the voucher.
        {
          key: "place_of_supply",
          label: "Place of supply",
          render: (r) =>
            r.place_of_supply ? (
              monoCell(r.place_of_supply)
            ) : (
              <span className="text-xs italic text-slate-400 dark:text-slate-500">Not set</span>
            ),
        },
        { key: "created_at", label: "Created", format: "date" },
      ]}
      searchKeys={["contactId", "companyName", "gstNo", "place_of_supply"]}
    />
  );
};

export default Customers;
