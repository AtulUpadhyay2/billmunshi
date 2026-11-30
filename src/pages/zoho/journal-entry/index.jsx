import React from "react";
import BillsList from "@/pages/_shared/BillsList";
import {
  useGetZohoJournalBills,
  useUpdateZohoJournalBill,
  useDeleteZohoJournalBill,
  useUploadZohoJournalBills,
  useAnalyzeZohoJournalBill,
  useSyncZohoJournalBill,
  useMoveJournalBills,
  useDownloadZohoJournalReport,

} from "@/services/zoho/zohoJournalEntryService";
import { useZohoUploadTargets } from "@/services/zoho/useZohoUploadTargets";

const ZohoJournalEntry = () => {
  return (
    <BillsList
      variant="journal"
      module="zoho"
      useUploadTargets={useZohoUploadTargets}
      uploadTargetValue="journal"
      copy={{
        title: "Journal entries",
        subtitle: "Upload, analyse and post journal entries directly to Zoho Books.",
        billLabel: "journal entry",
        dateLabel: "Voucher date",
        moveTargetLabel: "Vendor Bill",
        detailRoute: "/zoho/journal-entry",
        uploadTitle: "Upload journal entries",
      }}
      useGetBills={useGetZohoJournalBills}
      useUpdateBill={useUpdateZohoJournalBill}
      useDeleteBill={useDeleteZohoJournalBill}
      useUploadBills={useUploadZohoJournalBills}
      useAnalyzeBill={useAnalyzeZohoJournalBill}
      useSyncBill={useSyncZohoJournalBill}
      useMoveBills={useMoveJournalBills}
      useDownloadReport={useDownloadZohoJournalReport}
      moveFrom="journal"
      moveTo="vendor"
    />
  );
};

export default ZohoJournalEntry;
