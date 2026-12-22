"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Eye, LoaderCircle, Trash2 } from "lucide-react";
import { CalendarDateField } from "@/components/CalendarDateField";
import { useAuth } from "@/lib/AuthProvider";
import { canCleanPhotos } from "@/lib/auth";
import { ApiError, apiFetch } from "@/lib/api";

const labels = { quality: "Calidad", offline: "QR Offline", online: "QR Online", serials: "Seriales de equipos" };
type Category = keyof typeof labels;
type Count = { files: number; bytes: number };
type Preview = Count & { previewId: string; expiresAt: number; summary: Record<Category, Count> };
type Result = {
  id: string; status: "RUNNING" | "DONE" | "INTERRUPTED"; startedAt: number;
  total: number; deleted: number; failed: number; skipped: number; bytes: number;
  dateFrom: string; dateTo: string; categories: Category[];
};
const base = "/admin/photo-cleanup";
const phrase = "ELIMINAR IMAGENES";
const zone = "America/Santo_Domingo";
const count = (n: number) => n.toLocaleString("es-DO");
function size(n: number) {
  const unit = Math.min(4, Math.floor(Math.log2(Math.max(n, 1)) / 10));
  return (n / 1024 ** unit).toLocaleString("es-DO", { maximumFractionDigits: 2 }) + " " + ["B","KiB","MiB","GiB","TiB"][unit];
}
function maximumDay() {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(new Date());
  const day = new Date(today + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() - 63);
  return day.toISOString().slice(0, 10);
}

export default function PhotoCleanupPage() {
  const { employee, token } = useAuth();
  if (!canCleanPhotos(employee) || !token) return <p role="alert">Acceso denegado.</p>;
  return <Cleanup key={token} token={token}/>;
}

