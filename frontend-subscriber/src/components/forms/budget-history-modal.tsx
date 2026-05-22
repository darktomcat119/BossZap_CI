"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import {
  History,
  Pencil,
  ArrowRightLeft,
  Wrench,
  CircleDot,
  Loader2,
} from "lucide-react";
import { budgetsService } from "@/services/budgets.service";
import { ResponsiveSheet } from "@/components/shared/responsive-sheet";
import type { Budget, DocumentStatusLog } from "@/lib/types";

type Props = {
  budget: Budget;
  onClose: () => void;
};

/**
 * Read-only timeline view of a budget / OS lifecycle. Reads from
 * `/budgets/:id/history` (document_status_log). Used from the
 * Documents and Ordens pages — same component, different parent.
 */
export function BudgetHistoryModal({ budget, onClose }: Props) {
  const t = useTranslations("history");
  const tCommon = useTranslations("common");
  const [entries, setEntries] = useState<DocumentStatusLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await budgetsService.getHistory(budget.id);
        if (!cancelled && res.success) setEntries(res.data ?? []);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [budget.id]);

  return (
    <ResponsiveSheet
      open
      onClose={onClose}
      icon={<History className="h-5 w-5 text-primary" />}
      title={
        <>
          {t("title")}{" "}
          <span className="text-text-muted">
            · {budget.document_number ?? ""}
          </span>
        </>
      }
      footer={
        <div className="flex justify-end">
          <button
            onClick={onClose}
            className="min-h-[44px] rounded-lg border border-border bg-surface px-4 text-sm font-medium text-text-primary hover:bg-background"
          >
            {tCommon("close")}
          </button>
        </div>
      }
    >
      <div className="p-5">
        {loading ? (
          <div className="flex h-32 items-center justify-center text-text-muted">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : entries.length === 0 ? (
          <p className="py-8 text-center text-sm text-text-muted">
            {t("empty")}
          </p>
        ) : (
          <ol className="relative border-l border-border pl-5">
            {entries.map((entry) => (
              <li key={entry.id} className="mb-5 last:mb-0">
                <div className="absolute -left-2 flex h-4 w-4 items-center justify-center rounded-full bg-surface text-primary ring-1 ring-border">
                  {iconFor(entry.action)}
                </div>
                <p className="text-sm font-medium text-text-primary">
                  {t(`action.${entry.action}`)}
                </p>
                <p className="mt-0.5 text-xs text-text-muted">
                  {formatTimestamp(entry.created_at)}
                </p>
                {entry.from_status &&
                  entry.to_status &&
                  entry.from_status !== entry.to_status && (
                    <p className="mt-1 text-xs text-text-secondary">
                      {t("statusChange", {
                        from: statusLabel(entry.from_status, t),
                        to: statusLabel(entry.to_status, t),
                      })}
                    </p>
                  )}
                {entry.from_service_status !== entry.to_service_status &&
                  (entry.from_service_status || entry.to_service_status) && (
                    <p className="mt-1 text-xs text-text-secondary">
                      {t("serviceStatusChange", {
                        from: serviceStatusLabel(
                          entry.from_service_status,
                          t,
                        ),
                        to: serviceStatusLabel(entry.to_service_status, t),
                      })}
                    </p>
                  )}
                {entry.reason && (
                  <p className="mt-1 rounded-md bg-background px-2 py-1 text-xs italic text-text-secondary">
                    “{entry.reason}”
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </ResponsiveSheet>
  );
}

/**
 * Map the raw budget-status enum (`draft|sent|accepted|rejected`) to a
 * localized label via the history.statuses.* key set. Falls back to the
 * raw value if the translation is missing (so a new enum value doesn't
 * blank the cell).
 */
function statusLabel(
  raw: string | null,
  t: (key: string) => string,
): string {
  if (!raw) return "—";
  const key = `statuses.${raw}`;
  const translated = t(key);
  return translated && translated !== key ? translated : raw;
}

/**
 * Same idea for service_status (`pending|in_progress|completed|cancelled`).
 */
function serviceStatusLabel(
  raw: string | null,
  t: (key: string) => string,
): string {
  if (!raw) return "—";
  const key = `serviceStatuses.${raw}`;
  const translated = t(key);
  return translated && translated !== key ? translated : raw;
}

function iconFor(action: DocumentStatusLog["action"]) {
  switch (action) {
    case "convert_to_os":
      return <Wrench className="h-3 w-3" />;
    case "revert_to_budget":
      return <ArrowRightLeft className="h-3 w-3" />;
    case "edit":
      return <Pencil className="h-3 w-3" />;
    default:
      return <CircleDot className="h-3 w-3" />;
  }
}

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
