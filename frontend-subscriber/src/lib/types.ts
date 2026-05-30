// ─── Subscriber / Profile ────────────────────────────────────────────────────

export type PixKeyType = 'cpf' | 'cnpj' | 'phone' | 'email' | 'random';

export interface SubscriberProfile {
  id: string;
  phone: string;
  business_name: string | null;
  owner_name: string | null;
  email: string | null;
  address: string | null;
  logo_url: string | null;
  preferred_language: string;
  status: string;
  plan_id: string | null;
  plan: Plan | null;
  onboarding_completed_at: string | null;
  created_at: string;
  updated_at: string;
  // PIX / CNPJ / bank — Brazilian payment fields (Janete May 26 ask).
  pix_key: string | null;
  pix_key_type: PixKeyType | null;
  bank_name: string | null;
  cnpj: string | null;
  // Brand color used in PDFs (Total Geral box + accents). NULL = use
  // the legacy brand orange.
  primary_color: string | null;
}

export interface Plan {
  id: string;
  name: string;
  description: string | null;
  price: number;
  currency: string;
  features: Record<string, unknown>;
  status: string;
  created_at: string;
  updated_at: string;
}

// ─── Auth ────────────────────────────────────────────────────────────────────

export interface AuthTokens {
  access_token: string;
  refresh_token: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  name?: string;
  phone: string;
  password: string;
  business_name?: string;
  owner_name?: string;
  email?: string;
}

export interface AuthResponse {
  subscriber: SubscriberProfile;
  tokens: AuthTokens;
}

// ─── Financial Records ───────────────────────────────────────────────────────

export type FinancialRecordType = 'income' | 'expense';

export interface FinancialRecord {
  id: string;
  subscriber_id: string;
  type: FinancialRecordType;
  amount: number;
  description: string | null;
  category: string | null;
  reference_person: string | null;
  record_date: string;
  created_at: string;
  updated_at: string;
}

export interface FinancialRecordCreate {
  type: FinancialRecordType;
  amount: number;
  description?: string;
  category?: string;
  reference_person?: string;
  record_date: string;
}

export interface FinancialSummary {
  total_income: number;
  total_expense: number;
  net: number;
  count: number;
}

export interface CategoryBreakdown {
  category: string;
  total: number;
  count: number;
}

export interface DailyTotal {
  date: string;
  income: number;
  expense: number;
}

export interface MonthlyTrend {
  month: string;
  income: number;
  expense: number;
  net: number;
}

export interface FinancialRecordsParams {
  type?: FinancialRecordType;
  category?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
  page?: number;
  limit?: number;
}

// ─── Events ──────────────────────────────────────────────────────────────────

export type EventStatus = 'scheduled' | 'completed' | 'cancelled';

export interface CalendarEvent {
  id: string;
  subscriber_id: string;
  title: string;
  description: string | null;
  event_date: string;
  event_time: string | null;
  location: string | null;
  status: EventStatus;
  created_at: string;
  updated_at: string;
}

export interface CalendarEventCreate {
  title: string;
  description?: string;
  event_date: string;
  event_time?: string;
  location?: string;
}

export interface CalendarEventUpdate {
  title?: string;
  description?: string;
  event_date?: string;
  event_time?: string;
  location?: string;
}

