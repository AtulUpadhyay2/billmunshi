/**
 * Telling a CGST ledger from an IGST one, by name.
 *
 * In December 2026 the client asked for a single "GST parent ledger"
 * group in place of the three they had. The server honours that, so
 * `parent_type=gst_parents` now returns every GST ledger in one list
 * and the CGST, SGST and IGST pickers are all filled from it. Nothing
 * stopped an operator putting an IGST amount on a ledger named "CGST
 * (Input)", and the voucher then posts the tax to the wrong account.
 *
 * The group can no longer tell them apart, so the name has to. Names
 * are not a contract — an organisation may well call its IGST account
 * "Integrated Tax" — so this never removes an option and never blocks
 * a save. It puts the ledgers whose name matches the head first, and
 * says so when a pick plainly contradicts the head it is filed under.
 */

const HEADS = ["igst", "cgst", "sgst"];

/**
 * Which GST head a ledger name announces, or null when it announces
 * none. IGST is tested first: "IGST" contains neither "CGST" nor
 * "SGST", but testing in the other order would still be a trap for
 * anyone adding a head later.
 */
export const gstHeadOf = (name) => {
  const text = String(name || "").toLowerCase();
  return HEADS.find((head) => text.includes(head)) || null;
};

/**
 * The same options, with the ones named for *taxType* first. A stable
 * partition, not a sort: within each half the server's order — which
 * is the operator's own ledger order in Tally — is kept.
 */
export const headFirst = (options, taxType) => {
  const head = String(taxType || "").toLowerCase();
  if (!head || !Array.isArray(options) || options.length < 2) return options;

  const matching = [];
  const rest = [];
  options.forEach((option) => {
    const name = typeof option === "string" ? option : option?.name;
    (gstHeadOf(name) === head ? matching : rest).push(option);
  });
  // Nothing matched: leave the list exactly as it came, so an
  // organisation whose ledgers are named some other way sees no change.
  return matching.length ? matching.concat(rest) : options;
};

/**
 * A sentence for a pick that contradicts its head, or null. Only when
 * the name names a *different* head — a ledger that names none at all
 * is not evidence of anything.
 */
export const headMismatch = (options, selectedId, taxType) => {
  const head = String(taxType || "").toLowerCase();
  if (!head || !selectedId || !Array.isArray(options)) return null;

  const picked = options.find((option) => option?.id === selectedId);
  const named = gstHeadOf(picked?.name);
  if (!named || named === head) return null;
  return `${picked.name} looks like a ${named.toUpperCase()} ledger`;
};
