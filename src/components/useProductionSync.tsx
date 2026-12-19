"use client";

import { useEffect, useRef, useState } from "react";
import { CloudDownload, LoaderCircle } from "lucide-react";
import { useAuth } from "@/lib/AuthProvider";
import { apiFetch } from "@/lib/api";

type SyncStatus = {
  running: boolean;
  phase: string;
  region?: string;
  error?: string;
  counts?: { inserted: number; updated: number; unchanged: number };
};

type SyncOptions = {
  disabled: boolean;
  clearsSelection?: boolean;
  allowSupervisor?: boolean;
  onStart?: () => void;
  onSynced: (signal: AbortSignal) => Promise<void>;
};

const syncUrl = "/inspection-dispatch/production-sync";

export function useProductionSync({ disabled, clearsSelection, allowSupervisor = false, onStart, onSynced }: SyncOptions) {
  const { token, employee } = useAuth();
  const dialog = useRef<HTMLDialogElement>(null);
  const active = useRef<AbortController | null>(null);
  const refresh = useRef(onSynced);
  const [phase, setPhase] = useState("");
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const permitted = !!token && (employee?.role === "ADMIN" || (allowSupervisor && employee?.role === "SUPERVISOR"));

  // Refresh the current filters, even if they changed while Sheets was syncing.
  useEffect(() => { refresh.current = onSynced; }, [onSynced]);
  useEffect(() => () => { active.current?.abort(); }, [token, permitted]);

  async function synchronize() {
    if (!permitted || disabled || active.current) return;
    dialog.current?.close();
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setError("");
    setResult("");
    setPhase("Iniciando actualización…");
    onStart?.();
    try {
      const { id } = await apiFetch<{ id: string }>(syncUrl, { token, method: "POST", signal });
      for (;;) {
        await new Promise(resolve => setTimeout(resolve, 2000));
        if (signal.aborted) return;
        const status = await apiFetch<SyncStatus>(syncUrl + "/" + id, { token, signal });
        if (signal.aborted) return;
        if (status.running) {
          setPhase(status.phase || "Actualizando producción…");
          continue;
        }
        if (status.error || !status.counts) throw new Error(status.error || "No se pudo confirmar la actualización.");
        const { inserted, updated, unchanged } = status.counts;
        setResult(`Producción actualizada${status.region ? " · " + status.region : ""}: ${inserted} nuevas · ${updated} actualizadas · ${unchanged} sin cambios.`);
        setPhase("Actualizando la vista…");
        await refresh.current(signal);
        break;
      }
    } catch (e) {
      if (!signal.aborted) setError(e instanceof Error && !(e instanceof TypeError)
        ? e.message : "Se perdió la conexión. Compruebe los datos antes de volver a sincronizar.");
    } finally {
      active.current = null;
      setPhase("");
    }
  }

  const running = !!phase;
  const button = permitted && (
    <>
      <button type="button" disabled={disabled || running} onClick={() => dialog.current?.showModal()}
        className="flex items-center gap-2 rounded-lg border border-sky-400/30 bg-sky-400/10 px-3 py-2 text-sm font-semibold text-sky-200 disabled:opacity-50">
        {running ? <LoaderCircle size={18} className="animate-spin"/> : <CloudDownload size={18}/>}
        {running ? "Actualizando…" : "Actualizar producción"}
      </button>
      <dialog ref={dialog} aria-labelledby="production-title" className="m-auto w-[min(92vw,28rem)] rounded-lg border border-white/15 bg-[#0b1019] p-5 text-white shadow-xl backdrop:bg-black/75">
        <h2 id="production-title" className="text-lg font-semibold">¿Actualizar producción?</h2>
        <p className="mt-3 text-sm text-slate-300">Se sincronizará la hoja completa de Google Sheets, sin limitarla a los filtros visibles. Las órdenes ausentes se conservarán.</p>
        {clearsSelection && <p className="mt-2 text-sm text-amber-200">Al recargar el despacho se quitará la selección actual.</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <button type="button" onClick={() => dialog.current?.close()} className="rounded-lg border border-white/15 px-4 py-2 text-sm">Cancelar</button>
          <button type="button" disabled={disabled || running} onClick={() => void synchronize()} className="rounded-lg bg-teal-400 px-4 py-2 text-sm font-semibold text-slate-950">Sincronizar</button>
        </div>
      </dialog>
    </>
  );
  const feedback = permitted && (
    <>
      {(phase || result) && <p role="status" className="border-l-2 border-teal-400 pl-3 text-sm text-teal-200">{phase || result}</p>}
      {error && <p role="alert" className="border-l-2 border-rose-400 pl-3 text-sm text-rose-300">{error}</p>}
    </>
  );
  return { button, feedback, running };
}
