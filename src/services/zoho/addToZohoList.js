/**
 * Show a freshly created row in a cached list straight away.
 *
 * A dropdown finds the label of its selection in its options, so a row
 * that is selected before the list has it looks like an empty box. The
 * full lists are loaded page by page, so waiting for the reload instead
 * would hold the dialog open for as long as that takes.
 */
export const addToZohoList = (queryClient, queryKey, row) =>
  queryClient.setQueryData(queryKey, (old) =>
    old?.results && !old.results.some((r) => r.id === row.id)
      ? { ...old, results: [row, ...old.results] }
      : old,
  );
