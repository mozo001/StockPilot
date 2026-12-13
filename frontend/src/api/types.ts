export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface UserProfile {
  id: number | string;
  email: string;
  full_name?: string;
  role?: string;
  organization: number | string;
  organization_name?: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  full_name: string;
  organization_name: string;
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

export interface StockMovement {
  id: number | string;
  product: number | string;
  product_name?: string;
  movement_type: 'IN' | 'OUT' | 'ADJUSTMENT';
  quantity: number;
  reference?: string;
  notes?: string;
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