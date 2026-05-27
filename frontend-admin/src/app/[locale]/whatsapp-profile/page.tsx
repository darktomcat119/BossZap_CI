'use client';

import { useEffect, useState, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { MessageCircle, Save, Loader2, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { whatsappProfileApi, type WhatsappProfile, type WhatsappVertical } from '@/lib/api';

const VERTICALS: WhatsappVertical[] = [
  'UNDEFINED',
  'AUTO',
  'BEAUTY',
  'APPAREL',
  'EDU',
  'ENTERTAIN',
  'EVENT_PLAN',
  'FINANCE',
  'GROCERY',
  'GOVT',
  'HOTEL',
  'HEALTH',
  'NONPROFIT',
  'PROF_SERVICES',
  'RETAIL',
  'TRAVEL',
  'RESTAURANT',
  'NOT_A_BIZ',
  'OTHER',
];

const VERTICAL_LABELS: Record<WhatsappVertical, string> = {
  UNDEFINED: 'Não definido',
  AUTO: 'Automotivo',
  BEAUTY: 'Beleza e Spa',
  APPAREL: 'Vestuário',
  EDU: 'Educação',
  ENTERTAIN: 'Entretenimento',
  EVENT_PLAN: 'Eventos',
  FINANCE: 'Finanças',
  GROCERY: 'Mercado',
  GOVT: 'Governo',
  HOTEL: 'Hotelaria',
  HEALTH: 'Saúde',
  NONPROFIT: 'Sem fins lucrativos',
  PROF_SERVICES: 'Serviços profissionais',
  RETAIL: 'Varejo',
  TRAVEL: 'Viagens',
  RESTAURANT: 'Restaurante',
  NOT_A_BIZ: 'Não é empresa',
  OTHER: 'Outro',
};

export default function WhatsappProfilePage() {
  const t = useTranslations('whatsappProfile');
  const tc = useTranslations('common');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);

  const [form, setForm] = useState<{
    about: string;
    description: string;
    address: string;
    email: string;
    vertical: WhatsappVertical;
    website1: string;
    website2: string;
  }>({
    about: '',
    description: '',
    address: '',
    email: '',
    vertical: 'UNDEFINED',
    website1: '',
    website2: '',
  });

  const populate = (p: WhatsappProfile) => {
    setForm({
      about: p.about ?? '',
      description: p.description ?? '',
      address: p.address ?? '',
      email: p.email ?? '',
      vertical: p.vertical ?? 'UNDEFINED',
      website1: p.websites?.[0] ?? '',
      website2: p.websites?.[1] ?? '',
    });
    setPhotoUrl(p.profile_picture_url ?? null);
  };

  const fetchProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await whatsappProfileApi.get();
      populate(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load profile');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const websites = [form.website1, form.website2]
        .map((w) => w.trim())
        .filter(Boolean);
      const updated = await whatsappProfileApi.update({
        about: form.about,
        description: form.description,
        address: form.address,
        email: form.email,
        vertical: form.vertical,
        websites,
      });
      populate(updated);
      toast.success(tc('save') ?? 'Saved');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-md lg:p-lg">
      <div className="mb-md flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <MessageCircle className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-h3 font-semibold text-text-primary">
            {t('title') ?? 'Perfil do WhatsApp'}
          </h1>
          <p className="text-caption text-text-secondary">
            {t('subtitle') ??
              'O que cada cliente vê quando toca no contato BossZap pela primeira vez.'}
          </p>
        </div>
      </div>

      {loading ? (
        <div className="flex h-64 items-center justify-center text-text-secondary">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : error ? (
        <div className="rounded-lg border border-danger/30 bg-danger/5 p-md text-body text-danger">
          {error}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-md lg:grid-cols-3">
          {/* LEFT — current photo + read-only display name notice */}
          <div className="lg:col-span-1">
            <div className="rounded-lg border border-border bg-surface p-md">
              <h2 className="text-body font-semibold text-text-primary">
                {t('photoSection') ?? 'Foto do perfil'}
              </h2>
              <p className="mt-1 text-caption text-text-secondary">
                {t('photoHint') ??
                  'A foto e o nome de exibição (display name) são alterados pelo Meta Business Manager — não diretamente daqui. Mudanças no nome passam por revisão da Meta (1–3 dias).'}
              </p>
              <div className="mt-md flex flex-col items-center">
                {photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={photoUrl}
                    alt="BossZap profile"
                    className="h-32 w-32 rounded-full border border-border object-cover"
                  />
                ) : (
                  <div className="flex h-32 w-32 items-center justify-center rounded-full border border-dashed border-border bg-background text-text-muted">
                    {t('noPhoto') ?? 'Sem foto'}
                  </div>
                )}
                <a
                  href="https://business.facebook.com/wa/manage/phone-numbers/"
                  target="_blank"
                  rel="noreferrer"
                  className="mt-md inline-flex items-center gap-2 rounded-button border border-border bg-surface px-3 py-2 text-caption font-medium text-text-primary hover:bg-background"
                >
                  {t('openMetaManager') ?? 'Abrir Meta Business Manager'}
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          </div>

          {/* RIGHT — editable text fields */}
          <div className="lg:col-span-2">
            <div className="rounded-lg border border-border bg-surface p-md">
              <h2 className="text-body font-semibold text-text-primary">
                {t('textFieldsSection') ?? 'Campos editáveis'}
              </h2>
              <p className="mt-1 text-caption text-text-secondary">
                {t('textFieldsHint') ??
                  'Estes campos aparecem na "info" do contato BossZap no WhatsApp de cada cliente. Atualiza instantaneamente.'}
              </p>

              <div className="mt-md space-y-md">
                <Field
                  label={t('about') ?? 'Sobre'}
                  hint={t('aboutHint') ?? 'Frase curta (máx 139 caracteres) que fica logo abaixo do nome.'}
                  value={form.about}
                  onChange={(v) => setForm((f) => ({ ...f, about: v }))}
                  maxLength={139}
                  placeholder="Ex: Seu assistente de negócios no WhatsApp"
                />
                <Field
                  label={t('description') ?? 'Descrição'}
                  hint={t('descriptionHint') ?? 'Descrição longa visível ao tocar em "info do contato".'}
                  value={form.description}
                  onChange={(v) => setForm((f) => ({ ...f, description: v }))}
                  maxLength={512}
                  textarea
                  rows={4}
                  placeholder="BossZap é um assistente de IA que ajuda MEIs a gerir orçamentos, finanças e clientes direto pelo WhatsApp."
                />
                <Field
                  label={tc('email')}
                  value={form.email}
                  onChange={(v) => setForm((f) => ({ ...f, email: v }))}
                  type="email"
                  placeholder="contato@bosszap.com.br"
                />
                <Field
                  label={t('address') ?? 'Endereço'}
                  value={form.address}
                  onChange={(v) => setForm((f) => ({ ...f, address: v }))}
                  maxLength={256}
                  placeholder="Rua Comercial, 500 — Campo Grande/MS"
                />

                <div>
                  <label className="block text-caption font-medium text-text-secondary">
                    {t('vertical') ?? 'Categoria do negócio'}
                  </label>
                  <select
                    value={form.vertical}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        vertical: e.target.value as WhatsappVertical,
                      }))
                    }
                    className="mt-1 w-full rounded-button border border-border bg-surface px-3 py-2 text-body focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    {VERTICALS.map((v) => (
                      <option key={v} value={v}>
                        {VERTICAL_LABELS[v]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-md md:grid-cols-2">
                  <Field
                    label={`${t('website') ?? 'Site'} 1`}
                    value={form.website1}
                    onChange={(v) => setForm((f) => ({ ...f, website1: v }))}
                    type="url"
                    placeholder="https://bosszap.com.br"
                  />
                  <Field
                    label={`${t('website') ?? 'Site'} 2`}
                    value={form.website2}
                    onChange={(v) => setForm((f) => ({ ...f, website2: v }))}
                    type="url"
                    placeholder="https://app.bosszap.com.br"
                  />
                </div>
              </div>

              <div className="mt-lg flex justify-end gap-sm">
                <button
                  onClick={fetchProfile}
                  disabled={loading || saving}
                  className="rounded-button border border-border bg-surface px-4 py-2 text-body font-medium text-text-primary hover:bg-background disabled:opacity-50"
                >
                  {tc('refresh') ?? 'Recarregar'}
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-button bg-primary px-4 py-2 text-body font-medium text-white hover:bg-primary/90 disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  {tc('save') ?? 'Salvar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({
  label,
  hint,
  value,
  onChange,
  type = 'text',
  textarea,
  rows = 3,
  maxLength,
  placeholder,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  textarea?: boolean;
  rows?: number;
  maxLength?: number;
  placeholder?: string;
}) {
  return (
    <div>
      <label className="block text-caption font-medium text-text-secondary">
        {label}
        {maxLength && (
          <span className="ml-2 text-text-muted">
            {value.length}/{maxLength}
          </span>
        )}
      </label>
      {textarea ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={rows}
          maxLength={maxLength}
          placeholder={placeholder}
          className="mt-1 w-full resize-none rounded-button border border-border bg-surface px-3 py-2 text-body focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
        />
      ) : (
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={maxLength}
          placeholder={placeholder}
          className="mt-1 w-full rounded-button border border-border bg-surface px-3 py-2 text-body focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
        />
      )}
      {hint && (
        <p className="mt-1 text-caption text-text-muted">{hint}</p>
      )}
    </div>
  );
}
