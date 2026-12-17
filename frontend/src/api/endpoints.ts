import { apiClient } from './client';
import type {
  AuthTokenResponse,
  LowStockAlert,
  PaginatedResponse,
  Product,
  RegisterPayload,
  StockMovement,
  Supplier,
  UserProfile,
} from './types';

export const authApi = {
  login: async (email: string, password: string) => {
    const { data } = await apiClient.post<{ access: string; refresh: string }>(
      '/api/v1/auth/token/',
      { email, password }
    );
    return data;
  },
  register: async (payload: RegisterPayload) => {
    // Requires a `register` @action on `UserViewSet` -> `/api/v1/accounts/users/register/`
    const { data } = await apiClient.post<AuthTokenResponse>(
      '/api/v1/accounts/users/register/',
      payload
    );
    return data;
  },
  getMe: async () => {
    // Requires a `me` @action on `UserViewSet` -> `/api/v1/accounts/users/me/`
    const { data } = await apiClient.get<UserProfile>('/api/v1/accounts/users/me/');
    return data;
  },
};

export const catalogApi = {
  listProducts: async (params: Record<string, string | number | boolean | undefined>) => {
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
  updateProduct: async (id: string | number, payload: Partial<Product>) => {
    const { data } = await apiClient.patch<Product>(`/api/v1/catalog/products/${id}/`, payload);
    return data;
  },
  listSuppliers: async (params: Record<string, string | number | boolean | undefined>) => {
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
  listAlerts: async () => {
    const { data } = await apiClient.get<PaginatedResponse<LowStockAlert> | LowStockAlert[]>(
      '/api/v1/inventory/low-stock-alerts/'
    );
    return Array.isArray(data)
      ? { count: data.length, next: null, previous: null, results: data }
      : data;
  },
  resolveAlert: async (id: string | number) => {
    const { data } = await apiClient.patch<LowStockAlert>(
      `/api/v1/inventory/low-stock-alerts/${id}/`,
      { is_resolved: true }
    );
    return data;
  },
};