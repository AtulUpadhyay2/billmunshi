import React from "react";
import { Link } from "react-router-dom";

const VOUCHER_PATHS = {
  Purchase: "/tally/vendor-bill",
  Payment: "/tally/payment-voucher",
  Journal: "/tally/journal-entry",
};

/** The voucher a 2A row was posted as, or *empty* while it has none. */
const VoucherLink = ({ row, empty = "—" }) =>
  row.bill ? (
    <Link
      className="text-blue-600 dark:text-blue-400 font-semibold"
      to={`${VOUCHER_PATHS[row.voucher_type]}/${row.bill}`}
    >
      {row.bill_name}
    </Link>
  ) : (
    <span className="text-slate-400">{empty}</span>
  );

export default VoucherLink;
