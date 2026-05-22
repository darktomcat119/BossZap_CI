"use client";

import { useState, useEffect, useCallback } from "react";
import { useTranslations } from "next-intl";
import {
  TrendingUp,
  FileText,
  Trophy,
  Wallet,
  Receipt,
  ChevronRight,
} from "lucide-react";
import { toast } from "sonner";

import { budgetsService } from "@/services/budgets.service";
import type { Budget, BudgetStatus, PipelineData } from "@/lib/types";
import { cn } from "@/lib/utils";

const fmtBRL = (n: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    n,
  );

const STAGES: BudgetStatus[] = ["draft", "sent", "accepted", "rejected"];

// Where each card can move next (forward + the two terminal outcomes).
const NEXT_STATUS: Record<BudgetStatus, BudgetStatus[]> = {
  draft: ["sent", "accepted", "rejected"],
  sent: ["accepted", "rejected", "draft"],
  accepted: ["sent"],
  rejected: ["sent"],
};

const STAGE_ACCENT: Record<BudgetStatus, string> = {
  draft: "border-t-text-muted",
  sent: "border-t-info",
  accepted: "border-t-success",
  rejected: "border-t-danger",
};

export default function PipelinePage() {
  const t = useTranslations("pipeline");

  const [pipeline, setPipeline] = useState<PipelineData | null>(null);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [loading, setLoading] = useState(true);
  const [moving, setMoving] = useState<string | null>(null);

  const stageLabel = (s: BudgetStatus) =>
    s === "draft"
      ? t("stageDraft")
      : s === "sent"
        ? t("stageSent")
        : s === "accepted"
          ? t("stageAccepted")
          : t("stageRejected");

  const load = useCallback(async () => {
    setLoading(true);
    const [pRes, bRes] = await Promise.all([
      budgetsService.getPipeline(),
      budgetsService.getAll({ limit: 200 }),
    ]);
    if (pRes.success && pRes.data) setPipeline(pRes.data);
    if (bRes.success && bRes.data) {
      // Backend returns `{ budgets, total, page, limit, totalPages }`,
      // so we need to unwrap before passing it to `.filter(...)`. Same
      // trap that crashed the Ordens page until we fixed it.
      const raw = bRes.data as unknown;
      const list = Array.isArray(raw)
        ? (raw as Budget[])
        : (((raw as { budgets?: Budget[] })?.budgets ?? []) as Budget[]);
      setBudgets(list);
    }
    else if (!pRes.success)
      toast.error(pRes.error?.message ?? t("loadError"));
    setLoading(false);
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const moveCard = async (b: Budget, to: BudgetStatus) => {
    setMoving(b.id);
    const res = await budgetsService.updateStatus(b.id, to);
    if (res.success) {
      toast.success(t("moved", { stage: stageLabel(to) }));
      // Optimistic local update + refresh metrics.
      setBudgets((prev) =>
        prev.map((x) => (x.id === b.id ? { ...x, status: to } : x)),
      );
      const pRes = await budgetsService.getPipeline();
      if (pRes.success && pRes.data) setPipeline(pRes.data);
    } else {
      toast.error(res.error?.message ?? t("moveError"));
    }
    setMoving(null);
  };

  const byStage = (s: BudgetStatus) => budgets.filter((b) => b.status === s);

  const metrics = pipeline?.metrics;

  return (
    <div className="p-3 md:p-6 lg:p-8">
      <div>
        <h1 className="text-2xl font-bold text-text-primary md:text-3xl">
          {t("title")}
        </h1>
        <p className="mt-1 text-sm text-text-secondary">{t("subtitle")}</p>
      </div>

      {/* Metrics strip */}
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {(
          [
            {
              icon: FileText,
              label: t("totalQuotes"),
              value: metrics ? String(metrics.total_count) : "—",
              tone: "text-text-primary",
            },
            {
              icon: TrendingUp,
              label: t("winRate"),
              value: metrics
                ? `${Math.round(metrics.win_rate * 100)}%`
                : "—",
              tone: "text-primary",
            },
            {
              icon: Wallet,
              label: t("pipelineValue"),
              value: metrics ? fmtBRL(metrics.pipeline_value) : "—",
              tone: "text-info",
            },
            {
              icon: Trophy,
              label: t("wonValue"),
              value: metrics ? fmtBRL(metrics.won_value) : "—",
              tone: "text-success",
            },
            {
              icon: Receipt,
              label: t("avgTicket"),
              value: metrics ? fmtBRL(metrics.avg_ticket) : "—",
              tone: "text-text-primary",
            },
          ] as const
        ).map((m) => (
          <div
            key={m.label}
            className="rounded-2xl border border-border/60 bg-surface p-4"
          >
            <div className="flex items-center gap-2 text-text-muted">
              <m.icon className="h-4 w-4" />
              <span className="text-[11px] font-medium">{m.label}</span>
            </div>
            <p className={cn("mt-2 text-lg font-bold tabular-nums", m.tone)}>
              {loading ? "…" : m.value}
            </p>
          </div>
        ))}
      </div>

      {/* Kanban */}
      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {STAGES.map((stage) => {
          const cards = byStage(stage);
          const stageTotals = pipeline?.stages[stage];
          return (
            <div
              key={stage}
              className={cn(
                "rounded-2xl border border-border/60 border-t-4 bg-surface",
                STAGE_ACCENT[stage],
              )}
            >
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-sm font-semibold text-text-primary">
                  {stageLabel(stage)}
                </span>
                <span className="text-[11px] tabular-nums text-text-muted">
                  {stageTotals
                    ? `${stageTotals.count} · ${fmtBRL(stageTotals.total)}`
                    : ""}
                </span>
              </div>
              <div className="space-y-2 px-3 pb-3">
                {loading ? (
                  Array.from({ length: 2 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-20 animate-pulse rounded-xl bg-border/30"
                    />
                  ))
                ) : cards.length === 0 ? (
                  <p className="px-1 py-6 text-center text-xs text-text-muted">
                    {t("emptyStage")}
                  </p>
                ) : (
                  cards.map((b) => (
                    <div
                      key={b.id}
                      className="rounded-xl border border-border/50 bg-background/40 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium text-text-primary">
                          {b.client_name || t("noClient")}
                        </span>
                        <span className="shrink-0 text-sm font-semibold tabular-nums text-text-primary">
                          {fmtBRL(Number(b.total_amount))}
                        </span>
                      </div>
                      {b.document_number && (
                        <p className="mt-0.5 text-[11px] text-text-muted">
                          {b.document_number}
                        </p>
                      )}
                      {NEXT_STATUS[stage].length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {NEXT_STATUS[stage].map((to) => (
                            <button
                              key={to}
                              disabled={moving === b.id}
                              onClick={() => moveCard(b, to)}
                              className="flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-[11px] text-text-secondary transition-colors hover:bg-background disabled:opacity-50"
                            >
                              <ChevronRight className="h-3 w-3" />
                              {stageLabel(to)}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
