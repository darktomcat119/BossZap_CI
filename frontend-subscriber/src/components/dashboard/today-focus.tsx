"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { FileText, Calendar, Wrench, CheckCircle2 } from "lucide-react";
import { Link } from "@/i18n/routing";

import { budgetsService } from "@/services/budgets.service";
import { eventsService } from "@/services/events.service";

const fmtBRL = (n: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    n,
  );

function isToday(eventDate: string): boolean {
  const d = (eventDate.length > 10 ? eventDate.slice(0, 10) : eventDate);
  return d === new Date().toISOString().slice(0, 10);
}

type FocusItem = {
  icon: typeof FileText;
  label: string;
  hint?: string;
  count: number;
  href: string;
  accent: string;
};

/**
 * "Foco de hoje" — a small panel of derived to-dos pulled from real
 * state (pending quotes, today's appointments, service orders in
 * progress). Each line links to the relevant page.
 */
export function TodayFocus() {
  const t = useTranslations("dashboard");
  const [items, setItems] = useState<FocusItem[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      budgetsService.getPendingSummary(),
      eventsService.getUpcoming(50),
      budgetsService.getServiceBoard(),
    ]).then(([pendRes, evRes, boardRes]) => {
      if (cancelled) return;
      const pending = pendRes.success ? pendRes.data : { count: 0, total: 0 };
      const todays = (evRes.success ? evRes.data : []).filter((e) =>
        isToday(e.event_date),
      );
      const inProgress = boardRes.success
        ? boardRes.data.stages.in_progress?.count ?? 0
        : 0;

      const list: FocusItem[] = [
        {
          icon: FileText,
          label: t("focusPendingBudgets"),
          hint: pending.total > 0 ? fmtBRL(pending.total) : undefined,
          count: pending.count,
          href: "/documents",
          accent: "text-warning",
        },
        {
          icon: Calendar,
          label: t("focusTodayEvents"),
          count: todays.length,
          href: "/calendar",
          accent: "text-info",
        },
        {
          icon: Wrench,
          label: t("focusOrdersInProgress"),
          count: inProgress,
          href: "/ordens",
          accent: "text-primary",
        },
      ];
      setItems(list);
    });
    return () => {
      cancelled = true;
    };
  }, [t]);

  const allClear = items && items.every((i) => i.count === 0);

  return (
    <div className="overflow-hidden rounded-2xl border border-border/50 bg-surface shadow-sm transition-all duration-200 hover:shadow-md hover:shadow-primary/5">
      <div className="border-b border-border/30 px-5 py-4">
        <h2 className="text-base font-semibold text-text-primary">
          {t("focusTitle")}
        </h2>
      </div>
      <div className="p-5">
        {!items ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-9 animate-pulse rounded-lg bg-border/30" />
            ))}
          </div>
        ) : allClear ? (
          <div className="flex items-center gap-2 py-2 text-sm text-text-secondary">
            <CheckCircle2 className="h-4 w-4 text-success" />
            {t("focusAllClear")}
          </div>
        ) : (
          <ul className="space-y-2">
            {items.map((it) => (
              <li key={it.label}>
                <Link
                  href={it.href}
                  className="flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-background/60"
                >
                  <it.icon className={`h-4 w-4 shrink-0 ${it.accent}`} />
                  <span className="flex-1 text-sm text-text-secondary">
                    {it.label}
                    {it.hint && (
                      <span className="ml-1.5 text-xs text-text-muted">
                        · {it.hint}
                      </span>
                    )}
                  </span>
                  <span
                    className={`min-w-6 rounded-full px-1.5 text-center text-xs font-semibold tabular-nums ${
                      it.count > 0
                        ? "bg-primary/10 text-primary"
                        : "bg-border/40 text-text-muted"
                    }`}
                  >
                    {it.count}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
