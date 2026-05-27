'use client';

import { useState, useEffect, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import {
  Users,
  Smartphone,
  Plus,
  Trash2,
  Copy,
  Check,
  Crown,
  Clock,
  Loader2,
  AlertCircle,
  Mail,
  MessageSquare,
  Phone,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/use-auth';
import {
  accountService,
  type AccountPhone,
  type AccountUser,
} from '@/services/account.service';

/**
 * Team & Devices page. Janete's May 2026 ask: 3 phones on the same
 * account + separate dashboard logins for Junior and the rest of the
 * team. Only owners see the add/remove controls; members get the
 * read-only roster so they know who else has access.
 *
 * Phones can be added two ways:
 *   1. Direct (the owner already verified the person and just wants to
 *      enable them — activates immediately).
 *   2. WhatsApp invite (the owner adds the number and BossZap sends a
 *      "reply CONFIRMAR XXXXXX" message to that number — the invitee
 *      confirms before being authorized).
 *
 * Users are always invited; they get an invite link they paste their
 * password into to activate.
 */
export default function EquipePage() {
  const t = useTranslations('team');
  const { me } = useAuth();
  // Pre-multi-user accounts (legacy tokens) have no `me` row — they're
  // necessarily single-seat, so we treat them as owner.
  const isOwner = me ? me.role === 'owner' : true;
  const currentUserId = me?.id ?? null;

  const [phones, setPhones] = useState<AccountPhone[]>([]);
  const [users, setUsers] = useState<AccountUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [p, u] = await Promise.all([
        accountService.listPhones(),
        accountService.listUsers(),
      ]);
      if (!p.success) throw new Error(p.error?.message ?? 'Failed');
      if (!u.success) throw new Error(u.error?.message ?? 'Failed');
      setPhones(p.data);
      setUsers(u.data);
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
    <div className="p-3 md:p-6 lg:p-8 space-y-6">
      <header className="flex items-start gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
          <Users className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-semibold text-text-primary md:text-2xl">
            {t('title') ?? 'Equipe e dispositivos'}
          </h1>
          <p className="text-sm text-text-secondary">
            {t('subtitle') ??
              'Gerencie quais telefones e quais pessoas têm acesso à sua conta BossZap.'}
          </p>
        </div>
      </header>

      {error && (
        <div className="rounded-xl border border-danger/30 bg-danger/5 p-4 flex items-start gap-3 text-sm text-danger">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <SkeletonState />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <PhonesCard
            phones={phones}
            isOwner={isOwner}
            onChange={load}
            t={t}
          />
          <UsersCard
            users={users}
            currentUserId={currentUserId}
            isOwner={isOwner}
            onChange={load}
            t={t}
          />
        </div>
      )}
    </div>
  );
}

// ── Phones ──────────────────────────────────────────────────────────

function PhonesCard({
  phones,
  isOwner,
  onChange,
  t,
}: {
  phones: AccountPhone[];
  isOwner: boolean;
  onChange: () => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: any;
}) {
  const [adding, setAdding] = useState(false);

  return (
    <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
      <header className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Smartphone className="h-5 w-5 text-primary" />
          <h2 className="text-base font-semibold text-text-primary">
            {t('phones.title') ?? 'Telefones autorizados'}
          </h2>
          <span className="text-xs text-text-muted">({phones.length})</span>
        </div>
        {isOwner && (
          <button
            onClick={() => setAdding(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-primary/90"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('phones.add') ?? 'Adicionar'}
          </button>
        )}
      </header>

      <p className="text-xs text-text-muted mb-3">
        {t('phones.hint') ??
          'Qualquer telefone listado aqui pode mandar mensagens pro BossZap em nome desta empresa. Mensagens de telefones não autorizados são tratadas como novos cadastros.'}
      </p>

      <ul className="space-y-2">
        {phones.length === 0 && (
          <li className="text-sm text-text-muted text-center py-6">
            {t('phones.empty') ?? 'Nenhum telefone vinculado ainda.'}
          </li>
        )}
        {phones.map((p) => (
          <PhoneRow
            key={p.id}
            phone={p}
            isOwner={isOwner}
            onChange={onChange}
            t={t}
          />
        ))}
      </ul>

      {adding && (
        <AddPhoneDialog onClose={() => setAdding(false)} onAdded={onChange} t={t} />
      )}
    </section>
  );
}

function PhoneRow({
  phone,
  isOwner,
  onChange,
  t,
}: {
  phone: AccountPhone;
  isOwner: boolean;
  onChange: () => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: any;
}) {
  const [removing, setRemoving] = useState(false);

  const handleRemove = async () => {
    if (!confirm(t('phones.confirmRemove') ?? 'Remover este telefone?')) return;
    setRemoving(true);
    try {
      const res = await accountService.removePhone(phone.id);
      if (!res.success) throw new Error(res.error?.message ?? 'Failed');
      toast.success(t('phones.removed') ?? 'Telefone removido.');
      onChange();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed');
    } finally {
      setRemoving(false);
    }
  };

  const formattedPhone = formatBrazilianPhone(phone.phone);

  return (
    <li className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background p-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
          phone.is_primary
            ? 'bg-primary/10 text-primary'
            : 'bg-surface text-text-muted border border-border',
        )}>
          <Phone className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-medium text-text-primary">
              {phone.label ?? formattedPhone}
            </span>
            {phone.is_primary && (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                <Crown className="h-3 w-3" />
                {t('phones.primary') ?? 'Principal'}
              </span>
            )}
            {phone.status === 'pending' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-warning/10 px-2 py-0.5 text-[10px] font-semibold text-warning">
                <Clock className="h-3 w-3" />
                {t('phones.pending') ?? 'Aguardando confirmação'}
              </span>
            )}
          </div>
          {phone.label && (
            <p className="text-xs text-text-muted truncate">{formattedPhone}</p>
          )}
        </div>
      </div>
      {isOwner && !phone.is_primary && (
        <button
          onClick={handleRemove}
          disabled={removing}
          className="rounded-lg p-1.5 text-text-muted hover:bg-danger/10 hover:text-danger disabled:opacity-50"
          aria-label={t('phones.remove') ?? 'Remover'}
        >
          {removing ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Trash2 className="h-4 w-4" />
          )}
        </button>
      )}
    </li>
  );
}