export interface EventsParams {
  status?: EventStatus;
  startDate?: string;
  endDate?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface CalendarDay {
  date: string;
  events: CalendarEvent[];
}

// ─── Budgets ─────────────────────────────────────────────────────────────────

export type BudgetStatus = 'draft' | 'sent' | 'accepted' | 'rejected';

export interface PipelineStage {
  count: number;
  total: number;
}

export interface PipelineData {
  stages: Record<BudgetStatus, PipelineStage>;
  metrics: {
    total_count: number;
    pipeline_value: number;
    won_value: number;
    win_rate: number;
    avg_ticket: number;
  };
}

export type ServiceStatus =
  | 'pending'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export interface ServiceBoard {
  stages: Record<ServiceStatus, PipelineStage>;
}

export interface BudgetItem {
  description: string;
  quantity: number;
  unit_price: number;
  total: number;
}

export interface Budget {
  id: string;
  subscriber_id: string;
  document_type: string;
  document_number: string | null;
  client_id?: string | null;
  client_name: string | null;
  client_phone: string | null;
  client_email: string | null;
  description: string | null;
  items: BudgetItem[];
  subtotal_amount?: number | null;
  discount_amount?: number | null;
  total_amount: number;
  status: BudgetStatus;
  service_status: ServiceStatus | null;
  scheduled_start: string | null;
  scheduled_end: string | null;
  pdf_url: string | null;
  share_token?: string | null;
  converted_from_budget_id?: string | null;
  converted_to_budget_id?: string | null;
  revision_count?: number;
  valid_until: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface BudgetCreate {
  document_type?: string;
  client_id?: string;
  client_name?: string;
  client_phone?: string;
  client_email?: string;
  description?: string;
  items: BudgetItem[];
  valid_until?: string;
  notes?: string;
  scheduled_start?: string;
  scheduled_end?: string;
  discount_amount?: number;
  discount_percentage?: number;
}

/** One entry in the budget / OS audit trail. */
export interface DocumentStatusLog {
  id: string;
  subscriber_id: string;
  budget_id: string;
  action:
    | 'edit'
    | 'status_change'
    | 'service_status_change'
    | 'convert_to_os'
    | 'revert_to_budget';
  from_type: string | null;
  to_type: string | null;
  from_status: string | null;
  to_status: string | null;
  from_service_status: string | null;
  to_service_status: string | null;
  reason: string | null;
  created_at: string;
}

export interface BudgetsParams {
  status?: BudgetStatus;
  documentType?: 'budget' | 'service_order';
  search?: string;
  page?: number;
  limit?: number;
}

// ─── Clientes (CRM) ──────────────────────────────────────────────────────────

export interface Client {
  id: string;
  subscriber_id: string;
  name: string;
  phone: string | null;
  email: string | null;
  document: string | null;
  address: string | null;
  notes: string | null;
  /**
   * Signed S3 URL for the client's photo, set via the WhatsApp bot
   * ("foto da Maria" + attached image). Null when no photo has been
   * uploaded — the UI falls back to a colored letter avatar.
   */
  avatar_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateClientPayload {
  name: string;
  phone?: string;
  email?: string;
  document?: string;
  address?: string;
  notes?: string;
}

export interface UpdateClientPayload {
  name?: string;
  phone?: string;
  email?: string;
  document?: string;
  address?: string;
  notes?: string;
  is_active?: boolean;
}

export interface ClientSummary {
  client: Client;
  budgets_total: number;
  budgets_count: number;
  pending_total: number;
  pending_count: number;
}

export interface ClientsParams {
  search?: string;
  includeInactive?: boolean;
}

// ─── Products / Catálogo ─────────────────────────────────────────────────────

export type ProductType = 'product' | 'service';

export interface Product {
  id: string;
  subscriber_id: string;
  name: string;
  description: string | null;
  sku: string | null;
  price: number;
  type: ProductType;
  unit: string;
  stock: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateProductPayload {
  name: string;
  description?: string;
  sku?: string;
  price: number;
  type?: ProductType;
  unit?: string;
  stock?: number;
}

export interface UpdateProductPayload {
  name?: string;
  description?: string;
  sku?: string;
  price?: number;
  type?: ProductType;
  unit?: string;
  stock?: number;
  is_active?: boolean;
}

export interface ProductsParams {
  type?: ProductType;
  search?: string;
  includeInactive?: boolean;
}

// ─── Subscriber Categories ───────────────────────────────────────────────────

export type CategoryType = 'income' | 'expense' | 'both';

export interface SubscriberCategory {
  id: string;
  subscriber_id: string;
  name: string;
  type: CategoryType;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateCategoryPayload {
  name: string;
  type?: CategoryType;
}

export interface UpdateCategoryPayload {
  name?: string;
  type?: CategoryType;
  is_active?: boolean;
}

// ─── Profile Update ──────────────────────────────────────────────────────────

export interface ProfileUpdate {
  business_name?: string;
  owner_name?: string;
  email?: string;
  address?: string;
  preferred_language?: string;
  pix_key?: string;
  pix_key_type?: PixKeyType;
  bank_name?: string;
  cnpj?: string;
  primary_color?: string;
}

// ─── Trial status (for the dashboard banner + limit UX) ──────────────────────

export type TrialState =
  | 'active'
  | 'trialing'
  | 'trial_limit_pdf'
  | 'trial_limit_message'
  | 'trial_limit_ai'
  | 'trial_expired';

export interface TrialStatus {
  state: TrialState;
  trial_ends_at: string | null;
  days_left: number | null;
  pdf_used: number;
  pdf_limit: number;
  message_used: number;
  message_limit: number;
  ai_call_used: number;
  ai_call_limit: number;
}

// ─── WebSocket events ────────────────────────────────────────────────────────

export type WebSocketEventName =
  | 'financial:created'
  | 'event:created'
  | 'budget:created'
  | 'client:updated'
  | 'subscription:updated';

export interface WebSocketEventMap {
  'financial:created': FinancialRecord;
  'event:created': CalendarEvent;
  'budget:created': Budget;
  /**
   * Fired after a client's avatar or profile is changed server-side
   * (WhatsApp CLIENT_PHOTO_SET or CRM upload). Carries the full
   * client row with a freshly-signed avatar_url so the listener can
   * patch the local list inline.
   */
  'client:updated': Client;
  'subscription:updated': { subscriber_id: string; status: string; plan_id: string | null };
}
