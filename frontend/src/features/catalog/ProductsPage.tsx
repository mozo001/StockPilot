import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { catalogApi } from '../../api/endpoints';
import type { Product } from '../../api/types';

function formatApiError(err: unknown): string {
  const data = (err as { response?: { data?: unknown } })?.response?.data;
  if (!data) {
    return (err as Error)?.message || 'Could not save product. Verify fields and organization permissions.';
  }
  if (typeof data === 'string') return data;
  if (typeof data === 'object') {
    const entries = Object.entries(data as Record<string, unknown>).map(([key, val]) => {
      const msg = Array.isArray(val) ? val.join(', ') : String(val);
      return key === 'detail' || key === 'non_field_errors' ? msg : `${key}: ${msg}`;
    });
    if (entries.length > 0) return entries.join(' | ');
  }
  return 'Could not save product. Verify fields and organization permissions.';
}

export function ProductsPage() {
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive' | 'all'>('active');
  const [ordering, setOrdering] = useState('-created_at');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('pcs');
  const [initialQty, setInitialQty] = useState('0');
  const [organizationId, setOrganizationId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const isActiveParam =
    statusFilter === 'all' ? undefined : statusFilter === 'active';

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['products', search, statusFilter, ordering],
    queryFn: () =>
      catalogApi.listProducts({
        search: search.trim() || undefined,
        is_active: isActiveParam,
        ordering: ordering || undefined,
      }),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const parsedQty = Math.max(0, Number(initialQty) || 0);
      const parsedOrg = Number(organizationId);
      const payload = {
        sku: sku.trim(),
        name: name.trim(),
        unit: unit.trim() || 'pcs',
        initial_qty: parsedQty,
        quantity: parsedQty,
        reorder_level: 0,
        is_active: true,
        ...(parsedOrg > 0 ? { organization: parsedOrg } : {}),
      } as unknown as Partial<Product>;
      return catalogApi.createProduct(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setSku('');
      setName('');
      setUnit('pcs');
      setInitialQty('0');
      setFormError(null);
      setIsModalOpen(false);
    },
    onError: (err: unknown) => {
      setFormError(formatApiError(err));
    },
  });

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!sku.trim() || !name.trim()) {
      setFormError('SKU and Product Name are required.');
      return;
    }
    setFormError(null);
    createMutation.mutate();
  };

  const products: Product[] = data?.results ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Products</h1>
          <p className="text-sm text-slate-500">
            Manage SKUs, stock thresholds, and active catalog items.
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
          + New Product
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <input
          type="search"
          placeholder="Search by SKU or product name..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="min-w-[220px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />

        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as 'active' | 'inactive' | 'all')
          }
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="active">Active Only</option>
          <option value="inactive">Inactive Only</option>
          <option value="all">All Products</option>
        </select>

        <select
          value={ordering}
          onChange={(e) => setOrdering(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="-created_at">Newest First</option>
          <option value="created_at">Oldest First</option>
          <option value="name">Name (A-Z)</option>
          <option value="sku">SKU (A-Z)</option>
        </select>
      </div>

      {isLoading && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Loading products...
        </div>
      )}

      {isError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {formatApiError(error)}
        </div>
      )}

      {!isLoading && !isError && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          {products.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No products match your filters.
            </div>
          ) : (
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-medium">SKU</th>
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Unit</th>
                  <th className="px-4 py-3 font-medium">Quantity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((product: Product) => {
                  const raw = product as unknown as Record<string, unknown>;
                  return (
                    <tr key={String(raw.id ?? raw.sku)}>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">
                        {String(raw.sku ?? '—')}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {String(raw.name ?? '—')}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {String(raw.unit ?? '—')}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {String(raw.quantity ?? raw.stock_quantity ?? raw.initial_qty ?? 0)}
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
            <h2 className="text-lg font-semibold text-slate-900">Create Product</h2>
            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">SKU</label>
                <input
                  type="text"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Product Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Organization ID
                </label>
                <input
                  type="number"
                  min={1}
                  placeholder="e.g. 1"
                  value={organizationId}
                  onChange={(e) => setOrganizationId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700">Unit</label>
                  <input
                    type="text"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Initial Qty
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={initialQty}
                    onChange={(e) => setInitialQty(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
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
                  {createMutation.isPending ? 'Creating...' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}