'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Settings as SettingsIcon,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Lock,
  RefreshCw,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import { systemInfoApi, type SystemInfo } from '@/lib/api';

/**
 * Admin settings — phase 1 is READ-ONLY system info.
 *
 * Janete (May 2026) asked if admin could edit API keys / secrets from
 * the UI. Decision: NO for real secrets (Stripe key, OpenAI key, etc.)
 * because exposing them in the admin DB widens the blast radius of an
 * admin-account compromise. Instead this page shows which integrations
 * are wired and what mode they're in, so Janete has the visibility
 * without the security risk. Edits happen via SSH + restart, per the
 * industry-standard secrets workflow.
 *
 * Phase 2 (future): operational toggles like REMINDERS_ENABLED,
 * retention days, rate limit values — those CAN safely live in a
 * settings table. Will add when we know which ones Janete wants to
 * tune frequently enough to justify the UI.
 */
export default function SettingsPage() {
  const t = useTranslations('settings');
  const tc = useTranslations('common');

  const [info, setInfo] = useState<SystemInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setInfo(await systemInfoApi.get());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="p-md lg:p-lg space-y-md">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-button bg-primary/[0.10] text-primary">
            <SettingsIcon className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-h3 font-semibold text-text-primary">
              {t('title') ?? 'Configurações'}
            </h1>
            <p className="text-caption text-text-secondary">
              {t('subtitle') ??
                'Estado das integrações e configurações operacionais.'}
            </p>
          </div>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-button border border-border bg-surface px-3 py-2 text-caption font-medium text-text-primary hover:bg-background disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <RefreshCw className="h-3 w-3" />
          )}
          {tc('refresh') ?? 'Atualizar'}
        </button>
      </div>

      {/* Why this page is read-only — set expectations upfront. */}
      <div className="rounded-card border border-info/20 bg-info/5 p-md flex gap-3">
        <Lock className="h-5 w-5 shrink-0 text-info" />
        <div className="text-caption text-text-secondary leading-relaxed">
          <p>
            <strong className="text-text-primary">
              {t('readOnlyTitle') ?? 'Por que somente leitura?'}
            </strong>
          </p>
          <p className="mt-1">
            {t('readOnlyBody') ??
              'Chaves de API (Stripe, OpenAI, AWS, WhatsApp) ficam apenas no servidor por segurança — uma conta admin comprometida não pode rotacioná-las daqui. Para alterar uma chave, edita-se o arquivo .env.production via SSH e reinicia o backend. Pricing dos planos e textos do perfil WhatsApp já são editáveis nas páginas Planos e Perfil WhatsApp.'}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-card border border-danger/30 bg-danger/5 p-md text-body text-danger">
          {error}
        </div>
      )}

      {/* Integrations grid */}
      {info && (
        <>
          <section>
            <h2 className="mb-sm text-caption font-semibold uppercase tracking-wider text-text-muted">
              {t('integrationsSection') ?? 'Integrações'}
            </h2>
            <div className="grid grid-cols-1 gap-md md:grid-cols-2">
              {info.integrations.map((it) => (
                <IntegrationCard key={it.key} integration={it} />
              ))}
            </div>
          </section>

          {/* Runtime panel */}
          <section>
            <h2 className="mb-sm text-caption font-semibold uppercase tracking-wider text-text-muted">
              {t('runtimeSection') ?? 'Ambiente'}
            </h2>
            <div className="rounded-card border border-border bg-surface p-md">
              <dl className="grid grid-cols-1 gap-md sm:grid-cols-2">
                <Row label={t('runtime.nodeEnv') ?? 'NODE_ENV'} value={info.runtime.node_env} />
                <Row label={t('runtime.appUrl') ?? 'App URL'} value={info.runtime.app_url} link />
                <Row label={t('runtime.adminUrl') ?? 'Admin URL'} value={info.runtime.admin_url} link />
                <Row label={t('runtime.landingUrl') ?? 'Landing URL'} value={info.runtime.landing_url} link />
                <Row label={t('runtime.domain') ?? 'Domínio'} value={info.runtime.domain} />
                <Row label={t('runtime.defaultLanguage') ?? 'Idioma padrão'} value={info.runtime.default_language} />
              </dl>
            </div>
          </section>

          {/* Flags */}
          <section>
            <h2 className="mb-sm text-caption font-semibold uppercase tracking-wider text-text-muted">
              {t('flagsSection') ?? 'Flags operacionais'}
            </h2>
            <div className="rounded-card border border-border bg-surface p-md">
              <Row
                label={t('flags.reminders') ?? 'Reminders cron'}
                value={info.flags.reminders_enabled ? t('flags.on') ?? 'Ativado' : t('flags.off') ?? 'Desativado'}
              />
              <p className="mt-2 text-caption text-text-muted">
                {t('flagsHint') ??
                  'Para alterar uma flag, edita-se a variável correspondente no .env.production e reinicia o backend.'}
              </p>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function IntegrationCard({ integration }: { integration: SystemInfo['integrations'][number] }) {
  const t = useTranslations('settings');
  const { configured, mode, detail, label, key } = integration;

  let StatusIcon = configured ? CheckCircle2 : XCircle;
  let statusClass = configured ? 'text-success' : 'text-danger';
  let statusLabel = configured
    ? t('statusConfigured') ?? 'Configurado'
    : t('statusMissing') ?? 'Não configurado';

  // Stripe in test mode is technically configured but worth flagging.
  if (key === 'stripe' && mode === 'test') {
    StatusIcon = AlertTriangle;
    statusClass = 'text-warning';
    statusLabel = t('statusTest') ?? 'Modo TESTE';
  }
  if (key === 'stripe' && mode === 'live') {
    statusLabel = t('statusLive') ?? 'Modo LIVE';
  }
  if (key === 'sentry' && !configured) {
    StatusIcon = AlertTriangle;
    statusClass = 'text-warning';
    statusLabel = t('statusOptional') ?? 'Opcional — recomendado';
  }

  return (
    <div className="rounded-card border border-border bg-surface p-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-body font-semibold text-text-primary">{label}</p>
          {detail && (
            <p className="mt-1 truncate font-mono text-caption text-text-muted">
              {detail}
            </p>
          )}
        </div>
        <div className={`inline-flex items-center gap-1 text-caption font-medium ${statusClass}`}>
          <StatusIcon className="h-4 w-4" />
          {statusLabel}
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, link }: { label: string; value: string | null; link?: boolean }) {
  const display = value ?? '—';
  return (
    <div>
      <dt className="text-caption font-medium text-text-secondary">{label}</dt>
      <dd className="mt-1 font-mono text-caption text-text-primary break-all">
        {link && value ? (
          <a
            href={value}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-primary hover:underline"
          >
            {value}
            <ExternalLink className="h-3 w-3" />
          </a>
        ) : (
          display
        )}
      </dd>
    </div>
  );
}
