import { Injectable, Logger } from '@nestjs/common';
import { AgendaService } from '../agenda/agenda.service';
import { FinancialService } from '../financial/financial.service';
import { BudgetService } from '../budget/budget.service';

interface QueryResult {
  type: string;
  data: unknown;
  summary: string;
}

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    private readonly agenda: AgendaService,
    private readonly financial: FinancialService,
    private readonly budget: BudgetService,
  ) {}

  /**
   * Computed business insights for the dashboard's "IA do Boss" panel.
   * Cross-module: finance month-over-month, biggest expense category,
   * pending budgets, upcoming events, conversion rate. Returns
   * localized text + a tone so the UI can colour each line.
   */
  async getDashboardInsights(
    subscriberId: string,
    language: string,
  ): Promise<{
    insights: Array<{
      key: string;
      text: string;
      tone: 'positive' | 'neutral' | 'warning';
    }>;
  }> {
    const lang: 'pt-BR' | 'es' | 'en' =
      language === 'es' || language === 'en' ? language : 'pt-BR';
    const fmt = (v: unknown) =>
      new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      }).format(Number(v) || 0);

    const now = new Date();
    const mStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const mEnd = now;
    const pStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const pEnd = new Date(now.getFullYear(), now.getMonth(), 0);
    const iso = (d: Date) => d.toISOString().slice(0, 10);

    const [thisMonth, lastMonth, expenseBreakdown, pending, pipeline] =
      await Promise.all([
        this.financial.getSummary(subscriberId, iso(mStart), iso(mEnd)),
        this.financial.getSummary(subscriberId, iso(pStart), iso(pEnd)),
        this.financial.getCategoryBreakdown(
          subscriberId,
          iso(mStart),
          iso(mEnd),
          'expense',
        ),
        this.budget.getPendingSummary(subscriberId),
        this.budget.getPipeline(subscriberId),
      ]);
    const upcoming = await this.agenda
      .findByDateRange(subscriberId, iso(now), iso(new Date(now.getTime() + 3 * 86400000)))
      .catch(() => []);

    const out: Array<{
      key: string;
      text: string;
      tone: 'positive' | 'neutral' | 'warning';
    }> = [];

    // Nothing recorded yet → onboarding nudge (matches the product doc).
    if (
      thisMonth.count === 0 &&
      lastMonth.count === 0 &&
      pipeline.metrics.total_count === 0
    ) {
      out.push({
        key: 'no_data',
        tone: 'neutral',
        text: {
          'pt-BR':
            'Registre sua primeira transação para desbloquear os insights financeiros.',
          es: 'Registra tu primera transacción para desbloquear los insights financieros.',
          en: 'Register your first transaction to unlock financial insights.',
        }[lang],
      });
      return { insights: out };
    }

    // Revenue month-over-month.
    if (lastMonth.total_income > 0) {
      const pct = Math.round(
        ((thisMonth.total_income - lastMonth.total_income) /
          lastMonth.total_income) *
          100,
      );
      if (pct >= 5) {
        out.push({
          key: 'revenue_up',
          tone: 'positive',
          text: {
            'pt-BR': `Sua receita subiu ${pct}% em relação ao mês passado. 🚀`,
            es: `Tus ingresos subieron ${pct}% respecto al mes pasado. 🚀`,
            en: `Your revenue is up ${pct}% vs last month. 🚀`,
          }[lang],
        });
      } else if (pct <= -5) {
        out.push({
          key: 'revenue_down',
          tone: 'warning',
          text: {
            'pt-BR': `Sua receita caiu ${Math.abs(pct)}% em relação ao mês passado.`,
            es: `Tus ingresos cayeron ${Math.abs(pct)}% respecto al mes pasado.`,
            en: `Your revenue is down ${Math.abs(pct)}% vs last month.`,
          }[lang],
        });
      }
    }

    // Biggest expense category this month.
    if (expenseBreakdown.length > 0 && expenseBreakdown[0].total > 0) {
      const top = expenseBreakdown[0];
      out.push({
        key: 'top_expense',
        tone: 'neutral',
        text: {
          'pt-BR': `Sua maior despesa este mês é "${top.category}" (${fmt(top.total)}).`,
          es: `Tu mayor gasto este mes es "${top.category}" (${fmt(top.total)}).`,
          en: `Your biggest expense this month is "${top.category}" (${fmt(top.total)}).`,
        }[lang],
      });
    }

    // Pending budgets awaiting a response.
    if (pending.count > 0) {
      out.push({
        key: 'pending_budgets',
        tone: 'warning',
        text: {
          'pt-BR': `Você tem ${pending.count} orçamento(s) aguardando resposta (${fmt(pending.total)}). Que tal um follow-up?`,
          es: `Tienes ${pending.count} presupuesto(s) esperando respuesta (${fmt(pending.total)}). ¿Un seguimiento?`,
          en: `You have ${pending.count} quote(s) awaiting a reply (${fmt(pending.total)}). Time for a follow-up?`,
        }[lang],
      });
    }

    // Conversion rate (only meaningful once some budgets were decided).
    if (
      pipeline.metrics.win_rate > 0 ||
      pipeline.stages.accepted.count + pipeline.stages.rejected.count > 0
    ) {
      const wr = Math.round(pipeline.metrics.win_rate * 100);
      out.push({
        key: 'win_rate',
        tone: wr >= 40 ? 'positive' : 'neutral',
        text: {
          'pt-BR': `Sua taxa de conversão de orçamentos é ${wr}%.`,
          es: `Tu tasa de conversión de presupuestos es ${wr}%.`,
          en: `Your quote conversion rate is ${wr}%.`,
        }[lang],
      });
    }

    // Upcoming appointments.
    const upcomingCount = (upcoming as Array<{ status?: string }>).filter(
      (e) => (e.status ?? 'scheduled') === 'scheduled',
    ).length;
    if (upcomingCount > 0) {
      out.push({
        key: 'upcoming_events',
        tone: 'neutral',
        text: {
          'pt-BR': `Você tem ${upcomingCount} compromisso(s) nos próximos 3 dias.`,
          es: `Tienes ${upcomingCount} cita(s) en los próximos 3 días.`,
          en: `You have ${upcomingCount} appointment(s) in the next 3 days.`,
        }[lang],
      });
    }

    // Net result this month.
    if (thisMonth.count > 0) {
      const net = thisMonth.net;
      out.push({
        key: 'net_month',
        tone: net >= 0 ? 'positive' : 'warning',
        text:
          net >= 0
            ? {
                'pt-BR': `Seu lucro este mês está em ${fmt(net)}. 👏`,
                es: `Tu beneficio este mes está en ${fmt(net)}. 👏`,
                en: `Your profit this month is ${fmt(net)}. 👏`,
              }[lang]
            : {
                'pt-BR': `Atenção: este mês está no negativo em ${fmt(Math.abs(net))}.`,
                es: `Atención: este mes está en negativo en ${fmt(Math.abs(net))}.`,
                en: `Heads up: this month is negative by ${fmt(Math.abs(net))}.`,
              }[lang],
      });
    }

    return { insights: out };
  }

  async handleQuery(
    subscriberId: string,
    intent: string,
    extractedData: Record<string, unknown>,
    language: string,
  ): Promise<QueryResult> {
    switch (intent) {
      case 'SCHEDULE_QUERY':
        return this.querySchedule(subscriberId, extractedData);
      case 'FINANCE_QUERY':
        return this.queryFinances(subscriberId, extractedData);
      case 'BUDGET_QUERY':
        return this.queryBudgets(subscriberId, extractedData);
      case 'REPORT_QUERY':
        return this.queryReport(subscriberId, extractedData, language);
      default:
        return this.queryGeneral(subscriberId);
    }
  }

  /**
   * REPORT_QUERY handler. Builds a pre-formatted WhatsApp summary
   * (income vs expense, net, top categories, pipeline) for the
   * requested period. The orchestrator routes this result through a
   * deterministic-reply path — the LLM never sees these numbers, so a
   * "manda o relatório do mês" question can't come back with a
   * hallucinated total.
   *
   * Period parsing accepts: "this month", "last month", "this year",
   * "last 7 days", "last 30 days", or an explicit start_date/end_date.
   * Falls back to current month.
   */
  private async queryReport(
    subscriberId: string,
    data: Record<string, unknown>,
    language: string,
  ): Promise<QueryResult> {
    const { startDate, endDate, label } = this.resolveReportPeriod(data, language);

    const [summary, incomeCats, expenseCats, pipeline] = await Promise.all([
      this.financial.getSummary(subscriberId, startDate, endDate),
      this.financial.getCategoryBreakdown(
        subscriberId,
        startDate,
        endDate,
        'income',
      ),
      this.financial.getCategoryBreakdown(
        subscriberId,
        startDate,
        endDate,
        'expense',
      ),
      this.budget.getPipeline(subscriberId, { startDate, endDate }),
    ]);

    const formattedText = this.formatReportText({
      language,
      label,
      summary,
      incomeCats,
      expenseCats,
      pipeline,
    });

    return {
      type: 'report',
      data: {
        period: { startDate, endDate, label },
        summary,
        income_categories: incomeCats,
        expense_categories: expenseCats,
        pipeline,
        // Pre-formatted reply for the WhatsApp orchestrator — keeps the
        // numbers out of the LLM's hands.
        formattedText,
      },
      summary: `Report for ${label}: income=${summary.total_income} expense=${summary.total_expense} net=${summary.net}`,
    };
  }

  /**
   * Tiny natural-language period parser. Keeping this in-service (vs.
   * trusting the LLM to compute the dates) so any phrasing the
   * classifier picks up still produces the right window.
   */
  private resolveReportPeriod(
    data: Record<string, unknown>,
    language: string,
  ): { startDate: string; endDate: string; label: string } {
    const now = new Date();
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    const today = iso(now);
    const monthStart = iso(new Date(now.getFullYear(), now.getMonth(), 1));
    const prevMonthStart = iso(
      new Date(now.getFullYear(), now.getMonth() - 1, 1),
    );
    const prevMonthEnd = iso(new Date(now.getFullYear(), now.getMonth(), 0));
    const yearStart = iso(new Date(now.getFullYear(), 0, 1));

    const explicitStart = (data.start_date as string | undefined)?.trim();
    const explicitEnd = (data.end_date as string | undefined)?.trim();
    if (explicitStart && explicitEnd) {
      return {
        startDate: explicitStart,
        endDate: explicitEnd,
        label: `${explicitStart} → ${explicitEnd}`,
      };
    }

    const periodRaw =
      ((data.period ?? data.range ?? data.window) as string | undefined)
        ?.toLowerCase()
        .trim() || '';

    const LABELS: Record<string, Record<string, string>> = {
      thisMonth: {
        'pt-BR': 'este mês',
        es: 'este mes',
        en: 'this month',
      },
      lastMonth: {
        'pt-BR': 'mês passado',
        es: 'mes pasado',
        en: 'last month',
      },
      thisYear: {
        'pt-BR': 'este ano',
        es: 'este año',
        en: 'this year',
      },
      last7: {
        'pt-BR': 'últimos 7 dias',
        es: 'últimos 7 días',
        en: 'last 7 days',
      },
      last30: {
        'pt-BR': 'últimos 30 dias',
        es: 'últimos 30 días',
        en: 'last 30 days',
      },
    };
    const pickLabel = (key: keyof typeof LABELS) =>
      LABELS[key][language] ?? LABELS[key]['pt-BR'];

    // Match common natural-language windows in PT/ES/EN.
    const isLastMonth =
      /(mês|mes)\s+passado|last\s*month|previous\s*month|mes\s*pasado/.test(
        periodRaw,
      );
    const isThisYear =
      /(este|deste)\s+ano|this\s*year|este\s*año|año\s*actual/.test(periodRaw);
    const last7 = /(ultimos|últimos|last|past)\s*7\s*(dias|days|días)/.test(
      periodRaw,
    );
    const last30 = /(ultimos|últimos|last|past)\s*30\s*(dias|days|días)/.test(
      periodRaw,
    );

    if (isLastMonth)
      return {
        startDate: prevMonthStart,
        endDate: prevMonthEnd,
        label: pickLabel('lastMonth'),
      };
    if (isThisYear)
      return { startDate: yearStart, endDate: today, label: pickLabel('thisYear') };
    if (last7) {
      const d = new Date(now);
      d.setDate(d.getDate() - 7);
      return { startDate: iso(d), endDate: today, label: pickLabel('last7') };
    }
    if (last30) {
      const d = new Date(now);
      d.setDate(d.getDate() - 30);
      return { startDate: iso(d), endDate: today, label: pickLabel('last30') };
    }

    // Default: this calendar month — matches the dashboard's Lucro
    // card and the IA-do-Boss insight after the Batch-2 fix.
    return {
      startDate: monthStart,
      endDate: today,
      label: pickLabel('thisMonth'),
    };
  }

  private formatReportText(args: {
    language: string;
    label: string;
    summary: { total_income: number; total_expense: number; net: number };
    incomeCats: Array<{ category: string; total: number }>;
    expenseCats: Array<{ category: string; total: number }>;
    pipeline: {
      stages: Record<string, { count: number; total: number }>;
      metrics: { pipeline_value: number; won_value: number; win_rate: number };
    };
  }): string {
    const { language, label, summary, incomeCats, expenseCats, pipeline } = args;
    const fmt = (v: unknown) =>
      new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      }).format(Number(v) || 0);
    const trophy = summary.net >= 0 ? '🏆' : '⚠️';

    const topN = <T extends { category: string; total: number }>(
      list: T[],
      n: number,
    ) => list.slice(0, n);

    const labels: Record<string, Record<string, string>> = {
      title: {
        'pt-BR': '📊 Seu relatório',
        es: '📊 Tu reporte',
        en: '📊 Your report',
      },
      revenue: {
        'pt-BR': '💚 Receitas',
        es: '💚 Ingresos',
        en: '💚 Revenue',
      },
      expense: {
        'pt-BR': '🔴 Despesas',
        es: '🔴 Gastos',
        en: '🔴 Expenses',
      },
      net: {
        'pt-BR': 'Lucro',
        es: 'Beneficio',
        en: 'Net profit',
      },
      topIncome: {
        'pt-BR': '🏷️ Top receitas por categoria',
        es: '🏷️ Top ingresos por categoría',
        en: '🏷️ Top revenue by category',
      },
      topExpense: {
        'pt-BR': '💸 Top despesas por categoria',
        es: '💸 Top gastos por categoría',
        en: '💸 Top expenses by category',
      },
      pipeline: {
        'pt-BR': '📈 Funil de orçamentos',
        es: '📈 Embudo de presupuestos',
        en: '📈 Sales pipeline',
      },
      open: {
        'pt-BR': 'em aberto',
        es: 'abiertos',
        en: 'open',
      },
      won: {
        'pt-BR': 'fechados',
        es: 'cerrados',
        en: 'won',
      },
      winRate: {
        'pt-BR': 'taxa de conversão',
        es: 'tasa de conversión',
        en: 'win rate',
      },
      footer: {
        'pt-BR':
          'Quer o relatório completo com gráficos? Abra em app.bosszap.com.br/pt-BR/relatorios 📲',
        es:
          '¿Quieres el reporte completo con gráficos? Ábrelo en app.bosszap.com.br/es/relatorios 📲',
        en:
          'Want the full report with charts? Open app.bosszap.com.br/en/relatorios 📲',
      },
    };
    const L = (k: keyof typeof labels) => labels[k][language] ?? labels[k]['pt-BR'];

    const incomeLines = topN(incomeCats, 3)
      .map((c) => `• ${c.category} — ${fmt(c.total)}`)
      .join('\n');
    const expenseLines = topN(expenseCats, 3)
      .map((c) => `• ${c.category} — ${fmt(c.total)}`)
      .join('\n');

    const winRatePct = Math.round((pipeline.metrics.win_rate ?? 0) * 100);

    const parts = [
      `${L('title')} — ${label} ${trophy}`,
      '',
      `${L('revenue')}: ${fmt(summary.total_income)}`,
      `${L('expense')}: ${fmt(summary.total_expense)}`,
      `${summary.net >= 0 ? '🟢' : '🔻'} ${L('net')}: ${fmt(summary.net)}`,
    ];

    if (incomeLines) {
      parts.push('', L('topIncome'), incomeLines);
    }
    if (expenseLines) {
      parts.push('', L('topExpense'), expenseLines);
    }

    parts.push(
      '',
      L('pipeline'),
      `• ${L('open')}: ${fmt(pipeline.metrics.pipeline_value)}`,
      `• ${L('won')}: ${fmt(pipeline.metrics.won_value)}`,
      `• ${L('winRate')}: ${winRatePct}%`,
      '',
      L('footer'),
    );

    return parts.join('\n');
  }

  private async querySchedule(
    subscriberId: string,
    data: Record<string, unknown>,
  ): Promise<QueryResult> {
    const date = data.date as string | undefined;

    if (date) {
      const events = await this.agenda.findByDate(subscriberId, date);
      return {
        type: 'schedule',
        data: events,
        summary: `Found ${events.length} event(s) on ${date}`,
      };
    }

    const upcoming = await this.agenda.findUpcoming(subscriberId, 5);
    return {
      type: 'schedule',
      data: upcoming,
      summary: `${upcoming.length} upcoming event(s)`,
    };
  }

  private async queryFinances(
    subscriberId: string,
    data: Record<string, unknown>,
  ): Promise<QueryResult> {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
      .toISOString()
      .split('T')[0];
    const today = now.toISOString().split('T')[0];

    // GPT puts the date window under start_date/end_date (already
    // resolved to ISO by the action executor).
    const rawStart = data.start_date as string | undefined;
    const rawEnd = data.end_date as string | undefined;

    const category = (data.category as string | undefined)?.trim() || undefined;
    const type = (data.type as 'income' | 'expense' | undefined) || undefined;

    // A free-text term identifying a person or describing the expense —
    // GPT may put it under any of these keys.
    const term =
      ((data.reference_person ??
        data.person ??
        data.name ??
        data.keyword ??
        data.search ??
        data.query ??
        data.description) as string | undefined)?.trim() || undefined;

    // ── Person / text search ─────────────────────────────────────
    // "quanto o Ricardo pegou de vale?", "despesas do Bruno", "gastos
    // com tinta". When no period is given we search all-time, since
    // these questions usually mean "ever", not "this month".
    if (term) {
      const res = await this.financial.searchRecords(subscriberId, {
        term,
        category,
        type,
        startDate: rawStart,
        endDate: rawEnd,
        limit: 50,
      });
      return {
        type: 'finance_search',
        data: {
          term,
          category: category ?? null,
          total_amount: res.total_amount,
          count: res.count,
          records: res.records.map((r) => ({
            date: r.record_date,
            type: r.type,
            description: r.description,
            category: r.category,
            reference_person: r.reference_person,
            amount: Number(r.amount ?? 0),
          })),
        },
        summary: `${res.count} record(s) matching "${term}", total ${res.total_amount}`,
      };
    }

    const startDate = rawStart || monthStart;
    const endDate = rawEnd || today;

    // ── Category breakdown ───────────────────────────────────────
    if (category) {
      const breakdown = await this.financial.getCategoryBreakdown(
        subscriberId,
        startDate,
        endDate,
        type || 'expense',
      );
      const match = breakdown.find(
        (b) => b.category.toLowerCase() === category.toLowerCase(),
      );
      return {
        type: 'finance_category',
        data: match || { category, total: 0, count: 0 },
        summary: match
          ? `${category}: ${match.total} (${match.count} records)`
          : `No records for ${category}`,
      };
    }

    // ── Period summary ───────────────────────────────────────────
    // Itemize when the user asks "despesas de hoje / da semana / do
    // mês" — Janete's May 20 feedback: orçamentos da semana already
    // come back as a structured list, but finance period queries only
    // returned the aggregate. The LLM can't itemize without records.
    // We include up to 30 most recent rows in the date window, scoped
    // to the user's intent (type=expense for "despesas", income for
    // "vendas/receitas", both if neither was specified).
    const summary = await this.financial.getSummary(
      subscriberId,
      startDate,
      endDate,
    );

    const records = await this.financial.findAll(subscriberId, {
      type,
      startDate,
      endDate,
      page: 1,
      limit: 30,
    });

    return {
      type: 'finance_summary',
      data: {
        ...summary,
        start_date: startDate,
        end_date: endDate,
        type: type ?? 'all',
        records: records.records.map((r) => ({
          date: r.record_date,
          type: r.type,
          description: r.description,
          category: r.category,
          reference_person: r.reference_person,
          amount: Number(r.amount ?? 0),
        })),
        records_returned: records.records.length,
        records_total: records.total,
      },
      summary:
        `Income: ${summary.total_income}, ` +
        `Expenses: ${summary.total_expense}, ` +
        `Profit: ${summary.net} ` +
        `(${records.records.length} of ${records.total} records returned)`,
    };
  }

  private async queryBudgets(
    subscriberId: string,
    data: Record<string, unknown>,
  ): Promise<QueryResult> {
    const result = await this.budget.findAll(subscriberId, {
      page: 1,
      limit: 5,
    });

    return {
      type: 'budgets',
      data: result.budgets,
      summary: `${result.total} total budget(s)`,
    };
  }

  private async queryGeneral(subscriberId: string): Promise<QueryResult> {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
      .toISOString()
      .split('T')[0];
    const today = now.toISOString().split('T')[0];

    const [financials, upcoming, budgets] = await Promise.all([
      this.financial.getSummary(subscriberId, monthStart, today),
      this.agenda.findUpcoming(subscriberId, 3),
      this.budget.findAll(subscriberId, {
        page: 1,
        limit: 1,
      }),
    ]);

    return {
      type: 'general',
      data: { financials, upcoming, budgets: budgets.total },
      summary:
        `This month: income ${financials.total_income}, ` +
        `expenses ${financials.total_expense}. ` +
        `${upcoming.length} upcoming events. ` +
        `${budgets.total} budgets.`,
    };
  }
}
