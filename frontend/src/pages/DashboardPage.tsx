import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { catalogApi, inventoryApi, ordersApi } from '../api/endpoints';

export function DashboardPage() {
  const products = useQuery({
    queryKey: ['dashboard', 'products'],
    queryFn: () => catalogApi.listProducts({ page_size: 1 }),
  });

  const suppliers = useQuery({
    queryKey: ['dashboard', 'suppliers'],
    queryFn: () => catalogApi.listSuppliers({ page_size: 1 }),
  });

  const movements = useQuery({
    queryKey: ['dashboard', 'movements'],
    queryFn: () => inventoryApi.listMovements({ page_size: 1 }),
  });

  const alerts = useQuery({
    queryKey: ['dashboard', 'alerts'],
    queryFn: () => inventoryApi.listAlerts(),
  });

  const purchaseOrders = useQuery({
    queryKey: ['dashboard', 'purchase-orders'],
    queryFn: () => ordersApi.listPurchaseOrders({ page_size: 1 }),
  });

  const salesOrders = useQuery({
    queryKey: ['dashboard', 'sales-orders'],
    queryFn: () => ordersApi.listSalesOrders({ page_size: 1 }),
  });

  const unresolvedAlerts =
    alerts.data?.results.filter((a) => !a.is_resolved).length ?? 0;

  const cards = [
    { label: 'Products', value: products.data?.count ?? '—', to: '/products', cta: 'Manage Catalog' },
    { label: 'Suppliers', value: suppliers.data?.count ?? '—', to: '/suppliers', cta: 'View Vendors' },
    { label: 'Stock Movements', value: movements.data?.count ?? '—', to: '/movements', cta: 'Open Ledger' },
    { label: 'Open Low Stock Alerts', value: unresolvedAlerts, to: '/alerts', cta: 'Resolve Alerts' },
    { label: 'Purchase Orders', value: purchaseOrders.data?.count ?? '—', to: '/orders', cta: 'View Orders' },
    { label: 'Sales Orders', value: salesOrders.data?.count ?? '—', to: '/orders', cta: 'View Orders' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Operations Dashboard</h1>
        <p className="text-sm text-slate-500">
          Live counts from your organization&apos;s catalog, inventory ledger, and order pipelines.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => (
          <div
            key={card.label}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                {card.label}
              </p>
              <p className="mt-2 text-2xl font-bold text-slate-900">{card.value}</p>
            </div>
            <div className="mt-4 border-t border-slate-100 pt-3">
              <Link
                to={card.to}
                className="text-sm font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
              >
                {card.cta} →
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}