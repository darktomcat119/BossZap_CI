"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useTranslations, useLocale } from "next-intl";
import {
  Download,
  FileText,
  AlertCircle,
  Trash2,
  Share2,
  X,
  Plus,
  ChevronLeft,
  ChevronRight,
  Pencil,
  ArrowRightLeft,
  History,
  Wrench,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useWebSocketEvent } from "@/hooks/use-websocket";
import { budgetsService } from "@/services/budgets.service";
import { CreateBudgetModal } from "@/components/forms/create-budget-modal";
import { BudgetHistoryModal } from "@/components/forms/budget-history-modal";
import type { Budget, BudgetStatus, DocumentStatusLog } from "@/lib/types";

// ── Constants ───────────────────────────────────────────────

const PAGE_SIZE = 20;

type DocTypeFilter = "all" | "budget" | "service_order";
type StatusFilter = "all" | BudgetStatus;

const STATUS_BADGE: Record<BudgetStatus, string> = {
  draft: "bg-gray-500/10 text-gray-500",
  sent: "bg-blue-500/10 text-blue-500",
  accepted: "bg-green-500/10 text-green-500",
  rejected: "bg-red-500/10 text-red-500",
};

const TYPE_BADGE: Record<string, string> = {
  budget: "bg-info/10 text-info",
  service_order: "bg-secondary/10 text-secondary",
};

// ── Skeleton rows ───────────────────────────────────────────

function SkeletonTable() {
  return (
    <div className="mt-6 hidden md:block">
      <div className="space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 px-3 py-3">
            <div className="h-4 w-20 animate-pulse rounded bg-border" />
            <div className="h-4 w-16 animate-pulse rounded bg-border" />
            <div className="h-4 w-28 animate-pulse rounded bg-border" />
            <div className="ml-auto h-4 w-20 animate-pulse rounded bg-border" />
            <div className="h-4 w-16 animate-pulse rounded bg-border" />
            <div className="h-4 w-20 animate-pulse rounded bg-border" />
            <div className="h-4 w-10 animate-pulse rounded bg-border" />
          </div>
        ))}
      </div>
    </div>
  );
}