function Cleanup({token}: {token: string}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState<"preview" | "delete" | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [job, setJob] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(true);
  const [denied, setDenied] = useState(false);
  const max = maximumDay();
  const validDates = from && to && from <= to && to <= max;
  const busy = checking || !!pending || result?.status === "RUNNING";
  const ready = !busy && !!validDates && !!categories.length;

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      try {
        const data = await apiFetch<{result: Result | null}>(base + "/status" + (job ? "/" + job : ""), {token, signal: controller.signal});
        if (controller.signal.aborted) return;
        setResult(data.result);
        setChecking(false);
        if (data.result?.status === "RUNNING") timer = setTimeout(check, 2000);
      } catch (e) {
        if (controller.signal.aborted) return;
        if (e instanceof ApiError && [401,403].includes(e.status)) setDenied(true);
        else setError("No se pudo consultar el historial. Recargue la página para verificar el resultado.");
      }
    };
    void check();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [job, token]);

  useEffect(() => {
    if (!preview) return;
    const timer = setTimeout(() => {
      setPreview(null); setConfirmation(""); setError("La vista previa caducó. Consulte de nuevo.");
    }, Math.max(0,preview.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [preview]);

  function invalidate() {
    setPreview(null);
    setConfirmation("");
    setError("");
  }
  async function review() {
    if (!ready) return;
    invalidate(); setPending("preview");
    try {
      const data = await apiFetch<Preview>(base + "/preview", {token, method: "POST", body: JSON.stringify({from,to,categories})});
      setPreview(data);
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo obtener la vista previa."); }
    finally { setPending(null); }
  }
  async function remove() {
    if (!ready || !preview?.files || preview.expiresAt <= Date.now() || confirmation !== phrase) return;
    setPending("delete");
    invalidate();
    try {
      const data = await apiFetch<{jobId:string}>(base + "/delete", {
        token, method: "POST", body: JSON.stringify({from,to,categories,confirmation,previewId:preview.previewId})
      });
      setChecking(true); setResult(null); setJob(data.jobId);
    } catch (e) {
      setError((e instanceof Error ? e.message : "No se recibió confirmación.") + " Revise el último resultado antes de reintentar.");
    } finally { setPending(null); }
  }

  if (denied) return <p role="alert">Acceso denegado.</p>;
  if (checking) return <p role={error ? "alert" : "status"}>{error || "Consultando el estado de la eliminación…"}</p>;
  return <div className="min-w-0 space-y-6">
    <header>
      <h1 className="text-2xl font-bold">Eliminar imágenes</h1>
      <p className="mt-2 text-sm text-slate-300">Antigüedad mínima: 63 días. Fecha de modificación hasta el {max.split("-").reverse().join("/")} · Hora de Santo Domingo.</p>
    </header>
    <fieldset disabled={busy} className="min-w-0 space-y-5 border-y border-white/10 py-5 disabled:opacity-70">
      <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
        <CalendarDateField id="cleanup-from" label="Desde" value={from} max={to && to < max ? to : max} openLabel="Calendario desde" onChange={v=>{invalidate();setFrom(v);}}/>
        <CalendarDateField id="cleanup-to" label="Hasta" value={to} min={from} max={max} openLabel="Calendario hasta" onChange={v=>{invalidate();setTo(v);}}/>
      </div>
      {from && to && !validDates && <p role="alert" className="text-sm text-rose-300">Revise el orden de las fechas y el límite de 63 días.</p>}
      <fieldset>
        <legend className="text-sm font-medium text-slate-300">Categorías</legend>
        <div className="mt-2 flex flex-wrap gap-x-7 gap-y-1">
          {(Object.keys(labels) as Category[]).map(key => <label key={key} className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-teal-400" checked={categories.includes(key)}
              onChange={e=>{invalidate();setCategories(e.target.checked ? [...categories,key] : categories.filter(k=>k!==key));}}/>
            {labels[key]}
          </label>)}
        </div>
      </fieldset>
      <button type="button" disabled={!ready} onClick={review} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-teal-400 px-5 text-sm font-semibold text-slate-950 disabled:opacity-50">
        {pending==="preview" ? <LoaderCircle className="animate-spin" size={18}/> : <Eye size={18}/>}
        {pending==="preview" ? "Calculando…" : "Vista previa"}
      </button>
    </fieldset>
    {error && <p role="alert" className="border-l-2 border-rose-400 pl-3 text-sm text-rose-300">{error}</p>}
    {preview && <section aria-live="polite" className="space-y-4">
      <h2 className="text-lg font-semibold">Vista previa</h2>
      <table className="w-full text-right text-sm tabular-nums">
        <thead className="text-slate-400"><tr><th className="text-left">Categoría</th><th>Archivos</th><th className="py-3 pl-2">Espacio recuperable</th></tr></thead>
        <tbody>{categories.map(key => <tr key={key} className="border-t border-white/10"><td className="py-3 text-left">{labels[key]}</td><td>{count(preview.summary[key].files)}</td><td>{size(preview.summary[key].bytes)}</td></tr>)}</tbody>
        <tfoot className="border-t border-white/20 font-semibold text-teal-200"><tr><td className="py-3 text-left">Total</td><td>{count(preview.files)}</td><td>{size(preview.bytes)}</td></tr></tfoot>
      </table>
      {preview.files ? <>
        <p className="flex gap-2 text-sm text-amber-200"><AlertTriangle size={18} className="shrink-0"/>El borrado es permanente. Se conservan las órdenes, inspecciones y registros de equipos.</p>
        <label htmlFor="confirm-cleanup" className="block text-sm">Escriba <strong>{phrase}</strong> para confirmar.</label>
        <div className="flex flex-wrap gap-3">
          <input id="confirm-cleanup" autoComplete="off" spellCheck={false} value={confirmation} onChange={e=>setConfirmation(e.target.value)}
            className="h-11 w-full max-w-xs rounded-lg border border-white/20 bg-[#080d15] px-3 font-mono text-sm"/>
          <button type="button" onClick={remove} disabled={!ready || confirmation!==phrase} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-red-700 px-5 font-semibold text-white disabled:opacity-50">
            <Trash2 size={18}/>Eliminar
          </button>
        </div>
      </> : <p className="text-slate-300">No hay archivos elegibles para esta selección.</p>}
    </section>}
    {result && <section role="status" className="space-y-3 border-t border-white/10 pt-5">
      <h2 className="text-lg font-semibold">{result.status==="RUNNING" ? "Eliminación en curso" : result.status==="DONE" ? "Última eliminación" : "Eliminación interrumpida"}</h2>
      <p className="text-sm text-slate-400">{new Date(Number(result.startedAt)).toLocaleString("es-DO",{timeZone:zone})} · {result.dateFrom} a {result.dateTo} · {result.categories.map(k=>labels[k]).join(", ")}</p>
      {result.status==="RUNNING" && <progress aria-label="Progreso" className="w-full accent-teal-400" max={result.total} value={result.deleted+result.skipped+result.failed}/>}
      <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">{[["Eliminados", count(result.deleted)],["Omitidos", count(result.skipped)],["Fallidos", count(result.failed)],["Espacio liberado", size(result.bytes)]].map(([label,value])=>
        <div key={label}><dt className="text-slate-400">{label}</dt><dd className="mt-1 text-lg font-semibold">{value}</dd></div>)}</dl>
    </section>}
  </div>;
}
