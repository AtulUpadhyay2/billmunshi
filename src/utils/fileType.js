/**
 * Does this bill's file look like a PDF?
 *
 * The detail pages branch on this to choose between an <img> and a PDF
 * viewer, and to decide whether rotate/zoom controls apply.
 *
 * Deliberately loose: the stored URL is a signed media link whose path may
 * carry the extension anywhere, so a bare "pdf" anywhere in it counts. A
 * stricter check used to miss files the backend had stored without an
 * extension on the visible part of the path, and those rendered as a broken
 * image with no way to read the bill.
 */
export const isPdfUrl = (fileUrl) =>
  Boolean(
    fileUrl &&
      (fileUrl.toLowerCase().includes(".pdf") ||
        fileUrl.toLowerCase().includes("pdf")),
  );

export default isPdfUrl;
