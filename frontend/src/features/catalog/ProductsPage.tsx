import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { catalogApi } from '../../api/endpoints';
import type { Product } from '../../api/types';

const UNIT_OPTIONS = [
  { value: 'PCS', label: 'PCS - Pieces' },
  { value: 'BOX', label: 'BOX - Box' },
  { value: 'KG', label: 'KG - Kilograms' },
  { value: 'LITER', label: 'LITER - Liters' },
  { value: 'PACK', label: 'PACK - Pack' },
] as const;

type UnitOfMeasure = (typeof UNIT_OPTIONS)[number]['value'];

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

function formatDate(value: unknown): string {
  if (!value) return '—';
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString();
}

export function ProductsPage() {
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive' | 'all'>('active');
  const [ordering, setOrdering] = useState('-created_at');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<number | string | null>(null);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [organizationId, setOrganizationId] = useState('');
  const [unitOfMeasure, setUnitOfMeasure] = useState<UnitOfMeasure>('PCS');
  const [costPrice, setCostPrice] = useState('0.00');
  const [sellingPrice, setSellingPrice] = useState('0.00');
  const [initialQty, setInitialQty] = useState('0');
  const [reorderThreshold, setReorderThreshold] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  const [deletingId, setDeletingId] = useState<number | string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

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

  const resetForm = () => {
    setEditingProductId(null);
    setSku('');
    setName('');
    setDescription('');
    setOrganizationId('');
    setUnitOfMeasure('PCS');
    setCostPrice('0.00');
    setSellingPrice('0.00');
    setInitialQty('0');
    setReorderThreshold('0');
    setIsActive(true);
    setFormError(null);
  };

  const openCreateModal = () => {
    resetForm();
    setIsModalOpen(true);
  };

  const openEditModal = (raw: Record<string, unknown>) => {
    setEditingProductId((raw.id as number | string) ?? null);
    setSku(String(raw.sku ?? ''));
    setName(String(raw.name ?? ''));
    setDescription(String(raw.description ?? ''));
    setOrganizationId(raw.organization ? String(raw.organization) : '');
    const unitRaw = String(raw.unit_of_measure ?? raw.unit ?? 'PCS').toUpperCase();
    const matchedUnit = UNIT_OPTIONS.find((opt) => opt.value === unitRaw)?.value ?? 'PCS';
    setUnitOfMeasure(matchedUnit);
    setCostPrice(String(raw.cost_price ?? '0.00'));
    setSellingPrice(String(raw.selling_price ?? '0.00'));
    setInitialQty(String(raw.quantity_on_hand ?? raw.quantity ?? raw.stock_quantity ?? 0));
    setReorderThreshold(String(raw.reorder_threshold ?? 0));
    setIsActive(raw.is_active !== false);
    setFormError(null);
    setIsModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const parsedOrg = Number(organizationId);
      const parsedThreshold = Math.max(0, Number(reorderThreshold) || 0);
      const parsedInitialQty = Math.max(0, Number(initialQty) || 0);
      const api = catalogApi as unknown as {
        createProduct: (p: Partial<Product>) => Promise<unknown>;
        updateProduct?: (id: number | string, p: Partial<Product>) => Promise<unknown>;
        patchProduct?: (id: number | string, p: Partial<Product>) => Promise<unknown>;
      };

      if (editingProductId !== null) {
        const patchPayload = {
          sku: sku.trim(),
          name: name.trim(),
          description: description.trim(),
          unit_of_measure: unitOfMeasure,
          cost_price: costPrice.trim() || '0.00',
          selling_price: sellingPrice.trim() || '0.00',
          reorder_threshold: parsedThreshold,
          is_active: isActive,
          ...(parsedOrg > 0 ? { organization: parsedOrg } : {}),
        } as unknown as Partial<Product>;

        if (api.updateProduct) {
          return api.updateProduct(editingProductId, patchPayload);
        }
        if (api.patchProduct) {
          return api.patchProduct(editingProductId, patchPayload);
        }
        throw new Error('Add updateProduct(id, payload) to catalogApi in src/api/endpoints.ts.');
      }

      const createPayload = {
        sku: sku.trim(),
        name: name.trim(),
        description: description.trim(),
        unit_of_measure: unitOfMeasure,
        cost_price: costPrice.trim() || '0.00',
        selling_price: sellingPrice.trim() || '0.00',
        reorder_threshold: parsedThreshold,
        initial_qty: parsedInitialQty,
        opening_stock: parsedInitialQty,
        is_active: isActive,
        ...(parsedOrg > 0 ? { organization: parsedOrg } : {}),
      } as unknown as Partial<Product>;

      return api.createProduct(createPayload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      resetForm();
      setIsModalOpen(false);
    },
    onError: (err: unknown) => {
      setFormError(formatApiError(err));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number | string) => {
      const api = catalogApi as unknown as {
        deleteProduct?: (productId: number | string) => Promise<unknown>;
      };
      if (!api.deleteProduct) {
        throw new Error('Add deleteProduct(id) to catalogApi in src/api/endpoints.ts.');
      }
      return api.deleteProduct(id);
    },
    onMutate: (id) => {
      setDeleteError(null);
      setDeletingId(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (err: unknown) => {
      setDeleteError(formatApiError(err));
    },
    onSettled: () => {
      setDeletingId(null);
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!sku.trim() || !name.trim()) {
      setFormError('SKU and Product Name are required.');
      return;
    }
    const costNum = Number(costPrice);
    const sellNum = Number(sellingPrice);
    const qtyNum = Number(initialQty);
    if (Number.isNaN(costNum) || costNum < 0 || Number.isNaN(sellNum) || sellNum < 0) {
      setFormError('Cost price and selling price must be valid non-negative numbers.');
      return;
    }
    if (Number.isNaN(qtyNum) || qtyNum < 0) {
      setFormError('Initial quantity must be 0 or greater.');
      return;
    }
    setFormError(null);
    saveMutation.mutate();
  };

  const handleDelete = (raw: Record<string, unknown>) => {
    const id = raw.id as number | string | undefined;
    if (id === undefined || id === null) return;
    const label = String(raw.sku ?? raw.name ?? id);
    if (!window.confirm(`Delete product "${label}"? This cannot be undone.`)) {
      return;
    }
    deleteMutation.mutate(id);
  };

  const products: Product[] = data?.results ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Products</h1>
          <p className="text-sm text-slate-500">
            Manage SKUs, pricing, stock balances, thresholds, and active catalog items.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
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

      {deleteError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {deleteError}
        </div>
      )}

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
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-3 font-medium">ID</th>
                  <th className="px-3 py-3 font-medium">SKU</th>
                  <th className="px-3 py-3 font-medium">Name</th>
                  <th className="px-3 py-3 font-medium">Description</th>
                  <th className="px-3 py-3 font-medium">Org</th>
                  <th className="px-3 py-3 font-medium">Unit</th>
                  <th className="px-3 py-3 font-medium">Cost</th>
                  <th className="px-3 py-3 font-medium">Selling</th>
                  <th className="px-3 py-3 font-medium">On Hand</th>
                  <th className="px-3 py-3 font-medium">Reserved</th>
                  <th className="px-3 py-3 font-medium">Available</th>
                  <th className="px-3 py-3 font-medium">Reorder</th>
                  <th className="px-3 py-3 font-medium">Active</th>
                  <th className="px-3 py-3 font-medium">Created</th>
                  <th className="px-3 py-3 font-medium">Updated</th>
                  <th className="px-3 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((product: Product) => {
                  const raw = product as unknown as Record<string, unknown>;
                  const id = raw.id as number | string | undefined;
                  const unitValue = raw.unit_of_measure ?? raw.unit;
                  const onHand = raw.quantity_on_hand ?? raw.quantity ?? raw.stock_quantity ?? 0;
                  const reserved = raw.reserved_quantity ?? 0;
                  const available = raw.available_quantity ?? onHand;
                  const isDeleting = id !== undefined && deletingId === id;

                  return (
                    <tr key={String(raw.id ?? raw.sku)}>
                      <td className="px-3 py-3 text-slate-600">
                        {String(raw.id ?? '—')}
                      </td>
                      <td className="px-3 py-3 font-mono text-xs text-slate-700">
                        {String(raw.sku ?? '—')}
                      </td>
                      <td className="px-3 py-3 font-medium text-slate-900">
                        {String(raw.name ?? '—')}
                      </td>
                      <td
                        className="max-w-[220px] truncate px-3 py-3 text-slate-600"
                        title={String(raw.description ?? '')}
                      >
                        {raw.description ? String(raw.description) : '—'}
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        {String(raw.organization ?? '—')}
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        {unitValue ? String(unitValue) : '—'}
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        {String(raw.cost_price ?? '0.00')}
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        {String(raw.selling_price ?? '0.00')}
                      </td>
                      <td className="px-3 py-3 font-medium text-slate-900">
                        {String(onHand)}
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        {String(reserved)}
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        {String(available)}
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        {String(raw.reorder_threshold ?? 0)}
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        {raw.is_active === false ? 'false' : 'true'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-500">
                        {formatDate(raw.created_at)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-500">
                        {formatDate(raw.updated_at)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(raw)}
                            className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting || deleteMutation.isPending}
                            onClick={() => handleDelete(raw)}
                            className="rounded-md border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                          >
                            {isDeleting ? 'Deleting...' : 'Delete'}
                          </button>
                        </div>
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
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-slate-900">
              {editingProductId !== null ? `Edit Product #${editingProductId}` : 'Create Product'}
            </h2>
            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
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
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Description
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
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

                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Unit of Measure
                  </label>
                  <select
                    value={unitOfMeasure}
                    onChange={(e) => setUnitOfMeasure(e.target.value as UnitOfMeasure)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {UNIT_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div
                className={`grid grid-cols-2 gap-3 ${
                  editingProductId === null ? 'sm:grid-cols-4' : 'sm:grid-cols-3'
                }`}
              >
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Cost Price
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={costPrice}
                    onChange={(e) => setCostPrice(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Selling Price
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={sellingPrice}
                    onChange={(e) => setSellingPrice(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                {editingProductId === null && (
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
                )}

                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Reorder Threshold
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={reorderThreshold}
                    onChange={(e) => setReorderThreshold(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                Active product
              </label>

              {formError && (
                <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700 break-words">
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setIsModalOpen(false);
                  }}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveMutation.isPending}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {saveMutation.isPending
                    ? editingProductId !== null
                      ? 'Saving...'
                      : 'Creating...'
                    : editingProductId !== null
                      ? 'Save Changes'
                      : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}