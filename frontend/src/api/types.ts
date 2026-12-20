export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export type UserRole =
  | 'PLATFORM_ADMIN'
  | 'ORG_ADMIN'
  | 'WAREHOUSE_MANAGER'
  | 'SALES_OPERATOR'
  | 'AUDITOR';

export type TenantRole =
  | 'ORG_ADMIN'
  | 'WAREHOUSE_MANAGER'
  | 'SALES_OPERATOR'
  | 'AUDITOR';

export interface UserProfile {
  id: number | string;
  email: string;
  first_name?: string;
  last_name?: string;
  full_name?: string;
  role?: UserRole | string;
  organization: number | string | null;
  organization_name?: string;
  is_active?: boolean;
  created_at?: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  full_name: string;
  organization_name?: string;
  organization_id?: number | string;
  organization_slug?: string;
  role?: TenantRole;
}

export interface AuthTokenResponse {
  access?: string;
  refresh?: string;
  user?: UserProfile;
}

export interface Product {
  id: number | string;
  sku: string;
  name: string;
  unit_of_measure: string;
  quantity_on_hand: number;
  reserved_quantity?: number;
  reorder_level?: number;
  unit_price?: string;
  is_active: boolean;
  created_at: string;
}

export interface Supplier {
  id: number | string;
  name: string;
  contact_name: string;
  email?: string;
  phone?: string;
  payment_terms: string;
  is_active: boolean;
}

export type MovementType = 'PURCHASE_IN' | 'SALE_OUT' | 'ADJUSTMENT' | 'RETURN';

export interface StockMovement {
  id: number | string;
  product: number | string;
  product_sku?: string;
  movement_type: MovementType;
  quantity_delta: number;
  quantity_after: number;
  reference_type?: string;
  reference_id?: string;
  actor?: number | string | null;
  actor_email?: string | null;
  reason?: string;
  created_at: string;
}

export interface LowStockAlert {
  id: number | string;
  product: number | string;
  product_name?: string;
  current_quantity: number;
  threshold: number;
  is_resolved: boolean;
  created_at: string;
}

export interface Organization {
  id: number | string;
  name: string;
  slug?: string;
  created_at?: string;
}

export interface PurchaseOrder {
  id: number | string;
  supplier: number | string;
  supplier_name?: string;
  status: string;
  total_amount?: string | number;
  reference?: string;
  notes?: string;
  created_at: string;
}

export interface SalesOrder {
  id: number | string;
  customer_name?: string;
  status: string;
  total_amount?: string | number;
  reference?: string;
  notes?: string;
  created_at: string;
}

export type ReportSummary = Record<string, unknown>;