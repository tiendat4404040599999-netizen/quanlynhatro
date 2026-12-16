import type { PaginationMeta, UserRole } from "@/types/api";

export type RoomStatus = "AVAILABLE" | "OCCUPIED" | "MAINTENANCE" | "RESERVED";
export type InvoiceStatus = "UNPAID" | "PENDING_CONFIRM" | "PARTIAL" | "PAID" | "OVERDUE";
export type ContractStatus = "ACTIVE" | "EXPIRING_SOON" | "EXPIRED" | "TERMINATED";
export type TicketStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";
export type TicketPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";
export type TicketCategory = "MAINTENANCE" | "BILLING" | "SECURITY" | "CONTRACT" | "OTHER";
export type AssetCategory = "Điện lạnh" | "Nội thất" | "PCCC" | "Khác";
export type AssetCondition = "NEW" | "GOOD" | "DAMAGED" | "REPAIRING" | "DISPOSED";
export type TemporaryResidenceStatus = "REGISTERED" | "PENDING" | "EXPIRED";
export type NotificationType = "INVOICE" | "PAYMENT" | "TICKET" | "CONTRACT" | "SYSTEM";

export interface PropertySummary {
  id: number;
  owner_id: number;
  name: string;
  address: string;
  total_floors: number;
  bank_name: string | null;
  bank_account_no: string | null;
  bank_account_name: string | null;
  bank_bin: string | null;
  default_electricity_price: number | string;
  default_water_price: number | string;
  description: string | null;
  total_rooms: number;
  occupied_rooms: number;
  available_rooms: number;
  maintenance_rooms: number;
  reserved_rooms: number;
  created_at: string;
  updated_at: string;
}

export interface PropertyPayload {
  name: string;
  address: string;
  total_floors: number;
  bank_name?: string | null;
  bank_account_no?: string | null;
  bank_account_name?: string | null;
  bank_bin?: string | null;
  default_electricity_price: number;
  default_water_price: number;
  description?: string | null;
}

export interface CurrentRoomTenantSummary {
  id: number;
  user_id: number;
  full_name: string;
  email: string;
  phone: string | null;
  id_card_number: string;
  temporary_residence_status: TemporaryResidenceStatus;
}

export interface CurrentRoomContractSummary {
  id: number;
  contract_code: string;
  start_date: string;
  end_date: string;
  monthly_rent: number | string;
  deposit_amount: number | string;
  status: ContractStatus;
}

export interface RoomItem {
  id: number;
  property_id: number;
  property_name: string | null;
  room_number: string;
  floor: number;
  area_sqm: number;
  base_rent: number | string;
  max_occupants: number;
  status: RoomStatus;
  description: string | null;
  current_contract: CurrentRoomContractSummary | null;
  current_tenant: CurrentRoomTenantSummary | null;
  created_at: string;
  updated_at: string;
}

export interface RoomPayload {
  property_id?: number;
  room_number: string;
  floor: number;
  area_sqm: number;
  base_rent: number;
  max_occupants: number;
  status: RoomStatus;
  description?: string | null;
}

export interface RoomBulkPayload {
  property_id: number;
  floor: number;
  from_number: number;
  to_number: number;
  prefix: string;
  area_sqm: number;
  base_rent: number;
  max_occupants: number;
  status: RoomStatus;
  description?: string | null;
  skip_existing: boolean;
}

export interface RoomBulkResult {
  created_count: number;
  skipped_room_numbers: string[];
  rooms: RoomItem[];
}

