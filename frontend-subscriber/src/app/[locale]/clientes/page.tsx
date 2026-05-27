"use client";

import { useState, useEffect, useCallback } from "react";
import { useTranslations } from "next-intl";
import {
  Plus,
  Pencil,
  Trash2,
  Search,
  Users,
  Phone,
  Mail,
  ChevronDown,
  AlertCircle,
  X,
  Camera,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";

import { clientsService } from "@/services/clients.service";
import { ClientAvatar } from "@/components/clients/client-avatar";
import { useWebSocketEvent } from "@/hooks/use-websocket";
import type {
  Client,
  ClientSummary,
  CreateClientPayload,
  UpdateClientPayload,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const fmtBRL = (n: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    n,
  );

export default function ClientesPage() {
  const t = useTranslations("clients");
  const tCommon = useTranslations("common");

  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showInactive, setShowInactive] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [clientToDelete, setClientToDelete] = useState<Client | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [summaries, setSummaries] = useState<Record<string, ClientSummary>>({});

  const fetchClients = useCallback(async () => {
    setLoading(true);
    const res = await clientsService.list({
      search: search.trim() || undefined,
      includeInactive: showInactive,
    });
    if (res.success && res.data) setClients(res.data);
    else toast.error(res.error?.message ?? t("loadError"));
    setLoading(false);
  }, [search, showInactive, t]);

  useEffect(() => {
    fetchClients();
  }, [fetchClients]);

  // Live patch when a client is updated server-side (avatar change
  // from WhatsApp OR from another browser tab). Same pattern as the
  // dashboard's financial:created / event:created listeners.
  useWebSocketEvent("client:updated", (updated) => {
    setClients((prev) => {
      const existing = prev.find((c) => c.id === updated.id);
      if (!existing) return prev; // not in current list (different filter?) — ignore
      return prev.map((c) => (c.id === updated.id ? updated : c));
    });
  });

  const toggleExpand = async (client: Client) => {
    if (expandedId === client.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(client.id);
    if (!summaries[client.id]) {
      const res = await clientsService.summary(client.id);
      if (res.success && res.data) {
        setSummaries((prev) => ({ ...prev, [client.id]: res.data }));
      }
    }
  };

  const openCreate = () => {
    setEditingClient(null);
    setEditorOpen(true);
  };
  const openEdit = (client: Client) => {
    setEditingClient(client);
    setEditorOpen(true);
  };

  const handleDelete = async () => {
    if (!clientToDelete) return;
    setDeleting(true);
    try {
      await clientsService.remove(clientToDelete.id);
      toast.success(t("deleteSuccess"));
      setClientToDelete(null);
      fetchClients();
    } catch {
      toast.error(t("deleteError"));
    } finally {
      setDeleting(false);
    }
  };

  // Per-client uploading state so the camera icon shows a spinner on
  // the one being uploaded without freezing the whole list.
  const [avatarUploadingId, setAvatarUploadingId] = useState<string | null>(
    null,
  );

  const handleAvatarUpload = async (client: Client, file: File) => {
    // Soft client-side check before sending (server enforces real cap +
    // type via class-validator). 5MB matches the multer config.
    if (file.size > 5 * 1024 * 1024) {
      toast.error(t("avatarTooLarge") ?? "Imagem muito grande (máx. 5MB).");
      return;
    }
    if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) {
      toast.error(
        t("avatarBadType") ?? "Formato não suportado. Use PNG, JPG ou WEBP.",
      );
      return;
    }
    setAvatarUploadingId(client.id);
    try {
      const res = await clientsService.uploadAvatar(client.id, file);
      if (res.success && res.data) {
        const updated = res.data;
        setClients((prev) =>
          prev.map((c) => (c.id === updated.id ? updated : c)),
        );
        toast.success(t("avatarUpdated") ?? "Foto atualizada!");
      } else {
        toast.error(
          res.error?.message ?? t("avatarUploadError") ?? "Falha no envio.",
        );
      }
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : t("avatarUploadError") ?? "Falha no envio.",
      );
    } finally {
      setAvatarUploadingId(null);
    }
  };

  return (
    <div className="p-3 md:p-6 lg:p-8">
      {/* Title + primary action */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-text-primary md:text-3xl">
            {t("title")}
          </h1>
          <p className="mt-1 text-sm text-text-secondary">{t("subtitle")}</p>
        </div>
        <button
          onClick={openCreate}
          className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-primary/20 transition-all hover:bg-primary-dark hover:shadow-md"
        >
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">{t("addClient")}</span>
        </button>
      </div>

      {/* Filters */}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("searchPlaceholder")}
            className="w-full rounded-xl border border-border bg-surface px-9 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-primary focus:outline-none"
          />
        </div>
        <label className="flex items-center gap-2 text-xs text-text-secondary">
          <input
            type="checkbox"
            checked={showInactive}
            onChange={(e) => setShowInactive(e.target.checked)}
            className="h-4 w-4 rounded border-border accent-primary"
          />
          {t("showInactive")}
        </label>
      </div>

      {/* List */}
      <div className="mt-6 rounded-2xl border border-border/60 bg-surface">
        {loading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-16 animate-pulse rounded-xl bg-border/30"
              />
            ))}
          </div>
        ) : clients.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <Users className="h-10 w-10 text-text-muted" />
            <p className="mt-3 text-sm font-medium text-text-primary">
              {t("noClients")}
            </p>
            <p className="mt-1 max-w-sm text-xs text-text-secondary">
              {t("noClientsHint")}
            </p>
            <button
              onClick={openCreate}
              className="mt-4 flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-white"
            >
              <Plus className="h-4 w-4" />
              {t("addClient")}
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-border/40">
            {clients.map((c) => {
              const expanded = expandedId === c.id;
              const summary = summaries[c.id];
              return (
                <li key={c.id} className={cn(!c.is_active && "opacity-50")}>
                  <div className="flex items-center gap-3 px-4 py-3">
                    {/* Avatar doubles as a file-picker. Click → open
                        the system file dialog; the camera icon hover
                        overlay + tooltip make the affordance obvious.
                        Hover styles stay on touch devices too (active:
                        also fires on tap, so the overlay flashes when
                        tapped). */}
                    <label
                      htmlFor={`avatar-input-${c.id}`}
                      className="group relative shrink-0 cursor-pointer rounded-full focus-within:ring-2 focus-within:ring-primary/40"
                      title={t("uploadAvatar") ?? "Trocar foto"}
                    >
                      <ClientAvatar
                        name={c.name}
                        photoUrl={c.avatar_url}
                        size="md"
                      />
                      {/* Hover/upload overlay */}
                      <span
                        className={cn(
                          "absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white transition-opacity",
                          avatarUploadingId === c.id
                            ? "opacity-100"
                            : "opacity-0 group-hover:opacity-100",
                        )}
                      >
                        {avatarUploadingId === c.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Camera className="h-4 w-4" />
                        )}
                      </span>
                      <input
                        id={`avatar-input-${c.id}`}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        disabled={avatarUploadingId === c.id}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleAvatarUpload(c, file);
                          // Reset value so re-uploading the SAME file
                          // still triggers onChange.
                          e.target.value = "";
                        }}
                      />
                    </label>

                    <button
                      onClick={() => toggleExpand(c)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-text-primary">
                          {c.name}
                        </span>
                        {!c.is_active && (
                          <span className="rounded-full bg-border/60 px-2 py-0.5 text-[10px] font-medium text-text-muted">
                            {t("inactive")}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-3 text-[11px] text-text-muted">
                        {c.phone ? (
                          <span className="flex items-center gap-1">
                            <Phone className="h-3 w-3" />
                            {c.phone}
                          </span>
                        ) : null}
                        {c.email ? (
                          <span className="flex items-center gap-1 truncate">
                            <Mail className="h-3 w-3" />
                            {c.email}
                          </span>
                        ) : null}
                        {!c.phone && !c.email && <span>{t("noContact")}</span>}
                      </div>
                    </button>

                    <ChevronDown
                      className={cn(
                        "h-4 w-4 shrink-0 text-text-muted transition-transform",
                        expanded && "rotate-180",
                      )}
                    />
                    <button
                      onClick={() => openEdit(c)}
                      className="rounded-lg p-2 text-text-muted transition-colors hover:bg-background hover:text-text-primary"
                      aria-label={t("editClient")}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => setClientToDelete(c)}
                      className="rounded-lg p-2 text-text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                      aria-label={tCommon("delete")}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {expanded && (
                    <div className="border-t border-border/40 bg-background/30 px-4 py-3">
                      {!summary ? (
                        <div className="h-12 animate-pulse rounded-lg bg-border/30" />
                      ) : (
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                          <div>
                            <p className="text-[11px] text-text-muted">
                              {t("budgetsTotal")}
                            </p>
                            <p className="text-sm font-semibold tabular-nums text-text-primary">
                              {fmtBRL(summary.budgets_total)}
                            </p>
                            <p className="text-[11px] text-text-muted">
                              {t("budgetsCount", { n: summary.budgets_count })}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-text-muted">
                              {t("pendingTotal")}
                            </p>
                            <p
                              className={cn(
                                "text-sm font-semibold tabular-nums",
                                summary.pending_total > 0
                                  ? "text-warning"
                                  : "text-text-primary",
                              )}
                            >
                              {fmtBRL(summary.pending_total)}
                            </p>
                            <p className="text-[11px] text-text-muted">
                              {t("pendingCount", { n: summary.pending_count })}
                            </p>
                          </div>
                          {c.document && (
                            <div>
                              <p className="text-[11px] text-text-muted">
                                {t("document")}
                              </p>
                              <p className="text-sm text-text-primary">
                                {c.document}
                              </p>
                            </div>
                          )}
                          {c.address && (
                            <div className="col-span-2 sm:col-span-1">
                              <p className="text-[11px] text-text-muted">
                                {t("address")}
                              </p>
                              <p className="text-sm text-text-primary">
                                {c.address}
                              </p>
                            </div>
                          )}
                          {c.notes && (
                            <div className="col-span-2 sm:col-span-4">
                              <p className="text-[11px] text-text-muted">
                                {t("notes")}
                              </p>
                              <p className="text-sm text-text-primary">
                                {c.notes}
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {editorOpen && (
        <ClientEditor
          client={editingClient}
          onClose={() => setEditorOpen(false)}
          onSaved={() => {
            setEditorOpen(false);
            // Drop any cached summary for the edited client.
            if (editingClient) {
              setSummaries((prev) => {
                const next = { ...prev };
                delete next[editingClient.id];
                return next;
              });
            }
            fetchClients();
          }}
        />
      )}

      {clientToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-surface shadow-xl">
            <div className="px-6 pt-6">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-danger/10 text-danger">
                <AlertCircle className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-center text-base font-semibold text-text-primary">
                {t("deleteConfirmTitle")}
              </h3>
              <p className="mt-2 text-center text-sm text-text-secondary">
                {t("deleteConfirmMessage")}
              </p>
              <p className="mt-3 text-center text-sm font-medium text-text-primary">
                {clientToDelete.name}
              </p>
            </div>
            <div className="flex gap-3 px-6 py-4">
              <button
                onClick={() => setClientToDelete(null)}
                disabled={deleting}
                className="flex-1 rounded-lg border border-border py-2.5 text-sm font-medium text-text-secondary transition-colors hover:bg-background disabled:opacity-60"
              >
                {tCommon("cancel")}
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="flex-1 rounded-lg bg-danger py-2.5 text-sm font-medium text-white transition-colors hover:bg-danger/90 disabled:opacity-60"
              >
                {deleting ? tCommon("saving") : tCommon("delete")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Editor modal ────────────────────────────────────────────────────────────

type EditorProps = {
  client: Client | null;
  onClose: () => void;
  onSaved: () => void;
};

function ClientEditor({ client, onClose, onSaved }: EditorProps) {
  const t = useTranslations("clients");
  const tCommon = useTranslations("common");
  const isEdit = Boolean(client);

  const [name, setName] = useState(client?.name ?? "");
  const [phone, setPhone] = useState(client?.phone ?? "");
  const [email, setEmail] = useState(client?.email ?? "");
  const [document, setDocument] = useState(client?.document ?? "");
  const [address, setAddress] = useState(client?.address ?? "");
  const [notes, setNotes] = useState(client?.notes ?? "");
  const [isActive, setIsActive] = useState(client?.is_active ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError("");
    try {
      if (isEdit && client) {
        const payload: UpdateClientPayload = {
          name: name.trim(),
          phone: phone.trim() || undefined,
          email: email.trim() || undefined,
          document: document.trim() || undefined,
          address: address.trim() || undefined,
          notes: notes.trim() || undefined,
          is_active: isActive,
        };
        const res = await clientsService.update(client.id, payload);
        if (!res.success) {
          setError(res.error?.message ?? t("saveError"));
          return;
        }
        toast.success(t("updateSuccess"));
      } else {
        const payload: CreateClientPayload = {
          name: name.trim(),
          phone: phone.trim() || undefined,
          email: email.trim() || undefined,
          document: document.trim() || undefined,
          address: address.trim() || undefined,
          notes: notes.trim() || undefined,
        };
        const res = await clientsService.create(payload);
        if (!res.success) {
          setError(res.error?.message ?? t("saveError"));
          return;
        }
        toast.success(t("createSuccess"));
      }
      onSaved();
    } catch {
      setError(t("saveError"));
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-primary focus:outline-none";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-surface shadow-xl">
        <div className="flex items-center justify-between border-b border-border/50 px-6 py-4">
          <h2 className="text-base font-semibold text-text-primary">
            {isEdit ? t("editClient") : t("addClient")}
          </h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-text-muted transition-colors hover:bg-background"
            aria-label={tCommon("close")}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="max-h-[70vh] space-y-4 overflow-y-auto px-6 py-5"
        >
          <div>
            <label className="mb-1.5 block text-xs font-medium text-text-secondary">
              {t("name")} *
            </label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("namePlaceholder")}
              className={inputClass}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-text-secondary">
                {t("phone")}
              </label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={t("phonePlaceholder")}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-text-secondary">
                {t("document")}
              </label>
              <input
                value={document}
                onChange={(e) => setDocument(e.target.value)}
                placeholder={t("documentPlaceholder")}
                className={inputClass}
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-text-secondary">
              {t("email")}
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t("emailPlaceholder")}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-text-secondary">
              {t("address")}
            </label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder={t("addressPlaceholder")}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-text-secondary">
              {t("notes")}
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder={t("notesPlaceholder")}
              className={cn(inputClass, "resize-none")}
            />
          </div>
          {isEdit && (
            <label className="flex items-center gap-2 text-sm text-text-secondary">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-border accent-primary"
              />
              {t("active")}
            </label>
          )}
          {error && <p className="text-xs text-danger">{error}</p>}
          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="flex-1 rounded-lg border border-border py-2.5 text-sm font-medium text-text-secondary transition-colors hover:bg-background disabled:opacity-60"
            >
              {tCommon("cancel")}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 rounded-lg bg-primary py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-dark disabled:opacity-60"
            >
              {saving ? tCommon("saving") : tCommon("save")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
