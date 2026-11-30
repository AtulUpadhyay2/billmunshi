import React from "react";
import BillsList from "@/pages/_shared/BillsList";
import {
  useGetVendorBills,
  useUpdateVendorBill,
  useDeleteVendorBill,
  useUploadVendorBills,
  useAnalyzeVendorBill,
  useSyncVendorBill,
  useMoveVendorBills,
  useDownloadZohoVendorReport,

} from "@/services/zoho/zohoVendorBillService";
import { useZohoUploadTargets } from "@/services/zoho/useZohoUploadTargets";

const ZohoVendorBill = () => {
  return (
    <BillsList
      variant="vendor"
      module="zoho"
      useUploadTargets={useZohoUploadTargets}
      uploadTargetValue="vendor"
      copy={{
        title: "Vendor bills",
        subtitle: "Upload, analyse and post vendor bills directly to Zoho Books.",
        billLabel: "vendor bill",
        dateLabel: "Invoice date",
        moveTargetLabel: "Journal Entry",
        detailRoute: "/zoho/vendor-bill",
        uploadTitle: "Upload vendor bills",
      }}
      useGetBills={useGetVendorBills}
      useUpdateBill={useUpdateVendorBill}
      useDeleteBill={useDeleteVendorBill}
      useUploadBills={useUploadVendorBills}
      useAnalyzeBill={useAnalyzeVendorBill}
      useSyncBill={useSyncVendorBill}
      useMoveBills={useMoveVendorBills}
      useDownloadReport={useDownloadZohoVendorReport}
      moveFrom="vendor"
      moveTo="journal"
    />
  );
};

export default ZohoVendorBill;