export interface AssetItem {
  id: number;
  property_id: number;
  property_name: string | null;
  room_id: number | null;
  room_number: string | null;
  code: string;
  name: string;
  category: AssetCategory;
  purchase_date: string | null;
  purchase_price: number | string;
  warranty_until: string | null;
  condition: AssetCondition;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface AssetPayload {
  property_id: number;
  room_id: number | null;
  code: string;
  name: string;
  category: AssetCategory;
  purchase_date?: string | null;
  purchase_price: number;
  warranty_until?: string | null;
  condition: AssetCondition;
  notes?: string | null;
}

export interface AssetTransferPayload {
  target_room_id: number | null;
  condition?: AssetCondition | null;
  notes?: string | null;
}

export interface AssetConditionPayload {
  condition: AssetCondition;
  notes?: string | null;
}

export interface StaffPermissions {
  collect_payment: boolean;
  record_utilities: boolean;
  handle_tickets: boolean;
  manage_rooms: boolean;
}

export interface StaffAssignmentInput {
  property_id: number;
  position: string;
  salary: number;
  permissions: StaffPermissions;
}

export interface StaffAssignmentItem {
  id: number;
  property_id: number;
  property_name: string | null;
  position: string;
  salary: number | string;
  permissions_json: Partial<StaffPermissions>;
  created_at: string;
  updated_at: string;
}

export interface StaffItem {
  id: number;
  email: string;
  phone: string | null;
  full_name: string;
  avatar_url: string | null;
  role: UserRole;
  is_active: boolean;
  assignments: StaffAssignmentItem[];
  created_at: string;
  updated_at: string;
}

export interface StaffCreatePayload {
  email: string;
  password: string;
  full_name: string;
  phone?: string | null;
  assignments: StaffAssignmentInput[];
}

export interface StaffUpdatePayload {
  full_name?: string;
  phone?: string | null;
  new_password?: string | null;
}

export interface AuditLogItem {
  id: number;
  user_id: number | null;
  actor_name: string | null;
  actor_email: string | null;
  actor_role: UserRole | null;
  action: string;
  entity_type: string;
  entity_id: string;
  details_json: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

export interface InvoiceItem {
  id: number;
  invoice_code: string;
  property_id: number;
  property_name: string | null;
  contract_id: number;
  contract_code: string | null;
  room_id: number;
  room_number: string | null;
  tenant_id: number;
  tenant_name: string | null;
  month: string;
  rent_amount: number | string;
  elec_amount: number | string;
  water_amount: number | string;
  service_amount: number | string;
  other_fees: number | string;
  discount: number | string;
  total_amount: number | string;
  paid_amount: number | string;
  remaining_amount: number | string;
  status: InvoiceStatus;
  due_date: string;
  qr_url: string | null;
  payment_proof_url: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TicketSummaryItem {
  id: number;
  ticket_code: string;
  property_id: number;
  property_name: string | null;
  room_id: number;
  room_number: string | null;
  tenant_id: number;
  tenant_name: string | null;
  tenant_phone: string | null;
  category: TicketCategory;
  priority: TicketPriority;
  title: string;
  description: string;
  images_json: string[];
  status: TicketStatus;
  assigned_to: number | null;
  assignee_name: string | null;
  resolution_note: string | null;
  tenant_rating: number | null;
  tenant_feedback: string | null;
  created_at: string;
  updated_at: string;
}

export interface TicketAdminUpdatePayload {
  assigned_to?: number | null;
  status?: TicketStatus | null;
  resolution_note?: string | null;
  create_expense?: boolean;
  expense_amount?: number | null;
  expense_description?: string | null;
  expense_date?: string | null;
}

export interface TicketAdminUpdateResult extends TicketSummaryItem {
  created_expense_id: number | null;
}

export interface TenantItem {
  id: number;
  user_id: number;
  full_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  is_active: boolean;
  id_card_number: string;
  id_card_front_url: string | null;
  id_card_back_url: string | null;
  hometown: string | null;
  occupation: string | null;
  emergency_contact: string | null;
  vehicle_plate: string | null;
  temporary_residence_status: TemporaryResidenceStatus;
  active_contract_code: string | null;
  active_room_number: string | null;
  created_at: string;
  updated_at: string;
}

export interface TenantCreatePayload {
  full_name: string;
  email: string;
  phone?: string | null;
  password?: string | null;
  id_card_number: string;
  id_card_front_url?: string | null;
  id_card_back_url?: string | null;
  hometown?: string | null;
  occupation?: string | null;
  emergency_contact?: string | null;
  vehicle_plate?: string | null;
  temporary_residence_status: TemporaryResidenceStatus;
}

export interface TenantCreateResult extends TenantItem {
  initial_credentials: {
    email: string;
    password: string;
    role: UserRole;
  };
}

export interface TenantUpdatePayload {
  full_name?: string;
  phone?: string | null;
  avatar_url?: string | null;
  id_card_number?: string;
  id_card_front_url?: string | null;
  id_card_back_url?: string | null;
  hometown?: string | null;
  occupation?: string | null;
  emergency_contact?: string | null;
  vehicle_plate?: string | null;
  temporary_residence_status?: TemporaryResidenceStatus;
}

export interface CoTenantInfo {
  full_name: string;
  phone?: string;
  id_card_number?: string;
}

export interface HandoverAssetSnapshot {
  asset_id?: number;
  asset_code: string;
  name: string;
  category?: string;
  condition: string;
  quantity: number;
}

export interface ContractItem {
  id: number;
  contract_code: string;
  property_id: number;
  property_name: string | null;
  room_id: number;
  room_number: string | null;
  tenant_id: number;
  tenant_name: string | null;
  tenant_phone: string | null;
  co_tenants_json: CoTenantInfo[];
  start_date: string;
  end_date: string;
  monthly_rent: number | string;
  deposit_amount: number | string;
  payment_day: number;
  electricity_price: number | string;
  water_price: number | string;
  service_fees_json: Record<string, number>;
  handover_assets_json: HandoverAssetSnapshot[];
  status: ContractStatus;
  days_until_expiry: number | null;
  is_expiring_soon: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContractCreatePayload {
  contract_code?: string | null;
  room_id: number;
  tenant_id: number;
  co_tenants_json: CoTenantInfo[];
  start_date: string;
  end_date: string;
  monthly_rent?: number | null;
  deposit_amount: number;
  payment_day: number;
  electricity_price?: number | null;
  water_price?: number | null;
  service_fees_json: Record<string, number>;
  notes?: string | null;
}

export interface ContractRenewPayload {
  new_end_date: string;
  new_monthly_rent?: number | null;
  new_electricity_price?: number | null;
  new_water_price?: number | null;
  notes?: string | null;
}

export interface ContractTerminatePayload {
  termination_date?: string | null;
  damage_deduction: number;
  other_deduction: number;
  notes?: string | null;
}

export interface ContractTerminationSettlement {
  contract: ContractItem;
  deposit_amount: number | string;
  unpaid_invoices_total: number | string;
  unpaid_invoice_codes: string[];
  damage_deduction: number | string;
  other_deduction: number | string;
  net_settlement: number | string;
  refund_amount: number | string;
  tenant_owes_amount: number | string;
}

export interface UtilityReadingItem {
  id: number;
  property_id: number;
  room_id: number;
  room_number: string | null;
  month: string;
  elec_old: number;
  elec_new: number;
  elec_used: number;
  water_old: number;
  water_new: number;
  water_used: number;
  meter_image_url: string | null;
  recorded_by: number | null;
  recorded_at: string;
  created_at: string;
  updated_at: string;
}

export interface UtilityPreviousSuggestion {
  room_id: number;
  room_number: string;
  suggested_elec_old: number;
  suggested_water_old: number;
  previous_month: string | null;
}

export interface UtilityBulkItemPayload {
  room_id: number;
  elec_old: number;
  elec_new: number;
  water_old: number;
  water_new: number;
  meter_image_url?: string | null;
}

export interface UtilityBulkPayload {
  property_id: number;
  month: string;
  readings: UtilityBulkItemPayload[];
}

export interface InvoiceGeneratePayload {
  month: string;
  property_id?: number | null;
  other_fees: number;
  discount: number;
  skip_existing: boolean;
}

export interface InvoiceGenerateResult {
  month: string;
  generated_count: number;
  skipped_count: number;
  warnings: string[];
  invoices: InvoiceItem[];
}

export interface InvoiceConfirmPaymentPayload {
  amount: number;
  payment_note?: string | null;
}

export type ExpenseCategory =
  | "Sửa chữa"
  | "Lương nhân viên"
  | "Điện nước chung"
  | "Mua tài sản"
  | "Khác";

export interface ExpenseItem {
  id: number;
  property_id: number;
  property_name: string | null;
  room_id: number | null;
  room_number: string | null;
  category: ExpenseCategory;
  amount: number | string;
  expense_date: string;
  description: string;
  created_by: number | null;
  creator_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExpensePayload {
  property_id: number;
  room_id?: number | null;
  category: ExpenseCategory;
  amount: number;
  expense_date: string;
  description: string;
}

export interface UploadFileResult {
  filename: string;
  original_filename: string;
  folder: string;
  content_type: string;
  size_bytes: number;
  url: string;
}

export interface NotificationItem {
  id: number;
  user_id: number;
  title: string;
  message: string;
  type: NotificationType;
  is_read: boolean;
  link_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationListData {
  items: NotificationItem[];
  unread_count: number;
  meta: PaginationMeta;
}

export interface OccupancySummary {
  total_rooms: number;
  occupied_rooms: number;
  available_rooms: number;
  reserved_rooms: number;
  maintenance_rooms: number;
  occupancy_rate: number;
}

export interface MonthlyFinancialSummary {
  total_billed: number | string;
  actual_revenue: number | string;
  outstanding_debt: number | string;
  total_all_time_debt: number | string;
  total_expenses: number | string;
  net_profit: number | string;
}

export interface MonthlyFinancialPoint {
  month: string;
  revenue: number | string;
  expense: number | string;
  profit: number | string;
}

export interface ExpiringContractAlert {
  contract_id: number;
  contract_code: string;
  property_name: string;
  room_number: string;
  tenant_name: string;
  end_date: string;
  days_remaining: number;
  status: ContractStatus;
}

export interface OverdueInvoiceAlert {
  invoice_id: number;
  invoice_code: string;
  property_name: string;
  room_number: string;
  tenant_name: string;
  month: string;
  due_date: string;
  remaining_amount: number | string;
  status: InvoiceStatus;
}

export interface UrgentTicketAlert {
  ticket_id: number;
  ticket_code: string;
  property_name: string;
  room_number: string;
  title: string;
  priority: TicketPriority;
  status: TicketStatus;
  created_at: string;
}

export interface DashboardReport {
  month: string;
  property_id: number | null;
  occupancy: OccupancySummary;
  financials: MonthlyFinancialSummary;
  chart_6_months: MonthlyFinancialPoint[];
  alerts: {
    expiring_contracts: ExpiringContractAlert[];
    overdue_invoices: OverdueInvoiceAlert[];
    urgent_tickets: UrgentTicketAlert[];
  };
}

export interface ContactPerson {
  full_name: string;
  phone: string | null;
  email: string;
  position: string | null;
}

export interface TenantOverview {
  tenant_id: number;
  full_name: string;
  email: string;
  phone: string | null;
  temporary_residence_status: TemporaryResidenceStatus;
  current_room: {
    room_id: number;
    room_number: string;
    floor: number;
    area_sqm: number;
    contract_id: number;
    contract_code: string;
    contract_status: ContractStatus;
    start_date: string;
    end_date: string;
    monthly_rent: number | string;
    deposit_amount: number | string;
    days_until_expiry: number;
  } | null;
  property: {
    property_id: number;
    name: string;
    address: string;
    bank_name: string | null;
    bank_account_no: string | null;
    bank_account_name: string | null;
    bank_bin: string | null;
    default_electricity_price: number | string;
    default_water_price: number | string;
  } | null;
  landlord_contact: ContactPerson | null;
  staff_contacts: ContactPerson[];
  unpaid_invoices: {
    unpaid_count: number;
    pending_confirm_count: number;
    overdue_count: number;
    total_remaining_amount: number | string;
  };
  open_tickets_count: number;
  unread_notifications_count: number;
}

export interface TenantInvoiceUtility {
  elec_old: number;
  elec_new: number;
  elec_used: number;
  water_old: number;
  water_new: number;
  water_used: number;
  meter_image_url: string | null;
}

export interface TenantInvoiceItem extends InvoiceItem {
  utility_reading: TenantInvoiceUtility | null;
}

export interface TenantUtilityHistoryPoint {
  month: string;
  elec_used: number;
  water_used: number;
}

export interface TenantInvoicesResponse {
  items: TenantInvoiceItem[];
  meta: PaginationMeta;
  utility_history_6_months: TenantUtilityHistoryPoint[];
}

export interface TenantSubmitPaymentPayload {
  payment_proof_url: string;
  note?: string | null;
}

export interface TenantTicketCreatePayload {
  category: TicketCategory;
  priority: TicketPriority;
  title: string;
  description: string;
  images_json: string[];
  room_id?: number | null;
}

export interface TenantTicketRatePayload {
  rating: number;
  comment?: string | null;
}
