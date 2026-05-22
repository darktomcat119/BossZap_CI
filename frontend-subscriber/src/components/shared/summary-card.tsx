"use client";

import { type LucideIcon, ArrowUp, ArrowDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Semantic tone for the card's icon tile + value. Drives the colour
 * encoding so users can read what a card means at a glance without
 * parsing the icon or label. Janete asked for this explicitly: green =
 * receita, vermelho = despesa, azul = lucro, neutro = orçamentos.
 */
export type SummaryTone = "income" | "expense" | "profit" | "neutral";

type SummaryCardProps = {
  icon: LucideIcon;
  label: string;
  value: string;
  change: number;
  changeLabel: string;
  /** Defaults to "neutral" — keeps existing call sites visually unchanged. */
  tone?: SummaryTone;
};

// Tile background + icon + value text, paired per tone. Tile uses an
// 8%-alpha tint so it stays calm next to the white surface; value uses
// the full hue so the number reads first.
const TONE_STYLES: Record<
  SummaryTone,
  { tile: string; icon: string; value: string }
> = {
  income: {
    tile: "bg-success/10",
    icon: "text-success",
    value: "text-success",
  },
  expense: {
    tile: "bg-danger/10",
    icon: "text-danger",
    value: "text-danger",
  },
  profit: {
    // Azul (info) per the client's explicit "Lucro deve ser azul".
    tile: "bg-info/10",
    icon: "text-info",
    value: "text-info",
  },
  neutral: {
    tile: "bg-primary/[0.08]",
    icon: "text-primary",
    value: "text-text-primary",
  },
};

export function SummaryCard({
  icon: Icon,
  label,
  value,
  change,
  changeLabel,
  tone = "neutral",
}: SummaryCardProps) {
  const isPositive = change >= 0;
  const styles = TONE_STYLES[tone];

  return (
    <div className="group relative overflow-hidden rounded-2xl border border-border bg-surface p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-border hover:shadow-md hover:shadow-primary/5">
      <div className="flex items-center justify-between">
        <div
          className={cn(
            "flex h-10 w-10 items-center justify-center rounded-xl",
            styles.tile,
          )}
        >
          <Icon className={cn("h-5 w-5", styles.icon)} />
        </div>
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
            isPositive
              ? "bg-success/10 text-success"
              : "bg-danger/10 text-danger",
          )}
        >
          {isPositive ? (
            <ArrowUp className="h-3 w-3" />
          ) : (
            <ArrowDown className="h-3 w-3" />
          )}
          {Math.abs(change)}%
        </span>
      </div>
      <p className="mt-4 text-sm font-medium text-text-secondary">{label}</p>
      <p
        className={cn(
          "mt-1 truncate text-xl font-bold tracking-tight tabular-nums sm:text-2xl",
          styles.value,
        )}
      >
        {value}
      </p>
      <p className="mt-1 text-xs text-text-muted">{changeLabel}</p>
    </div>
  );
}
