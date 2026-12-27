import { useCallback, useEffect, useRef } from "react";

const EVENTS = ["pointerdown", "keydown", "click"];

/**
 * Tells whether a person has changed a voucher since it was last loaded or
 * saved.
 *
 * The voucher pages fill themselves in after loading: ledgers and items are
 * matched as each list arrives. Comparing the form with the saved bill would
 * count those as edits, so the comparison starts at the first click or key
 * press instead — whatever the page looked like then is "unchanged".
 *
 * ``buildPayload`` is what Verify would send, so anything Verify saves is
 * covered without listing fields here.
 *
 * Call ``reset`` whenever the form is refilled from the server.
 */
const useUnsavedEdits = (buildPayload) => {
  const buildRef = useRef(buildPayload);
  const baselineRef = useRef(null);

  useEffect(() => {
    buildRef.current = buildPayload;
  });

  useEffect(() => {
    // Capture phase on the document runs before any React handler, so the
    // form still holds the values from before this interaction.
    const mark = () => {
      if (baselineRef.current === null) {
        baselineRef.current = JSON.stringify(buildRef.current());
      }
    };
    EVENTS.forEach((name) => document.addEventListener(name, mark, true));
    return () =>
      EVENTS.forEach((name) => document.removeEventListener(name, mark, true));
  }, []);

  const reset = useCallback(() => {
    baselineRef.current = null;
  }, []);

  const hasEdits = useCallback(
    () =>
      baselineRef.current !== null &&
      baselineRef.current !== JSON.stringify(buildRef.current()),
    [],
  );

  return { hasEdits, reset };
};

export default useUnsavedEdits;
