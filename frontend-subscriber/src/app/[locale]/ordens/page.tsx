"use client";

import { useState, useEffect, useCallback } from "react";
import { useTranslations } from "next-intl";
import {
  Wrench,
  Calendar,
  ChevronRight,
  ArrowRightLeft,
  History,
} from "lucide-react";
import { toast } from "sonner";

import { budgetsService } from "@/services/budgets.service";
import { BudgetHistoryModal } from "@/components/forms/budget-history-modal";
import type { Budget, ServiceBoard, ServiceStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const fmtBRL = (n: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    n,
  );

function fmtDateBR(value: string | null | undefined): string | null {
  if (!value) return null;
  const iso = value.length > 10 ? value : `${value}T00:00:00`;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return value;
  return `${String(d.getDate()).padStart(2, "0")}/${String(
    d.getMonth() + 1,
  ).padStart(2, "0")}`;
}

const STAGES: ServiceStatus[] = [
  "pending",
  "in_progress",
  "completed",
  "cancelled",
];

const NEXT_STATUS: Record<ServiceStatus, ServiceStatus[]> = {
  pending: ["in_progress", "cancelled"],
  in_progress: ["completed", "cancelled"],
  completed: ["in_progress"],
  cancelled: ["pending"],
};

const STAGE_ACCENT: Record<ServiceStatus, string> = {
  pending: "border-t-text-muted",
  in_progress: "border-t-info",
  completed: "border-t-success",
  cancelled: "border-t-danger",
};

export default function OrdensPage() {
  const t = useTranslations("serviceOrders");

  const [board, setBoard] = useState<ServiceBoard | null>(null);
  const [orders, setOrders] = useState<Budget[]>([]);
  const [loading, setLoading] = useState(true);
  const [moving, setMoving] = useState<string | null>(null);
  const [historyDoc, setHistoryDoc] = useState<Budget | null>(null);
  const [revertDoc, setRevertDoc] = useState<Budget | null>(null);
  const [revertReason, setRevertReason] = useState("");

  const stageLabel = (s: ServiceStatus) =>
    s === "pending"
      ? t("stagePending")
      : s === "in_progress"
        ? t("stageInProgress")
        : s === "completed"
          ? t("stageCompleted")
          : t("stageCancelled");

  const load = useCallback(async () => {
    setLoading(true);
    const [bRes, oRes] = await Promise.all([
      budgetsService.getServiceBoard(),
      budgetsService.getAll({ documentType: "service_order", limit: 200 }),
    ]);
    if (bRes.success && bRes.data) setBoard(bRes.data);
    if (oRes.success && oRes.data) {
      // Backend returns the paginated shape `{ budgets, total, page,
      // limit, totalPages }` — unwrap to the array before storing in
      // state, otherwise `orders.filter(...)` blows up with
      // "filter is not a function" the moment the page renders.
      // (Same unwrap pattern used in documents/page.tsx.)
      const raw = oRes.data as unknown;
      const list = Array.isArray(raw)
        ? (raw as Budget[])
        : (((raw as { budgets?: Budget[] })?.budgets ?? []) as Budget[]);
      setOrders(list);
    }
    else if (!bRes.success) toast.error(bRes.error?.message ?? t("loadError"));
    setLoading(false);
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const moveCard = async (o: Budget, to: ServiceStatus) => {
    setMoving(o.id);
    const res = await budgetsService.updateServiceStatus(o.id, to);
    if (res.success) {
      toast.success(t("moved", { stage: stageLabel(to) }));
      setOrders((prev) =>
        prev.map((x) => (x.id === o.id ? { ...x, service_status: to } : x)),
      );
      const bRes = await budgetsService.getServiceBoard();
      if (bRes.success && bRes.data) setBoard(bRes.data);
    } else {
      toast.error(res.error?.message ?? t("moveError"));
    }
    setMoving(null);
  };

  const byStage = (s: ServiceStatus) =>
    orders.filter((o) => (o.service_status ?? "pending") === s);

  const handleRevert = async (o: Budget, reason: string, force = false) => {
    setMoving(o.id);
    try {
      const res = await budgetsService.revertToBudget(o.id, {
        reason: reason || undefined,
        force,
      });
      if (res.success) {
        // OS no longer belongs to this page — drop it from local state.
        setOrders((prev) => prev.filter((x) => x.id !== o.id));
        toast.success(t("revertSuccess"));
        setRevertDoc(null);
        setRevertReason("");
        const bRes = await budgetsService.getServiceBoard();
        if (bRes.success && bRes.data) setBoard(bRes.data);
      } else {
        toast.error(res.error?.message ?? t("revertError"));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("revertError"));
    } finally {
      setMoving(null);
    }
  };

  return (
    <div className="p-3 md:p-6 lg:p-8">
      <div>
        <h1 className="text-2xl font-bold text-text-primary md:text-3xl">
          {t("title")}
        </h1>
        <p className="mt-1 text-sm text-text-secondary">{t("subtitle")}</p>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {STAGES.map((stage) => {
          const cards = byStage(stage);
          const totals = board?.stages[stage];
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
                  {totals
                    ? `${totals.count} · ${fmtBRL(totals.total)}`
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
                  cards.map((o) => {
                    const start = fmtDateBR(o.scheduled_start);
                    const end = fmtDateBR(o.scheduled_end);
                    return (
                      <div
                        key={o.id}
                        className="rounded-xl border border-border/50 bg-background/40 p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-medium text-text-primary">
                            {o.client_name || t("noClient")}
                          </span>
                          <span className="shrink-0 text-sm font-semibold tabular-nums text-text-primary">
                            {fmtBRL(Number(o.total_amount))}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-text-muted">
                          {o.document_number && <span>{o.document_number}</span>}
                          {(start || end) && (
                            <span className="flex items-center gap-1">
                              <Calendar className="h-3 w-3" />
                              {start ?? "?"}
                              {end ? ` – ${end}` : ""}
                            </span>
                          )}
                        </div>
                        {NEXT_STATUS[stage].length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {NEXT_STATUS[stage].map((to) => (
                              <button
                                key={to}
                                disabled={moving === o.id}
                                onClick={() => moveCard(o, to)}
                                className="flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-[11px] text-text-secondary transition-colors hover:bg-background disabled:opacity-50"
                              >
                                <ChevronRight className="h-3 w-3" />
                                {stageLabel(to)}
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="mt-2 flex gap-1.5 border-t border-border/40 pt-2">
                          <button
                            onClick={() => setRevertDoc(o)}
                            disabled={moving === o.id}
                            className="flex flex-1 items-center justify-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-[11px] text-warning transition-colors hover:bg-background disabled:opacity-50"
                            title={t("revertToBudget")}
                          >
                            <ArrowRightLeft className="h-3 w-3" />
                            {t("revertToBudget")}
                          </button>
                          <button
                            onClick={() => setHistoryDoc(o)}
                            className="flex items-center justify-center rounded-md border border-border bg-surface px-2 py-1 text-[11px] text-text-secondary transition-colors hover:bg-background"
                            title={t("history")}
                          >
                            <History className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>

      {!loading && orders.length === 0 && (
        <div className="mt-6 flex flex-col items-center justify-center rounded-2xl border border-border/60 bg-surface px-6 py-12 text-center">
          <Wrench className="h-10 w-10 text-text-muted" />
          <p className="mt-3 text-sm font-medium text-text-primary">
            {t("noOrders")}
          </p>
          <p className="mt-1 max-w-sm text-xs text-text-secondary">
            {t("noOrdersHint")}
          </p>
        </div>
      )}

      {historyDoc && (
        <BudgetHistoryModal
          budget={historyDoc}
          onClose={() => setHistoryDoc(null)}
        />
      )}

      {revertDoc && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/40"
            onClick={() => moving !== revertDoc.id && setRevertDoc(null)}
          />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-warning/10">
                  <ArrowRightLeft className="h-5 w-5 text-warning" />
                </div>
                <div className="flex-1">
                  <h3 className="text-base font-semibold text-text-primary">
                    {t("revertTitle")}
                  </h3>
                  <p className="mt-1 text-sm text-text-secondary">
                    {t("revertMessage", {
                      num: revertDoc.document_number ?? "",
                    })}
                  </p>
                  {revertDoc.service_status === "completed" && (
                    <p className="mt-2 text-xs font-medium text-warning">
                      {t("revertCompletedWarning")}
                    </p>
                  )}
                  <label className="mt-4 block text-xs font-medium text-text-secondary">
                    {t("revertReason")}
                  </label>
                  <textarea
                    value={revertReason}
                    onChange={(e) => setRevertReason(e.target.value)}
                    rows={2}
                    placeholder={t("revertReasonPlaceholder")}
                    className="mt-1 w-full resize-none rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>
              <div className="mt-6 flex justify-end gap-2">
                <button
                  onClick={() => {
                    setRevertDoc(null);
                    setRevertReason("");
                  }}
                  disabled={moving === revertDoc.id}
                  className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-background disabled:opacity-50"
                >
                  {t("cancel")}
                </button>
                <button
                  onClick={() =>
                    handleRevert(
                      revertDoc,
                      revertReason,
                      revertDoc.service_status === "completed",
                    )
                  }
                  disabled={
                    moving === revertDoc.id ||
                    (revertDoc.service_status === "completed" &&
                      !revertReason.trim())
                  }
                  className="rounded-lg bg-warning px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-warning/90 disabled:opacity-50"
                >
                  {moving === revertDoc.id ? "…" : t("revertConfirm")}
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
