'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import Image from 'next/image';
import { usePathname } from '@/i18n/routing';
import { Link } from '@/i18n/routing';
import {
  LayoutDashboard,
  Users,
  CreditCard,
  Package,
  BarChart3,
  ScrollText,
  Activity,
  MessageSquare,
  MessageCircle,
  Bell,
  Settings,
  ChevronDown,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Admin navigation — grouped (Mega Print May 2026 feedback). The flat
 * 10-item list became 5 collapsible sections so related pages live
 * together: Overview, Clientes, Atendimento, WhatsApp & IA, Sistema.
 *
 * Each group's expanded state is persisted to localStorage so a user
 * who collapses sections they don't use stays collapsed across visits.
 */

type NavItem = {
  labelKey: string;        // key in messages.nav.*
  href: string;
  icon: React.ElementType;
};

type NavGroup = {
  labelKey: string;        // key in messages.nav.groups.*
  items: NavItem[];
};

const NAV_GROUPS: NavGroup[] = [
  {
    labelKey: 'overview',
    items: [
      { labelKey: 'overview', href: '/overview', icon: LayoutDashboard },
      { labelKey: 'metrics', href: '/metrics', icon: BarChart3 },
    ],
  },
  {
    labelKey: 'customers',
    items: [
      { labelKey: 'subscribers', href: '/subscribers', icon: Users },
      { labelKey: 'plans', href: '/plans', icon: Package },
      { labelKey: 'payments', href: '/payments', icon: CreditCard },
    ],
  },
  {
    labelKey: 'support',
    items: [
      { labelKey: 'notifications', href: '/notifications', icon: Bell },
      { labelKey: 'logs', href: '/logs', icon: ScrollText },
    ],
  },
  {
    labelKey: 'whatsappAi',
    items: [
      { labelKey: 'whatsappProfile', href: '/whatsapp-profile', icon: MessageCircle },
      { labelKey: 'templates', href: '/templates', icon: MessageSquare },
    ],
  },
  {
    labelKey: 'system',
    items: [
      { labelKey: 'health', href: '/health', icon: Activity },
      { labelKey: 'settings', href: '/settings', icon: Settings },
    ],
  },
];

const COLLAPSED_KEY = 'bz-admin-nav-collapsed';

type AdminSidebarProps = {
  mobileOpen: boolean;
  onMobileClose: () => void;
};

export function AdminSidebar({ mobileOpen, onMobileClose }: AdminSidebarProps) {
  const t = useTranslations('nav');
  const tCommon = useTranslations('common');
  const pathname = usePathname();

  // Per-group collapsed state, persisted to localStorage. Starts empty
  // (all expanded). When the user collapses a group, we remember it.
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(COLLAPSED_KEY);
      if (raw) setCollapsed(new Set(JSON.parse(raw) as string[]));
    } catch {
      /* localStorage unavailable */
    }
  }, []);

  const toggleGroup = (key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      try {
        window.localStorage.setItem(
          COLLAPSED_KEY,
          JSON.stringify(Array.from(next)),
        );
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const isActive = (href: string) => pathname.startsWith(href);

  // Auto-expand the group whose item is currently active so the
  // current page is always visible without manual unfold.
  const groupHasActive = (group: NavGroup) =>
    group.items.some((it) => isActive(it.href));

  const sidebarContent = (
    <>
      {/* Brand */}
      <div className="flex items-center gap-sm px-md h-[var(--header-height)] border-b border-border shrink-0">
        <Image
          src="/bosszap_logo.png"
          alt="BossZap"
          width={32}
          height={34}
          className="h-8 w-auto"
        />
        <span className="font-semibold text-h4 text-text-primary">
          {tCommon('appName')}
        </span>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-sm px-sm">
        <div className="space-y-md">
          {NAV_GROUPS.map((group) => {
            const isCollapsed = collapsed.has(group.labelKey) && !groupHasActive(group);
            return (
              <div key={group.labelKey}>
                {/* Group header — clickable, with chevron */}
                <button
                  type="button"
                  onClick={() => toggleGroup(group.labelKey)}
                  className="flex w-full items-center justify-between px-md pb-xs text-caption font-semibold uppercase tracking-wider text-text-muted hover:text-text-secondary transition-colors"
                >
                  <span>{t(`groups.${group.labelKey}`)}</span>
                  <ChevronDown
                    className={cn(
                      'h-3 w-3 transition-transform duration-200',
                      isCollapsed && '-rotate-90',
                    )}
                  />
                </button>

                {/* Group items */}
                {!isCollapsed && (
                  <ul className="space-y-xs">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = isActive(item.href);
                      return (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            onClick={() => onMobileClose()}
                            className={cn(
                              'group relative flex items-center gap-sm px-md py-[10px] rounded-button text-body transition-colors duration-150',
                              active
                                ? 'bg-primary/[0.10] text-primary font-medium'
                                : 'text-text-secondary hover:bg-background hover:text-text-primary',
                            )}
                          >
                            {/* Active-state left bar */}
                            {active && (
                              <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-primary" />
                            )}
                            <Icon className="w-5 h-5 shrink-0" />
                            <span className="truncate">{t(item.labelKey)}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </nav>
    </>
  );

  return (
    <>
      {/* Mobile drawer overlay */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/40"
          onClick={() => onMobileClose()}
        />
      )}

      {/* Mobile drawer */}
      <aside
        className={cn(
          'lg:hidden fixed inset-y-0 left-0 z-50 w-[var(--sidebar-width)] bg-surface border-r border-border flex flex-col transition-transform duration-200 ease-in-out',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <button
          type="button"
          onClick={() => onMobileClose()}
          className="absolute top-md right-md w-8 h-8 flex items-center justify-center rounded-button hover:bg-background"
          aria-label={tCommon('closeMenu')}
        >
          <X className="w-5 h-5 text-text-secondary" />
        </button>
        {sidebarContent}
      </aside>

      {/* Desktop sidebar */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 z-30 w-[var(--sidebar-width)] bg-surface border-r border-border flex-col">
        {sidebarContent}
      </aside>
    </>
  );
}
