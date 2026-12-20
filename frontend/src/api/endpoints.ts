import { apiClient } from './client';
import type {
  AuthTokenResponse,
  LowStockAlert,
  Organization,
  PaginatedResponse,
  Product,
  PurchaseOrder,
  RegisterPayload,
  ReportSummary,
  SalesOrder,
  StockMovement,
  Supplier,
  TenantRole,
  UserProfile,
} from './types';

export interface ResolveAlertPayload {
  product: number;
  triggered_quantity: number;
  threshold_value: number;
  status: 'RESOLVED' | 'OPEN';
}

export interface AdjustStockMovementPayload {
  product: number;
  quantity_delta: number;
  reason: string;
}

export interface StockReservationPayload {
  product: number;
  quantity: number;
}

export interface StockReservationResponse {
  product: number;
  quantity_on_hand: number;
  reserved_quantity: number;
  available_quantity: number;
}

export interface ReceivePurchaseOrderItemPayload {
  purchase_order_item_id: number;
  quantity: number;
}

export interface ReceivePurchaseOrderPayload {
  items: ReceivePurchaseOrderItemPayload[];
}

export interface CreateOrgMemberPayload {
  email: string;
  password: string;
  first_name: string;
  last_name: string;
  organization: number | string;
  role: TenantRole;
  is_active: boolean;
}

export interface UpdateOrgMemberPayload {
  role?: TenantRole;
  is_active?: boolean;
}

export interface DeactivationRequestItem {
  id: number | string;
  target: number | string;
  target_email: string;
  requested_by_email: string;
  reason?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
}

export const authApi = {
  login: async (email: string, password: string) => {
    const { data } = await apiClient.post<{ access: string; refresh: string }>(
      '/api/v1/auth/token/',
      { email, password }
    );
    return data;
  },
  register: async (payload: RegisterPayload) => {
    const { data } = await apiClient.post<AuthTokenResponse>(
      '/api/v1/accounts/users/register/',
      payload
    );
    return data;
  },
  getMe: async () => {
    const { data } = await apiClient.get<UserProfile>('/api/v1/accounts/users/me/');
    return data;
  },
};

export const usersApi = {
  list: async (params: Record<string, string | number | boolean | undefined> = {}) => {
    const { data } = await apiClient.get<PaginatedResponse<UserProfile> | UserProfile[]>(
      '/api/v1/accounts/users/',
      { params }
    );
    return Array.isArray(data)
      ? { count: data.length, next: null, previous: null, results: data }
      : data;
  },
  create: async (payload: CreateOrgMemberPayload) => {
    const { data } = await apiClient.post<UserProfile>('/api/v1/accounts/users/', payload);
    return data;
  },
  update: async (id: number | string, payload: UpdateOrgMemberPayload) => {
    const { data } = await apiClient.patch<UserProfile>(
      `/api/v1/accounts/users/${id}/`,
      payload
    );
    return data;
  },
  delete: async (id: number | string): Promise<void> => {
    await apiClient.delete(`/api/v1/accounts/users/${id}/`);
  },
  requestDeactivate: async (
    id: number | string,
    reason = 'Warehouse manager requested deactivation'
  ) => {
    const { data } = await apiClient.post<DeactivationRequestItem>(
      `/api/v1/accounts/users/${id}/request-deactivate/`,
      { reason }
    );
    return data;
  },
  listDeactivationRequests: async () => {
    const { data } = await apiClient.get<
      PaginatedResponse<DeactivationRequestItem> | DeactivationRequestItem[]
    >('/api/v1/accounts/users/deactivation-requests/');
    return Array.isArray(data) ? data : data.results;
  },
  approveDeactivationRequest: async (requestId: number | string) => {
    const { data } = await apiClient.post<{ detail: string }>(
      `/api/v1/accounts/users/deactivation-requests/${requestId}/approve/`
    );
    return data;
  },
  rejectDeactivationRequest: async (requestId: number | string) => {
    const { data } = await apiClient.post<{ detail: string }>(
      `/api/v1/accounts/users/deactivation-requests/${requestId}/reject/`
    );
    return data;
  },
};

export const catalogApi = {
  listProducts: async (params: Record<string, string | number | boolean | undefined> = {}) => {
    const { data } = await apiClient.get<PaginatedResponse<Product> | Product[]>(
      '/api/v1/catalog/products/',
      { params }
    );
    return Array.isArray(data)
      ? { count: data.length, next: null, previous: null, results: data }
      : data;
  },
  createProduct: async (payload: Partial<Product>) => {
    const { data } = await apiClient.post<Product>('/api/v1/catalog/products/', payload);
    return data;
  },
  updateProduct: async (id: number | string, payload: Partial<Product>) => {
    const { data } = await apiClient.patch<Product>(
      `/api/v1/catalog/products/${id}/`,
      payload
    );
    return data;
  },
  deleteProduct: async (id: number | string): Promise<void> => {
    await apiClient.delete(`/api/v1/catalog/products/${id}/`);
  },
  listSuppliers: async (params: Record<string, string | number | boolean | undefined> = {}) => {
    const { data } = await apiClient.get<PaginatedResponse<Supplier> | Supplier[]>(
      '/api/v1/catalog/suppliers/',
      { params }
    );
    return Array.isArray(data)
      ? { count: data.length, next: null, previous: null, results: data }
      : data;
  },
  createSupplier: async (payload: Partial<Supplier>) => {
    const { data } = await apiClient.post<Supplier>(
      '/api/v1/catalog/suppliers/',
      payload
    );
    return data;
  },
};

