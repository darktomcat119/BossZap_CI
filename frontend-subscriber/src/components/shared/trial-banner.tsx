'use client';

import { useEffect, useState } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { Sparkles, Clock, AlertTriangle, ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { profileService } from '@/services/profile.service';
import type { TrialStatus } from '@/lib/types';

/**
 * Trial banner — sits at the top of the dashboard.
 *
 * Janete May 26 ask: "automatic blocking after 7 days", "limit PDF
 * generation", "show a friendly message". This shows three flavors:
 *   • trialing       → friendly "X days left, Y/5 PDFs used" reminder
 *   • trial_limit_*  → soft warning + Subscribe CTA
 *   • trial_expired  → red blocker telling them to subscribe
 *
 * `active` accounts (paid) get nothing — the banner returns null.
 */
export function TrialBanner() {
  const t = useTranslations('trial');
  const locale = useLocale();
  const [status, setStatus] = useState<TrialStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await profileService.getTrialStatus();
        if (!cancelled && res.success) setStatus(res.data);
      } catch {
        // Best-effort — the banner is non-essential; silently hide
        // if the endpoint fails.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!status || status.state === 'active') return null;

  const subscribeHref = `/${locale}/profile`;

  if (status.state === 'trialing') {
    const days = status.days_left ?? 7;
    return (
      <div
        className={cn(
          'mb-4 flex items-start gap-3 rounded-xl border p-4',
          'border-info/30 bg-info/5 text-text-primary',
        )}
      >
        <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-info" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium">
            {t('trialing', {
              days,
              pdfUsed: status.pdf_used,
              pdfLimit: status.pdf_limit,
            }) ??
              `Você está no período de teste — ${days} dia${days === 1 ? '' : 's'} restante${days === 1 ? '' : 's'}. ${status.pdf_used}/${status.pdf_limit} orçamentos usados.`}
          </p>
        </div>
        <a
          href={subscribeHref}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-primary/90"
        >
          {t('subscribe') ?? 'Assinar agora'}
          <ArrowRight className="h-3 w-3" />
        </a>
      </div>
    );
  }

  if (
    status.state === 'trial_limit_pdf' ||
    status.state === 'trial_limit_message' ||
    status.state === 'trial_limit_ai'
  ) {
    const limitLabel = {
      trial_limit_pdf:
        t('limitPdf', { used: status.pdf_used, limit: status.pdf_limit }) ??
        `Você usou os ${status.pdf_limit} orçamentos liberados no teste grátis.`,
      trial_limit_message:
        t('limitMessage', {
          used: status.message_used,
          limit: status.message_limit,
        }) ??
        `Você atingiu o limite de mensagens do teste grátis.`,
      trial_limit_ai:
        t('limitAi', {
          used: status.ai_call_used,
          limit: status.ai_call_limit,
        }) ?? `Você atingiu o limite de IA do teste grátis.`,
    }[status.state];

    return (
      <div className="mb-4 flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/10 p-4 text-text-primary">
        <Clock className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium">
            {limitLabel}
          </p>
          <p className="mt-1 text-xs text-text-secondary">
            {t('limitCta') ??
              'Assine um plano pra continuar gerando orçamentos sem limites.'}
          </p>
        </div>
        <a
          href={subscribeHref}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-warning px-3 py-1.5 text-xs font-medium text-white hover:bg-warning/90"
        >
          {t('subscribe') ?? 'Assinar agora'}
          <ArrowRight className="h-3 w-3" />
        </a>
      </div>
    );
  }

  // trial_expired
  return (
    <div className="mb-4 flex items-start gap-3 rounded-xl border border-danger/30 bg-danger/10 p-4 text-text-primary">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold">
          {t('expiredTitle') ?? 'Seu teste grátis terminou'}
        </p>
        <p className="mt-1 text-xs text-text-secondary">
          {t('expiredBody') ??
            'Pra continuar usando o BossZap (orçamentos, agenda, financeiro, IA no WhatsApp), assine um plano. A partir de R$ 29,90/mês.'}
        </p>
      </div>
      <a
        href={subscribeHref}
        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-danger px-3 py-1.5 text-xs font-medium text-white hover:bg-danger/90"
      >
        {t('subscribeNow') ?? 'Assinar agora'}
        <ArrowRight className="h-3 w-3" />
      </a>
    </div>
  );
}
