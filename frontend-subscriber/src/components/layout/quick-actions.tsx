"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import {
  Plus,
  DollarSign,
  FileText,
  Users,
  Calendar,
  Package,
} from "lucide-react";

type Action = { href: string; labelKey: string; icon: typeof Plus; accent: string };

const ACTIONS: Action[] = [
  { href: "/financial", labelKey: "newTransaction", icon: DollarSign, accent: "text-success" },
  { href: "/documents", labelKey: "newBudget", icon: FileText, accent: "text-primary" },
  { href: "/clientes", labelKey: "newClient", icon: Users, accent: "text-info" },
  { href: "/calendar", labelKey: "newEvent", icon: Calendar, accent: "text-warning" },
  { href: "/catalog", labelKey: "newProduct", icon: Package, accent: "text-text-secondary" },
];

/** Header "+" dropdown — quick links to the main create flows. */
export function QuickActions() {
  const t = useTranslations("nav.quickActions");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative hidden sm:block">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-white transition-colors hover:bg-primary-dark"
        aria-label={t("label")}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Plus className="h-5 w-5" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-56 overflow-hidden rounded-xl border border-border bg-surface py-1 shadow-xl"
        >
          <p className="px-4 py-2 text-[11px] font-medium uppercase tracking-wide text-text-muted">
            {t("label")}
          </p>
          {ACTIONS.map((a) => (
            <Link
              key={a.href}
              href={a.href}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 px-4 py-2.5 text-sm text-text-primary transition-colors hover:bg-background"
            >
              <a.icon className={`h-4 w-4 ${a.accent}`} />
              {t(a.labelKey)}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