function AddPhoneDialog({
  onClose,
  onAdded,
  t,
}: {
  onClose: () => void;
  onAdded: () => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: any;
}) {
  const [phone, setPhone] = useState('');
  const [label, setLabel] = useState('');
  const [mode, setMode] = useState<'whatsapp_invite' | 'dashboard'>(
    'whatsapp_invite',
  );
  const [submitting, setSubmitting] = useState(false);
  const [confirmationToken, setConfirmationToken] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await accountService.addPhone({
        phone: phone.trim(),
        label: label.trim() || null,
        mode,
      });
      if (!res.success) throw new Error(res.error?.message ?? 'Failed');
      if (mode === 'whatsapp_invite' && res.data.confirmation_token) {
        setConfirmationToken(res.data.confirmation_token);
        toast.success(t('phones.inviteSent') ?? 'Convite enviado por WhatsApp.');
      } else {
        toast.success(t('phones.added') ?? 'Telefone adicionado.');
      }
      onAdded();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-xl bg-surface p-5 shadow-xl">
        <h3 className="text-base font-semibold text-text-primary mb-1">
          {t('phones.addTitle') ?? 'Adicionar telefone'}
        </h3>
        <p className="text-xs text-text-muted mb-4">
          {t('phones.addHint') ??
            'Escolha como esse número será autorizado a usar o bot da sua conta.'}
        </p>

        {confirmationToken ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-info/30 bg-info/5 p-3 text-sm text-text-primary">
              <p className="font-medium mb-1">
                {t('phones.tokenTitle') ?? '✅ Convite enviado!'}
              </p>
              <p className="text-text-secondary text-xs">
                {t('phones.tokenBody') ??
                  'O número convidado recebeu uma mensagem do BossZap com o código abaixo. Eles precisam responder CONFIRMAR XXXXXX no nosso WhatsApp pra ativar.'}
              </p>
              <div className="mt-3 flex items-center gap-2 rounded-md bg-surface p-2 font-mono text-lg font-bold text-primary border border-border">
                CONFIRMAR {confirmationToken}
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(`CONFIRMAR ${confirmationToken}`);
                    toast.success(t('common.copied') ?? 'Copiado!');
                  }}
                  className="ml-auto rounded p-1 hover:bg-surface-elev"
                >
                  <Copy className="h-4 w-4" />
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-lg bg-primary py-2 text-sm font-medium text-white hover:bg-primary/90"
            >
              {t('common.close') ?? 'Fechar'}
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1">
                {t('phones.phoneLabel') ?? 'Número (com DDD, sem +)'}
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="5511999999999"
                required
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1">
                {t('phones.labelLabel') ?? 'Apelido (opcional)'}
              </label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Junior — Vendas"
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-text-secondary mb-2">
                {t('phones.modeLabel') ?? 'Como autorizar?'}
              </label>
              <div className="space-y-2">
                <ModeOption
                  active={mode === 'whatsapp_invite'}
                  onClick={() => setMode('whatsapp_invite')}
                  icon={<MessageSquare className="h-4 w-4" />}
                  title={t('phones.modeInvite') ?? 'Enviar convite por WhatsApp'}
                  subtitle={
                    t('phones.modeInviteHint') ??
                    'O BossZap manda uma mensagem pro número convidado pedindo confirmação. Mais seguro.'
                  }
                />
                <ModeOption
                  active={mode === 'dashboard'}
                  onClick={() => setMode('dashboard')}
                  icon={<Check className="h-4 w-4" />}
                  title={t('phones.modeDirect') ?? 'Ativar direto'}
                  subtitle={
                    t('phones.modeDirectHint') ??
                    'Eu garanto que o número é meu / da minha equipe. Ativa imediatamente, sem confirmação.'
                  }
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-border bg-surface px-4 py-2 text-sm text-text-secondary hover:bg-background"
              >
                {t('common.cancel') ?? 'Cancelar'}
              </button>
              <button
                type="submit"
                disabled={submitting || !phone.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90 disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {t('phones.add') ?? 'Adicionar'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function ModeOption({
  active,
  onClick,
  icon,
  title,
  subtitle,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors',
        active
          ? 'border-primary bg-primary/5 ring-1 ring-primary'
          : 'border-border bg-background hover:bg-surface',
      )}
    >
      <div className={cn(
        'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
        active ? 'bg-primary text-white' : 'bg-surface-elev text-text-muted',
      )}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-sm font-medium text-text-primary">{title}</p>
        <p className="text-xs text-text-muted">{subtitle}</p>
      </div>
    </button>
  );
}

