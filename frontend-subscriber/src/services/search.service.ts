import { api } from '@/lib/api';
import type { ApiResponse } from '@/lib/api';

export type SearchKind =
  | 'client'
  | 'budget'
  | 'service_order'
  | 'transaction'
  | 'product';

export interface SearchHit {
  kind: SearchKind;
  id: string;
  label: string;
  sublabel: string | null;
  href: string;
}

export const searchService = {
  async search(q: string): Promise<ApiResponse<{ results: SearchHit[] }>> {
    return api.get<{ results: SearchHit[] }>(
      `/search?q=${encodeURIComponent(q)}`,
    );
  },
};
