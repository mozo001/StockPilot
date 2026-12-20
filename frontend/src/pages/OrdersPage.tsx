import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { catalogApi, ordersApi } from '../api/endpoints';

interface SalesLineItemDraft {
  product: string;
  quantityOrdered: string;
  unitPrice: string;
}

interface PurchaseLineItemDraft {
  product: string;
  quantityOrdered: string;
  unitCost: string;
}

interface PurchaseOrderItemView {
  id: number;
  product: number;
  product_sku?: string;
  quantity_ordered: number;
  quantity_received: number;
  unit_cost: string;
}

interface ReceiveDraftRow {
  itemId: number;
  productLabel: string;
  ordered: number;
  received: number;
  remaining: number;
  qtyToReceive: string;
}

function getApiErrorMessage(err: unknown, fallback: string): string {
  const status = (err as { response?: { status?: number } })?.response?.status;
  const data = (err as { response?: { data?: Record<string, unknown> } })?.response?.data;
  let message: string | null = null;

  if (typeof data?.detail === 'string') {
    message = data.detail;
  } else if (data && typeof data === 'object') {
    const firstKey = Object.keys(data)[0];
    if (firstKey) {
      const val = data[firstKey];
      if (Array.isArray(val) && typeof val[0] === 'string') {
        message = `${firstKey}: ${val[0]}`;
      } else if (typeof val === 'string') {
        message = `${firstKey}: ${val}`;
      }
    }
  }

  const base = message ?? (err instanceof Error ? err.message : fallback);
  if (status === 403) {
    return `Permission denied (403): ${base}`;
  }
  return base;
}

function hasReceivableItems(row: Record<string, unknown>): boolean {
  const statusStr = String(row.status ?? '');
  if (statusStr === 'RECEIVED' || statusStr === 'CANCELLED') return false;
  if (!Array.isArray(row.items) || row.items.length === 0) {
    return statusStr === 'APPROVED' || statusStr === 'PARTIALLY_RECEIVED';
  }
  return (row.items as PurchaseOrderItemView[]).some(
    (it) => Number(it.quantity_ordered) > Number(it.quantity_received)
  );
}

