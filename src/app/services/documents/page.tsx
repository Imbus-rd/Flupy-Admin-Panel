"use client";

import { useCallback, useEffect, useState } from "react";
import { ServicesShell } from "@/components/ServicesShell";
import { Snackbar } from "@/components/Snackbar";
import { servicesFetch, resolveServicesMediaUrl, ServicesApiError } from "@/lib/servicesApi";
import { useServicesAuth } from "@/lib/ServicesAuthProvider";

type DocStatus = "pending" | "approved" | "rejected";

type ProviderDoc = {
  id: number;
  document_type: string;
  document_url: string;
  is_profile_picture: number;
  status: DocStatus;
  rejection_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
  user_id: number;
  full_name: string;
  email: string;
  phone: string | null;
  country: string | null;
  is_verified: number;
  personal_id: string | null;
  personal_document_type: string | null;
};

const TABS: { key: DocStatus; label: string }[] = [
  { key: "approved", label: "Vigentes" },
  { key: "rejected", label: "Revocados" },
  { key: "pending", label: "Pendientes" },
];

export default function DocumentsPage() {
  const { token } = useServicesAuth();
  const [status, setStatus] = useState<DocStatus>("approved");
  const [docs, setDocs] = useState<ProviderDoc[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [preview, setPreview] = useState<ProviderDoc | null>(null);
  const [rejecting, setRejecting] = useState<ProviderDoc | null>(null);
  const [reason, setReason] = useState("");
  const [snack, setSnack] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await servicesFetch<{ documents: ProviderDoc[]; total: number }>(
        `/api/admin/documents?status=${status}${search ? `&q=${encodeURIComponent(search)}` : ""}`,
        { token }
      );
      setDocs(res.documents);
      setTotal(res.total);
    } catch (e) {
      setSnack(e instanceof ServicesApiError ? e.message : "No se pudieron cargar los documentos");
    } finally {
      setLoading(false);
    }
  }, [token, status, search]);

  useEffect(() => {
    load();
  }, [load]);

  async function review(doc: ProviderDoc, next: "approved" | "rejected", why?: string) {
    setBusyId(doc.id);
    try {
      const res = await servicesFetch<{ provider_verified: boolean }>(
        `/api/admin/documents/${doc.id}/review`,
        { method: "PATCH", token, body: JSON.stringify({ status: next, reason: why }) }
      );
      setSnack(
        next === "approved"
          ? res.provider_verified
            ? "Aprobado. El proveedor quedó verificado"
            : "Documento aprobado"
          : res.provider_verified
            ? "Documento revocado"
            : "Documento revocado. El proveedor ya no está verificado"
      );
      setRejecting(null);
      setPreview(null);
      setReason("");
      await load();
    } catch (e) {
      setSnack(e instanceof ServicesApiError ? e.message : "No se pudo guardar la revisión");
    } finally {
      setBusyId(null);
    }
  }

  const kind = (d: ProviderDoc) => (d.is_profile_picture ? "Foto de perfil" : "Documento de identidad");

  return (
    <ServicesShell>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white">Validación de documentos</h1>
          <p className="mt-1 text-sm text-slate-400">
            Los documentos se aprueban al subirlos. Puedes revisarlos y revocarlos: sin documento de identidad y foto vigentes, el proveedor deja de estar verificado.
          </p>
        </div>
        <form
          onSubmit={(e) => { e.preventDefault(); setSearch(query.trim()); }}
          className="flex gap-2"
        >
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre o correo"
            className="w-56 rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-sm text-white outline-none focus:border-teal-400/40"
          />
          <button type="submit" className="rounded-xl border border-white/[0.1] px-3 py-1.5 text-sm text-slate-200 hover:text-white">
            Buscar
          </button>
        </form>
        <div className="flex gap-1 rounded-xl border border-white/[0.08] bg-white/[0.03] p-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setStatus(t.key)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                status === t.key ? "bg-teal-500/20 text-teal-100" : "text-slate-400 hover:text-slate-100"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-slate-500">Cargando...</p>
      ) : docs.length === 0 ? (
        <p className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-8 text-center text-sm text-slate-400">
          No hay documentos {TABS.find((t) => t.key === status)?.label.toLowerCase()}.
        </p>
      ) : (
        <>
          <p className="mb-3 text-xs text-slate-500">{total} documento(s)</p>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {docs.map((d) => (
              <div key={d.id} className="overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.03]">
                <button type="button" onClick={() => setPreview(d)} className="block w-full bg-black/30">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolveServicesMediaUrl(d.document_url)}
                    alt={kind(d)}
                    className="h-56 w-full object-contain"
                    loading="lazy"
                  />
                </button>
                <div className="space-y-1 p-4 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-white">{kind(d)}</span>
                    {d.is_verified ? (
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300">Verificado</span>
                    ) : null}
                  </div>
                  <p className="text-slate-200">{d.full_name}</p>
                  <p className="text-xs text-slate-400">{d.email}{d.phone ? ` · ${d.phone}` : ""}</p>
                  {d.personal_id ? (
                    <p className="text-xs text-slate-400">
                      {d.personal_document_type === "passport" ? "Pasaporte" : "Cédula"}: {d.personal_id}
                    </p>
                  ) : null}
                  <p className="text-xs text-slate-500">Subido: {new Date(d.created_at).toLocaleString()}</p>
                  {d.status === "rejected" && d.rejection_reason ? (
                    <p className="text-xs text-rose-300">Motivo: {d.rejection_reason}</p>
                  ) : null}
                  <div className="flex gap-2 pt-3">
                    {(d.status !== "approved" || !d.is_verified) && (
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() => review(d, "approved")}
                        className="flex-1 rounded-xl bg-emerald-500/20 px-3 py-2 text-sm font-medium text-emerald-100 transition hover:bg-emerald-500/30 disabled:opacity-50"
                      >
                        {d.status === "approved" ? "Confirmar y verificar" : "Aprobar"}
                      </button>
                    )}
                    {d.status !== "rejected" && (
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() => { setRejecting(d); setReason(""); }}
                        className="flex-1 rounded-xl bg-rose-500/20 px-3 py-2 text-sm font-medium text-rose-100 transition hover:bg-rose-500/30 disabled:opacity-50"
                      >
                        {d.status === "approved" ? "Revocar" : "Rechazar"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {preview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          onClick={() => setPreview(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={resolveServicesMediaUrl(preview.document_url)}
            alt={kind(preview)}
            className="max-h-[90vh] max-w-[95vw] rounded-xl object-contain"
          />
        </div>
      )}

      {rejecting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/[0.1] bg-slate-900 p-5">
            <h2 className="text-base font-semibold text-white">{rejecting.status === "approved" ? "Revocar" : "Rechazar"} {kind(rejecting).toLowerCase()}</h2>
            <p className="mt-1 text-xs text-slate-400">{rejecting.full_name}</p>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={255}
              rows={3}
              placeholder="Motivo (ej. imagen borrosa, documento vencido)"
              className="mt-3 w-full rounded-xl border border-white/[0.1] bg-white/[0.04] p-3 text-sm text-white outline-none focus:border-teal-400/40"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejecting(null)}
                className="rounded-xl border border-white/[0.1] px-4 py-2 text-sm text-slate-300 hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!reason.trim() || busyId === rejecting.id}
                onClick={() => review(rejecting, "rejected", reason)}
                className="rounded-xl bg-rose-500/30 px-4 py-2 text-sm font-medium text-rose-50 disabled:opacity-50"
              >
                {rejecting.status === "approved" ? "Revocar" : "Rechazar"}
              </button>
            </div>
          </div>
        </div>
      )}

      <Snackbar open={!!snack} message={snack || ""} onClose={() => setSnack(null)} />
    </ServicesShell>
  );
}
