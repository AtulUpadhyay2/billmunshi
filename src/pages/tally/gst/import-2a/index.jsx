import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { Icon } from "@iconify/react";
import {
  useCreateGst2AVouchers,
  useDeleteGst2AImport,
  useGetGst2AImports,
  useGetGst2ARows,
  useUploadGst2AImport,
} from "@/services/tally/tallyGst2AService";
import FileType from "@/components/ui/FileType";
import { formatDayLabel } from "@/utils/dateInput";
import { globalToast } from "@/utils/toast";
import GstRowsGrid from "../GstRowsGrid";
import { btnNeutral, btnPrimary, tdBase, thBase } from "../ui";

// "Imported" is the server's word for a workbook whose vouchers are made; the
// Bank statements page calls the same step "Analysed".
const STATUS_LABELS = { Imported: "Analysed" };

const ImportGst2A = () => {
  const { selectedOrganization } = useSelector((state) => state.auth);
  const organizationId = selectedOrganization?.id;

  const fileInput = useRef(null);
  const [selectedImport, setSelectedImport] = useState(null);

  const { data: imports, isLoading: importsLoading } = useGetGst2AImports(organizationId);
  const { data: rows, isLoading: rowsLoading } = useGetGst2ARows(
    { organizationId, importId: selectedImport },
    { enabled: !!organizationId && !!selectedImport },
  );

  const uploadMutation = useUploadGst2AImport();
  const deleteMutation = useDeleteGst2AImport();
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

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto shrink-0">
        <table className="w-full">
          <thead className="bg-slate-50 dark:bg-slate-900/60">
            <tr>
              <th className={thBase}>File</th>
              <th className={thBase}>Type</th>
              <th className={thBase}>Uploaded on</th>
              <th className={thBase}>Uploaded by</th>
              <th className={thBase}>Invoices</th>
              <th className={thBase}>Rate lines</th>
              <th className={`${thBase} !whitespace-normal`}>Subtotal rows skipped</th>
              <th className={thBase}>Checksum</th>
              <th className={thBase}>Pending</th>
              <th className={thBase}>Status</th>
              <th className={thBase} />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {importsLoading && (
              <tr>
                <td className={tdBase} colSpan={11}>Loading...</td>
              </tr>
            )}
            {!importsLoading && importList.length === 0 && (
              <tr>
                <td className={tdBase} colSpan={11}>No 2A workbooks yet.</td>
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
                <td className={tdBase}>
                  <FileType name={item.original_name} />
                </td>
                <td className={tdBase}>
                  {formatDayLabel(
                    item.created_at,
                    { day: "2-digit", month: "2-digit", year: "numeric" },
                    "en-GB",
                  )}
                </td>
                <td className={tdBase}>
                  <span
                    className="block truncate max-w-[12rem]"
                    title={item.uploaded_by_name || undefined}
                  >
                    {item.uploaded_by_name || "—"}
                  </span>
                </td>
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
                  {STATUS_LABELS[item.status] || item.status}
                  {item.parse_error ? ` — ${item.parse_error}` : ""}
                </td>
                <td className={tdBase}>
                  <button
                    type="button"
                    className={btnNeutral}
                    disabled={item.status === "Imported"}
                    title={
                      item.status === "Imported"
                        ? "An analysed statement cannot be deleted"
                        : "Delete statement"
                    }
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
        <GstRowsGrid
          key={selectedImport}
          organizationId={organizationId}
          rows={rowList}
          isLoading={rowsLoading}
          emptyText="No rows in this workbook."
          heading={
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {pending.length} of {rowList.length} rate lines not yet posted.
            </p>
          }
          actions={
            <button
              type="button"
              className={btnNeutral}
              disabled={!pending.length || createMutation.isPending}
              onClick={handleCreate}
            >
              <Icon icon="heroicons:bolt" className="text-sm" />
              {createMutation.isPending ? "Working..." : "Analyze transactions"}
            </button>
          }
        />
      )}
    </div>
  );
};

export default ImportGst2A;
