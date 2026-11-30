import React from "react";
import BillsList from "@/pages/_shared/BillsList";
import {
  useGetTallyVendorBills,
  useUpdateTallyVendorBill,
  useDeleteTallyVendorBill,
  useUploadTallyVendorBills,
  useAnalyzeTallyVendorBill,
  useSyncTallyVendorBill,
  useMoveTallyVendorBills,
  useDownloadTallyVendorReport,

} from "@/services/tally/tallyVendorBillService";
import { useTallyUploadTargets } from "@/services/tally/useTallyUploadTargets";

const TallyVendorBill = () => {
  return (
    <BillsList
      variant="vendor"
      module="tally"
      useUploadTargets={useTallyUploadTargets}
      uploadTargetValue="vendor"
      copy={{
        title: "Purchase Vouchers",
        subtitle: "Create purchase voucher in Tally by BM automation.",
        billLabel: "purchase voucher",
        dateLabel: "Invoice date",
        moveTargetLabel: "Journal Entry",
        detailRoute: "/tally/vendor-bill",
        uploadTitle: "Upload purchase vouchers",
      }}
      useGetBills={useGetTallyVendorBills}
      useUpdateBill={useUpdateTallyVendorBill}
      useDeleteBill={useDeleteTallyVendorBill}
      useUploadBills={useUploadTallyVendorBills}
      useAnalyzeBill={useAnalyzeTallyVendorBill}
      useSyncBill={useSyncTallyVendorBill}
      useMoveBills={useMoveTallyVendorBills}
      useDownloadReport={useDownloadTallyVendorReport}
      moveFrom="vendor"
      moveTo="expense"
    />
  );
};

export default TallyVendorBill;
