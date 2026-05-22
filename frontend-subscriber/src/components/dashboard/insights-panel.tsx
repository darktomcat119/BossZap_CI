"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Sparkles, TrendingUp, AlertCircle, Lightbulb } from "lucide-react";

import { analyticsService } from "@/services/analytics.service";
import type { DashboardInsight, InsightTone } from "@/services/analytics.service";
import { cn } from "@/lib/utils";

const TONE_STYLE: Record<
  InsightTone,
  { dot: string; icon: typeof TrendingUp }
> = {
  positive: { dot: "text-success", icon: TrendingUp },
  warning: { dot: "text-warning", icon: AlertCircle },
  neutral: { dot: "text-info", icon: Lightbulb },
};

/**
 * "IA do Boss" insights panel — computed business insights pulled from
 * the analytics endpoint (month-over-month, biggest expense, pending
 * budgets, conversion rate, upcoming events).
 */
export function InsightsPanel() {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const [insights, setInsights] = useState<DashboardInsight[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    analyticsService.getInsights(locale).then((res) => {
      if (cancelled) return;
      if (res.success && res.data) setInsights(res.data.insights);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [locale]);

  return (
    <div className="overflow-hidden rounded-2xl border border-border/50 bg-surface shadow-sm transition-all duration-200 hover:shadow-md hover:shadow-primary/5">
      <div className="flex items-center gap-2 border-b border-border/30 px-5 py-4">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-primary/15 to-primary/5 text-primary">
          <Sparkles className="h-4 w-4" />
        </div>
        <h2 className="text-base font-semibold text-text-primary">
          {t("insightsTitle")}
        </h2>
        <span className="ml-auto rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
          {t("insightsBadge")}
        </span>
      </div>
      <div className="p-5">
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="h-10 animate-pulse rounded-lg bg-border/30"
              />
            ))}
          </div>
        ) : insights.length === 0 ? (
          <p className="text-sm text-text-muted">{t("insightsEmpty")}</p>
        ) : (
          <ul className="space-y-3">
            {insights.map((it, i) => {
              const style = TONE_STYLE[it.tone];
              const Icon = style.icon;
              return (
                <li key={`${it.key}-${i}`} className="flex items-start gap-2.5">
                  <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", style.dot)} />
                  <span className="text-sm leading-snug text-text-secondary">
                    {it.text}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
