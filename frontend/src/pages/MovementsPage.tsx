import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { inventoryApi } from '../api/endpoints';
import type { StockMovement } from '../api/types';

export function MovementsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [productId, setProductId] = useState('');
  const [movementType, setMovementType] =
    useState<StockMovement['movement_type']>('PURCHASE_IN');
  const [quantityDelta, setQuantityDelta] = useState('1');
  const [quantityAfter, setQuantityAfter] = useState('1');
  const [referenceId, setReferenceId] = useState('');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['stock-movements', search],
    queryFn: () =>
      inventoryApi.listMovements({ search: search.trim() || undefined }),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      inventoryApi.createMovement({
        product: Number(productId),
        movement_type: movementType,
        quantity_delta: Number(quantityDelta),
        quantity_after: Number(quantityAfter),
        reference_id: referenceId.trim() || undefined,
        reason: reason.trim() || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stock-movements'] });
      queryClient.invalidateQueries({ queryKey: ['low-stock-alerts'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setProductId('');
      setQuantityDelta('1');
      setQuantityAfter('1');
      setReferenceId('');
      setReason('');
      setFormError(null);
      setIsModalOpen(false);
    },
    onError: (err: unknown) => {
      const axiosErr = err as { response?: { data?: unknown }; message?: string };
      const detail = axiosErr?.response?.data
        ? JSON.stringify(axiosErr.response.data)
        : axiosErr?.message || 'Failed to record movement.';
      setFormError(detail);
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const pid = Number(productId);
    const delta = Number(quantityDelta);
    const after = Number(quantityAfter);

    if (!Number.isInteger(pid) || pid <= 0) {
      setFormError('Enter a valid numeric Product ID (not SKU).');
      return;
    }
    if (!Number.isInteger(delta) || delta === 0) {
      setFormError('Quantity Delta must be a non-zero integer (e.g. 2 or -1).');
      return;
    }
    if (!Number.isInteger(after) || after < 0) {
      setFormError('Quantity After must be 0 or greater.');
      return;
    }
    if (movementType === 'ADJUSTMENT' && !reason.trim()) {
      setFormError('Reason is required for ADJUSTMENT movements.');
      return;
    }

    setFormError(null);
    createMutation.mutate();
  };

  const rows = data?.results ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Stock Ledger</h1>
          <p className="text-sm text-slate-500">
            Audit inventory inflows, outflows, and adjustments.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setFormError(null);
            setIsModalOpen(true);
          }}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          + Record Movement
        </button>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <input
          type="search"
          placeholder="Search stock movements by SKU, name, or reference..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </div>

      {isLoading && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Loading stock ledger...
        </div>
      )}
      {isError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {(error as Error).message}
        </div>
      )}

      {!isLoading && !isError && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          {rows.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No stock movements recorded yet.
            </div>
          ) : (
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-medium">Product</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Delta</th>
                  <th className="px-4 py-3 font-medium">Qty After</th>
                  <th className="px-4 py-3 font-medium">Reference</th>
                  <th className="px-4 py-3 font-medium">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => {
                  const row = r as unknown as Record<string, unknown>;
                  return (
                    <tr key={String(row.id)}>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {String(row.product_sku ?? row.product ?? '—')}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {String(row.movement_type ?? '—')}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {String(row.quantity_delta ?? '—')}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {String(row.quantity_after ?? '—')}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {String(row.reference_id ?? '—')}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {String(row.reason ?? '—')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-slate-900">
              Record Stock Movement
            </h2>
            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Product ID (numeric PK) *
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Movement Type
                </label>
                <select
                  value={movementType}
                  onChange={(e) =>
                    setMovementType(
                      e.target.value as StockMovement['movement_type']
                    )
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="PURCHASE_IN">PURCHASE_IN</option>
                  <option value="SALE_OUT">SALE_OUT</option>
                  <option value="ADJUSTMENT">ADJUSTMENT</option>
                  <option value="RETURN">RETURN</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Quantity Delta *
                  </label>
                  <input
                    type="number"
                    required
                    value={quantityDelta}
                    onChange={(e) => setQuantityDelta(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Quantity After *
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={quantityAfter}
                    onChange={(e) => setQuantityAfter(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Reference ID
                </label>
                <input
                  type="text"
                  value={referenceId}
                  onChange={(e) => setReferenceId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Reason {movementType === 'ADJUSTMENT' ? '*' : ''}
                </label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {formError && (
                <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700 break-words">
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {createMutation.isPending ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}