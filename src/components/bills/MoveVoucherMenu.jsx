import React, { useState } from "react";
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import { useSelector } from "react-redux";
import Icon from "@/components/ui/Icon";
import Modal from "@/components/ui/Modal";
import { BTN_SECONDARY } from "@/constants/ui";
import {
  MOVE_ICONS,
  MOVE_LABELS,
  moveCost,
  moveTargetsFor,
} from "@/constants/voucherMove";
import { toast } from "sonner";

/**
 * Correction 15: move a voucher from inside the voucher.
 *
 * Filing a bill under the wrong type is something you notice while
 * reading it, not while scanning the list — but until now the only way
 * out was to go back, find the row again and move it from there.
 *
 * The destination tables and the cost of a move come from
 * `constants/voucherMove`, the same ones the list reads, so the two
 * cannot disagree about which move drops line items.
 *
 * Disabled once the voucher has posted to Tally: moving it here would
 * leave the posted voucher standing in Tally with nothing on this side
 * to reconcile against — the same rule Trash already follows.
 */
const MoveVoucherMenu = ({
  billId,
  module = "tally",
  from,
  useMoveBills,
  onMoved,
  disabled = false,
  lockedReason = "Already synced to Tally — cannot be moved from here",
}) => {
  const { selectedOrganization } = useSelector((state) => state.auth);
  const [pending, setPending] = useState(null);
  const [moving, setMoving] = useState(false);

  // Called unconditionally: a page without a move hook still has to run
  // the same number of hooks on every render.
  const fallback = () => ({
    mutateAsync: async () => {
      throw new Error("This voucher type cannot be moved.");
    },
  });
  const { mutateAsync: moveBills } = (useMoveBills || fallback)();

  const labels = MOVE_LABELS[module] || MOVE_LABELS.zoho;
  const targets = moveTargetsFor(module, from);
  if (!targets.length) return null;

  const labelFor = (key) => labels[key] || key;
  const cost = pending ? moveCost(from, pending) : null;

  const confirmMove = async () => {
    if (!pending) return;
    setMoving(true);
    try {
      const result = await moveBills({
        organizationId: selectedOrganization?.id,
        from,
        to: pending,
        bill_ids: [billId],
      });
      // The server reports per-bill outcomes, and a move can complete
      // while leaving line items or the party mapping behind. Saying
      // only "moved" would call that a clean success.
      const failed = result?.failed_moves ?? 0;
      if (failed) {
        const why = result?.errors?.[0]?.error;
        toast.error(`Could not move this voucher${why ? `: ${why}` : "."}`);
      } else {
        toast.success(`Moved to ${labelFor(pending)}`);
        if (result?.warning) toast.warning(result.warning);
        onMoved?.(pending, result);
      }
    } catch (err) {
      toast.error(
        err?.response?.data?.message || err?.message || "Move failed",
      );
    } finally {
      setMoving(false);
      setPending(null);
    }
  };

  return (
    <>
      <Menu as="div" className="relative">
        <MenuButton
          type="button"
          disabled={disabled}
          title={disabled ? lockedReason : "Move this voucher to another type"}
          className={BTN_SECONDARY}
        >
          <Icon icon="heroicons:arrow-right-circle" className="text-sm" />
          Move to
          <Icon icon="heroicons:chevron-down" className="text-[10px] opacity-70" />
        </MenuButton>
        <MenuItems className="absolute right-0 mt-1 w-56 origin-top-right rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg dark:shadow-black/40 p-1 z-50 focus:outline-none">
          {targets.map((key) => (
            <MenuItem key={key}>
              {({ focus }) => (
                <button
                  type="button"
                  onClick={() => setPending(key)}
                  className={`w-full text-left px-2.5 py-1.5 text-xs font-medium flex items-center gap-2 rounded-md ${
                    focus ? "bg-slate-50 dark:bg-slate-800" : ""
                  } text-slate-900 dark:text-white`}
                >
                  <Icon
                    icon={MOVE_ICONS[key] || "heroicons:arrow-right-circle"}
                    className="text-sm text-blue-600 shrink-0"
                  />
                  <span className="min-w-0 truncate">Move to {labelFor(key)}</span>
                </button>
              )}
            </MenuItem>
          ))}
        </MenuItems>
      </Menu>

      <Modal
        activeModal={!!pending}
        onClose={() => (moving ? null : setPending(null))}
        title={pending ? `Move to ${labelFor(pending)}` : "Move voucher"}
        className="max-w-lg"
      >
        {pending && (
          <div className="space-y-3 p-1">
            <p className="text-xs text-slate-700 dark:text-slate-300">
              This voucher becomes a {labelFor(pending).toLowerCase()}. It
              leaves this list and opens under the new type.
            </p>
            {(cost?.dropsLines || cost?.dropsParty) && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50/60 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/60">
                <Icon
                  icon="heroicons:exclamation-triangle"
                  className="text-amber-600 dark:text-amber-500 text-base shrink-0 mt-0.5"
                />
                <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {cost.dropsLines && (
                    <div>
                      A {labelFor(pending).toLowerCase()} holds no line items,
                      so the lines and their ledger mapping will not be
                      carried over.
                    </div>
                  )}
                  {cost.dropsParty && (
                    <div className={cost.dropsLines ? "mt-1" : undefined}>
                      This moves the voucher to the other side of the ledger,
                      so the party will have to be picked again.
                    </div>
                  )}
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2.5 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setPending(null)}
                disabled={moving}
                className={BTN_SECONDARY}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmMove}
                disabled={moving}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                {moving ? "Moving…" : `Move to ${labelFor(pending)}`}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
};

export default MoveVoucherMenu;
