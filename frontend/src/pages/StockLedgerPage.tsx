import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { catalogApi, inventoryApi } from '../api/endpoints';
import type { Product, StockMovement } from '../api/types';

export function StockLedgerPage() {
  const queryClient = useQueryClient();
  const [productId, setProductId] = useState<string>('');
  const [movementType, setMovementType] = useState<string>('IN');
  const [quantity, setQuantity] = useState<string>('1');
  const [note, setNote] = useState<string>('');

  const { data: movementsData, isLoading, isError, error } = useQuery({
    queryKey: ['stock-movements'],
    queryFn: () => inventoryApi.listMovements(),
  });

  const { data: productsData } = useQuery({
    queryKey: ['products-for-ledger'],
    queryFn: () => catalogApi.listProducts({ page_size: 100 }),
  });

  const createMovement = useMutation({
    mutationFn: () => {
      const payload = {
        product: Number(productId),
        movement_type: movementType,
        quantity: Number(quantity),
        note: note || undefined,
      } as unknown as Partial<StockMovement>;
      return inventoryApi.createMovement(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stock-movements'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['low-stock-alerts'] });
      setQuantity('1');
      setNote('');
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!productId || Number(quantity) <= 0) return;
    createMovement.mutate();
  };

  const movements: StockMovement[] = movementsData?.results ?? [];
  const products: Product[] = productsData?.results ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Stock Ledger</h1>
        <p className="text-sm text-slate-500">
          Record stock inbound, outbound, and adjustment movements.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-5"
      >
        <select
          value={productId}
          onChange={(e) => setProductId(e.target.value)}
          required
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">Select product *</option>
          {products.map((p) => (
            <option key={p.id} value={String(p.id)}>
              {p.name}
            </option>
          ))}
        </select>

        <select
          value={movementType}
          onChange={(e) => setMovementType(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="IN">IN</option>
          <option value="OUT">OUT</option>
          <option value="ADJUSTMENT">ADJUSTMENT</option>
        </select>

        <input
          type="number"
          min={1}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          required
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />

        <input
          type="text"
          placeholder="Reference / note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />

        <button
          type="submit"
          disabled={createMovement.isPending}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {createMovement.isPending ? 'Recording...' : '+ Record Movement'}
        </button>
      </form>

      {isLoading && <p className="text-sm text-slate-500">Loading stock ledger...</p>}
      {isError && (
        <p className="text-sm text-red-600">
          {(error as Error)?.message || 'Failed to load stock movements.'}
        </p>
      )}

      {!isLoading && !isError && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-medium">ID</th>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Quantity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {movements.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                    No stock movements recorded yet.
                  </td>
                </tr>
              ) : (
                movements.map((m, idx) => {
                  const raw = m as unknown as Record<string, unknown>;
                  return (
                    <tr key={String(raw.id ?? idx)}>
                      <td className="px-4 py-3 text-slate-600">{String(raw.id ?? idx + 1)}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {String(raw.product_name ?? raw.product ?? '—')}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {String(raw.movement_type ?? raw.type ?? '—')}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {String(raw.quantity ?? '—')}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}