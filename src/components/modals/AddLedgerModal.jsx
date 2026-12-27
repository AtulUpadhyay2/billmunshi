import React, { useState, useEffect, useId } from "react";
import { Icon } from "@iconify/react";
import { toast } from "sonner";
import Modal from "@/components/ui/Modal";
import {
  refreshLedgerPickers,
  useQuickCreateLedger,
} from "@/services/tally/tallyQuickCreateService";
import ParentLedgerField from "@/components/tally/ParentLedgerField";
import { useSelector } from "react-redux";
import { useQueryClient } from "@tanstack/react-query";
import { BTN_PRIMARY, BTN_SECONDARY, CONTROL } from "@/constants/ui";

/**
 * AddLedgerModal — creates a Purchase / Expense ledger (i.e., anything
 * that's not a vendor). Same shape as ``AddVendorModal`` without the
 * GSTIN field and with an Expense-friendly default parent.
 *
 * ``defaultParent`` prop lets the caller override the placeholder
 * (e.g. "Purchase Accounts" from a Purchase Voucher context).
 */

/** Field label in a dialog body — see the note in `AddVendorModal`. */
const LABEL =
  "block mb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] " +
  "text-slate-500 dark:text-slate-400";

const AddLedgerModal = ({
  isOpen,
  onClose,
  onCreated,
  defaultParent = "Indirect Expenses",
  title = "Add New Ledger",
}) => {
  const { selectedOrganization } = useSelector((state) => state.auth);
  const orgId = selectedOrganization?.id;

  const [name, setName] = useState("");
  const [parentName, setParentName] = useState(defaultParent);
  const [submitting, setSubmitting] = useState(false);

  // The submit button sits in the dialog footer, outside the <form>, and
  // reaches it by id. Generated so two mounted copies can't collide.
  const formId = useId();

  const create = useQuickCreateLedger();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isOpen) {
      setName("");
      setParentName(defaultParent);
      setSubmitting(false);
    }
  }, [isOpen, defaultParent]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    try {
      const ledger = await create.mutateAsync({
        organizationId: orgId,
        name: name.trim(),
        parent_ledger_name: parentName || defaultParent,
      });
      toast.success("Ledger created — awaiting Tally sync");
      onCreated?.(ledger);
      onClose?.();
    } catch (err) {
      // Already there: select that one rather than stop at "already exists".
      const existing = err?.data?.existing_ledger;
      if (err?.data?.error === "DUPLICATE_LEDGER" && existing?.id) {
        toast.info(`"${existing.name}" already exists — using the existing ledger`);
        await refreshLedgerPickers(queryClient, orgId);
        onCreated?.(existing);
        onClose?.();
        return;
      }
      toast.error(err?.data?.message || err?.message || "Failed to create ledger");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={title}
      activeModal={isOpen}
      onClose={submitting ? () => {} : onClose}
      className="max-w-md"
      footerContent={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className={BTN_SECONDARY}
          >
            Cancel
          </button>
          <button
            type="submit"
            form={formId}
            disabled={!name.trim() || submitting}
            className={BTN_PRIMARY}
          >
            {submitting ? (
              <>
                <Icon icon="heroicons:arrow-path" className="text-base animate-spin" />
                Creating…
              </>
            ) : (
              <>
                <Icon icon="heroicons:plus" className="text-sm" />
                Create Ledger
              </>
            )}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={LABEL} htmlFor={`${formId}-name`}>
              Ledger Name
              <span aria-hidden="true" className="ml-0.5 text-rose-500 dark:text-rose-400">
                *
              </span>
              <span className="sr-only"> (required)</span>
            </label>
            <input
              id={`${formId}-name`}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Freight Charges"
              className={CONTROL}
              autoFocus
            />
          </div>

          <ParentLedgerField
            organizationId={orgId}
            enabled={isOpen}
            defaultParent={defaultParent}
            value={parentName}
            onChange={setParentName}
            labelClassName={LABEL}
          />
        </div>

        {/* A footnote, not a tinted panel: the same sentence on every open
            should not outweigh the two fields above it. */}
        <p className="flex items-start gap-1.5 border-t border-slate-200 dark:border-slate-800 pt-3 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          <Icon
            icon="heroicons:information-circle"
            className="mt-px shrink-0 text-sm text-slate-400 dark:text-slate-500"
          />
          <span>
            Created now; Tally imports it before the next bill sync.
          </span>
        </p>
      </form>
    </Modal>
  );
};

export default AddLedgerModal;
