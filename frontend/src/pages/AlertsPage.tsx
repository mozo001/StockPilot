import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { inventoryApi } from '../api/endpoints';
import type { LowStockAlert } from '../api/types';

export function AlertsPage() {
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['low-stock-alerts'],
    queryFn: () => inventoryApi.listAlerts(),
  });

  const resolveMutation = useMutation({
    mutationFn: (alert: LowStockAlert) => {
      const raw = alert as unknown as Record<string, unknown>;
      return inventoryApi.resolveAlert(alert.id, {
        product: Number(raw.product ?? 0),
        triggered_quantity: Number(raw.triggered_quantity ?? 0),
        threshold_value: Number(raw.threshold_value ?? 0),
        status: 'RESOLVED',
      });
    },
    onMutate: () => setActionError(null),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['low-stock-alerts'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (err: unknown) => {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        (err as Error)?.message ||
        'Could not resolve alert.';
      setActionError(detail);
    },
  });

  const alerts: LowStockAlert[] = Array.isArray(data) ? data : (data?.results ?? []);

  return (
    <div className="w-full min-w-0 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Low Stock Alerts</h1>
        <p className="text-sm text-slate-500">
          Alerts triggered when product stock drops below threshold.
        </p>
      </div>

      {actionError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {actionError}
        </div>
      )}

      {isLoading && <div className="text-sm text-slate-500">Loading alerts...</div>}
      {isError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {(error as Error)?.message || 'Failed to load alerts.'}
        </div>
      )}

      {!isLoading && !isError && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 font-medium">Current Qty</th>
                <th className="px-4 py-3 font-medium">Threshold</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {alerts.map((alert) => {
                const raw = alert as unknown as Record<string, unknown>;
                const status = String(raw.status ?? (raw.is_resolved ? 'RESOLVED' : 'OPEN'));
                const isResolved = status === 'RESOLVED' || Boolean(raw.is_resolved);
                const productId = String(raw.product ?? '');
                const productSku = raw.product_sku ? String(raw.product_sku) : '';
                const triggeredQty = String(raw.triggered_quantity ?? 0);
                const thresholdVal = String(raw.threshold_value ?? 0);

                return (
                  <tr key={String(alert.id)}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {productSku ? `${productSku} (#${productId})` : `#${productId}`}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{triggeredQty}</td>
                    <td className="px-4 py-3 text-slate-700">{thresholdVal}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          isResolved
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={isResolved || resolveMutation.isPending}
                        onClick={() => resolveMutation.mutate(alert)}
                        className="rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {isResolved ? 'Resolved' : 'Mark Resolved'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}