// ── Users ───────────────────────────────────────────────────────────

function UsersCard({
  users,
  currentUserId,
  isOwner,
  onChange,
  t,
}: {
  users: AccountUser[];
  currentUserId: string | null;
  isOwner: boolean;
  onChange: () => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: any;
}) {
  const [inviting, setInviting] = useState(false);

  return (
    <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
      <header className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-primary" />
          <h2 className="text-base font-semibold text-text-primary">
            {t('users.title') ?? 'Usuários do painel'}
          </h2>
          <span className="text-xs text-text-muted">({users.length})</span>
        </div>
        {isOwner && (
          <button
            onClick={() => setInviting(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-primary/90"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('users.invite') ?? 'Convidar'}
          </button>
        )}
      </header>

      <p className="text-xs text-text-muted mb-3">
        {t('users.hint') ??
          'Cada usuário aqui tem seu próprio e-mail e senha pra acessar o painel. Membros podem ver tudo, mas só o proprietário pode gerenciar a equipe e os telefones.'}
      </p>

      <ul className="space-y-2">
        {users.map((u) => (
          <UserRow
            key={u.id}
            user={u}
            isCurrentUser={u.id === currentUserId}
            isOwner={isOwner}
            onChange={onChange}
            t={t}
          />
        ))}
      </ul>

      {inviting && (
        <InviteUserDialog onClose={() => setInviting(false)} onAdded={onChange} t={t} />
      )}
    </section>
  );
}

function UserRow({
  user,
  isCurrentUser,
  isOwner,
  onChange,
  t,
}: {
  user: AccountUser;
  isCurrentUser: boolean;
  isOwner: boolean;
  onChange: () => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: any;
}) {
  const [removing, setRemoving] = useState(false);

  const handleRemove = async () => {
    if (!confirm(t('users.confirmRemove') ?? 'Remover este usuário?')) return;
    setRemoving(true);
    try {
      const res = await accountService.removeUser(user.id);
      if (!res.success) throw new Error(res.error?.message ?? 'Failed');
      toast.success(t('users.removed') ?? 'Usuário removido.');
      onChange();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed');
    } finally {
      setRemoving(false);
    }
  };

  const initial = (user.name ?? user.email ?? '?').charAt(0).toUpperCase();

  return (
    <li className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background p-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
          user.role === 'owner'
            ? 'bg-primary/10 text-primary'
            : 'bg-surface-elev text-text-secondary',
        )}>
          {initial}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-medium text-text-primary truncate">
              {user.name ?? user.email}
            </span>
            {user.role === 'owner' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                <Crown className="h-3 w-3" />
                {t('users.owner') ?? 'Proprietário'}
              </span>
            )}
            {user.status === 'invited' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-warning/10 px-2 py-0.5 text-[10px] font-semibold text-warning">
                <Clock className="h-3 w-3" />
                {t('users.invited') ?? 'Convite pendente'}
              </span>
            )}
            {isCurrentUser && (
              <span className="rounded-full bg-info/10 px-2 py-0.5 text-[10px] font-semibold text-info">
                {t('users.you') ?? 'você'}
              </span>
            )}
          </div>
          {user.name && (
            <p className="text-xs text-text-muted truncate">{user.email}</p>
          )}
        </div>
      </div>
      {isOwner && user.role !== 'owner' && !isCurrentUser && (
        <button
          onClick={handleRemove}
          disabled={removing}
          className="rounded-lg p-1.5 text-text-muted hover:bg-danger/10 hover:text-danger disabled:opacity-50"
          aria-label={t('users.remove') ?? 'Remover'}
        >
          {removing ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Trash2 className="h-4 w-4" />
          )}
        </button>
      )}
    </li>
  );
}

