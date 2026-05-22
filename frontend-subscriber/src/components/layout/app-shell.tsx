"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter, usePathname } from "@/i18n/routing";
import { Menu, Globe } from "lucide-react";
import { Sidebar } from "./sidebar";

const SIDEBAR_COLLAPSED_KEY = "bz-sidebar-collapsed";
import { UserMenu } from "./user-menu";
import { NotificationsBell } from "./notifications-bell";
import { GlobalSearch } from "./global-search";
import { QuickActions } from "./quick-actions";
import { BottomNav } from "./bottom-nav";
import { useWebSocket } from "@/hooks/use-websocket";
import { cn } from "@/lib/utils";

const localeLabels: Record<string, string> = {
  es: "ES",
  en: "EN",
  "pt-BR": "PT",
};

const locales = ["pt-BR", "es", "en"] as const;

type AppShellProps = {
  children: React.ReactNode;
};

export function AppShell({ children }: AppShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Desktop collapse state. Persisted to localStorage so refresh keeps the
  // user's choice. Default to expanded.
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const tCommon = useTranslations("common");
  const router = useRouter();
  const pathname = usePathname();

  // Hydrate the collapse state after mount (avoids SSR/CSR mismatch).
  useEffect(() => {
    try {
      const v = window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
      if (v === "1") setSidebarCollapsed(true);
    } catch {
      /* localStorage unavailable — silent fallback to default */
    }
  }, []);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  // Connect to the WebSocket once at the shell level so live events
  // (notifications, dashboard updates) work on every authenticated page.
  useWebSocket();

  const switchLocale = (locale: string) => {
    router.replace(pathname, { locale: locale as any });
    setLangMenuOpen(false);
  };

  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapsed}
      />

      <div className="flex flex-1 flex-col">
        {/* Top bar.
            Mobile (May 2026 polish): respect the notch via
            `safe-area-inset-top`; shorter chrome (h-14 vs h-16) to
            give the page more room; only hamburger + app name + a
            single "+" stay visible — search/bell/user/language live
            under the avatar menu and global search slides into a
            full-width drawer when tapped. */}
        <header
          className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-surface px-3 md:h-16 md:px-6"
          style={{ paddingTop: "env(safe-area-inset-top)" }}
        >
          {/* Mobile hamburger */}
          <button
            onClick={() => setSidebarOpen(true)}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-text-secondary active:bg-background md:hidden"
            aria-label="Open menu"
          >
            <Menu className="h-6 w-6" />
          </button>

          {/* App name on mobile */}
          <span className="text-base font-bold text-primary md:hidden">
            {tCommon("appName")}
          </span>

          {/* Global search (desktop) */}
          <GlobalSearch />

          {/* Right side controls */}
          <div className="flex items-center gap-1 md:gap-2">
            {/* Quick actions ("+") — touch-sized on mobile */}
            <QuickActions />

            {/* Language switcher — desktop only. On mobile it moves
                into the user menu (one less icon in the header). */}
            <div className="relative hidden md:block">
              <button
                onClick={() => setLangMenuOpen(!langMenuOpen)}
                className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm text-text-secondary transition-colors hover:bg-background"
                aria-label={tCommon("switchLanguage")}
              >
                <Globe className="h-4 w-4" />
                <span className="hidden sm:inline">{tCommon("language")}</span>
              </button>

              {langMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setLangMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute right-0 z-50 mt-1 w-32 rounded-lg border border-border bg-surface py-1 shadow-lg">
                    {locales.map((locale) => (
                      <button
                        key={locale}
                        onClick={() => switchLocale(locale)}
                        className={cn(
                          "flex w-full items-center px-3 py-2 text-sm transition-colors hover:bg-background",
                          "text-text-secondary hover:text-text-primary"
                        )}
                      >
                        {localeLabels[locale]}
                        {locale === "pt-BR" && (
                          <span className="ml-1 text-text-muted">
                            (Brasil)
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Recent activity bell — desktop only on mobile (cluttered) */}
            <div className="hidden md:block">
              <NotificationsBell />
            </div>

            {/* User menu — avatar / business name / dropdown */}
            <UserMenu />
          </div>
        </header>

        {/* Main content. Bottom padding on mobile keeps content clear of
            the fixed bottom-nav (matches the nav's ~60px + safe-area). */}
        <main className="flex-1 pb-20 md:pb-0">{children}</main>
      </div>

      {/* Mobile bottom navigation */}
      <BottomNav />
    </div>
  );
}
