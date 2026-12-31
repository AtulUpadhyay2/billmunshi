/**
 * Flatten the `grouped_ledgers` shape the Tally master endpoints return into
 * the flat option list every ledger dropdown on the detail pages expects.
 *
 * The endpoints answer with { grouped_ledgers: { <parent id>: { parent_name,
 * ledgers: [...] } } }. Each option carries its group's `parent_name` so the
 * dropdown can show which Tally group a ledger sits under.
 *
 * This was copied into 35 places across the five Tally detail pages, differing
 * only in the name of the accumulator and in which optional fields it copied.
 * Keeping one copy means a fix to the shape reaches every dropdown.
 */
const BASE_FIELDS = [
  "id",
  "name",
  "master_id",
  "alter_id",
  "opening_balance",
  "company",
];

export function flattenGroupedLedgers(data, options = {}) {
  const {
    withGstin = false,
    withPartyDefaults = false,
    dedupe = false,
    sources,
  } = options;

  const list = sources || [data];
  const out = [];
  const seen = dedupe ? new Set() : null;

  for (const source of list) {
    const groups = source?.grouped_ledgers;
    if (!groups) continue;

    Object.values(groups).forEach((group) => {
      if (!Array.isArray(group?.ledgers)) return;

      group.ledgers.forEach((ledger) => {
        if (seen) {
          if (seen.has(ledger.id)) return;
          seen.add(ledger.id);
        }

        const option = {};
        BASE_FIELDS.forEach((field) => {
          option[field] = ledger[field];
        });
        if (withGstin) option.gst_in = ledger.gst_in;
        option.parent_name = group.parent_name;
        if (withPartyDefaults) {
          // The ledger a party was last verified against, offered back as a
          // default on the next voucher for that party.
          option.default_ledger_id = ledger.default_ledger_id || null;
          option.default_ledger_name = ledger.default_ledger_name || null;
        }

        out.push(option);
      });
    });
  }

  return out;
}

export default flattenGroupedLedgers;
