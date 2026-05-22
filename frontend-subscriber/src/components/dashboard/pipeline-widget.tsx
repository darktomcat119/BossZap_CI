"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { TrendingUp } from "lucide-react";
import { Link } from "@/i18n/routing";

import { budgetsService } from "@/services/budgets.service";
import type { PipelineData, BudgetStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const fmtBRL = (n: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    n,
  );

const STAGE_COLOR: Record<BudgetStatus, string> = {
  draft: "bg-text-muted",
  sent: "bg-info",
  accepted: "bg-success",
  rejected: "bg-danger",
};

const STAGE_ORDER: BudgetStatus[] = ["draft", "sent", "accepted", "rejected"];

/** Compact "Funil de vendas" card for the dashboard. */
export function PipelineWidget() {
  const t = useTranslations("dashboard");
  const tp = useTranslations("pipeline");
  const [data, setData] = useState<PipelineData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    budgetsService.getPipeline().then((res) => {
      if (cancelled) return;
      if (res.success && res.data) setData(res.data);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const label = (s: BudgetStatus) =>
    s === "draft"
      ? tp("stageDraft")
      : s === "sent"
        ? tp("stageSent")
        : s === "accepted"
          ? tp("stageAccepted")
          : tp("stageRejected");

  const total = data
    ? STAGE_ORDER.reduce((n, s) => n + data.stages[s].count, 0)
    : 0;

  return (
    <div className="overflow-hidden rounded-2xl border border-border/50 bg-surface shadow-sm transition-all duration-200 hover:shadow-md hover:shadow-primary/5">
      <div className="flex items-center justify-between border-b border-border/30 px-5 py-4">
        <h2 className="text-base font-semibold text-text-primary">
          {t("funnelTitle")}
        </h2>
        <Link
          href="/pipeline"
          className="text-xs font-medium text-primary hover:underline"
        >
          {t("seeAll")}
        </Link>
      </div>
      <div className="p-5">
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-7 animate-pulse rounded-lg bg-border/30" />
            ))}
          </div>
        ) : !data || total === 0 ? (
          <p className="py-4 text-sm text-text-muted">{t("funnelEmpty")}</p>
        ) : (
          <>
            <ul className="space-y-3">
              {STAGE_ORDER.map((s) => {
                const st = data.stages[s];
                const pct = total > 0 ? (st.count / total) * 100 : 0;
                return (
                  <li key={s}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-text-secondary">{label(s)}</span>
                      <span className="font-medium tabular-nums text-text-primary">
                        {st.count} · {fmtBRL(st.total)}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-border/40">
                      <div
                        className={cn("h-full rounded-full", STAGE_COLOR[s])}
                        style={{ width: `${Math.max(pct, st.count > 0 ? 6 : 0)}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="mt-4 flex items-center gap-2 border-t border-border/40 pt-3 text-xs">
              <TrendingUp className="h-4 w-4 text-primary" />
              <span className="text-text-secondary">
                {tp("winRate")}:{" "}
                <span className="font-semibold tabular-nums text-text-primary">
                  {Math.round(data.metrics.win_rate * 100)}%
                </span>
              </span>
              <span className="ml-auto tabular-nums text-text-muted">
                {tp("wonValue")}: {fmtBRL(data.metrics.won_value)}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
