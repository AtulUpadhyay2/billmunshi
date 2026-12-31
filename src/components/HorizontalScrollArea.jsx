import { useCallback, useEffect, useRef, useState } from "react";

/**
 * A horizontally scrolling area that admits it scrolls.
 *
 * macOS hides overlay scrollbars until something is already scrolling,
 * so a table wider than its pane looks exactly like a table that ends
 * at the pane. On a 1512-wide MacBook the line-items table ended, to
 * the eye, at DISCOUNT — hiding AMOUNT, the required GST % and the row
 * actions behind that silence. At 1366 it hid UNIT as well.
 *
 * The fades are the whole fix: one appears on whichever side still has
 * content and goes when that side runs out. No text, because a line of
 * help on every bill is its own kind of noise.
 */
export default function HorizontalScrollArea({
  className = "",
  children,
  ...rest
}) {
  const ref = useRef(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setEdges({
      left: el.scrollLeft > 1,
      right: max > 1 && el.scrollLeft < max - 1,
    });
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    measure();
    // The table's width changes with its own content — a column
    // appearing when Inventory is switched on, a long description
    // wrapping — not only with the window.
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    for (const child of el.children) observer.observe(child);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [measure, children]);

  return (
    <div className="relative">
      <div ref={ref} onScroll={measure} className={className} {...rest}>
        {children}
      </div>
      {edges.left && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-white dark:from-slate-900 to-transparent"
        />
      )}
      {edges.right && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-white dark:from-slate-900 to-transparent"
        />
      )}
    </div>
  );
}
