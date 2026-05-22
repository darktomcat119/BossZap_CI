"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/routing";
import {
  Search,
  Users,
  FileText,
  Wrench,
  DollarSign,
  Package,
  Loader2,
} from "lucide-react";

import { searchService } from "@/services/search.service";
import type { SearchHit, SearchKind } from "@/services/search.service";
import { cn } from "@/lib/utils";

const KIND_ICON: Record<SearchKind, typeof Users> = {
  client: Users,
  budget: FileText,
  service_order: Wrench,
  transaction: DollarSign,
  product: Package,
};

/**
 * Global search box for the header — searches clients, orçamentos,
 * transactions and products; clicking a result jumps to its page.
 */
export function GlobalSearch() {
  const t = useTranslations("common");
  const router = useRouter();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Debounced search.
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const handle = setTimeout(async () => {
      const res = await searchService.search(term);
      if (res.success && res.data) setResults(res.data.results);
      else setResults([]);
      setLoading(false);
    }, 250);
    return () => clearTimeout(handle);
  }, [q]);

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  // "/" focuses the search (matches the mockup's ⌘/ hint).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA") {
        e.preventDefault();
        inputRef.current?.focus();
      }
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const go = (hit: SearchHit) => {
    setOpen(false);
    setQ("");
    setResults([]);
    router.push(hit.href);
  };

  return (
    <div ref={boxRef} className="relative hidden md:block">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder={t("globalSearchPlaceholder")}
          className="w-64 rounded-xl border border-border bg-background py-2 pl-9 pr-9 text-sm text-text-primary placeholder:text-text-muted focus:w-80 focus:border-primary focus:outline-none lg:w-80 lg:focus:w-96"
        />
        <kbd className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded border border-border bg-surface px-1.5 text-[10px] font-medium text-text-muted">
          /
        </kbd>
      </div>

      {open && q.trim().length >= 2 && (
        <div className="absolute left-0 z-50 mt-2 w-[28rem] max-w-[80vw] overflow-hidden rounded-xl border border-border bg-surface shadow-xl">
          {loading ? (
            <div className="flex items-center gap-2 px-4 py-4 text-sm text-text-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t("searching")}
            </div>
          ) : results.length === 0 ? (
            <div className="px-4 py-4 text-sm text-text-muted">
              {t("noResults")}
            </div>
          ) : (
            <ul className="max-h-80 overflow-y-auto py-1">
              {results.map((hit) => {
                const Icon = KIND_ICON[hit.kind] ?? Search;
                return (
                  <li key={`${hit.kind}-${hit.id}`}>
                    <button
                      onClick={() => go(hit)}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-background"
                    >
                      <div
                        className={cn(
                          "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-background text-text-muted",
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-text-primary">
                          {hit.label}
                        </p>
                        {hit.sublabel && (
                          <p className="truncate text-xs text-text-muted">
                            {hit.sublabel}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 rounded-full bg-background px-2 py-0.5 text-[10px] font-medium text-text-muted">
                        {t(`searchKind.${hit.kind}`)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
