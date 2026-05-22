'use client';

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { useTranslations } from 'next-intl';
import { formatBRL, formatMonthYearBR } from '@/lib/format';
import type { RevenueDataPoint } from '@/lib/types';

type RevenueChartProps = {
  data: RevenueDataPoint[];
};

export function RevenueChart({ data }: RevenueChartProps) {
  const t = useTranslations('charts');
  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={data} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
        <XAxis
          dataKey="month"
          tick={{ fontSize: 12 }}
          stroke="#9ca3af"
          tickFormatter={formatMonthYearBR}
        />
        <YAxis tick={{ fontSize: 12 }} stroke="#9ca3af" />
        <Tooltip
          contentStyle={{
            backgroundColor: '#fff',
            border: '1px solid #e5e7eb',
            borderRadius: '8px',
            fontSize: '13px',
          }}
          // BR currency + localized series name + month/year axis.
          // Janete (May 18 audit): admin charts were showing "$ 1234"
          // and unformatted month labels.
          labelFormatter={formatMonthYearBR}
          formatter={(value: number) => [formatBRL(value), t('revenueLabel')]}
        />
        <Bar
          dataKey="revenue"
          name={t('revenueLabel')}
          fill="#10b981"
          radius={[4, 4, 0, 0]}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
