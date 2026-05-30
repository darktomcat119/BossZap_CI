'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslations } from 'next-intl';
import Image from 'next/image';
import {
  Upload,
  Save,
  Building2,
  CreditCard,
  CheckCircle,
  User,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/use-auth';
import { profileService } from '@/services/profile.service';
import {
  paymentsService,
  type PaginatedPayments,
  type SubscriptionWithPlan,
} from '@/services/payments.service';
import type { ProfileUpdate } from '@/lib/types';

// ── Constants ───────────────────────────────────────────────
const LANGUAGES = [
  { value: 'pt-BR', label: 'Portugues (Brasil)' },
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Espanol' },
] as const;

const STATUS_STYLES: Record<string, string> = {
  active: 'bg-success/10 text-success',
  trialing: 'bg-warning/10 text-warning',
  onboarding: 'bg-info/10 text-info',
  suspended: 'bg-danger/10 text-danger',
  cancelled: 'bg-border text-text-secondary',
  inactive: 'bg-border text-text-secondary',
};

const INPUT_CLASS =
  'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-text-primary focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary';

// ── Skeleton ────────────────────────────────────────────────
function SkeletonBlock({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'animate-pulse rounded-lg bg-border/50',
        className,
      )}
    />
  );
}

function ProfileSkeleton() {
  return (
    <div className="p-3 md:p-6 lg:p-8">
      <SkeletonBlock className="h-8 w-48" />
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="rounded-xl border border-border bg-surface p-5 shadow-sm">
            <SkeletonBlock className="h-5 w-40" />
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <SkeletonBlock className="h-10 sm:col-span-2" />
              <SkeletonBlock className="h-10" />
              <SkeletonBlock className="h-10" />
              <SkeletonBlock className="h-10 sm:col-span-2" />
              <SkeletonBlock className="h-10" />
            </div>
          </div>
          <div className="rounded-xl border border-border bg-surface p-5 shadow-sm">
            <SkeletonBlock className="h-5 w-24" />
            <div className="mt-4 flex items-center gap-4">
              <SkeletonBlock className="h-24 w-24 shrink-0 rounded-xl" />
              <div className="space-y-2">
                <SkeletonBlock className="h-4 w-48" />
                <SkeletonBlock className="h-9 w-32" />
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-border bg-surface p-5 shadow-sm">
            <SkeletonBlock className="h-5 w-40" />
            <SkeletonBlock className="mt-3 h-10 w-48" />
          </div>
        </div>
        <div className="space-y-6">
          <div className="rounded-xl border border-border bg-surface p-5 shadow-sm">
            <SkeletonBlock className="h-5 w-32" />
            <div className="mt-4 space-y-3">
              <SkeletonBlock className="h-5" />
              <SkeletonBlock className="h-5" />
              <SkeletonBlock className="h-5" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Profile Page ────────────────────────────────────────────
export default function ProfilePage() {
  const t = useTranslations('profile');
  const { user, loading } = useAuth();

  // Form state — populated from user once loaded
  const [businessName, setBusinessName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [language, setLanguage] = useState('pt-BR');
  // Brazilian payment fields (Janete May 26 ask — PIX is the dominant
  // pay-on-quote channel; CNPJ shows up on receipts and B2B PDFs).
  const [pixKey, setPixKey] = useState('');
  const [pixKeyType, setPixKeyType] = useState<'cpf' | 'cnpj' | 'phone' | 'email' | 'random' | ''>('');
  const [bankName, setBankName] = useState('');
  const [cnpj, setCnpj] = useState('');
  // Brand color (Janete May 26 ask). Empty string = "use default" so
  // the user can clear back to the legacy orange.
  const [primaryColor, setPrimaryColor] = useState('');

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Subscription + payment history
  const [subData, setSubData] = useState<SubscriptionWithPlan | null>(null);
  const [history, setHistory] = useState<PaginatedPayments | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);

  // Logo upload
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [localLogoUrl, setLocalLogoUrl] = useState<string | null>(null);
  // Falls back to the placeholder when the logo URL resolves but the
  // image fails to load (expired pre-signed S3 URL, deleted asset).
  const [logoFailed, setLogoFailed] = useState(false);

  const onUploadClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const onFilePicked = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      // Reset the input so the same file can be picked again later
      e.target.value = '';
      if (!file) return;

      const allowed = ['image/png', 'image/jpeg', 'image/webp'];
      if (!allowed.includes(file.type)) {
        toast.error(t('logoFormatError'));
        return;
      }
      if (file.size > 2 * 1024 * 1024) {
        toast.error(t('logoSizeError'));
        return;
      }

      setUploadingLogo(true);
      setUploadProgress(0);
      try {
        const res = await profileService.uploadLogoWithProgress(
          file,
          (percent) => setUploadProgress(percent),
        );
        const url = res?.data?.logo_url;
        if (res.success && url) {
          setLocalLogoUrl(url);
          toast.success(t('saved'));
        } else {
          toast.error(res.error?.message ?? t('uploadError'));
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t('uploadError'));
      } finally {
        setUploadingLogo(false);
        setUploadProgress(0);
      }
    },
    [t],
  );

  // Hydrate form when user loads
  useEffect(() => {
    if (!user) return;
    setBusinessName(user.business_name ?? '');
    setOwnerName(user.owner_name ?? '');
    setEmail(user.email ?? '');
    setPhone(user.phone ?? '');
    setAddress(user.address ?? '');
    setLanguage(user.preferred_language ?? 'pt-BR');
    setPixKey(user.pix_key ?? '');
    setPixKeyType((user.pix_key_type ?? '') as typeof pixKeyType);
    setBankName(user.bank_name ?? '');
    setCnpj(user.cnpj ?? '');
    setPrimaryColor(user.primary_color ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // Fetch subscription + history once authenticated
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const [subRes, histRes] = await Promise.all([
          paymentsService.getSubscription(),
          paymentsService.getHistory(1, 10),
        ]);
        if (cancelled) return;
        if (subRes.success && subRes.data) setSubData(subRes.data);
        if (histRes.success && histRes.data) setHistory(histRes.data);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('[ProfilePage] payments fetch error:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const openBillingPortal = useCallback(async () => {
    setPortalLoading(true);
    try {
      const res = await paymentsService.createPortalSession();
      const url = res?.data?.portal_url;
      if (url) {
        window.location.href = url;
      } else {
        // eslint-disable-next-line no-console
        console.error('[ProfilePage] no portal URL in response', res);
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[ProfilePage] portal error:', err);
    } finally {
      setPortalLoading(false);
    }
  }, []);

  // Cleanup timer
  useEffect(() => {
    return () => {
      if (savedTimer.current) clearTimeout(savedTimer.current);
    };
  }, []);

  const handleSave = useCallback(async () => {
    setSaving(true);
    setSaved(false);

    const payload: ProfileUpdate = {
      business_name: businessName,
      owner_name: ownerName,
      email,
      address,
      preferred_language: language,
      // Always send Brazilian payment fields — empty strings are fine,
      // backend treats them as "clear this field" via Partial<Subscriber>.
      pix_key: pixKey,
      bank_name: bankName,
      cnpj,
    };
    // pix_key_type is constrained — only include when set so we don't
    // send an empty string that the DTO would reject.
    if (pixKeyType) payload.pix_key_type = pixKeyType;
    // primary_color must be valid hex if sent — only include when the
    // user actually picked one. Empty string means "use the default".
    if (primaryColor && /^#([A-Fa-f0-9]{3}|[A-Fa-f0-9]{6})$/.test(primaryColor)) {
      payload.primary_color = primaryColor;
    }

    try {
      const res = await profileService.updateProfile(payload);
      // eslint-disable-next-line no-console
      console.log('[ProfilePage] updateProfile response:', res);
      setSaved(true);
      savedTimer.current = setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[ProfilePage] updateProfile error:', err);
    } finally {
      setSaving(false);
    }
  }, [businessName, ownerName, email, address, language, pixKey, pixKeyType, bankName, cnpj, primaryColor]);

  // ── Loading state ────────────────────────────────────────
  if (loading) {
    return <ProfileSkeleton />;
  }

  // Prefer the dedicated subscription record; fall back to user.plan/status
  const planName = subData?.plan?.name ?? user?.plan?.name ?? t('noPlan');
  const subStatus = subData?.subscription?.status ?? user?.status ?? 'inactive';
  const statusStyle = STATUS_STYLES[subStatus] ?? STATUS_STYLES.inactive;
  const nextBillingISO =
    subData?.subscription?.current_period_end ??
    subData?.subscription?.trial_ends_at ??
    null;
  const nextBilling = nextBillingISO
    ? new Date(nextBillingISO).toLocaleDateString(language, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : '--';
  const showManageButton =
    subStatus === 'active' ||
    subStatus === 'trialing' ||
    subStatus === 'past_due';
  const formatAmount = (v: unknown) => {
    const n = typeof v === 'string' ? parseFloat(v) : Number(v);
    return 'R$ ' + (isFinite(n) ? n.toFixed(2).replace('.', ',') : '0,00');
  };
  const formatDate = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleDateString(language, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        })
      : '--';

  return (
    <>
      <div className="p-3 md:p-6 lg:p-8">
        <h1 className="text-2xl font-bold text-text-primary md:text-3xl">
          {t('title')}
        </h1>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* ── Left column: Business info, Logo, Language ── */}
          <div className="space-y-6 lg:col-span-2">
            {/* Business info form */}
            <div className="rounded-xl border border-border bg-surface p-5 shadow-sm">
              <div className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-primary" />
                <h2 className="text-lg font-semibold text-text-primary">
                  {t('businessInfo')}
                </h2>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* Business name */}
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-sm font-medium text-text-secondary">
                    {t('businessName')}
                  </label>
                  <input
                    type="text"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>

                {/* Owner name */}
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-sm font-medium text-text-secondary">
                    {t('ownerName')}
                  </label>
                  <input
                    type="text"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>

                {/* Phone (read-only — primary identifier) */}
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-text-secondary">
                    {t('phone')}
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    readOnly
                    className={cn(INPUT_CLASS, 'cursor-not-allowed opacity-60')}
                  />
                </div>

                {/* Email */}
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-text-secondary">
                    {t('email')}
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>

                {/* Address */}
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-sm font-medium text-text-secondary">
                    {t('address')}
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>

                {/* CNPJ (optional — many MEIs only have CPF). */}
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-text-secondary">
                    {t('cnpj') ?? 'CNPJ'}
                  </label>
                  <input
                    type="text"
                    value={cnpj}
                    onChange={(e) => setCnpj(e.target.value)}
                    placeholder="XX.XXX.XXX/XXXX-XX"
                    className={INPUT_CLASS}
                  />
                  <p className="mt-1 text-xs text-text-muted">
                    {t('cnpjHint') ?? 'Opcional — aparece em orçamentos para clientes B2B.'}
                  </p>
                </div>
              </div>
            </div>

            {/* Pagamentos / Brazilian financial section — Janete May 26
                ask. PIX is the dominant pay-on-quote channel in Brazil;
                key+type+bank flow into the PDF automatically. */}
            <div className="rounded-xl border border-border bg-surface p-5 shadow-sm">
              <h2 className="text-lg font-semibold text-text-primary">
                {t('financialSection') ?? 'Financeiro'}
              </h2>
              <p className="mt-1 text-sm text-text-secondary">
                {t('financialHint') ?? 'Sua chave PIX e dados bancários aparecem automaticamente nos orçamentos para o cliente pagar.'}
              </p>
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-text-secondary">
                    {t('pixKey') ?? 'Chave PIX'}
                  </label>
                  <input
                    type="text"
                    value={pixKey}
                    onChange={(e) => setPixKey(e.target.value)}
                    placeholder={t('pixKeyPlaceholder') ?? 'CPF, CNPJ, telefone, email ou chave aleatória'}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-text-secondary">
                    {t('pixKeyType') ?? 'Tipo de chave'}
                  </label>
                  <select
                    value={pixKeyType}
                    onChange={(e) => setPixKeyType(e.target.value as typeof pixKeyType)}
                    className={INPUT_CLASS}
                  >
                    <option value="">{t('selectOption') ?? 'Selecione…'}</option>
                    <option value="cpf">CPF</option>
                    <option value="cnpj">CNPJ</option>
                    <option value="phone">{t('pixTypePhone') ?? 'Telefone'}</option>
                    <option value="email">Email</option>
                    <option value="random">{t('pixTypeRandom') ?? 'Chave aleatória'}</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-sm font-medium text-text-secondary">
                    {t('bankName') ?? 'Banco principal'}
                  </label>
                  <input
                    type="text"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder={t('bankPlaceholder') ?? 'Ex.: Nubank, Itaú, Banco do Brasil'}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            </div>

            {/* Personalização — brand color used in PDFs (Janete May 26
                ask: "main report color / PDF color / visual identity").
                Falls back to the legacy orange when cleared. */}
            <div className="rounded-xl border border-border bg-surface p-5 shadow-sm">
              <h2 className="text-lg font-semibold text-text-primary">
                {t('brandingSection') ?? 'Personalização'}
              </h2>
              <p className="mt-1 text-sm text-text-secondary">
                {t('brandingHint') ?? 'Cor principal usada no orçamento (caixa Total Geral e detalhes). Deixe em branco para usar a cor padrão.'}
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={primaryColor || '#F89F0E'}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="h-10 w-14 cursor-pointer rounded-lg border border-border bg-background p-1"
                    aria-label={t('brandColor') ?? 'Cor principal'}
                  />
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-text-secondary">
                      {t('brandColor') ?? 'Cor principal'}
                    </span>
                    <input
                      type="text"
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      placeholder="#F89F0E"
                      className="w-32 rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm uppercase focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>
                </div>
                {primaryColor && (
                  <button
                    type="button"
                    onClick={() => setPrimaryColor('')}
                    className="text-xs text-text-secondary underline hover:text-danger"
                  >
                    {t('resetToDefault') ?? 'Voltar ao padrão'}
                  </button>
                )}
                {/* Live preview chip */}
                <div className="ml-auto flex items-center gap-2">
                  <span className="text-xs text-text-muted">
                    {t('preview') ?? 'Pré-visualização'}:
                  </span>
                  <span
                    className="inline-flex items-center rounded px-3 py-1.5 text-xs font-semibold text-white"
                    style={{
                      backgroundColor:
                        primaryColor &&
                        /^#([A-Fa-f0-9]{3}|[A-Fa-f0-9]{6})$/.test(primaryColor)
                          ? primaryColor
                          : '#F89F0E',
                    }}
                  >
                    Total Geral
                  </span>
                </div>
              </div>
            </div>

            {/* Logo section */}
            <div className="rounded-xl border border-border bg-surface p-5 shadow-sm">
              <h2 className="text-lg font-semibold text-text-primary">
                {t('logo')}
              </h2>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={onFilePicked}
              />
              <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row">
                {(localLogoUrl ?? user?.logo_url) && !logoFailed ? (
                  <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border-2 border-border">
                    <Image
                      key={(localLogoUrl ?? user?.logo_url) as string}
                      src={(localLogoUrl ?? user?.logo_url) as string}
                      alt={businessName}
                      fill
                      unoptimized
                      className="object-cover"
                      onError={() => setLogoFailed(true)}
                      onLoad={() => setLogoFailed(false)}
                    />
                  </div>
                ) : (
                  <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-border bg-background">
                    <User className="h-10 w-10 text-text-muted" />
                  </div>
                )}
                <div>
                  <p className="text-sm text-text-secondary">
                    {t('logoHint')}
                  </p>
                  <button
                    type="button"
                    onClick={onUploadClick}
                    disabled={uploadingLogo}
                    className="mt-2 inline-flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-text-primary transition-colors hover:bg-surface disabled:opacity-60"
                  >
                    {uploadingLogo ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    {uploadingLogo
                      ? t('uploadingLogo')
                      : (localLogoUrl ?? user?.logo_url)
                        ? t('changeLogo')
                        : t('uploadLogo')}
                  </button>
                  {uploadingLogo && (
                    <div className="mt-3 w-56 max-w-full">
                      <div className="h-2 overflow-hidden rounded-full bg-border/60">
                        <div
                          className="h-full rounded-full bg-primary transition-all duration-150"
                          style={{ width: `${uploadProgress}%` }}
                        />
                      </div>
                      <p className="mt-1 text-xs text-text-secondary">
                        {uploadProgress}%
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Language preference */}
            <div className="rounded-xl border border-border bg-surface p-5 shadow-sm">
              <h2 className="text-lg font-semibold text-text-primary">
                {t('languagePreference')}
              </h2>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className={cn(INPUT_CLASS, 'mt-3 sm:w-48')}
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang.value} value={lang.value}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Save button */}
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className={cn(
                'inline-flex w-full items-center justify-center gap-2 rounded-lg px-6 py-3 text-sm font-medium text-white transition-colors sm:w-auto sm:py-2.5',
                saved
                  ? 'bg-success'
                  : 'bg-primary hover:bg-primary-dark',
                saving && 'opacity-60',
              )}
            >
              {saved ? (
                <>
                  <CheckCircle className="h-4 w-4" />
                  {t('saved')}
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  {saving ? t('saving') : t('saveChanges')}
                </>
              )}
            </button>
          </div>

          {/* ── Right column: Subscription ── */}
          <div className="space-y-6">
            <div className="rounded-xl border border-border bg-surface p-5 shadow-sm">
              <div className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-primary" />
                <h2 className="text-lg font-semibold text-text-primary">
                  {t('subscription')}
                </h2>
              </div>

              <div className="mt-4 space-y-3">
                {/* Plan */}
                <div className="flex items-center justify-between">
                  <span className="text-sm text-text-secondary">
                    {t('plan')}
                  </span>
                  <span className="text-sm font-semibold text-text-primary">
                    {planName}
                  </span>
                </div>

                {/* Status */}
                <div className="flex items-center justify-between">
                  <span className="text-sm text-text-secondary">
                    {t('status')}
                  </span>
                  <span
                    className={cn(
                      'rounded-full px-2.5 py-0.5 text-xs font-medium',
                      statusStyle,
                    )}
                  >
                    {t(subStatus as never)}
                  </span>
                </div>

                {/* Next billing */}
                <div className="flex items-center justify-between">
                  <span className="text-sm text-text-secondary">
                    {t('nextBilling')}
                  </span>
                  <span className="text-sm text-text-primary">
                    {nextBilling}
                  </span>
                </div>
              </div>

              {showManageButton && (
                <button
                  type="button"
                  onClick={openBillingPortal}
                  disabled={portalLoading}
                  className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-text-primary transition-colors hover:border-primary/40 hover:bg-primary/5 disabled:opacity-60"
                >
                  {portalLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ExternalLink className="h-4 w-4" />
                  )}
                  {t('manageSubscription')}
                </button>
              )}
            </div>

            {/* Payment history */}
            <div className="rounded-xl border border-border bg-surface p-5 shadow-sm">
              <div className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-primary" />
                <h2 className="text-lg font-semibold text-text-primary">
                  {t('paymentHistory')}
                </h2>
              </div>

              {history && history.data.length > 0 ? (
                <ul className="mt-4 divide-y divide-border">
                  {history.data.map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center justify-between py-3"
                    >
                      <div className="flex flex-col">
                        <span className="text-sm text-text-primary">
                          {formatAmount(p.amount)}
                        </span>
                        <span className="text-xs text-text-secondary">
                          {formatDate(p.paid_at ?? p.created_at)}
                        </span>
                      </div>
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 text-xs font-medium',
                          p.status === 'succeeded'
                            ? 'bg-success/10 text-success'
                            : p.status === 'failed'
                              ? 'bg-danger/10 text-danger'
                              : 'bg-warning/10 text-warning',
                        )}
                      >
                        {p.status === 'succeeded'
                          ? 'Pago'
                          : p.status === 'failed'
                            ? 'Falhou'
                            : p.status === 'pending'
                              ? 'Pendente'
                              : p.status}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-sm text-text-secondary">
                  {t('noPayments')}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
