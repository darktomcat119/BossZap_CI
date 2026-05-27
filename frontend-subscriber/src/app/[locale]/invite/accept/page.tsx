'use client';

import { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Loader2, ShieldCheck, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { accountService } from '@/services/account.service';

/**
 * Public page where someone invited to a team account sets their
 * password and activates their dashboard login. Token is in the query
 * string (?token=…); the page itself doesn't require an existing
 * session.
 *
 * Janete's May 2026 ask: separate dashboard logins for Junior and
 * other team members. The invite flow is intentionally minimal — no
 * SMTP yet, so the owner copy-pastes this URL out of the Equipe page
 * and delivers it however they prefer (WhatsApp, e-mail, paper).
 */
export default function AcceptInvitePage() {
  const t = useTranslations('inviteAccept');
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get('token') ?? '';

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError(t('missingToken') ?? 'Link de convite inválido.');
    }
  }, [token, t]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setError(t('tooShort') ?? 'A senha precisa ter pelo menos 8 caracteres.');
      return;
    }
    if (password !== confirm) {
      setError(t('mismatch') ?? 'As senhas não coincidem.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await accountService.acceptInvite({ token, password });
      if (!res.success) throw new Error(res.error?.message ?? 'Failed');
      toast.success(t('success') ?? 'Cadastro concluído! Faça login.');
      router.push('/login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 md:p-8 shadow-lg">
        <div className="flex items-center gap-3 mb-6">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-text-primary">
              {t('title') ?? 'Aceitar convite'}
            </h1>
            <p className="text-xs text-text-muted">
              {t('subtitle') ??
                'Escolha sua senha pra acessar o painel da conta BossZap.'}
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1">
              {t('passwordLabel') ?? 'Nova senha'}
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
              placeholder={t('passwordPlaceholder') ?? 'Mínimo 8 caracteres'}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1">
              {t('confirmLabel') ?? 'Confirmar senha'}
            </label>
            <input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
          <button
            type="submit"
            disabled={submitting || !token}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-primary py-2.5 text-sm font-medium text-white hover:bg-primary/90 disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {t('submit') ?? 'Ativar conta'}
          </button>
        </form>
      </div>
    </div>
  );
}
