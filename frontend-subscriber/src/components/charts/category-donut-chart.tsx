"use client";

import { PieChart as PieChartIcon } from "lucide-react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
} from "recharts";
import { useTranslations } from "next-intl";

type DataPoint = {
  name: string;
  value: number;
};

type CategoryDonutChartProps = {
  data: DataPoint[];
  /**
   * "categorical" (default) reads as distinct slices — right when the
   * chart's job is to *distinguish* categories ("Despesas por
   * categoria"). "mono" is the disciplined emerald ramp from Stage-1,
   * kept available for charts where restraint matters more than
   * separation.
   */
  variant?: "categorical" | "mono";
};

// Curated 8-step palette that reads as "colorful but not neon" — same
// hue rhythm Notion/Linear use for distinct-but-quiet category tags.
// Recharts cycles when there are more categories than colors.
const CATEGORICAL_COLORS = [
  "#0F9B6E", // emerald (primary)
  "#F59E0B", // amber
  "#E11D48", // rose
  "#0EA5E9", // sky
  "#7C3AED", // violet
  "#14B8A6", // teal
  "#D946EF", // fuchsia
  "#64748B", // slate
];

const MONO_COLORS = ["#0B7C58", "#0F9B6E", "#22B57F", "#5BCB9C", "#A2DEC2", "#F59E0B"];

export function CategoryDonutChart({
  data,
  variant = "categorical",
}: CategoryDonutChartProps) {
  const COLORS = variant === "mono" ? MONO_COLORS : CATEGORICAL_COLORS;
  const t = useTranslations("charts");
  const hasData = data.length > 0 && data.some((d) => d.value > 0);

  if (!hasData) {
    return (
      <div className="flex h-[300px] flex-col items-center justify-center text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-background">
          <PieChartIcon className="h-6 w-6 text-text-muted" />
        </div>
        <p className="mt-3 text-sm font-medium text-text-secondary">
          {t("emptyTitle")}
        </p>
        <p className="mt-1 text-xs text-text-muted">{t("emptyHint")}</p>
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={300}>
      <PieChart>
        <Pie
          data={data}
          cx="50%"
          cy="50%"
          innerRadius={60}
          outerRadius={100}
          paddingAngle={4}
          dataKey="value"
          nameKey="name"
          strokeWidth={0}
        >
          {data.map((_, index) => (
            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
          ))}
        </Pie>
        <Tooltip
          contentStyle={{
            borderRadius: "8px",
            border: "1px solid #DFE6E9",
            boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
          }}
          // Format the slice value as BRL so the tooltip reads
          // "Funcionários: R$ 740,00" instead of "Funcionários : 740".
          // (Janete's audit, May 18.)
          formatter={(value: number, name: string) => [
            new Intl.NumberFormat("pt-BR", {
              style: "currency",
              currency: "BRL",
            }).format(Number(value) || 0),
            name,
          ]}
        />
        <Legend
          verticalAlign="bottom"
          iconType="circle"
          wrapperStyle={{ fontSize: "12px" }}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}
