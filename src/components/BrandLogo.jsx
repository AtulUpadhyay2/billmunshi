import React from "react";
import BrandMark, { BrandWordmark } from "@/components/BrandMark";

/**
 * The Billmunshi mark.
 *
 * Four SVG files used to carry this — logo.svg, logo-white.svg and two
 * "-c" variants — and all four were the DashCode template's "DC"
 * placeholder, so the product's own name never appeared in the header.
 * They also had to be swapped by hand on every theme change, and the
 * light and dark files had drifted apart.
 *
 * It now renders the mascot, shared with the landing page and the auth
 * screens through `BrandMark`, so there is one definition of the mark
 * and it follows the theme through `dark:` like everything else.
 *
 * `variant="mark"` drops the wordmark, for a collapsed sidebar or a
 * narrow header where there is no room for it.
 * `tone="light"` forces white text, for a dark panel that is dark in
 * both themes and so cannot rely on `dark:`.
 */
const BrandLogo = ({ variant = "full", tone = "auto", className = "" }) => {
  const wordmark =
    tone === "light"
      ? "text-white"
      : "text-slate-900 dark:text-white";

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <BrandMark className="shrink-0 h-8 w-8" />
      {variant === "full" && (
        <BrandWordmark className={`text-base tracking-tight ${wordmark}`} />
      )}
    </span>
  );
};

export default BrandLogo;