export const inventoryApi = {
  listMovements: async (params?: Record<string, string | number | undefined>) => {
    const { data } = await apiClient.get<PaginatedResponse<StockMovement> | StockMovement[]>(
      '/api/v1/inventory/stock-movements/',
      { params }
    );
    return Array.isArray(data)
      ? { count: data.length, next: null, previous: null, results: data }
      : data;
  },
  createMovement: async (payload: Partial<StockMovement>) => {
    const { data } = await apiClient.post<StockMovement>(
      '/api/v1/inventory/stock-movements/',
      payload
    );
    return data;
  },
  adjustMovement: async (payload: AdjustStockMovementPayload) => {
    const { data } = await apiClient.post<StockMovement>(
      '/api/v1/inventory/stock-movements/adjust/',
      payload
    );
    return data;
  },
  reserveStock: async (payload: StockReservationPayload) => {
    const { data } = await apiClient.post<StockReservationResponse>(
      '/api/v1/inventory/stock-movements/reserve/',
      payload
    );
    return data;
  },
  releaseStock: async (payload: StockReservationPayload) => {
    const { data } = await apiClient.post<StockReservationResponse>(
      '/api/v1/inventory/stock-movements/release/',
      payload
    );
    return data;
  },
  listAlerts: async () => {
    const { data } = await apiClient.get<PaginatedResponse<LowStockAlert> | LowStockAlert[]>(
      '/api/v1/inventory/low-stock-alerts/'
    );
    return Array.isArray(data)
      ? { count: data.length, next: null, previous: null, results: data }
      : data;
  },
  resolveAlert: async (id: string | number, payload?: ResolveAlertPayload) => {
    const { data } = await apiClient.post<LowStockAlert>(
      `/api/v1/inventory/low-stock-alerts/${id}/resolve/`,
      payload ?? { status: 'RESOLVED' }
    );
    return data;
  },
};

export const ordersApi = {
  listPurchaseOrders: async (params?: Record<string, string | number | undefined>) => {
    const { data } = await apiClient.get<PaginatedResponse<PurchaseOrder> | PurchaseOrder[]>(
      '/api/v1/orders/purchase-orders/',
      { params }
    );
    return Array.isArray(data)
      ? { count: data.length, next: null, previous: null, results: data }
      : data;
  },
  createPurchaseOrder: async (payload: Partial<PurchaseOrder> | Record<string, unknown>) => {
    const { data } = await apiClient.post<PurchaseOrder>(
      '/api/v1/orders/purchase-orders/',
      payload
    );
    return data;
  },
  approvePurchaseOrder: async (id: string | number) => {
    const { data } = await apiClient.post<PurchaseOrder>(
      `/api/v1/orders/purchase-orders/${id}/approve/`
    );
    return data;
  },
  receivePurchaseOrder: async (id: string | number, payload: ReceivePurchaseOrderPayload) => {
    const { data } = await apiClient.post<PurchaseOrder>(
      `/api/v1/orders/purchase-orders/${id}/receive/`,
      payload
    );
    return data;
  },
  listSalesOrders: async (params?: Record<string, string | number | undefined>) => {
    const { data } = await apiClient.get<PaginatedResponse<SalesOrder> | SalesOrder[]>(
      '/api/v1/orders/sales-orders/',
      { params }
    );
    return Array.isArray(data)
      ? { count: data.length, next: null, previous: null, results: data }
      : data;
  },
  createSalesOrder: async (payload: Partial<SalesOrder> | Record<string, unknown>) => {
    const { data } = await apiClient.post<SalesOrder>(
      '/api/v1/orders/sales-orders/',
      payload
    );
    return data;
  },
  confirmSalesOrder: async (id: string | number) => {
    const { data } = await apiClient.post<SalesOrder>(
      `/api/v1/orders/sales-orders/${id}/confirm/`
    );
    return data;
  },
  fulfillSalesOrder: async (id: string | number) => {
    const { data } = await apiClient.post<SalesOrder>(
      `/api/v1/orders/sales-orders/${id}/fulfill/`
    );
    return data;
  },
};

export const organizationsApi = {
  listOrganizations: async () => {
    const { data } = await apiClient.get<PaginatedResponse<Organization> | Organization[]>(
      '/api/v1/organizations/organizations/'
    );
    return Array.isArray(data)
      ? { count: data.length, next: null, previous: null, results: data }
      : data;
  },
};

export const reportingApi = {
  getInventoryValuation: async () => {
    const { data } = await apiClient.get<ReportSummary>(
      '/api/v1/reporting/reports/inventory-valuation/'
    );
    return data;
  },
  getLowStockReport: async () => {
    const { data } = await apiClient.get<ReportSummary>(
      '/api/v1/reporting/reports/low-stock/'
    );
    return data;
  },
  getSalesOrderTotals: async () => {
    const { data } = await apiClient.get<ReportSummary>(
      '/api/v1/reporting/reports/sales-orders/'
    );
    return data;
  },
  getPurchaseOrderTotals: async () => {
    const { data } = await apiClient.get<ReportSummary>(
      '/api/v1/reporting/reports/purchase-orders/'
    );
    return data;
  },
};