"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Download, FileText, Wrench } from "lucide-react";
import { api } from "@/lib/api";

type Item = {
  description?: string;
  quantity?: number;
  unit_price?: number;
  total?: number;
};

type PublicBudget = {
  business: {
    name: string | null;
    logo_url: string | null;
    address: string | null;
    phone: string | null;
    email: string | null;
  };
  budget: {
    document_type: string;
    document_number: string | null;
    client_name: string | null;
    description: string | null;
    items: Item[];
    subtotal_amount: number | null;
    discount_amount: number | null;
    total_amount: number;
    status: string;
    valid_until: string | null;
    notes: string | null;
    pdf_url: string | null;
    created_at: string;
  };
};

const fmtBRL = (n: unknown) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    Number(n) || 0,
  );

function fmtDateBR(v: string | null | undefined): string | null {
  if (!v) return null;
  const iso = v.length > 10 ? v : `${v}T00:00:00`;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return v;
  return `${String(d.getDate()).padStart(2, "0")}/${String(
    d.getMonth() + 1,
  ).padStart(2, "0")}/${d.getFullYear()}`;
}

const STATUS_PT: Record<string, { label: string; cls: string }> = {
  draft: { label: "Rascunho", cls: "bg-gray-100 text-gray-600" },
  sent: { label: "Enviado", cls: "bg-blue-100 text-blue-700" },
  accepted: { label: "Aceito", cls: "bg-green-100 text-green-700" },
  rejected: { label: "Recusado", cls: "bg-red-100 text-red-700" },
};

export default function PublicBudgetPage() {
  const params = useParams();
  const token = (params?.token as string) ?? "";
  const [data, setData] = useState<PublicBudget | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    api
      .get<PublicBudget>(`/public/budgets/${token}`)
      .then((res) => {
        if (res.success && res.data) setData(res.data);
        else setError(true);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <div className="h-40 animate-pulse rounded-2xl bg-gray-200" />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center p-6 text-center">
        <FileText className="h-10 w-10 text-gray-400" />
        <p className="mt-4 text-lg font-semibold text-gray-700">
          Orçamento não encontrado
        </p>
        <p className="mt-1 text-sm text-gray-500">
          O link pode ter expirado ou estar incorreto.
        </p>
      </div>
    );
  }

  const { business, budget } = data;
  const isOS = budget.document_type === "service_order";
  const status = STATUS_PT[budget.status] ?? {
    label: budget.status,
    cls: "bg-gray-100 text-gray-600",
  };
  const validUntil = fmtDateBR(budget.valid_until);

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        {/* Business header */}
        <div className="flex items-center gap-4 border-b border-gray-100 px-6 py-5">
          {business.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={business.logo_url}
              alt={business.name ?? "logo"}
              className="h-12 w-12 rounded-lg object-cover"
            />
          ) : (
            <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              {isOS ? (
                <Wrench className="h-6 w-6" />
              ) : (
                <FileText className="h-6 w-6" />
              )}
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-gray-900">
              {business.name ?? "Orçamento"}
            </p>
            <p className="truncate text-xs text-gray-500">
              {[business.phone, business.email].filter(Boolean).join(" · ") ||
                business.address ||
                ""}
            </p>
          </div>
          <span
            className={`ml-auto shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${status.cls}`}
          >
            {status.label}
          </span>
        </div>

        {/* Title row */}
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-6 pt-5">
          <h1 className="text-lg font-bold text-gray-900">
            {isOS ? "Ordem de Serviço" : "Orçamento"}
            {budget.document_number ? ` ${budget.document_number}` : ""}
          </h1>
          {budget.client_name && (
            <p className="text-sm text-gray-600">
              Para: <span className="font-medium">{budget.client_name}</span>
            </p>
          )}
        </div>
        {budget.description && (
          <p className="px-6 pt-1 text-sm text-gray-600">{budget.description}</p>
        )}

        {/* Items */}
        <div className="px-6 py-5">
          <div className="overflow-hidden rounded-xl border border-gray-100">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-xs text-gray-500">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Item</th>
                  <th className="px-3 py-2 text-right font-medium">Qtd.</th>
                  <th className="px-3 py-2 text-right font-medium">Unitário</th>
                  <th className="px-3 py-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(budget.items ?? []).map((it, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2 text-gray-800">
                      {it.description ?? "-"}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-gray-600">
                      {it.quantity ?? 1}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-gray-600">
                      {fmtBRL(it.unit_price)}
                    </td>
                    <td className="px-3 py-2 text-right font-medium tabular-nums text-gray-800">
                      {fmtBRL(
                        it.total ??
                          (Number(it.quantity) || 1) *
                            (Number(it.unit_price) || 0),
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals */}
          <div className="mt-4 space-y-1 text-sm">
            {budget.subtotal_amount != null && (
              <div className="flex justify-between text-gray-600">
                <span>Subtotal</span>
                <span className="tabular-nums">{fmtBRL(budget.subtotal_amount)}</span>
              </div>
            )}
            {budget.discount_amount != null && Number(budget.discount_amount) > 0 && (
              <div className="flex justify-between text-gray-600">
                <span>Desconto</span>
                <span className="tabular-nums">- {fmtBRL(budget.discount_amount)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-gray-100 pt-2 text-base font-bold text-gray-900">
              <span>Total</span>
              <span className="tabular-nums">{fmtBRL(budget.total_amount)}</span>
            </div>
          </div>

          {validUntil && (
            <p className="mt-4 text-xs text-gray-500">
              📅 Válido até {validUntil}
            </p>
          )}
          {budget.notes && (
            <p className="mt-2 whitespace-pre-wrap text-xs text-gray-600">
              {budget.notes}
            </p>
          )}

          {budget.pdf_url && (
            <a
              href={budget.pdf_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-700"
            >
              <Download className="h-4 w-4" />
              Baixar PDF
            </a>
          )}
        </div>
      </div>

      <p className="mt-4 text-center text-xs text-gray-400">
        Gerado com BossZap
      </p>
    </div>
  );
}
