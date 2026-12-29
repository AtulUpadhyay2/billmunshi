import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/utils/apiClient';
import apiClient from '@/utils/apiClient';

const base = (organizationId) => `gst2a/org/${organizationId}`;

export const useGetGst2AImports = (organizationId, options = {}) =>
  useQuery({
    queryKey: ['gst2aImports', organizationId],
    queryFn: () => apiFetch(`${base(organizationId)}/imports/`, { method: 'GET' }),
    enabled: !!organizationId,
    ...options,
  });

export const useGetGst2AImport = ({ organizationId, importId }, options = {}) =>
  useQuery({
    queryKey: ['gst2aImport', organizationId, importId],
    queryFn: () =>
      apiFetch(`${base(organizationId)}/imports/${importId}/`, { method: 'GET' }),
    enabled: !!organizationId && !!importId,
    ...options,
  });

export const useGetGst2ARows = (
  { organizationId, importId, status, search } = {},
  options = {},
) =>
  useQuery({
    queryKey: ['gst2aRows', organizationId, importId || null, status || '', search || ''],
    queryFn: () => {
      const params = new URLSearchParams();
      if (importId) params.set('import_id', importId);
      if (status) params.set('status', status);
      if (search) params.set('search', search);
      const query = params.toString();
      return apiFetch(
        `${base(organizationId)}/rows/${query ? `?${query}` : ''}`,
        { method: 'GET' },
      );
    },
    enabled: !!organizationId,
    ...options,
  });

export const useUploadGst2AImport = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ organizationId, file }) => {
      const form = new FormData();
      form.append('file', file);
      const response = await apiClient.post(
        `${base(organizationId)}/imports/upload/`,
        form,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );
      return response.data;
    },
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['gst2aImports', variables.organizationId] });
      queryClient.invalidateQueries({ queryKey: ['gst2aRows', variables.organizationId] });
    },
  });
};

/** Put an uploaded report's rows into GST Transactions. */
export const useAnalyzeGst2AImport = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, importId }) =>
      apiFetch(`${base(organizationId)}/imports/${importId}/analyze/`, {
        method: 'POST',
      }),
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['gst2aImports', variables.organizationId] });
      queryClient.invalidateQueries({ queryKey: ['gst2aRows', variables.organizationId] });
    },
  });
};

export const useDeleteGst2AImport = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, importId }) =>
      apiFetch(`${base(organizationId)}/imports/${importId}/delete/`, {
        method: 'DELETE',
      }),
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['gst2aImports', variables.organizationId] });
      queryClient.invalidateQueries({ queryKey: ['gst2aRows', variables.organizationId] });
    },
  });
};

export const useUpdateGst2ARow = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, rowId, ...patch }) =>
      apiFetch(`${base(organizationId)}/rows/${rowId}/`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
        headers: { 'Content-Type': 'application/json' },
      }),
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['gst2aRows', variables.organizationId] });
    },
  });
};

/** Refresh everything a bulk action on 2A rows can change. */
const refreshAfterPosting = (queryClient, organizationId) =>
  // A 2A invoice posts as a Journal, Purchase or Payment voucher.
  [
    'gst2aRows', 'gst2aImports',
    'tallyExpenseBills', 'tallyVendorBills', 'tallyPaymentVouchers',
  ].forEach((list) =>
    queryClient.invalidateQueries({ queryKey: [list, organizationId] }),
  );

export const useCreateGst2AVouchers = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, rowIds }) =>
      apiFetch(`${base(organizationId)}/journal-entries/`, {
        method: 'POST',
        body: JSON.stringify({ row_ids: rowIds }),
        headers: { 'Content-Type': 'application/json' },
      }),
    onSuccess: (data, variables) =>
      refreshAfterPosting(queryClient, variables.organizationId),
  });
};

/** POST the selected row ids to one of the bulk endpoints. */
const useGst2ARowsAction = (action) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, rowIds }) =>
      apiFetch(`${base(organizationId)}/rows/${action}/`, {
        method: 'POST',
        body: JSON.stringify({ row_ids: rowIds }),
        headers: { 'Content-Type': 'application/json' },
      }),
    onSuccess: (data, variables) =>
      refreshAfterPosting(queryClient, variables.organizationId),
  });
};

export const useCheckGst2ARows = () => useGst2ARowsAction('save');
export const useSyncGst2ARows = () => useGst2ARowsAction('sync');
export const useUnqueueGst2ARows = () => useGst2ARowsAction('unqueue');
