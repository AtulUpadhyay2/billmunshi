/**
 * The duplicate data the detail endpoint sends, in the shape
 * DuplicateDetectionModal reads.
 *
 * The two were written apart: the service stores `bill_id` / `bill_name`
 * per match, the modal expects `duplicate_bill_id` / `duplicate_bill_name`.
 */
export const duplicateDataFromBill = (bill) => {
  const matches = Array.isArray(bill?.duplicate_matched_bills)
    ? bill.duplicate_matched_bills
    : [];
  return {
    bill_name: bill?.bill_munshi_name,
    duplicate_count: matches.length,
    max_similarity: bill?.duplicate_score ?? 0,
    duplicate_bills: matches.map((match) => {
      const total = Number(match.total);
      return {
        duplicate_bill_id: match.bill_id,
        duplicate_bill_name: match.bill_name,
        status: match.status,
        invoice_number: match.invoice_number,
        vendor_name: match.vendor_name,
        total: Number.isFinite(total) ? total : match.total,
        date: match.date,
        similarity_score: match.similarity_score,
        match_reasons: match.match_reasons,
        file_url: match.file_url,
      };
    }),
  };
};
