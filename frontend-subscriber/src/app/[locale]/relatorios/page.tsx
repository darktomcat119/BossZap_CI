"use client";

import { useState, useEffect, useCallback } from "react";
import { useTranslations } from "next-intl";
import { DollarSign, TrendingDown, TrendingUp, BarChart3, Printer } from "lucide-react";

import { financialService } from "@/services/financial.service";
import { budgetsService } from "@/services/budgets.service";
import { RevenueExpensesChart } from "@/components/charts/revenue-expenses-chart";
import { ProfitBarChart } from "@/components/charts/profit-bar-chart";
import { CategoryDonutChart } from "@/components/charts/category-donut-chart";
import type {
  FinancialSummary,
  MonthlyTrend,
  CategoryBreakdown,
  PipelineData,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const fmtBRL = (n: unknown) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    Number(n) || 0,
  );

const iso = (d: Date) => d.toISOString().slice(0, 10);

type Period = "thisMonth" | "thisYear" | "last12m";

function rangeFor(p: Period): { startDate: string; endDate: string } {
  const now = new Date();
  const end = iso(now);
  if (p === "thisYear")
    return { startDate: iso(new Date(now.getFullYear(), 0, 1)), endDate: end };
  if (p === "last12m") {
    const s = new Date(now);
    s.setMonth(s.getMonth() - 11);
    s.setDate(1);
    return { startDate: iso(s), endDate: end };
  }
  return {
    startDate: iso(new Date(now.getFullYear(), now.getMonth(), 1)),
    endDate: end,
  };
}

function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-border/40", className)} />;
}

