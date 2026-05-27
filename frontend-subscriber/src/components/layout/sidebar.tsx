"use client";

import { useTranslations } from "next-intl";
import Image from "next/image";
import { useRouter, usePathname, Link } from "@/i18n/routing";
import {
  LayoutDashboard,
  Users,
  DollarSign,
  Calendar,
  FileText,
  TrendingUp,
  Wrench,
  Package,
  BarChart3,
  User,
  UsersRound,
  X,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  labelKey: string;
  icon: React.ElementType;
};

const navItems: NavItem[] = [
  { href: "/dashboard", labelKey: "dashboard", icon: LayoutDashboard },
  { href: "/clientes", labelKey: "clients", icon: Users },
  { href: "/financial", labelKey: "financial", icon: DollarSign },
  { href: "/calendar", labelKey: "calendar", icon: Calendar },
  { href: "/documents", labelKey: "documents", icon: FileText },
  { href: "/pipeline", labelKey: "pipeline", icon: TrendingUp },
  { href: "/ordens", labelKey: "serviceOrders", icon: Wrench },
  { href: "/catalog", labelKey: "catalog", icon: Package },
  { href: "/relatorios", labelKey: "reports", icon: BarChart3 },
  { href: "/equipe", labelKey: "team", icon: UsersRound },
  { href: "/profile", labelKey: "profile", icon: User },
];

type SidebarProps = {
  open: boolean;
  onClose: () => void;
  // Desktop-only collapse state. On mobile this is ignored — the drawer
  // is always full-width when open.
  collapsed: boolean;
  onToggleCollapse: () => void;
};

export function Sidebar({ open, onClose, collapsed, onToggleCollapse }: SidebarProps) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const router = useRouter();
  const { logout } = useAuth();

  const isActive = (href: string) => pathname.startsWith(href);

  const handleLogout = async () => {
    try {
      await logout();
    } finally {
      // Always navigate even if the server call fails — tokens are
      // already cleared locally by authService.logout's finally block.
      router.replace("/login");
    }
  };

  return (
    <>
      {/* Mobile overlay */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm md:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex flex-col bg-surface transition-[width,transform] duration-300 ease-out",
          // md:relative (not md:static) so this aside establishes a
          // positioning context for the absolute-positioned collapse
          // toggle below. Without it the toggle's z-index is interpreted
          // against <body>, and the main content area paints over the
          // right half of the toggle button on desktop.
          "md:translate-x-0 md:relative md:z-auto",
          "border-r border-border/50",
          // Mobile: always 260px when shown (collapse only applies on desktop).
          "w-[260px]",
          // Desktop: 64px when collapsed, 260px when expanded.
          collapsed ? "md:w-[64px]" : "md:w-[260px]",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        {/* Header — logo only, centered. The logo asset already contains
            the "BossZap" wordmark, so a separate text label would be
            redundant. The mobile close button sits absolute-right so it
            doesn't push the logo off-center.
            Sizing note (Kenta, May 2026, 2nd pass): bumped header to
            h-28 and the expanded logo to h-20 (80px) — Kenta wants the
            logo to read at a glance and is fine with nav items shifting
            down a touch. Collapsed (rail) state stays compact at h-11. */}
        <div className="relative flex h-28 items-center justify-center border-b border-border/50 px-5">
          <Image
            src="/bosszap_logo.png"
            alt="BossZap"
            width={200}
            height={80}
            priority
            className={cn(
              "w-auto transition-[height] duration-200",
              collapsed ? "h-11 md:h-10" : "h-20",
            )}
          />

          {/* Mobile close button — absolute right so the logo stays centered */}
          <button
            onClick={onClose}
            className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-background md:hidden"
            aria-label="Close menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Desktop collapse toggle — sits right below the header on the
            right edge, half over the sidebar / half over the content
            area. Needs z-20 to stay above the main content; the parent
            aside is md:relative so this z-index resolves correctly. */}
        <button
          onClick={onToggleCollapse}
          className={cn(
            "hidden md:flex items-center justify-center",
            "absolute top-6 -right-3 z-20",
            "h-7 w-7 rounded-full border border-border bg-surface text-text-secondary shadow-md",
            "transition-colors hover:bg-background hover:text-text-primary",
          )}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expandir" : "Recolher"}
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>

        {/* Navigation */}
        <nav
          className={cn(
            "flex-1 overflow-y-auto py-4",
            collapsed ? "md:px-2" : "px-3",
          )}
        >
          <ul className="space-y-1">
            {navItems.map((item) => {
              const active = isActive(item.href);
              const Icon = item.icon;
              const label = t(item.labelKey);

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onClose}
                    title={collapsed ? label : undefined}
                    className={cn(
                      "group relative flex items-center rounded-xl text-sm font-medium transition-all duration-200",
                      collapsed
                        ? "md:justify-center md:px-2 md:py-2 gap-3 px-3 py-2.5"
                        : "gap-3 px-3 py-2.5",
                      active
                        ? "bg-primary/[0.08] text-primary before:absolute before:left-0 before:top-1/2 before:h-5 before:w-[3px] before:-translate-y-1/2 before:rounded-r-full before:bg-primary"
                        : "text-text-secondary hover:bg-surface-elev hover:text-text-primary",
                    )}
                  >
                    <div
                      className={cn(
                        "flex h-8 w-8 items-center justify-center rounded-lg transition-all shrink-0",
                        active
                          ? "bg-primary/15 text-primary"
                          : "text-text-muted group-hover:text-text-secondary",
                      )}
                    >
                      <Icon className="h-[18px] w-[18px]" />
                    </div>
                    <span className={cn(collapsed && "md:hidden")}>{label}</span>
                    {active && !collapsed && (
                      <div className="ml-auto h-1.5 w-1.5 rounded-full bg-primary" />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Footer */}
        <div
          className={cn(
            "border-t border-border/50",
            collapsed ? "md:p-2" : "p-3",
          )}
        >
          <button
            onClick={handleLogout}
            title={collapsed ? t("logout") : undefined}
            className={cn(
              "flex w-full items-center rounded-xl text-sm font-medium text-text-muted transition-colors hover:bg-danger/5 hover:text-danger",
              collapsed
                ? "md:justify-center md:px-2 md:py-2 gap-3 px-3 py-2.5"
                : "gap-3 px-3 py-2.5",
            )}
          >
            <LogOut className="h-[18px] w-[18px] shrink-0" />
            <span className={cn(collapsed && "md:hidden")}>{t("logout")}</span>
          </button>
        </div>
      </aside>
    </>
  );
}
