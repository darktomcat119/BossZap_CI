import { api } from '@/lib/api';
import type { ApiResponse } from '@/lib/api';
import type {
  Client,
  ClientSummary,
  CreateClientPayload,
  UpdateClientPayload,
  ClientsParams,
} from '@/lib/types';

export const clientsService = {
  async list(params: ClientsParams = {}): Promise<ApiResponse<Client[]>> {
    const search = new URLSearchParams();
    if (params.search) search.set('search', params.search);
    if (params.includeInactive) search.set('includeInactive', 'true');
    const qs = search.toString();
    return api.get<Client[]>(`/clients${qs ? `?${qs}` : ''}`);
  },

  async get(id: string): Promise<ApiResponse<Client>> {
    return api.get<Client>(`/clients/${id}`);
  },

  async summary(id: string): Promise<ApiResponse<ClientSummary>> {
    return api.get<ClientSummary>(`/clients/${id}/summary`);
  },

  async create(data: CreateClientPayload): Promise<ApiResponse<Client>> {
    return api.post<Client>('/clients', data);
  },

  async update(
    id: string,
    data: UpdateClientPayload,
  ): Promise<ApiResponse<Client>> {
    return api.patch<Client>(`/clients/${id}`, data);
  },

  async remove(id: string): Promise<void> {
    await api.delete(`/clients/${id}`);
  },

  /**
   * Upload a client photo from the CRM. Server resizes to 512×512 +
   * mozjpeg q82 before storing in S3. Returns the client with the
   * freshly-signed avatar_url so the UI can update immediately.
   *
   * Complements the WhatsApp-driven flow (CLIENT_PHOTO_SET intent):
   * Janete can now set photos for clients she's never WhatsApp'd.
   */
  async uploadAvatar(id: string, file: File): Promise<ApiResponse<Client>> {
    const formData = new FormData();
    formData.append('photo', file);
    return api.post<Client>(`/clients/${id}/avatar`, formData);
  },
};