export function OrdersPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'purchase' | 'sales'>('purchase');

  // Sales Order modal state
  const [showCreateSO, setShowCreateSO] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [soItems, setSoItems] = useState<SalesLineItemDraft[]>([
    { product: '', quantityOrdered: '1', unitPrice: '0.00' },
  ]);

  // Purchase Order modal state
  const [showCreatePO, setShowCreatePO] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [poNotes, setPoNotes] = useState('');
  const [poItems, setPoItems] = useState<PurchaseLineItemDraft[]>([
    { product: '', quantityOrdered: '1', unitCost: '0.00' },
  ]);

  // Receive Purchase Order modal state
  const [receiveTargetId, setReceiveTargetId] = useState<string | null>(null);
  const [receiveTargetLabel, setReceiveTargetLabel] = useState('');
  const [receiveRows, setReceiveRows] = useState<ReceiveDraftRow[]>([]);

  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);

  const poQuery = useQuery({
    queryKey: ['purchase-orders'],
    queryFn: () => ordersApi.listPurchaseOrders(),
  });

  const soQuery = useQuery({
    queryKey: ['sales-orders'],
    queryFn: () => ordersApi.listSalesOrders(),
  });

  const suppliersQuery = useQuery({
    queryKey: ['suppliers', 'order-modal'],
    queryFn: () => catalogApi.listSuppliers(),
    enabled: showCreatePO,
  });

  const activeQuery = tab === 'purchase' ? poQuery : soQuery;
  const rows = activeQuery.data?.results ?? [];
  const suppliers = suppliersQuery.data?.results ?? [];

  const invalidateInventoryViews = () => {
    queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
    queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
    queryClient.invalidateQueries({ queryKey: ['products'] });
    queryClient.invalidateQueries({ queryKey: ['stock-movements'] });
    queryClient.invalidateQueries({ queryKey: ['low-stock-alerts'] });
  };

  const closeReceiveModal = () => {
    setReceiveTargetId(null);
    setReceiveTargetLabel('');
    setReceiveRows([]);
  };

  // ─── Sales Order Mutations ─────────────────────────────────

  const createSOMutation = useMutation({
    mutationFn: async () => {
      const payload: Record<string, unknown> = {
        customer_name: customerName.trim(),
        items: soItems.map((it) => ({
          product: Number(it.product),
          quantity_ordered: Number(it.quantityOrdered),
          unit_price: it.unitPrice.trim(),
        })),
      };
      if (orderNumber.trim()) {
        payload.order_number = orderNumber.trim();
      }
      return ordersApi.createSalesOrder(payload);
    },
    onSuccess: () => {
      setShowCreateSO(false);
      setCustomerName('');
      setOrderNumber('');
      setSoItems([{ product: '', quantityOrdered: '1', unitPrice: '0.00' }]);
      setBannerError(null);
      setBannerSuccess('Sales order created as DRAFT. Click Confirm to reserve stock.');
      queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
    },
    onError: (err) => {
      setBannerSuccess(null);
      setBannerError(getApiErrorMessage(err, 'Failed to create sales order.'));
    },
  });

  const confirmMutation = useMutation({
    mutationFn: async (id: string) => {
      setBusyRowId(id);
      return ordersApi.confirmSalesOrder(id);
    },
    onSuccess: (_data, id) => {
      setBannerError(null);
      setBannerSuccess(`Sales order #${id} confirmed — stock reserved.`);
      invalidateInventoryViews();
    },
    onError: (err, id) => {
      setBannerSuccess(null);
      setBannerError(getApiErrorMessage(err, `Failed to confirm sales order #${id}.`));
    },
    onSettled: () => setBusyRowId(null),
  });

  const fulfillMutation = useMutation({
    mutationFn: async (id: string) => {
      setBusyRowId(id);
      return ordersApi.fulfillSalesOrder(id);
    },
    onSuccess: (_data, id) => {
      setBannerError(null);
      setBannerSuccess(`Sales order #${id} fulfilled — stock deducted and SALE_OUT recorded.`);
      invalidateInventoryViews();
    },
    onError: (err, id) => {
      setBannerSuccess(null);
      setBannerError(getApiErrorMessage(err, `Failed to fulfill sales order #${id}.`));
    },
    onSettled: () => setBusyRowId(null),
  });

  // ─── Purchase Order Mutations ──────────────────────────────

  const createPOMutation = useMutation({
    mutationFn: async () => {
      const payload: Record<string, unknown> = {
        supplier: Number(supplierId),
        items: poItems.map((it) => ({
          product: Number(it.product),
          quantity_ordered: Number(it.quantityOrdered),
          unit_cost: it.unitCost.trim(),
        })),
      };
      if (expectedDate.trim()) {
        payload.expected_date = expectedDate.trim();
      }
      if (poNotes.trim()) {
        payload.notes = poNotes.trim();
      }
      return ordersApi.createPurchaseOrder(payload);
    },
    onSuccess: () => {
      setShowCreatePO(false);
      setSupplierId('');
      setExpectedDate('');
      setPoNotes('');
      setPoItems([{ product: '', quantityOrdered: '1', unitCost: '0.00' }]);
      setBannerError(null);
      setBannerSuccess('Purchase order created as DRAFT. Approve it before receiving stock.');
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
    onError: (err) => {
      setBannerSuccess(null);
      setBannerError(getApiErrorMessage(err, 'Failed to create purchase order.'));
    },
  });

  const approvePOMutation = useMutation({
    mutationFn: async (id: string) => {
      setBusyRowId(id);
      return ordersApi.approvePurchaseOrder(id);
    },
    onSuccess: (_data, id) => {
      setBannerError(null);
      setBannerSuccess(`Purchase order #${id} approved. Ready to receive goods.`);
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
    onError: (err, id) => {
      setBannerSuccess(null);
      setBannerError(getApiErrorMessage(err, `Failed to approve purchase order #${id}.`));
    },
    onSettled: () => setBusyRowId(null),
  });

  const receivePOMutation = useMutation({
    mutationFn: async () => {
      if (!receiveTargetId) throw new Error('Missing purchase order ID.');
      const payloadItems = receiveRows
        .map((r) => ({
          purchase_order_item_id: r.itemId,
          quantity: Number(r.qtyToReceive),
        }))
        .filter((r) => Number.isFinite(r.quantity) && r.quantity > 0);
      return ordersApi.receivePurchaseOrder(receiveTargetId, { items: payloadItems });
    },
    onSuccess: () => {
      const label = receiveTargetLabel;
      closeReceiveModal();
      setBannerError(null);
      setBannerSuccess(`Received goods for ${label} — on-hand stock and ledger updated.`);
      invalidateInventoryViews();
    },
    onError: (err) => {
      setBannerSuccess(null);
      setBannerError(getApiErrorMessage(err, 'Failed to receive purchase order.'));
    },
  });

  // ─── Line Item Helpers ─────────────────────────────────────

  const addSOItem = () =>
    setSoItems((prev) => [...prev, { product: '', quantityOrdered: '1', unitPrice: '0.00' }]);
  const removeSOItem = (idx: number) =>
    setSoItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  const updateSOItem = (idx: number, field: keyof SalesLineItemDraft, value: string) =>
    setSoItems((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)));

  const addPOItem = () =>
    setPoItems((prev) => [...prev, { product: '', quantityOrdered: '1', unitCost: '0.00' }]);
  const removePOItem = (idx: number) =>
    setPoItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  const updatePOItem = (idx: number, field: keyof PurchaseLineItemDraft, value: string) =>
    setPoItems((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)));

  const handleCreateSOSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setBannerError(null);
    if (!customerName.trim()) {
      setBannerError('Customer name is required.');
      return;
    }
    const valid = soItems.every(
      (it) =>
        Number.isInteger(Number(it.product)) &&
        Number(it.product) > 0 &&
        Number.isInteger(Number(it.quantityOrdered)) &&
        Number(it.quantityOrdered) > 0 &&
        Number.isFinite(Number(it.unitPrice)) &&
        Number(it.unitPrice) >= 0
    );
    if (!valid) {
      setBannerError(
        'Every sales line item needs a valid Product ID, Quantity Ordered, and Unit Price.'
      );
      return;
    }
    createSOMutation.mutate();
  };

  const handleCreatePOSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setBannerError(null);
    if (!Number.isInteger(Number(supplierId)) || Number(supplierId) <= 0) {
      setBannerError('Please select a supplier.');
      return;
    }
    const valid = poItems.every(
      (it) =>
        Number.isInteger(Number(it.product)) &&
        Number(it.product) > 0 &&
        Number.isInteger(Number(it.quantityOrdered)) &&
        Number(it.quantityOrdered) > 0 &&
        Number.isFinite(Number(it.unitCost)) &&
        Number(it.unitCost) >= 0
    );
    if (!valid) {
      setBannerError(
        'Every purchase line item needs a valid Product ID, Quantity Ordered, and Unit Cost.'
      );
      return;
    }
    createPOMutation.mutate();
  };

  const openReceiveModal = (row: Record<string, unknown>) => {
    const idStr = String(row.id);
    const label = String(row.order_number ?? `#${idStr}`);
    const rawItems = Array.isArray(row.items)
      ? (row.items as PurchaseOrderItemView[])
      : [];

    const draftRows: ReceiveDraftRow[] = rawItems.map((it) => {
      const remaining = Math.max(0, Number(it.quantity_ordered) - Number(it.quantity_received));
      return {
        itemId: it.id,
        productLabel: it.product_sku ? `${it.product_sku} (#${it.product})` : `Product #${it.product}`,
        ordered: Number(it.quantity_ordered),
        received: Number(it.quantity_received),
        remaining,
        qtyToReceive: String(remaining),
      };
    });

    setBannerError(null);
    setReceiveTargetId(idStr);
    setReceiveTargetLabel(label);
    setReceiveRows(draftRows);
  };

  const handleReceiveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setBannerError(null);
    const hasPositive = receiveRows.some(
      (r) => Number.isInteger(Number(r.qtyToReceive)) && Number(r.qtyToReceive) > 0
    );
    if (!hasPositive) {
      setBannerError('Enter a positive quantity to receive for at least one line item.');
      return;
    }
    const exceedsRemaining = receiveRows.some(
      (r) => Number(r.qtyToReceive) < 0 || Number(r.qtyToReceive) > r.remaining
    );
    if (exceedsRemaining) {
      setBannerError('Received quantity cannot exceed remaining ordered quantity.');
      return;
    }
    receivePOMutation.mutate();
  };

  const totalRemaining = receiveRows.reduce((sum, r) => sum + r.remaining, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Orders</h1>
          <p className="text-sm text-slate-500">
            Purchase orders from suppliers and customer sales orders.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {tab === 'purchase' && (
            <button
              type="button"
              onClick={() => {
                setBannerError(null);
                setShowCreatePO(true);
              }}
              className="rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              + New Purchase Order
            </button>
          )}
          {tab === 'sales' && (
            <button
              type="button"
              onClick={() => {
                setBannerError(null);
                setShowCreateSO(true);
              }}
              className="rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              + New Sales Order
            </button>
          )}
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setTab('purchase')}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                tab === 'purchase'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              Purchase Orders
            </button>
            <button
              type="button"
              onClick={() => setTab('sales')}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                tab === 'sales'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              Sales Orders
            </button>
          </div>
        </div>
      </div>

      {bannerError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {bannerError}
        </div>
      )}
      {bannerSuccess && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          {bannerSuccess}
        </div>
      )}

      {activeQuery.isLoading && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Loading orders...
        </div>
      )}
      {activeQuery.isError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {(activeQuery.error as Error).message}
        </div>
      )}

      {!activeQuery.isLoading && !activeQuery.isError && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          {rows.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No {tab} orders found.</div>
          ) : (
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-medium">ID / Ref</th>
                  <th className="px-4 py-3 font-medium">
                    {tab === 'purchase' ? 'Supplier' : 'Customer'}
                  </th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Total</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => {
                  const row = r as unknown as Record<string, unknown>;
                  const idStr = String(row.id);
                  const statusStr = String(row.status ?? '');
                  const isRowBusy = busyRowId === idStr;

                  return (
                    <tr key={idStr}>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {String(row.order_number ?? row.reference ?? `#${idStr}`)}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {String(
                          tab === 'purchase'
                            ? (row.supplier_name ?? row.supplier ?? '—')
                            : (row.customer_name ?? '—')
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{statusStr || '—'}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {String(row.total_amount ?? '—')}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {tab === 'sales' ? (
                          <div className="inline-flex items-center gap-2">
                            {statusStr === 'DRAFT' && (
                              <button
                                type="button"
                                disabled={isRowBusy || confirmMutation.isPending}
                                onClick={() => confirmMutation.mutate(idStr)}
                                className="rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                              >
                                {isRowBusy ? 'Confirming...' : 'Confirm'}
                              </button>
                            )}
                            {statusStr === 'CONFIRMED' && (
                              <button
                                type="button"
                                disabled={isRowBusy || fulfillMutation.isPending}
                                onClick={() => fulfillMutation.mutate(idStr)}
                                className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                {isRowBusy ? 'Fulfilling...' : 'Fulfill'}
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            {statusStr === 'DRAFT' && (
                              <button
                                type="button"
                                disabled={isRowBusy || approvePOMutation.isPending}
                                onClick={() => approvePOMutation.mutate(idStr)}
                                className="rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                              >
                                {isRowBusy ? 'Approving...' : 'Approve'}
                              </button>
                            )}
                            {(statusStr === 'APPROVED' || statusStr === 'PARTIALLY_RECEIVED') &&
                              hasReceivableItems(row) && (
                                <button
                                  type="button"
                                  disabled={isRowBusy || receivePOMutation.isPending}
                                  onClick={() => openReceiveModal(row)}
                                  className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  Receive
                                </button>
                              )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* ─── Create Sales Order Modal ─────────────────────────── */}
      {showCreateSO && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-slate-900">New Sales Order</h2>
            <p className="mt-1 text-xs text-slate-500">
              Creates a DRAFT order. Confirming it reserves stock; fulfilling it deducts stock.
            </p>

            <form onSubmit={handleCreateSOSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">Customer Name *</label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Acme Retail"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Order Number (optional)
                </label>
                <input
                  type="text"
                  value={orderNumber}
                  onChange={(e) => setOrderNumber(e.target.value)}
                  placeholder="SO-1001"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700">
                    Line Items (Product ID, Qty, Unit Price) *
                  </span>
                  <button
                    type="button"
                    onClick={addSOItem}
                    className="text-xs font-medium text-indigo-600 hover:underline"
                  >
                    + Add Item
                  </button>
                </div>

                {soItems.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      required
                      value={item.product}
                      onChange={(e) => updateSOItem(idx, 'product', e.target.value)}
                      placeholder="Product ID"
                      className="w-1/3 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="number"
                      min={1}
                      required
                      value={item.quantityOrdered}
                      onChange={(e) => updateSOItem(idx, 'quantityOrdered', e.target.value)}
                      placeholder="Qty"
                      className="w-1/4 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      required
                      value={item.unitPrice}
                      onChange={(e) => updateSOItem(idx, 'unitPrice', e.target.value)}
                      placeholder="Unit Price"
                      className="w-1/3 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    {soItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeSOItem(idx)}
                        className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-600 hover:bg-slate-50"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateSO(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSOMutation.isPending}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {createSOMutation.isPending ? 'Creating...' : 'Create Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── Create Purchase Order Modal ──────────────────────── */}
      {showCreatePO && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-slate-900">New Purchase Order</h2>
            <p className="mt-1 text-xs text-slate-500">
              Creates a DRAFT PO. Approve it, then receive goods to add stock on-hand.
            </p>

            <form onSubmit={handleCreatePOSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">Supplier *</label>
                <select
                  required
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">
                    {suppliersQuery.isLoading ? 'Loading suppliers...' : 'Select supplier'}
                  </option>
                  {suppliers.map((sup) => (
                    <option key={sup.id} value={sup.id}>
                      {sup.name} (#{sup.id})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Expected Date (optional)
                  </label>
                  <input
                    type="date"
                    value={expectedDate}
                    onChange={(e) => setExpectedDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Notes (optional)
                  </label>
                  <input
                    type="text"
                    value={poNotes}
                    onChange={(e) => setPoNotes(e.target.value)}
                    placeholder="Restock batch"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700">
                    Line Items (Product ID, Qty, Unit Cost) *
                  </span>
                  <button
                    type="button"
                    onClick={addPOItem}
                    className="text-xs font-medium text-indigo-600 hover:underline"
                  >
                    + Add Item
                  </button>
                </div>

                {poItems.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      required
                      value={item.product}
                      onChange={(e) => updatePOItem(idx, 'product', e.target.value)}
                      placeholder="Product ID"
                      className="w-1/3 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="number"
                      min={1}
                      required
                      value={item.quantityOrdered}
                      onChange={(e) => updatePOItem(idx, 'quantityOrdered', e.target.value)}
                      placeholder="Qty"
                      className="w-1/4 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      required
                      value={item.unitCost}
                      onChange={(e) => updatePOItem(idx, 'unitCost', e.target.value)}
                      placeholder="Unit Cost"
                      className="w-1/3 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    {poItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removePOItem(idx)}
                        className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-600 hover:bg-slate-50"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreatePO(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createPOMutation.isPending}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {createPOMutation.isPending ? 'Creating...' : 'Create PO'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── Receive Purchase Order Modal ─────────────────────── */}
      {receiveTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-slate-900">
              Receive Goods — {receiveTargetLabel}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Enter quantities received now (supports partial or full receipt).
            </p>

            <form onSubmit={handleReceiveSubmit} className="mt-4 space-y-4">
              {receiveRows.length === 0 ? (
                <p className="text-sm text-slate-500">No line items found on this PO.</p>
              ) : (
                <div className="space-y-3">
                  {receiveRows.map((r, idx) => (
                    <div
                      key={r.itemId}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3"
                    >
                      <div className="text-sm">
                        <div className="font-medium text-slate-900">{r.productLabel}</div>
                        <div className="text-xs text-slate-500">
                          Ordered: {r.ordered} · Received: {r.received} · Remaining: {r.remaining}
                        </div>
                      </div>
                      <input
                        type="number"
                        min={0}
                        max={r.remaining}
                        disabled={r.remaining <= 0}
                        value={r.qtyToReceive}
                        onChange={(e) => {
                          const val = e.target.value;
                          setReceiveRows((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, qtyToReceive: val } : row))
                          );
                        }}
                        className="w-24 rounded-lg border border-slate-300 px-3 py-1.5 text-sm disabled:bg-slate-100"
                      />
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeReceiveModal}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    receivePOMutation.isPending ||
                    receiveRows.length === 0 ||
                    totalRemaining <= 0
                  }
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {receivePOMutation.isPending
                    ? 'Receiving...'
                    : totalRemaining <= 0
                      ? 'Fully Received'
                      : 'Confirm Receipt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
