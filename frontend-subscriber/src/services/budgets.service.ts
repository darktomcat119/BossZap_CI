import { api } from '@/lib/api';
import type { ApiResponse } from '@/lib/api';
import type {
  Budget,
  BudgetCreate,
  BudgetStatus,
  BudgetsParams,
  DocumentStatusLog,
  PipelineData,
  ServiceBoard,
  ServiceStatus,
} from '@/lib/types';

function toQuery(params: Record<string, string | number | undefined>): string {
  const entries = Object.entries(params).filter(
    ([, v]) => v !== undefined && v !== '',
  );
  if (entries.length === 0) return '';
  return '?' + new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString();
}

export const budgetsService = {
  /** List budgets with optional filters and pagination. */
  async getAll(params: BudgetsParams = {}): Promise<ApiResponse<Budget[]>> {
    const qs = toQuery({
      status: params.status,
      documentType: params.documentType,
      search: params.search,
      page: params.page,
      limit: params.limit,
    });
    return api.get<Budget[]>(`/budgets${qs}`);
  },

  /** Get a single budget by ID. */
  async getById(id: string): Promise<ApiResponse<Budget>> {
    return api.get<Budget>(`/budgets/${id}`);
  },

  /** Create a new budget / quotation. */
  async create(data: BudgetCreate): Promise<ApiResponse<Budget>> {
    return api.post<Budget>('/budgets', data);
  },

  /** Update the status of a budget (draft -> sent -> accepted / rejected). */
  async updateStatus(
    id: string,
    status: BudgetStatus,
  ): Promise<ApiResponse<Budget>> {
    return api.patch<Budget>(`/budgets/${id}/status`, { status });
  },

  /** Generate (or regenerate) the PDF for a budget. Returns the updated budget with pdf_url. */
  async generatePdf(id: string): Promise<ApiResponse<Budget>> {
    return api.post<Budget>(`/budgets/${id}/pdf`, {});
  },

  /** Get (creating if needed) the public share token for a budget. */
  async share(id: string): Promise<ApiResponse<{ share_token: string }>> {
    return api.post<{ share_token: string }>(`/budgets/${id}/share`, {});
  },

  /** Delete a budget / service order permanently. */
  async delete(id: string): Promise<ApiResponse<void>> {
    return api.delete<void>(`/budgets/${id}`);
  },

  /** Count and total of open (draft/sent) budgets. */
  async getPendingSummary(): Promise<ApiResponse<{ count: number; total: number }>> {
    return api.get<{ count: number; total: number }>('/budgets/summary/pending');
  },

  /** Pipeline view: budgets grouped by status + conversion metrics. */
  async getPipeline(range?: {
    startDate?: string;
    endDate?: string;
  }): Promise<ApiResponse<PipelineData>> {
    const qs = toQuery({
      startDate: range?.startDate,
      endDate: range?.endDate,
    });
    return api.get<PipelineData>(`/budgets/pipeline${qs}`);
  },

  /** Service-order board: orders grouped by work status. */
  async getServiceBoard(): Promise<ApiResponse<ServiceBoard>> {
    return api.get<ServiceBoard>('/budgets/service-board');
  },

  /** Move a service order through its work lifecycle. */
  async updateServiceStatus(
    id: string,
    serviceStatus: ServiceStatus,
  ): Promise<ApiResponse<Budget>> {
    return api.patch<Budget>(`/budgets/${id}/service-status`, {
      service_status: serviceStatus,
    });
  },

  /** Edit an orçamento (only while draft/sent and document_type='budget'). */
  async update(
    id: string,
    data: Partial<BudgetCreate>,
  ): Promise<ApiResponse<Budget>> {
    return api.patch<Budget>(`/budgets/${id}`, data);
  },

  /** Convert an accepted budget into an OS (suffix -OS on number). */
  async convertToOS(id: string): Promise<ApiResponse<Budget>> {
    return api.post<Budget>(`/budgets/${id}/convert-to-os`, {});
  },

  /** Estornar uma OS de volta para orçamento editável (suffix -R{n}). */
  async revertToBudget(
    id: string,
    opts: { reason?: string; force?: boolean } = {},
  ): Promise<ApiResponse<Budget>> {
    return api.post<Budget>(`/budgets/${id}/revert-to-budget`, opts);
  },

  /** Audit trail for a budget / OS. */
  async getHistory(id: string): Promise<ApiResponse<DocumentStatusLog[]>> {
    return api.get<DocumentStatusLog[]>(`/budgets/${id}/history`);
  },
};
