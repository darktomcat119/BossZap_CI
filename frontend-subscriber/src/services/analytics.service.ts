import { api } from '@/lib/api';
import type { ApiResponse } from '@/lib/api';

export type InsightTone = 'positive' | 'neutral' | 'warning';

export interface DashboardInsight {
  key: string;
  text: string;
  tone: InsightTone;
}

export const analyticsService = {
  /** Computed business insights for the dashboard "IA do Boss" panel. */
  async getInsights(
    lang?: string,
  ): Promise<ApiResponse<{ insights: DashboardInsight[] }>> {
    const qs = lang ? `?lang=${encodeURIComponent(lang)}` : '';
    return api.get<{ insights: DashboardInsight[] }>(`/analytics/insights${qs}`);
  },
};
