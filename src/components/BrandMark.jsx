import React from "react";

/**
 * The Billmunshi mascot.
 *
 * Two files, not one: the artwork ships with a warm halo for light
 * grounds and a navy halo for dark ones, and a raster cannot recolour
 * itself through `dark:` the way an icon font can. Both are rendered and
 * one is hidden, so the swap happens in CSS with no flash and no JS —
 * and it works on the landing page, the auth screens and inside the app
 * without each of them re-deciding which file to point at.
 *
 * Decorative by default: the mark is always next to the wordmark, so a
 * second reading of the name helps nobody. Pass an `alt` where it stands
 * alone.
 */
const BrandMark = ({ className = "", alt = "" }) => {
  const common = `${className} select-none object-contain`;
  return (
    <>
      <img
        src="/brand/mark-light-256.png"
        alt={alt}
        aria-hidden={alt ? undefined : "true"}
        className={`${common} dark:hidden`}
        width="256"
        height="256"
        decoding="async"
      />
      <img
        src="/brand/mark-dark-256.png"
        alt={alt}
        aria-hidden={alt ? undefined : "true"}
        className={`${common} hidden dark:block`}
        width="256"
        height="256"
        decoding="async"
      />
    </>
  );
};


/**
 * The wordmark, set the way the logo sets it: one word, "Bill" at full
 * weight and "munshi" lighter. Written as two spans rather than one
 * string so the two weights hold wherever it is used, and with no space
 * between them — the brand is "Billmunshi".
 *
 * `lighter` is 60% of whatever colour it inherits, which keeps the
 * contrast ratio high on both the white and the near-black grounds the
 * mark sits on.
 */
export const BrandWordmark = ({ className = "" }) => (
  <span className={`whitespace-nowrap ${className}`}>
    <span className="font-bold">Bill</span>
    <span className="font-medium opacity-60">munshi</span>
  </span>
);

export default BrandMark;
