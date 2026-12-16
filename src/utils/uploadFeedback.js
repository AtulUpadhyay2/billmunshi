import { globalToast } from "@/utils/toast";
import { extractErrorData, extractErrorMessage } from "@/utils/apiErrorHandler";

/**
 * Toast helpers for bill uploads.
 *
 * The API screens every file and reports the ones it refused under
 * `rejected_files`. Without handling that explicitly the user gets a plain
 * success toast and silently ends up with fewer bills than they selected —
 * which is exactly the confusion the screening was meant to remove.
 *
 * A refused file is stored and moved to Trash rather than thrown away, so the
 * wording sends the user there: screening is a judgement, and a poor scan read
 * as "not a bill" must still be recoverable.
 *
 * Two shapes to handle:
 *   - some files rejected  -> HTTP 201, `rejected_files` alongside the bills
 *   - every file rejected  -> HTTP 400, `rejected_files` in the error body
 */

// Client Correction 53 asked for upload popups to stay well past sonner's
// 4s default and always carry a "N uploaded · N failed" count. That is
// right for anything the operator has to READ and act on — a rejection, a
// duplicate, a partial failure.
//
// It is wrong for a clean success. "1 file uploaded · 0 files failed" is
// read at a glance, and at 19s the toast parks on top of the Refresh and
// Upload buttons in the top-right. Worse, sonner pauses its timer while
// the pointer is over the toast — so reaching for those buttons holds it
// open indefinitely and it reads as stuck.
//
// Long duration stays where there is something to read; a clean success
// gets out of the way.
const UPLOAD_TOAST_DURATION = 19000;
const UPLOAD_TOAST_DURATION_CLEAN = 4500;

const plural = (n) => `${n} file${n === 1 ? "" : "s"}`;

const countSummary = (uploaded, failed) =>
  `${plural(uploaded)} uploaded · ${plural(failed)} failed`;

const describe = (rejected) =>
  rejected.length === 1
    ? rejected[0].message
    : `${rejected.length} files were not bills and were moved to Trash: ` +
      rejected.map((r) => r.file).join(", ");

/**
 * Report a successful upload response, downgrading to a warning when some
 * files were refused. Returns true if anything was actually created.
 */
export const notifyUploadResult = (result, successMessage) => {
  const rejected = result?.rejected_files || [];
  const warnings = result?.upload_warnings || [];
  // API returns `bills_created` or (older shape) an array of bills.
  const created =
    result?.bills_created ??
    (Array.isArray(result?.bills) ? result.bills.length : undefined);

  // Classify warnings so we can speak to the user in their language, not
  // in DRF/warning-type jargon. Two shapes come from the backend:
  //   - exact-duplicate (SHA-256 hash match)   -> warning_type === "exact_duplicate"
  //   - filename / size similarity heuristic   -> no warning_type; has `warning` + `existing_bills`
  const isExactDup = (w) => w?.warning_type === "exact_duplicate";
  const isMaybeDup = (w) =>
    !!w &&
    !isExactDup(w) &&
    (Array.isArray(w.existing_bills) || typeof w.warning === "string");
  const exactDupCount = warnings.filter(isExactDup).length;
  const maybeDupCount = warnings.filter(isMaybeDup).length;

  // All files rejected upfront — hard error.
  if (rejected.length && created === 0) {
    globalToast.error(describe(rejected), {
      description: countSummary(0, rejected.length + exactDupCount),
      duration: UPLOAD_TOAST_DURATION,
    });
    return false;
  }

  // Counted per FILE, not per bill — a multi-bill PDF creates several bills
  // from one file. `files_uploaded` = files that passed screening (exact
  // duplicates included, but those were skipped, so they count as failed).
  const filesRejected = result?.files_rejected ?? rejected.length;
  const filesAccepted = result?.files_uploaded;
  // Nothing refused, nothing duplicated, nothing to read twice.
  const cleanRun =
    filesRejected === 0 && exactDupCount === 0 && maybeDupCount === 0;
  const summaryDuration = cleanRun
    ? UPLOAD_TOAST_DURATION_CLEAN
    : UPLOAD_TOAST_DURATION;

  const summaryOptions =
    typeof filesAccepted === "number"
      ? {
          description: countSummary(
            Math.max(filesAccepted - exactDupCount, 0),
            filesRejected + exactDupCount,
          ),
          duration: summaryDuration,
        }
      : { duration: summaryDuration };

  const firstExactName = warnings.find(isExactDup)?.existing_bill_name;
  const firstMaybeName =
    warnings.find(isMaybeDup)?.existing_bills?.[0]?.bill_name;

  const dedupMessage = () => {
    // All warnings are hard dedup (hash) — no new rows.
    if (exactDupCount && !maybeDupCount) {
      return exactDupCount === 1
        ? `Already uploaded${
            firstExactName ? ` as ${firstExactName}` : ""
          } — nothing added.`
        : `${exactDupCount} files were already uploaded — nothing added.`;
    }
    // All warnings are soft dedup (filename/size look-alike).
    if (maybeDupCount && !exactDupCount) {
      return maybeDupCount === 1
        ? `Looks like a duplicate${
            firstMaybeName ? ` of ${firstMaybeName}` : ""
          } — check it before analysing.`
        : `${maybeDupCount} files look like duplicates — check them before analysing.`;
    }
    // Mixed — some hash-dedup, some soft.
    return `${warnings.length} files match existing bills — check them before analysing.`;
  };

  // Nothing new was created. Give a specific, human reason instead of
  // the previous cryptic message the client called out as confusing.
  if (created === 0) {
    if (warnings.length) {
      globalToast.warning(dedupMessage(), summaryOptions);
    } else {
      // Server accepted the request but saved nothing and gave no reason
      // — almost always a race with the hash-dedup path.
      globalToast.warning(
        "This bill is already uploaded — nothing added.",
        summaryOptions,
      );
    }
    return false;
  }

  if (rejected.length) {
    globalToast.warning(describe(rejected), summaryOptions);
    return true;
  }
  if (warnings.length) {
    // Some created, some just soft-flagged. Success + a helpful hint.
    globalToast.success(successMessage, summaryOptions);
    globalToast.info(dedupMessage(), { duration: UPLOAD_TOAST_DURATION });
    return true;
  }
  globalToast.success(successMessage, summaryOptions);
  return true;
};

/** Report a failed upload, preferring the screening explanation when present. */
/* The two refusals that are not the operator's mistake: the plan is out
   of bills, or it has lapsed. Neither is fixed by trying again, so the
   toast carries the way out instead of just the bad news. */
const BILLING_REFUSALS = new Set(["BILL_QUOTA_EXCEEDED", "SUBSCRIPTION_INACTIVE"]);

export const notifyUploadError = (err, fallbackMessage) => {
  const data = extractErrorData(err);
  const rejected = data?.rejected_files || [];

  if (BILLING_REFUSALS.has(data?.error_code)) {
    globalToast.error(data.message || data.detail || fallbackMessage, {
      duration: UPLOAD_TOAST_DURATION,
      action: {
        label: "See plans",
        onClick: () => {
          window.location.href = data?.details?.upgrade_url || "/settings/billing";
        },
      },
    });
    return;
  }

  if (rejected.length) {
    globalToast.error(describe(rejected), {
      description: countSummary(0, data?.files_rejected ?? rejected.length),
      duration: UPLOAD_TOAST_DURATION,
    });
    return;
  }
  globalToast.error(
    extractErrorMessage(err, fallbackMessage),
    { duration: UPLOAD_TOAST_DURATION },
  );
};
