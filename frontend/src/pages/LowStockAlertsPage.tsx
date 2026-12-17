import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { inventoryApi } from '../api/endpoints';
import type { LowStockAlert } from '../api/types';

export function LowStockAlertsPage() {
  const queryClient = useQueryClient();

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['low-stock-alerts'],
    queryFn: () => inventoryApi.listAlerts(),
  });

  const resolveMutation = useMutation({
    mutationFn: (id: string | number) => inventoryApi.resolveAlert(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['low-stock-alerts'] });
    },
  });

  const alerts: LowStockAlert[] = data?.results ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Low Stock Alerts</h1>
        <p className="text-sm text-slate-500">
          Monitor items that have dropped below reorder thresholds.
        </p>
      </div>

      {isLoading && <p className="text-sm text-slate-500">Loading alerts...</p>}
      {isError && (
        <p className="text-sm text-red-600">
          {(error as Error)?.message || 'Failed to load alerts.'}
        </p>
      )}

      {!isLoading && !isError && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-medium">Alert</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {alerts.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-6 text-center text-slate-500">
                    No active low stock alerts.
                  </td>
                </tr>
              ) : (
                alerts.map((alert) => {
                  const raw = alert as unknown as Record<string, unknown>;
                  const isResolved = Boolean(raw.is_resolved ?? raw.resolved);
                  return (
                    <tr key={alert.id}>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {String(raw.product_name ?? raw.product ?? `Alert #${alert.id}`)}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {String(raw.status ?? (isResolved ? 'RESOLVED' : 'OPEN'))}
                      </td>
                      <td className="px-4 py-3">
                        {!isResolved && (
                          <button
                            type="button"
                            onClick={() => resolveMutation.mutate(alert.id)}
                            disabled={resolveMutation.isPending}
                            className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                          >
                            Resolve
                          </button>
                        )}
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