export default function RelatoriosPage() {
  const t = useTranslations("reports");
  const tFin = useTranslations("financial");
  const tp = useTranslations("pipeline");

  const [period, setPeriod] = useState<Period>("thisMonth");
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [trend, setTrend] = useState<MonthlyTrend[]>([]);
  const [incomeCats, setIncomeCats] = useState<CategoryBreakdown[]>([]);
  const [expenseCats, setExpenseCats] = useState<CategoryBreakdown[]>([]);
  const [pipeline, setPipeline] = useState<PipelineData | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { startDate, endDate } = rangeFor(period);
    const [sRes, tRes, icRes, ecRes, pRes] = await Promise.all([
      financialService.getSummary(startDate, endDate),
      financialService.getMonthlyTrend(12),
      financialService.getCategories(startDate, endDate, "income"),
      financialService.getCategories(startDate, endDate, "expense"),
      budgetsService.getPipeline(),
    ]);
    if (sRes.success) setSummary(sRes.data);
    if (tRes.success) setTrend(tRes.data ?? []);
    if (icRes.success) setIncomeCats(icRes.data ?? []);
    if (ecRes.success) setExpenseCats(ecRes.data ?? []);
    if (pRes.success) setPipeline(pRes.data);
    setLoading(false);
  }, [period]);

  useEffect(() => {
    load();
  }, [load]);

  const PERIODS: Period[] = ["thisMonth", "thisYear", "last12m"];

  return (
    <div className="p-3 md:p-6 lg:p-8 print:p-0" data-printable-report>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-text-primary md:text-3xl">
            {t("title")}
          </h1>
          <p className="mt-1 text-sm text-text-secondary">{t("subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <div className="flex items-center gap-1 rounded-xl bg-surface p-1">
            {PERIODS.map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                  period === p
                    ? "bg-primary text-white"
                    : "text-text-secondary hover:bg-background",
                )}
              >
                {t(`period.${p}`)}
              </button>
            ))}
          </div>
          {/* Print/PDF — uses the browser's native print dialog so the
              user can save as PDF or send to a real printer. The
              @media print block in globals.css hides chrome and lets
              the charts expand to fill the page. */}
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:bg-background hover:text-text-primary"
            title={t("print")}
          >
            <Printer className="h-3.5 w-3.5" />
            <span>{t("print")}</span>
          </button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          { icon: DollarSign, label: tFin("totalIncome"), value: summary?.total_income, tone: "text-success" },
          { icon: TrendingDown, label: tFin("totalExpenses"), value: summary?.total_expense, tone: "text-danger" },
          { icon: TrendingUp, label: tFin("profit"), value: summary?.net, tone: "text-text-primary" },
        ].map((c) => (
          <div key={c.label} className="rounded-2xl border border-border/60 bg-surface p-5">
            <div className="flex items-center gap-2 text-text-muted">
              <c.icon className="h-4 w-4" />
              <span className="text-xs font-medium">{c.label}</span>
            </div>
            <p className={cn("mt-2 text-2xl font-bold tabular-nums", c.tone)}>
              {loading ? "…" : fmtBRL(c.value)}
            </p>
          </div>
        ))}
      </div>

      {/* Monthly trend */}
      <div className="mt-6 rounded-2xl border border-border/60 bg-surface">
        <div className="border-b border-border/30 px-5 py-4">
          <h2 className="text-base font-semibold text-text-primary">
            {t("monthlyTrend")}
          </h2>
        </div>
        <div className="overflow-x-auto p-5">
          {loading ? (
            <Skeleton className="h-[280px] w-full" />
          ) : (
            <RevenueExpensesChart
              data={trend}
              incomeLabel={tFin("totalIncome")}
              expenseLabel={tFin("totalExpenses")}
            />
          )}
        </div>
      </div>

      {/* Profit + funnel row */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-border/60 bg-surface">
          <div className="border-b border-border/30 px-5 py-4">
            <h2 className="text-base font-semibold text-text-primary">
              {t("monthlyProfit")}
            </h2>
          </div>
          <div className="p-5">
            {loading ? (
              <Skeleton className="h-[260px] w-full" />
            ) : (
              <ProfitBarChart
                data={trend.map((m) => ({ date: m.month, profit: m.net }))}
              />
            )}
          </div>
        </div>
        <div className="rounded-2xl border border-border/60 bg-surface">
          <div className="border-b border-border/30 px-5 py-4">
            <h2 className="text-base font-semibold text-text-primary">
              {tp("title")}
            </h2>
          </div>
          <div className="p-5">
            {loading || !pipeline ? (
              <Skeleton className="h-[200px] w-full" />
            ) : (
              <ul className="space-y-3">
                {(["draft", "sent", "accepted", "rejected"] as const).map((s) => {
                  const st = pipeline.stages[s];
                  return (
                    <li key={s} className="flex items-center justify-between text-sm">
                      <span className="text-text-secondary">
                        {s === "draft" ? tp("stageDraft") : s === "sent" ? tp("stageSent") : s === "accepted" ? tp("stageAccepted") : tp("stageRejected")}
                      </span>
                      <span className="font-medium tabular-nums text-text-primary">
                        {st.count} · {fmtBRL(st.total)}
                      </span>
                    </li>
                  );
                })}
                <li className="flex items-center justify-between border-t border-border/30 pt-3 text-sm">
                  <span className="text-text-secondary">{tp("winRate")}</span>
                  <span className="font-semibold text-primary">
                    {Math.round(pipeline.metrics.win_rate * 100)}%
                  </span>
                </li>
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Category breakdowns */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {[
          { title: t("incomeByCategory"), data: incomeCats },
          { title: t("expenseByCategory"), data: expenseCats },
        ].map((blk) => (
          <div key={blk.title} className="rounded-2xl border border-border/60 bg-surface">
            <div className="flex items-center gap-2 border-b border-border/30 px-5 py-4">
              <BarChart3 className="h-4 w-4 text-text-muted" />
              <h2 className="text-base font-semibold text-text-primary">{blk.title}</h2>
            </div>
            <div className="p-5">
              {loading ? (
                <Skeleton className="h-[260px] w-full" />
              ) : blk.data.length === 0 ? (
                <p className="py-8 text-center text-sm text-text-muted">{t("noData")}</p>
              ) : (
                <CategoryDonutChart
                  data={blk.data.map((c) => ({ name: c.category, value: c.total }))}
                />
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