function InviteUserDialog({
  onClose,
  onAdded,
  t,
}: {
  onClose: () => void;
  onAdded: () => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: any;
}) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await accountService.inviteUser({
        email: email.trim(),
        name: name.trim() || null,
      });
      if (!res.success) throw new Error(res.error?.message ?? 'Failed');

      // Build the accept-invite URL the owner can copy and forward to
      // the invitee. We don't send the email yet (no SMTP wired up) —
      // displaying the link gives the owner full control over how it
      // gets delivered (email, WhatsApp, paper, etc.).
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const url = `${origin}/invite/accept?token=${encodeURIComponent(res.data.invite_token)}`;
      setInviteUrl(url);
      toast.success(t('users.invited') ?? 'Convite criado.');
      onAdded();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-xl bg-surface p-5 shadow-xl">
        <h3 className="text-base font-semibold text-text-primary mb-1">
          {t('users.inviteTitle') ?? 'Convidar usuário'}
        </h3>
        <p className="text-xs text-text-muted mb-4">
          {t('users.inviteHint') ??
            'O convidado vai receber um link pra criar a própria senha e acessar o painel.'}
        </p>

        {inviteUrl ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-info/30 bg-info/5 p-3 text-sm">
              <p className="font-medium text-text-primary mb-2">
                {t('users.linkTitle') ?? '🔗 Link de convite criado'}
              </p>
              <p className="text-text-secondary text-xs mb-3">
                {t('users.linkBody') ??
                  'Copie o link abaixo e envie pro convidado (e-mail, WhatsApp, como preferir). O link expira em 7 dias.'}
              </p>
              <div className="flex items-center gap-2 rounded-md bg-surface p-2 border border-border">
                <span className="text-xs font-mono text-text-primary truncate flex-1">
                  {inviteUrl}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(inviteUrl);
                    toast.success(t('common.copied') ?? 'Copiado!');
                  }}
                  className="rounded p-1 hover:bg-surface-elev"
                  aria-label="Copy"
                >
                  <Copy className="h-4 w-4" />
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-lg bg-primary py-2 text-sm font-medium text-white hover:bg-primary/90"
            >
              {t('common.close') ?? 'Fechar'}
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1">
                {t('users.emailLabel') ?? 'E-mail'}
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-text-muted" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="maria@exemplo.com"
                  className="w-full rounded-lg border border-border bg-background pl-9 pr-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1">
                {t('users.nameLabel') ?? 'Nome (opcional)'}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Maria"
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-border bg-surface px-4 py-2 text-sm text-text-secondary hover:bg-background"
              >
                {t('common.cancel') ?? 'Cancelar'}
              </button>
              <button
                type="submit"
                disabled={submitting || !email.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90 disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {t('users.invite') ?? 'Convidar'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

// ── Skeleton ────────────────────────────────────────────────────────

function SkeletonState() {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {[0, 1].map((i) => (
        <div key={i} className="rounded-xl border border-border bg-surface p-5">
          <div className="h-5 w-32 animate-pulse rounded bg-border/50 mb-4" />
          <div className="space-y-2">
            <div className="h-14 animate-pulse rounded-lg bg-border/30" />
            <div className="h-14 animate-pulse rounded-lg bg-border/30" />
          </div>
        </div>
      ))}
    </div>
  );
}

function formatBrazilianPhone(raw: string): string {
  const d = raw.replace(/\D/g, '');
  // 55 + 11 + 9XXXX-XXXX (13 digits) — show as +55 11 9XXXX-XXXX
  if (/^55\d{11}$/.test(d)) {
    return `+${d.slice(0, 2)} ${d.slice(2, 4)} ${d.slice(4, 9)}-${d.slice(9)}`;
  }
  // 12-digit legacy
  if (/^55\d{10}$/.test(d)) {
    return `+${d.slice(0, 2)} ${d.slice(2, 4)} ${d.slice(4, 8)}-${d.slice(8)}`;
  }
  return raw;
}
