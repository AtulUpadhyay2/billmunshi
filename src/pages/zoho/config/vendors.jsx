import React from "react";
import ZohoSyncTable from "@/pages/_shared/ZohoSyncTable";
import { useGetVendors, useSyncVendors } from "@/services/zoho/zohoApiService";
import useDefaultAccountColumn from "./useDefaultAccountColumn";

const monoCell = (value) => (
  <span className="font-mono text-slate-700 dark:text-slate-300">{value || "—"}</span>
);

// This is the screen that edits the defaults, so it is the one that asks
// for them.
const useVendorsWithDefaults = (organizationId, options) =>
  useGetVendors(organizationId, { ...options, withDefaults: true });

const Vendors = () => {
  const defaultAccountColumn = useDefaultAccountColumn("vendors");

  return (
    <ZohoSyncTable
      title="Vendors"
      subtitle="Vendor contacts synced from Zoho Books."
      icon="heroicons:building-storefront"
      itemLabel="vendor"
      useGet={useVendorsWithDefaults}
      useSync={useSyncVendors}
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
        { key: "created_at", label: "Created", format: "date" },
      ]}
      searchKeys={["contactId", "companyName", "gstNo"]}
    />
  );
};

export default Vendors;