function SkeletonCards() {
  return (
    <div className="mt-6 space-y-3 md:hidden">
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="rounded-xl border border-border bg-surface p-4 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <div className="h-4 w-24 animate-pulse rounded bg-border" />
            <div className="h-5 w-16 animate-pulse rounded-full bg-border" />
          </div>
          <div className="mt-3 flex items-center gap-2">
            <div className="h-5 w-16 animate-pulse rounded-full bg-border" />
            <div className="h-4 w-28 animate-pulse rounded bg-border" />
          </div>
          <div className="mt-3 flex items-center justify-between">
            <div className="h-5 w-24 animate-pulse rounded bg-border" />
            <div className="h-4 w-20 animate-pulse rounded bg-border" />
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Helpers ─────────────────────────────────────────────────

function formatCurrency(amount: number | string): string {
  const num = typeof amount === "string" ? parseFloat(amount) : amount;
  return `R$ ${(num || 0).toFixed(2).replace(".", ",")}`;
}

function formatDate(iso: string): string {
  if (!iso) return "-";
  const ts = iso.length > 10 ? iso : `${iso}T00:00:00`;
  const d = new Date(ts);
  if (isNaN(d.getTime())) return iso.slice(0, 10);
  return `${String(d.getDate()).padStart(2, "0")}/${String(
    d.getMonth() + 1,
  ).padStart(2, "0")}/${d.getFullYear()}`;
}

function handleDownload(pdfUrl: string | null): void {
  if (!pdfUrl) return;
  window.open(pdfUrl, "_blank", "noopener");
}

// ── Page ────────────────────────────────────────────────────

export default function DocumentsPage() {
  const t = useTranslations("documents");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState<string | null>(null);

  const [typeFilter, setTypeFilter] = useState<DocTypeFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [docToDelete, setDocToDelete] = useState<Budget | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editDoc, setEditDoc] = useState<Budget | null>(null);
  const [historyDoc, setHistoryDoc] = useState<Budget | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [revertDoc, setRevertDoc] = useState<Budget | null>(null);
  const [revertReason, setRevertReason] = useState("");

  const fetchDocuments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await budgetsService.getAll({ page, limit: PAGE_SIZE });
      if (res.success) {
        const raw = res.data as any;
        const list = Array.isArray(raw) ? raw : (raw?.budgets ?? []);
        setBudgets(list);
        // Backend returns { budgets, total, page, limit, totalPages }
        const t = Number(raw?.total ?? list.length);
        setTotal(t);
        setTotalPages(
          Number(raw?.totalPages ?? Math.max(1, Math.ceil(t / PAGE_SIZE))),
        );
      } else {
        setError(res.error?.message ?? t("loadError"));
      }
    } catch {
      setError(t("loadError"));
    } finally {
      setLoading(false);
    }
  }, [t, page]);

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  // Live refresh when a budget is created elsewhere (WhatsApp/AI flow,
  // dashboard quick-action, another tab). Janete May 26: "Created
  // budgets are not updating the system" — the back-end was already
  // emitting the event; the documents page just wasn't listening.
  useWebSocketEvent("budget:created", () => {
    fetchDocuments();
  });

  // Reset to page 1 when filters change so we never land on a phantom page
  useEffect(() => {
    setPage(1);
  }, [typeFilter, statusFilter]);

  const handleRegeneratePdf = useCallback(
    async (doc: Budget) => {
      setBusyId(doc.id);
      try {
        const res = await budgetsService.generatePdf(doc.id);
        if (res.success && res.data) {
          const updated = res.data;
          setBudgets((prev) =>
            prev.map((b) => (b.id === updated.id ? updated : b)),
          );
          toast.success(t("pdfRegenerated"));
          // Open the fresh PDF immediately so the user can verify.
          if (updated.pdf_url) {
            window.open(updated.pdf_url, "_blank", "noopener");
          }
        } else {
          toast.error(res.error?.message ?? t("pdfRegenerateError"));
        }
      } catch {
        toast.error(t("pdfRegenerateError"));
      } finally {
        setBusyId(null);
      }
    },
    [t],
  );

  const handleShare = useCallback(
    async (doc: Budget) => {
      setSharing(doc.id);
      try {
        const res = await budgetsService.share(doc.id);
        if (res.success && res.data?.share_token) {
          const url = `${window.location.origin}/${locale}/p/budget/${res.data.share_token}`;
          try {
            await navigator.clipboard.writeText(url);
            toast.success(t("shareCopied"));
          } catch {
            // Clipboard blocked — show the URL so the user can copy it.
            toast.success(url);
          }
        } else {
          toast.error(res.error?.message ?? t("shareError"));
        }
      } catch {
        toast.error(t("shareError"));
      } finally {
        setSharing(null);
      }
    },
    [locale, t],
  );

  const confirmDelete = useCallback(async () => {
    if (!docToDelete) return;
    setDeleting(true);
    try {
      const res = await budgetsService.delete(docToDelete.id);
      if (res.success) {
        setBudgets((prev) => prev.filter((b) => b.id !== docToDelete.id));
        toast.success(t("deleteSuccess"));
        setDocToDelete(null);
      } else {
        toast.error(res.error?.message ?? t("deleteError"));
      }
    } catch {
      toast.error(t("deleteError"));
    } finally {
      setDeleting(false);
    }
  }, [docToDelete, t]);

  const handleStatusChange = useCallback(
    async (doc: Budget, next: BudgetStatus) => {
      if (doc.status === next) return;
      setBusyId(doc.id);
      try {
        const res = await budgetsService.updateStatus(doc.id, next);
        if (res.success && res.data) {
          const updated = res.data;
          setBudgets((prev) =>
            prev.map((b) => (b.id === updated.id ? updated : b)),
          );
          toast.success(t("statusUpdated"));
        } else {
          toast.error(res.error?.message ?? t("statusUpdateError"));
        }
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : t("statusUpdateError"),
        );
      } finally {
        setBusyId(null);
      }
    },
    [t],
  );

  const handleConvertToOS = useCallback(
    async (doc: Budget) => {
      setBusyId(doc.id);
      try {
        const res = await budgetsService.convertToOS(doc.id);
        if (res.success && res.data) {
          const updated = res.data;
          setBudgets((prev) =>
            prev.map((b) => (b.id === updated.id ? updated : b)),
          );
          toast.success(
            t("convertedToOs", {
              num: updated.document_number ?? "",
            }),
          );
        } else {
          toast.error(res.error?.message ?? t("convertError"));
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t("convertError"));
      } finally {
        setBusyId(null);
      }
    },
    [t],
  );

  const handleRevert = useCallback(
    async (doc: Budget, reason: string, force = false) => {
      setBusyId(doc.id);
      try {
        const res = await budgetsService.revertToBudget(doc.id, {
          reason: reason || undefined,
          force,
        });
        if (res.success && res.data) {
          const updated = res.data;
          setBudgets((prev) =>
            prev.map((b) => (b.id === updated.id ? updated : b)),
          );
          toast.success(t("revertSuccess"));
          setRevertDoc(null);
          setRevertReason("");
        } else {
          toast.error(res.error?.message ?? t("revertError"));
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t("revertError"));
      } finally {
        setBusyId(null);
      }
    },
    [t],
  );

  const filtered = useMemo(() => {
    return budgets.filter((doc) => {
      if (typeFilter !== "all" && doc.document_type !== typeFilter) return false;
      if (statusFilter !== "all" && doc.status !== statusFilter) return false;
      return true;
    });
  }, [budgets, typeFilter, statusFilter]);

  // ── Render ──────────────────────────────────────────────

  return (
    <>
      <div className="p-3 md:p-6 lg:p-8">
        <h1 className="text-2xl font-bold text-text-primary md:text-3xl">
          {t("title")}
        </h1>

        {/* Filters */}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as DocTypeFilter)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-text-primary focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="all">{t("allTypes")}</option>
            <option value="budget">{t("budget")}</option>
            <option value="service_order">{t("serviceOrder")}</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-text-primary focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="all">{t("allStatuses")}</option>
            <option value="draft">{t("draft")}</option>
            <option value="sent">{t("sent")}</option>
            <option value="accepted">{t("accepted")}</option>
            <option value="rejected">{t("rejected")}</option>
          </select>
        </div>

        {/* Loading skeleton */}
        {loading && (
          <>
            <SkeletonTable />
            <SkeletonCards />
          </>
        )}

        {/* Error state */}
        {!loading && error && (
          <div className="mt-12 flex flex-col items-center text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-danger/10">
              <AlertCircle className="h-8 w-8 text-danger" />
            </div>
            <p className="mt-4 text-base font-medium text-text-secondary">
              {error}
            </p>
            <button
              onClick={fetchDocuments}
              className="mt-3 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark"
            >
              {tCommon("retry")}
            </button>
          </div>
        )}

        {/* Empty state */}
        {!loading && !error && filtered.length === 0 && (
          <div className="mt-12 flex flex-col items-center text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-background">
              <FileText className="h-8 w-8 text-text-muted" />
            </div>
            <p className="mt-4 text-base font-medium text-text-secondary">
              {t("noDocuments")}
            </p>
            <p className="mt-1 text-sm text-text-muted">
              {t("noDocumentsHint")}
            </p>
            <button
              onClick={() => setShowCreateModal(true)}
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-medium text-white shadow-md shadow-primary/20 transition-all hover:bg-primary-dark hover:shadow-lg"
            >
              <Plus className="h-4 w-4" />
              {t("createFirstBudget")}
            </button>
          </div>
        )}

        {/* Desktop table */}
        {!loading && !error && filtered.length > 0 && (
          <div className="mt-6 hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-text-secondary">
                  <th className="px-3 py-3 font-medium">{t("docNumber")}</th>
                  <th className="px-3 py-3 font-medium">{t("type")}</th>
                  <th className="px-3 py-3 font-medium">{t("client")}</th>
                  <th className="px-3 py-3 text-right font-medium">
                    {t("amount")}
                  </th>
                  <th className="px-3 py-3 font-medium">{t("status")}</th>
                  <th className="px-3 py-3 font-medium">{t("date")}</th>
                  <th className="px-3 py-3 font-medium">{t("actions")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((doc) => (
                  <tr
                    key={doc.id}
                    className="border-b border-border transition-colors hover:bg-background"
                  >
                    <td className="px-3 py-3 font-medium text-text-primary">
                      {doc.document_number ?? "—"}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={cn(
                          "inline-block rounded-full px-2.5 py-0.5 text-xs font-medium",
                          TYPE_BADGE[doc.document_type] ?? TYPE_BADGE.budget
                        )}
                      >
                        {doc.document_type === "service_order"
                          ? t("serviceOrder")
                          : t("budget")}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-text-primary">
                      {doc.client_name ?? "—"}
                    </td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums text-text-primary">
                      {formatCurrency(doc.total_amount)}
                    </td>
                    <td className="px-3 py-3">
                      {/* Inline status dropdown so the subscriber can move
                          a budget through the pipeline without leaving the
                          documents list. Budgets only — OS uses the Ordens
                          page's service_status board. */}
                      {doc.document_type === "budget" ? (
                        <select
                          value={doc.status}
                          onChange={(e) =>
                            handleStatusChange(doc, e.target.value as BudgetStatus)
                          }
                          disabled={busyId === doc.id}
                          className={cn(
                            "appearance-none rounded-full border-0 px-2.5 py-0.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-50",
                            STATUS_BADGE[doc.status],
                          )}
                          title={t("changeStatus")}
                        >
                          <option value="draft">{t("draft")}</option>
                          <option value="sent">{t("sent")}</option>
                          <option value="accepted">{t("accepted")}</option>
                          <option value="rejected">{t("rejected")}</option>
                        </select>
                      ) : (
                        <span
                          className={cn(
                            "inline-block rounded-full px-2.5 py-0.5 text-xs font-medium",
                            STATUS_BADGE[doc.status],
                          )}
                        >
                          {t(doc.status)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-text-secondary">
                      {formatDate(doc.created_at)}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1">
                        {/* Edit — only meaningful for budgets in draft/sent */}
                        {doc.document_type === "budget" &&
                          (doc.status === "draft" || doc.status === "sent") && (
                            <button
                              onClick={() => setEditDoc(doc)}
                              className="rounded-lg p-1.5 text-text-secondary transition-colors hover:bg-background hover:text-primary"
                              title={t("edit")}
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                          )}
                        {/* Convert to OS — only for accepted budgets */}
                        {doc.document_type === "budget" &&
                          doc.status === "accepted" && (
                            <button
                              onClick={() => handleConvertToOS(doc)}
                              disabled={busyId === doc.id}
                              className="rounded-lg p-1.5 text-text-secondary transition-colors hover:bg-background hover:text-secondary disabled:opacity-50"
                              title={t("convertToOs")}
                            >
                              <Wrench className="h-4 w-4" />
                            </button>
                          )}
                        {/* Estornar — for service orders */}
                        {doc.document_type === "service_order" && (
                          <button
                            onClick={() => setRevertDoc(doc)}
                            disabled={busyId === doc.id}
                            className="rounded-lg p-1.5 text-text-secondary transition-colors hover:bg-background hover:text-warning disabled:opacity-50"
                            title={t("revertToBudget")}
                          >
                            <ArrowRightLeft className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          onClick={() => handleShare(doc)}
                          disabled={sharing === doc.id}
                          className="rounded-lg p-1.5 text-text-secondary transition-colors hover:bg-background hover:text-primary disabled:opacity-50"
                          title={t("shareLink")}
                        >
                          <Share2 className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleDownload(doc.pdf_url)}
                          disabled={!doc.pdf_url}
                          className={cn(
                            "rounded-lg p-1.5 transition-colors",
                            doc.pdf_url
                              ? "text-text-secondary hover:bg-background hover:text-primary"
                              : "cursor-not-allowed text-text-muted/40"
                          )}
                          title={t("downloadPdf")}
                        >
                          <Download className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleRegeneratePdf(doc)}
                          disabled={busyId === doc.id}
                          className="rounded-lg p-1.5 text-text-secondary transition-colors hover:bg-background hover:text-primary disabled:opacity-50"
                          title={t("regeneratePdf")}
                        >
                          <RefreshCw className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setHistoryDoc(doc)}
                          className="rounded-lg p-1.5 text-text-secondary transition-colors hover:bg-background hover:text-primary"
                          title={t("history")}
                        >
                          <History className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setDocToDelete(doc)}
                          className="rounded-lg p-1.5 text-text-secondary transition-colors hover:bg-red-50 hover:text-red-500"
                          title={t("delete")}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Mobile card layout */}
        {!loading && !error && filtered.length > 0 && (
          <div className="mt-6 space-y-3 md:hidden">
            {filtered.map((doc) => (
              <div
                key={doc.id}
                className="rounded-xl border border-border bg-surface p-4 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-text-primary">
                    {doc.document_number ?? "—"}
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-xs font-medium",
                      STATUS_BADGE[doc.status]
                    )}
                  >
                    {t(doc.status)}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-xs font-medium",
                      TYPE_BADGE[doc.document_type] ?? TYPE_BADGE.budget
                    )}
                  >
                    {doc.document_type === "service_order"
                      ? t("serviceOrder")
                      : t("budget")}
                  </span>
                  <span className="text-sm text-text-secondary">
                    {doc.client_name ?? "—"}
                  </span>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-base font-bold tabular-nums text-text-primary">
                    {formatCurrency(doc.total_amount)}
                  </span>
                  <span className="text-xs text-text-muted">
                    {formatDate(doc.created_at)}
                  </span>
                </div>
                {doc.document_type === "budget" && (
                  <div className="mt-3 grid grid-cols-4 gap-1.5 text-[10px] font-medium">
                    {(["draft", "sent", "accepted", "rejected"] as BudgetStatus[]).map(
                      (s) => (
                        <button
                          key={s}
                          onClick={() => handleStatusChange(doc, s)}
                          disabled={busyId === doc.id || doc.status === s}
                          className={cn(
                            "rounded-md py-1 transition-colors",
                            doc.status === s
                              ? STATUS_BADGE[s]
                              : "border border-border text-text-secondary hover:bg-background",
                          )}
                        >
                          {t(s)}
                        </button>
                      ),
                    )}
                  </div>
                )}
                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-3 sm:grid-cols-3">
                  {doc.document_type === "budget" &&
                    (doc.status === "draft" || doc.status === "sent") && (
                      <button
                        onClick={() => setEditDoc(doc)}
                        className="flex items-center justify-center gap-1.5 rounded-lg border border-border py-2 text-xs font-medium text-text-secondary transition-colors hover:bg-background"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        {t("edit")}
                      </button>
                    )}
                  {doc.document_type === "budget" && doc.status === "accepted" && (
                    <button
                      onClick={() => handleConvertToOS(doc)}
                      disabled={busyId === doc.id}
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-border py-2 text-xs font-medium text-secondary transition-colors hover:bg-background disabled:opacity-50"
                    >
                      <Wrench className="h-3.5 w-3.5" />
                      {t("convertToOs")}
                    </button>
                  )}
                  {doc.document_type === "service_order" && (
                    <button
                      onClick={() => setRevertDoc(doc)}
                      disabled={busyId === doc.id}
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-border py-2 text-xs font-medium text-warning transition-colors hover:bg-background disabled:opacity-50"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" />
                      {t("revertToBudget")}
                    </button>
                  )}
                  <button
                    onClick={() => handleShare(doc)}
                    disabled={sharing === doc.id}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-border py-2 text-xs font-medium text-text-secondary transition-colors hover:bg-background disabled:opacity-50"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    {t("shareLink")}
                  </button>
                  <button
                    onClick={() => handleDownload(doc.pdf_url)}
                    disabled={!doc.pdf_url}
                    className={cn(
                      "flex items-center justify-center gap-1.5 rounded-lg border border-border py-2 text-xs font-medium transition-colors",
                      doc.pdf_url
                        ? "text-text-secondary hover:bg-background"
                        : "cursor-not-allowed text-text-muted/40"
                    )}
                  >
                    <Download className="h-3.5 w-3.5" />
                    PDF
                  </button>
                  <button
                    onClick={() => setHistoryDoc(doc)}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-border py-2 text-xs font-medium text-text-secondary transition-colors hover:bg-background"
                  >
                    <History className="h-3.5 w-3.5" />
                    {t("history")}
                  </button>
                  <button
                    onClick={() => setDocToDelete(doc)}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-border py-2 text-xs font-medium text-red-500 transition-colors hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t("delete")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {!loading && !error && totalPages > 1 && (
          <div className="mt-6 flex items-center justify-between">
            <p className="text-sm text-text-muted">
              {(page - 1) * PAGE_SIZE + 1}–
              {Math.min(page * PAGE_SIZE, total)} / {total}
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                aria-label={tCommon("previous")}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-border text-text-secondary transition-colors hover:bg-background disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-sm font-medium text-text-primary tabular-nums">
                {page} / {totalPages}
              </span>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                aria-label={tCommon("next")}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-border text-text-secondary transition-colors hover:bg-background disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create-budget modal (used by empty-state CTA) */}
      {showCreateModal && (
        <CreateBudgetModal
          onClose={() => setShowCreateModal(false)}
          onSuccess={() => {
            setShowCreateModal(false);
            fetchDocuments();
          }}
        />
      )}

      {/* Edit-budget modal (re-uses CreateBudgetModal in editBudget mode) */}
      {editDoc && (
        <CreateBudgetModal
          editBudget={editDoc}
          onClose={() => setEditDoc(null)}
          onSuccess={() => {
            setEditDoc(null);
            fetchDocuments();
          }}
        />
      )}

      {/* History modal */}
      {historyDoc && (
        <BudgetHistoryModal
          budget={historyDoc}
          onClose={() => setHistoryDoc(null)}
        />
      )}

      {/* Revert (estornar) confirm modal */}
      {revertDoc && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/40"
            onClick={() => busyId !== revertDoc.id && setRevertDoc(null)}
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
                  disabled={busyId === revertDoc.id}
                  className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-background disabled:opacity-50"
                >
                  {tCommon("cancel")}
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
                    busyId === revertDoc.id ||
                    (revertDoc.service_status === "completed" &&
                      !revertReason.trim())
                  }
                  className="rounded-lg bg-warning px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-warning/90 disabled:opacity-50"
                >
                  {busyId === revertDoc.id
                    ? tCommon("loading")
                    : t("revertConfirm")}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Delete confirmation modal */}
      {docToDelete && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/40"
            onClick={() => !deleting && setDocToDelete(null)}
          />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl">
              <div className="flex items-start justify-between">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-red-50">
                    <AlertCircle className="h-5 w-5 text-red-500" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-text-primary">
                      {t("deleteTitle")}
                    </h3>
                    <p className="mt-1 text-sm text-text-secondary">
                      {t("deleteMessage", {
                        doc:
                          docToDelete.document_number ??
                          (docToDelete.client_name ?? ""),
                      })}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => !deleting && setDocToDelete(null)}
                  className="rounded-lg p-1 text-text-muted hover:bg-background"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-6 flex justify-end gap-2">
                <button
                  onClick={() => setDocToDelete(null)}
                  disabled={deleting}
                  className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-background disabled:opacity-50"
                >
                  {tCommon("cancel")}
                </button>
                <button
                  onClick={confirmDelete}
                  disabled={deleting}
                  className="rounded-lg bg-red-500 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-600 disabled:opacity-50"
                >
                  {deleting ? tCommon("loading") : t("delete")}
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
