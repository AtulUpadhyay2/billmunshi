import React, { useEffect, useState } from "react";
import Icon from "@/components/ui/Icon";
import Modal from "@/components/ui/Modal";
import DuplicateDetectionModal from "@/components/modals/DuplicateDetectionModal";
import { duplicateDataFromBill } from "@/utils/duplicateBills";
import { BADGE, BTN_PRIMARY, BTN_SECONDARY } from "@/constants/ui";

/**
 * Correction: the duplicate and not-this-organisation flags were only
 * visible in the bill list, so an operator who opened a voucher could
 * edit and verify it with nothing on screen to say either.
 *
 * On opening such a voucher the warning is now a dialog, which names the
 * bill it matches and why; Verify and Sync stay disabled until the
 * operator clicks Proceed. After that the warning stays as a chip beside
 * the bill ID, and the chip reopens the dialog.
 *
 * The choice is remembered per bill id for the life of the tab — moving
 * between bills keeps the answer, a reload asks again, so a warning can
 * never be dismissed permanently by accident.
 */
const proceeded = new Set();

/**
 * ``duplicate_matched_bills`` as DuplicateDetectionModal reads it. The
 * modal was written for the upload-time payload, which names the same
 * values under `duplicate_bill_id` / `duplicate_bill_name`.
 */

const Chip = ({ tone, icon, label, title, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    title={title}
    className={`${BADGE} cursor-pointer ${
      tone === "rose"
        ? "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
        : "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
    }`}
  >
    <Icon icon={icon} className="text-xs" />
    {label}
  </button>
);

/**
 * The warnings for one voucher.
 *
 * Returns `blocked` — true until the operator proceeds — plus the gate
 * dialog and the header chips to render.
 */
export function useBillWarnings(bill) {
  const billId = bill?.id;
  const [, bump] = useState(0);
  const [open, setOpen] = useState(() => !proceeded.has(bill?.id));
  const [matchesOpen, setMatchesOpen] = useState(false);

  // Next/Back swap the bill without remounting the page, so the dialog
  // has to be reset here rather than on mount.
  //
  // It used to reopen unconditionally, which re-asked about a bill the
  // operator had already proceeded on every single time they came back
  // to it — walk Next then Back and the same dialog is in the way
  // again, over a chip that is already saying the same thing. The
  // answer is remembered for the tab; honour it.
  useEffect(() => {
    setOpen(!proceeded.has(billId));
    setMatchesOpen(false);
  }, [billId]);

  const matches = Array.isArray(bill?.duplicate_matched_bills)
    ? bill.duplicate_matched_bills
    : [];
  const isDuplicate = bill?.is_duplicate === true && matches.length > 0;
  const notOurOrg = bill?.bill_belong_your_org === false;
  const hasWarning = Boolean(billId) && (isDuplicate || notOurOrg);
  const acknowledged = !billId || proceeded.has(billId);
  const blocked = hasWarning && !acknowledged;

  const proceed = () => {
    if (billId) proceeded.add(billId);
    setOpen(false);
    bump((n) => n + 1);
  };

  const best = matches[0] || {};
  const score = bill?.duplicate_score ?? best.similarity_score;

  const warningChips = hasWarning ? (
    <>
      {isDuplicate && (
        <Chip
          tone="amber"
          icon="heroicons:document-duplicate"
          label={`Duplicate${score != null ? ` · ${score}%` : ""}`}
          title={best.bill_name ? `Matches ${best.bill_name}` : "Possible duplicate"}
          onClick={() => setOpen(true)}
        />
      )}
      {notOurOrg && (
        <Chip
          tone="rose"
          icon="heroicons:building-office"
          label="Not this organisation"
          title={bill?.description || "Bill may belong to another organisation"}
          onClick={() => setOpen(true)}
        />
      )}
    </>
  ) : null;

  const warningGate = hasWarning ? (
    <>
      <Modal
        title="Check before you continue"
        activeModal={open}
        onClose={() => setOpen(false)}
        centered
        className="max-w-lg"
        footerContent={
          <>
            <button type="button" onClick={() => setOpen(false)} className={BTN_SECONDARY}>
              Close
            </button>
            {isDuplicate && (
              <button
                type="button"
                onClick={() => setMatchesOpen(true)}
                className={BTN_SECONDARY}
              >
                Match details
              </button>
            )}
            <button type="button" onClick={proceed} className={BTN_PRIMARY}>
              {isDuplicate ? "Proceed with duplicate" : "Proceed anyway"}
            </button>
          </>
        }
      >
        <div className="space-y-2">
          {isDuplicate && (
            <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2">
              <p className="text-[12px] font-semibold text-amber-900 dark:text-amber-300">
                Possible duplicate
              </p>
              <ul className="mt-1 space-y-1">
                {matches.map((m, i) => (
                  <li
                    key={m.bill_id || i}
                    className="flex items-baseline gap-2 text-[12px] text-amber-900/90 dark:text-amber-200/90"
                  >
                    <span className="font-mono font-semibold">{m.bill_name || "—"}</span>
                    <span className="font-mono tabular-nums">
                      {m.similarity_score}% match
                    </span>
                    {m.match_reasons?.length > 0 && (
                      <span className="min-w-0 truncate text-amber-700/80 dark:text-amber-300/70">
                        {m.match_reasons
                          .map((r) => r.replace(/_/g, " "))
                          .join(", ")}
                      </span>
                    )}
                    {m.file_url && (
                      <a
                        href={m.file_url}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 font-semibold text-blue-600 hover:underline dark:text-blue-400"
                      >
                        Open
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {notOurOrg && (
            <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 px-3 py-2">
              <p className="text-[12px] font-semibold text-rose-900 dark:text-rose-300">
                Bill may not belong to this organisation
              </p>
              {bill?.description && (
                <p className="mt-1 text-[12px] text-rose-800/90 dark:text-rose-200/90">
                  {bill.description}
                </p>
              )}
            </div>
          )}
        </div>
      </Modal>

      {isDuplicate && (
        <DuplicateDetectionModal
          isOpen={matchesOpen}
          onClose={() => setMatchesOpen(false)}
          duplicateData={duplicateDataFromBill(bill)}
        />
      )}
    </>
  ) : null;

  return { blocked, warningGate, warningChips };
}

export default useBillWarnings;
export { duplicateDataFromBill };
