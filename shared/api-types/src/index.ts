export type UserRole = "customer" | "restaurant" | "captain" | "admin";

export type ApprovalStatus =
  | "PENDING"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "SUSPENDED";

export type OrderStatus =
  | "draft"
  | "pending"
  | "confirmed"
  | "preparing"
  | "ready_for_pickup"
  | "assigned_to_captain"
  | "picked_up"
  | "on_the_way"
  | "delivered"
  | "cancelled"
  | "rejected"
  | "refunded";

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface ApiFailure {
  success: false;
  message: string;
  code?: string;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export interface OrderSummary {
  id: number | string;
  storeId: number | string;
  customerName: string;
  itemsSummary: string;
  subtotalAmount?: number | string | null;
  deliveryFee?: number | string | null;
  discountAmount?: number | string | null;
  taxAmount?: number | string | null;
  totalPrice: number | string;
  status: OrderStatus;
  createdAt: string;
  expectedDeliveryAt?: string | null;
  expectedDeliveryMinutes?: number | null;
}
