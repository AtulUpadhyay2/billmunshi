import React from "react";
import Icon from "@/components/ui/Icon";

/**
 * Corrections 6 and 8: the voucher's warnings, moved off the party.
 *
 * They used to sit directly under the party picker, where they pushed
 * the bill down the page and read as an accusation about the name the
 * operator had just chosen. The column beside the totals was empty on
 * every voucher, so they live there now — still in sight, out of the
 * way, and nothing is lost.
 *
 * Renders nothing at all when there is nothing to say, so the column
 * stays empty rather than holding a box with a dash in it.
 *
 * The GSTIN check is the one Correction 10 added: it is what surfaced
 * bills billed to a different company entirely. It used to split into
 * two messages, the second of which told the operator the number
 * failed its own check digit. The client asked for that sentence gone:
 * a failed check digit is a mis-read, and reading it back at them is
 * not something they can act on. The mismatch itself is, so only that
 * is said.
 */
const VoucherNotices = ({ billGst, tallyGst, partyLabel = "party", source = "invoice" }) => {
  const read = (billGst || "").trim();
  const onFile = (tallyGst || "").trim();
  if (!read || !onFile) return null;
  if (read.toUpperCase() === onFile.toUpperCase()) return null;

  return (
    <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-[12px] text-rose-800 dark:text-rose-300">
      <Icon
        icon="heroicons:exclamation-triangle"
        className="text-base shrink-0 mt-0.5"
      />
      <div className="min-w-0">
        <div className="font-semibold">
          {`GSTIN from the ${source} doesn't match Tally`}
        </div>
        <div className="mt-0.5">
          Read from {source}: <span className="font-mono">{read}</span>
        </div>
        <div className="mt-0.5">
          Tally {partyLabel} GST: <span className="font-mono">{onFile}</span>
        </div>
      </div>
    </div>
  );
};

export default VoucherNotices;
