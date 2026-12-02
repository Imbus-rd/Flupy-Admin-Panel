"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Eye, RefreshCw, Upload, X } from "lucide-react";
import { FilterMultiSelect } from "@/components/FilterMultiSelect";
import { ClaroMonthlyChart } from "@/components/ClaroMonthlyChart";
import { ClaroOrderComparison, ClaroOrderMatch } from "@/components/ClaroOrderComparison";
import { CalendarDateField } from "@/components/CalendarDateField";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/AuthProvider";
import { claroPreviousYearFilters, type ClaroYearComparison } from "@/lib/claroYearComparison";
import { CLARO_GOAL, claroMultiKeys, claroQuery, normalizeClaroFilters, claroGoal, claroQualityColor, claroPercent, claroFlupyCoverage, claroProject, claroState, emptyClaroFilters, exportClaroReport, readClaroWorkbook,
  type ClaroMultiKey, type ClaroDetail, type ClaroFilters, type ClaroGroup, type ClaroImport, type ClaroOptions, type ClaroPreview, type ClaroReport } from "@/lib/claroQuality";

const command = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-white/10 px-3 text-sm font-medium hover:bg-white/5 disabled:opacity-40";
const input = "h-11 w-full min-w-0 rounded-lg border border-white/10 bg-[#080d15] px-3 text-sm text-white focus:border-teal-400 focus:outline-none";
const stateColor: Record<string, string> = { OK: "text-teal-200", NOT_ATTRIBUTABLE: "text-sky-200", CRITICAL: "text-rose-300", NON_CRITICAL: "text-amber-200", PENDING: "text-slate-400" };
const explain = (err: unknown) => err instanceof ApiError && err.status === 404 ? "Actualice el backend para habilitar Calidad Claro." : err instanceof Error ? err.message : "No fue posible completar la operación.";

function Modal({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const previous = document.body.style.overflow; document.body.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); }; document.addEventListener("keydown", key);
    return () => { document.body.style.overflow = previous; document.removeEventListener("keydown", key); };
  }, [close]);
  return <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-3 sm:p-6" onClick={close}><section role="dialog" aria-modal="true" aria-label={title} className="max-h-[90dvh] w-full max-w-5xl overflow-y-auto rounded-lg border border-white/15 bg-[#0b111c] p-5 text-slate-100 shadow-2xl sm:p-7" onClick={e => e.stopPropagation()}><header className="mb-6 flex items-center justify-between gap-4"><h2 className="text-lg font-semibold">{title}</h2><button aria-label="Cerrar ventana" title="Cerrar" className={command} onClick={close}><X size={18} /></button></header>{children}</section></div>;
}

export default function ClaroQualityPage() {
  const { token, employee } = useAuth();
  const [options, setOptions] = useState<ClaroOptions | null>(null);
  const [filters, setFilters] = useState<ClaroFilters>(emptyClaroFilters);
  const [applied, setApplied] = useState<ClaroFilters>(emptyClaroFilters);
  const [report, setReport] = useState<ClaroReport | null>(null);
  const [comparePrevious, setComparePrevious] = useState(false);
  const [comparison, setComparison] = useState<{ source: ClaroReport; data: ClaroYearComparison } | null>(null);
  const [comparisonError, setComparisonError] = useState("");
  const [comparisonRetry, setComparisonRetry] = useState(0);
  const [busy, setBusy] = useState(false), [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState("");
  const [optionsBusy, setOptionsBusy] = useState(true), [optionsError, setOptionsError] = useState("");
  const optionsRequest = useRef(0);
  const [group, setGroup] = useState("bySupervisor"), [page, setPage] = useState(0);
  const [importOpen, setImportOpen] = useState(false), [importing, setImporting] = useState(false);
  const [payload, setPayload] = useState<ClaroImport | null>(null), [preview, setPreview] = useState<ClaroPreview | null>(null), [importError, setImportError] = useState("");
  const [detailOpen, setDetailOpen] = useState(false), [detail, setDetail] = useState<ClaroDetail | null>(null), [detailError, setDetailError] = useState("");
  const request = useRef(0), detailRequest = useRef(0), fileInput = useRef<HTMLInputElement>(null);
  const loadOptions = useCallback(async (values: ClaroFilters) => {
    if (!token) return;
    const id = ++optionsRequest.current; setOptionsBusy(true); setOptionsError("");
    try {
      const next = await apiFetch<ClaroOptions>(`/claro-quality/options?${claroQuery({ region: values.region, process: values.process, supervisorCard: values.supervisorCard })}`, { token });
      if (id !== optionsRequest.current) return;
      setOptions(next);
      setFilters(old => ({ ...old, supervisorCard: old.supervisorCard.filter(card => next.supervisors.some(p => p.id === card)),
        technicianCard: old.technicianCard.filter(card => next.technicians.some(p => p.id === card)) }));
    } catch (err) { if (id === optionsRequest.current) { setOptions(null); setOptionsError(explain(err)); } }
    finally { if (id === optionsRequest.current) setOptionsBusy(false); }
  }, [token]);
  const load = useCallback(async (values: ClaroFilters) => {
    if (!token) return; const id = ++request.current; setBusy(true); setMessage("");
    const query = claroQuery(values);
    try { const next = await apiFetch<ClaroReport>(`/claro-quality/report?${query}`, { token }); if (request.current === id) { const canonical = normalizeClaroFilters(next.filters); setReport({ ...next, filters: canonical }); setFilters(canonical); setApplied(canonical); setPage(0); } }
    catch (err) { if (request.current === id) { setReport(null); setMessage(explain(err)); } }
    finally { if (request.current === id) setBusy(false); }
  }, [token]);
  const invalidateRequests = useCallback(() => { request.current++; }, []);
  useEffect(() => { void load(emptyClaroFilters); return invalidateRequests; }, [load, invalidateRequests]);
  useEffect(() => {
    setComparison(null); setComparisonError("");
    if (!comparePrevious || !report || !token) return;
    const previousFilters = claroPreviousYearFilters(report);
    if (!previousFilters) { setComparisonError("No hay un período con muestras para comparar."); return; }
    const controller = new AbortController();
    void apiFetch<ClaroReport>(`/claro-quality/report?${claroQuery(previousFilters)}`, { token, signal: controller.signal })
      .then(previous => { if (!controller.signal.aborted) setComparison({ source: report, data: { filters: normalizeClaroFilters(previous.filters), monthly: previous.monthly } }); })
      .catch(err => { if (!controller.signal.aborted) setComparisonError(explain(err)); });
    return () => controller.abort();
  }, [comparePrevious, report, token, comparisonRetry]);
  const previous = comparePrevious && comparison?.source === report ? comparison.data : null;
  const comparingBusy = comparePrevious && report !== null && !previous && !comparisonError;
  const invalidateOptions = useCallback(() => { optionsRequest.current++; }, []);
  const upstream = JSON.stringify({ region: filters.region, process: filters.process, supervisorCard: filters.supervisorCard });
  useEffect(() => { void loadOptions({ ...emptyClaroFilters, ...JSON.parse(upstream) }); return invalidateOptions; }, [upstream, loadOptions, invalidateOptions]);
  const set = (key: keyof ClaroFilters, value: string | string[]) => {
    if (["region", "process", "supervisorCard"].includes(key)) { optionsRequest.current++; setOptionsBusy(true); }
    setFilters(old => ({ ...old, [key]: value, ...(["region", "process", "supervisorCard"].includes(key) ? { technicianCard: [] } : {}) }));
  };
  const closeImport = useCallback(() => { if (!importing) setImportOpen(false); }, [importing]);
  const closeDetail = useCallback(() => { setDetailOpen(false); detailRequest.current++; }, []);

  async function choose(file: File) {
    setImporting(true); setImportError(""); setPreview(null); setPayload(null);
    try { const body = await readClaroWorkbook(file); const result = await apiFetch<ClaroPreview>("/claro-quality/import/preview", { token, method: "POST", body: JSON.stringify(body) }); setPayload(body); setPreview(result); }
    catch (err) { setImportError(explain(err)); } finally { setImporting(false); if (fileInput.current) fileInput.current.value = ""; }
  }
  async function confirmImport() {
    if (!payload || !preview?.canImport) return; setImporting(true); setImportError("");
    try { const result = await apiFetch<{ inserted: number; updated: number; unchanged: number; skipped: number }>("/claro-quality/import", { token, method: "POST", body: JSON.stringify(payload) });
      setImportOpen(false); setPayload(null); setPreview(null); await loadOptions(applied); await load(applied);
      setMessage(`Importación guardada: ${result.inserted} nuevas, ${result.updated} actualizadas, ${result.unchanged} sin cambios y ${result.skipped} omitidas.`);
    } catch (err) { setImportError(explain(err)); } finally { setImporting(false); }
  }
  async function openDetail(id: string) {
    const current = ++detailRequest.current; setDetailOpen(true); setDetail(null); setDetailError("");
    try { const value = await apiFetch<ClaroDetail>(`/claro-quality/samples/${encodeURIComponent(id)}`, { token }); if (current === detailRequest.current) setDetail(value); }
    catch (err) { if (current === detailRequest.current) setDetailError(explain(err)); }
  }
  async function download() { if (!report || (comparePrevious && !previous)) return; setExporting(true); try { await exportClaroReport(report, previous ?? undefined); } catch (err) { setMessage(explain(err)); } finally { setExporting(false); } }

  const dirty = JSON.stringify(filters) !== JSON.stringify(applied);
  const s = report?.summary, latest = report?.latest;
  const grouped: ClaroGroup[] = report ? report[group as "bySupervisor"] : [];
  const pages = Math.max(1, Math.ceil((report?.rows.length || 0) / 25));
  const selects: [keyof ClaroFilters, string, { id: string; name: string }[]][] = [
    ["region", "Región", (options?.regions || []).map(id => ({ id, name: id }))],
    ["supervisorCard", "Supervisor", (options?.supervisors || []).map(p => ({ id: p.id, name: `${p.name} · ${p.id}` }))],
    ["technicianCard", "Técnico", (options?.technicians || []).map(p => ({ id: p.id, name: `${p.name} · ${p.id}` }))],
    ["process", "Proceso", (options?.processes || []).map(id => ({ id, name: id }))], ["project", "Proyecto", (options?.projects || []).map(id => ({ id, name: claroProject[id] || id }))],
    ["product", "Producto", (options?.products || []).map(id => ({ id, name: id }))], ["technology", "Tecnología", (options?.technologies || []).map(id => ({ id, name: id }))],
    ["result", "Resultado", Object.entries(claroState).map(([id, name]) => ({ id, name }))]
  ];
  return <div className="min-w-0 space-y-6 pb-8" aria-busy={busy}>
    <header className="flex flex-wrap items-start justify-between gap-4"><div><h1 aria-label="Calidad Claro" className="flex items-center gap-3 text-2xl font-bold"><span>Calidad</span><Image src="/claro-logo.svg" alt="Claro" width={105} height={38} className="h-[38px] w-[105px] object-contain" /></h1><p className="mt-1 text-sm text-slate-400">Auditorías de campo{options?.scopedRegion ? ` · ${options.scopedRegion}` : ""}</p></div><div className="flex flex-wrap gap-2"><button className={command} disabled={busy} onClick={() => { void loadOptions(applied); void load(applied); }}><RefreshCw size={16} className={busy ? "animate-spin" : ""} />Actualizar</button><button className={command} disabled={!report || busy || exporting || (comparePrevious && !previous)} onClick={() => void download()}><Download size={16} />Exportar Excel</button>{employee?.role === "ADMIN" && options?.canImport && <button className={`${command} bg-teal-400 text-slate-950 hover:bg-teal-300`} onClick={() => setImportOpen(true)}><Upload size={16} />Importar auditoría</button>}</div></header>
    {message && <p role="status" className="rounded-lg border border-white/10 bg-white/5 p-3 text-sm">{message}</p>}
    {latest && <section className="border-y border-white/10 py-5" aria-label="Resultado del mes más reciente"><div className="flex flex-wrap items-baseline justify-between gap-3"><h2 className="font-semibold">{latest.month ? `Mes más reciente: ${latest.month}` : "Sin auditorías importadas"}</h2><span className="text-sm text-slate-400">{applied.state === "initial" ? "Estado inicial" : "Estado final"} · {latest.total} muestras</span></div><div className="mt-4 flex items-center gap-5"><strong className={`text-3xl font-semibold tabular-nums ${claroQualityColor(latest.quality)}`}>{claroPercent(latest.quality)}</strong><div className="h-4 flex-1 overflow-hidden rounded-sm bg-white/5" role="meter" aria-label="Calidad ponderada del mes más reciente" aria-valuemin={0} aria-valuemax={100} aria-valuenow={latest.quality ?? undefined} aria-valuetext={claroPercent(latest.quality)}><div className={`h-full transition-[width] duration-500 ${latest.quality != null && latest.quality < CLARO_GOAL ? "bg-red-400" : "bg-teal-400"}`} style={{ width: `${latest.quality || 0}%` }} /></div></div><p className={`mt-3 text-sm ${claroQualityColor(latest.quality)}`}>Meta: {CLARO_GOAL}% · {claroGoal(latest.quality)}</p><div className="mt-4 flex flex-wrap gap-5 text-xs"><span className="text-teal-200">OK: {latest.ok}</span><span className="text-sky-200">No imputables: {latest.notAttributable}</span><span className="text-rose-300">Críticas: {latest.critical}</span><span className="text-amber-200">No críticas: {latest.nonCritical}</span><span className="text-slate-400">Pendientes: {latest.pending}</span></div></section>}
    <form className="grid gap-3 border-b border-white/10 pb-5 sm:grid-cols-2 xl:grid-cols-4" onSubmit={e => { e.preventDefault(); if (!optionsBusy && !optionsError) void load(filters); }}>
      <CalendarDateField id="claro-from" label="Desde fecha muestra" value={filters.fromDate} onChange={value => set("fromDate", value)} openLabel="Abrir calendario" /><CalendarDateField id="claro-to" label="Hasta fecha muestra" value={filters.toDate} onChange={value => set("toDate", value)} openLabel="Abrir calendario" />
      <label className="min-w-0 space-y-1 text-xs text-slate-400">Orden<input aria-label="Orden" className={input} value={filters.order} onChange={e => set("order", e.target.value)} /></label>
      <label className="min-w-0 space-y-1 text-xs text-slate-400">Evaluación<select aria-label="Evaluación" className={input} value={filters.state} onChange={e => set("state", e.target.value)}><option value="final">Después de apelación · final</option><option value="initial">Antes de apelación · inicial</option></select></label>
      {selects.map(([key, label, values]) => claroMultiKeys.includes(key)
        ? <FilterMultiSelect key={key} label={label} options={values} value={filters[key] as string[]} onChange={value => set(key as ClaroMultiKey, value)} disabled={busy || (key === "technicianCard" && optionsBusy) || Boolean(optionsError)} />
        : <label key={key} className="min-w-0 space-y-1 text-xs text-slate-400">{label}<select aria-label={label} className={input} value={filters[key] as string} onChange={e => set(key, e.target.value)}><option value="">Todos</option>{values.map(v => <option value={v.id} key={v.id}>{v.name}</option>)}</select></label>)}
      {optionsBusy && <p role="status" className="text-xs text-slate-400 sm:col-span-2 xl:col-span-4">Actualizando supervisores y técnicos...</p>}
      {optionsError && <p role="alert" className="text-sm text-rose-200 sm:col-span-2 xl:col-span-4">{optionsError} <button type="button" className={command} onClick={() => void loadOptions(filters)}>Reintentar</button></p>}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2 xl:col-span-4"><button type="submit" disabled={busy || optionsBusy || Boolean(optionsError)} className={`${command} bg-teal-500/15 text-teal-200`}>Aplicar filtros</button><button type="button" className={command} disabled={busy} onClick={() => void load(emptyClaroFilters)}>Último mes / limpiar</button>{dirty && <span className="text-xs text-amber-200">Cambios sin aplicar</span>}</div>
    </form>
    {busy && <p role="status" className="text-sm text-slate-400">Consultando auditorías...</p>}
    {report && s && <>
      <dl className="grid gap-4 border-b border-white/10 pb-5 sm:grid-cols-2 xl:grid-cols-4">{[["Muestras evaluadas", `${s.evaluated} / ${s.total}`], ["Muestras OK + no imputables", s.okSamples], ["Calidad inicial", claroPercent(report.initial.quality)], ["Calidad final", claroPercent(report.final.quality)]].map(([label, value]) => <div key={String(label)}><dt className="text-xs text-slate-400">{label}</dt><dd className={`mt-2 text-xl font-semibold tabular-nums ${label === "Calidad inicial" ? claroQualityColor(report.initial.quality) : label === "Calidad final" ? claroQualityColor(report.final.quality) : ""}`}>{value}</dd></div>)}</dl>
      <section className="border-b border-white/10 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Evolución mensual</h2>
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-teal-400" checked={comparePrevious} onChange={e => setComparePrevious(e.target.checked)} />
              Comparar con el año anterior
            </label>
            <button className={command} disabled={busy || !latest?.month} onClick={() => { if (!latest?.month) return; const date = new Date(latest.month + "-01T00:00:00Z"); date.setUTCMonth(date.getUTCMonth() - 11); void load({ ...applied, fromDate: date.toISOString().slice(0, 10), toDate: applied.toDate }); }}>Últimos 12 meses</button>
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-400">{applied.fromDate} / {applied.toDate} · Meta 96% · Los meses sin muestra no se unen.</p>
        {comparePrevious && <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm" aria-label="Leyenda de comparación anual">
          <span className="inline-flex items-center gap-2"><span className="w-7 border-t-2 border-teal-400" />Período seleccionado</span>
          <span className="inline-flex items-center gap-2 text-blue-300"><span className="w-7 border-t-2 border-dashed border-blue-400" />Año anterior{previous ? ` · ${previous.filters.fromDate} / ${previous.filters.toDate}` : ""}</span>
        </div>}
        {comparingBusy && <p role="status" className="mt-3 text-sm text-slate-400">Consultando el año anterior...</p>}
        {comparePrevious && comparisonError && <p role="alert" className="mt-3 text-sm text-rose-200">{comparisonError} <button className={command} onClick={() => setComparisonRetry(n => n + 1)}>Reintentar comparación</button></p>}
        {previous && !previous.monthly.some(m => m.quality != null) && <p role="status" className="mt-3 text-sm text-slate-400">Sin muestras evaluadas en el año anterior para los filtros aplicados.</p>}
        <ClaroMonthlyChart months={report.monthly} previousMonths={previous?.monthly} fromDate={applied.fromDate} toDate={applied.toDate} />
      </section>
      <section><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Resultados agrupados</h2><select aria-label="Agrupar resultados" className={`${input} max-w-56`} value={group} onChange={e => setGroup(e.target.value)}>{[["byRegion", "Región"], ["bySupervisor", "Supervisor"], ["byTechnician", "Técnico"], ["byProcess", "Proceso"], ["byProject", "Proyecto"], ["byProduct", "Producto"]].map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></div><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-y border-white/10 text-xs text-slate-400"><tr>{["Grupo", "Muestras", "Muestras OK", "Críticas", "No críticas", "Pendientes", "Calidad ponderada", "Muestras OK %", "Muestras en Flupy Time %"].map(label => <th key={label} className="whitespace-nowrap p-3 font-medium">{label}</th>)}</tr></thead><tbody>{grouped.map(row => <tr key={row.id} className="border-b border-white/5"><td className="min-w-44 p-3">{claroProject[row.name] || row.name}{["bySupervisor", "byTechnician"].includes(group) && <div className="text-xs text-slate-500">{row.id}</div>}</td>{[row.total, row.okSamples, row.critical, row.nonCritical, row.pending].map((value, i) => <td className="p-3 tabular-nums" key={i}>{value}</td>)}<td className={`whitespace-nowrap p-3 tabular-nums ${claroQualityColor(row.quality)}`}>{claroPercent(row.quality)}<div className="text-xs">{claroGoal(row.quality)}</div></td><td className="p-3 tabular-nums text-slate-400">{claroPercent(row.okPercent)}</td><td className="whitespace-nowrap p-3 tabular-nums text-sky-200"><span>{claroFlupyCoverage(row).label}</span>{claroFlupyCoverage(row).count && <div className="text-xs text-slate-400">{claroFlupyCoverage(row).count}</div>}</td></tr>)}</tbody></table></div><p className="mt-3 text-xs text-slate-400">Muestras en Flupy Time: muestras cuya orden madre tiene al menos una foto registrada por el mismo técnico, divididas entre todas las muestras del grupo. No equivale a orden completa ni incluye QR Online/Offline.</p></section>
      <section><h2 className="mb-2 font-semibold">Muestras · {report.rows.length}</h2><p className="mb-4 text-xs text-slate-400">El resultado corresponde a la orden hija. Flupy Time y los QR se buscan por orden madre, sin limitar la fecha operativa. Las fotos son registros guardados, no una verificación del archivo.{report.comparisonScope === "AUTHORIZED" ? " Búsqueda limitada a su alcance autorizado." : ""}</p><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-y border-white/10 text-xs text-slate-400"><tr>{["Fecha Mes", "Orden hija / Id", "Orden madre (cruce)", "Distrito", "Técnico", "Supervisor", "Proceso / proyecto", "Inicial", "Final", "Flupy Time", "QR Online", "QR Offline", "Detalle"].map(label => <th className="whitespace-nowrap p-3 font-medium" key={label}>{label}</th>)}</tr></thead><tbody>{report.rows.slice(page * 25, (page + 1) * 25).map(row => <tr key={row.id} className="border-b border-white/5"><td className="whitespace-nowrap p-3 text-slate-400">{row.sampleDate}</td><td className="p-3 text-teal-200">{row.childOrder}<div className="text-xs text-slate-500">{row.sourceId}</div></td><td className="p-3">{row.motherOrder || 'Sin orden madre'}</td><td className="p-3">{row.district}</td><td className="min-w-40 p-3">{row.technicianName}<div className="text-xs text-slate-500">{row.technicianCard}</div></td><td className="min-w-40 p-3 text-slate-400">{row.supervisorName}<div className="text-xs">{row.supervisorCard}</div></td><td className="p-3">{row.process}<div className="text-xs text-slate-500">{claroProject[row.project]}</div></td><td className={`whitespace-nowrap p-3 ${stateColor[row.initialState]}`}>{claroState[row.initialState]}</td><td className={`whitespace-nowrap p-3 ${stateColor[row.finalState || "PENDING"]}`}>{claroState[row.finalState || "PENDING"]}</td><td className="p-3"><ClaroOrderMatch missingMother={!row.motherOrder} match={row.comparison?.flupy} /></td><td className="p-3"><ClaroOrderMatch missingMother={!row.motherOrder} match={row.comparison?.online} /></td><td className="p-3"><ClaroOrderMatch missingMother={!row.motherOrder} match={row.comparison?.offline} /></td><td className="p-3"><button className={command} title="Ver auditoría" aria-label={`Ver auditoría ${row.sourceId}`} onClick={() => void openDetail(row.id)}><Eye size={17} /></button></td></tr>)}</tbody></table></div>{!report.rows.length && <p className="py-8 text-center text-slate-400">Sin muestras para los filtros aplicados.</p>}<div className="mt-4 flex justify-end gap-3"><button className={command} aria-label="Página anterior" title="Página anterior" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></button><span className="self-center text-xs text-slate-400">{page + 1} / {pages}</span><button className={command} aria-label="Página siguiente" title="Página siguiente" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}><ChevronRight size={16} /></button></div></section>
      <details className="border-t border-white/10 pt-4"><summary className="cursor-pointer text-sm text-slate-400">Cálculo y fecha de las muestras</summary><p className="mt-3 text-xs leading-6 text-slate-400">{report.formula}</p><p className="text-xs leading-6 text-slate-400">{report.dateBasis}</p></details>
    </>}
    {importOpen && <Modal title="Importar auditoría de Claro" close={closeImport}><div className="space-y-5"><input ref={fileInput} type="file" accept=".xlsx" aria-label="Archivo de auditoría" disabled={importing} onChange={e => { const file = e.target.files?.[0]; if (file) void choose(file); }} className="hidden" /><button className={command} disabled={importing} onClick={() => fileInput.current?.click()}><Upload size={16} />Seleccionar Excel</button>{payload && <p className="break-words text-sm text-slate-400">{payload.sourceFilename}</p>}{importing && <p role="status" className="text-sm text-sky-200">Procesando archivo...</p>}{importError && <p role="alert" className="text-sm text-rose-200">{importError}</p>}{preview && <><dl className="grid gap-4 border-y border-white/10 py-4 sm:grid-cols-3">{[["Filas válidas", preview.validRows], ["Nuevas", preview.inserted], ["Actualizaciones", preview.updated], ["Sin cambios", preview.unchanged], ["Fuera de región / empresa", preview.outsideRegion + preview.outsideCompany], ["Duplicadas", preview.duplicates]].map(([label, value]) => <div key={String(label)}><dt className="text-xs text-slate-400">{label}</dt><dd className="mt-1 text-xl font-semibold">{value}</dd></div>)}</dl>{preview.errorCount > 0 && <div className="text-sm text-rose-200"><p>{preview.errorCount} filas con errores. No se guardará una importación parcial.</p><ul className="mt-2 space-y-1">{preview.errors.map((err, i) => <li key={i}>Fila {err.row}: {err.message}</li>)}</ul></div>}<div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="text-slate-400"><tr>{["Id", "Orden", "Fecha Mes", "Región", "Técnico", "Final"].map(label => <th className="p-2" key={label}>{label}</th>)}</tr></thead><tbody>{preview.preview.map(row => <tr key={row.sourceId} className="border-t border-white/5"><td className="p-2">{row.sourceId}</td><td className="p-2">{row.order}</td><td className="whitespace-nowrap p-2">{row.sampleDate}</td><td className="p-2">{row.region}</td><td className="p-2">{row.technicianName}</td><td className="p-2">{claroState[row.finalState || "PENDING"]}</td></tr>)}</tbody></table></div><div className="flex justify-end gap-3"><button className={command} disabled={importing} onClick={closeImport}>Cancelar</button><button className={`${command} bg-teal-400 text-slate-950 hover:bg-teal-300`} disabled={importing || !preview.canImport} onClick={() => void confirmImport()}>Confirmar importación</button></div></>}</div></Modal>}
    {detailOpen && <Modal title={detail ? `Auditoría ${detail.sourceId} · Orden hija ${detail.childOrder}` : "Auditoría"} close={closeDetail}>{detailError ? <p role="alert" className="text-sm text-rose-200">{detailError}</p> : !detail ? <p className="text-sm text-slate-400">Consultando muestra...</p> : <div className="space-y-5"><p className="text-sm text-slate-400">Fecha Mes: {detail.sampleDate} · {detail.district} · {detail.technicianName}</p><ClaroOrderComparison comparison={detail.comparison} motherOrder={detail.motherOrder} /><dl className="grid gap-4 sm:grid-cols-2">{Object.entries(detail.raw).map(([key, value]) => <div key={key} className="min-w-0 border-b border-white/5 pb-3"><dt className="text-xs text-slate-500">{key}</dt><dd className="mt-1 whitespace-pre-line break-words text-sm text-slate-200">{value == null || value === "" ? "Sin dato" : String(value)}</dd></div>)}</dl><h3 className="font-semibold">Historial de importaciones</h3><ul className="space-y-2 text-xs text-slate-400">{detail.history.map((h, i) => <li key={i}>{h.filename} · {h.changedBy} · {String(h.changedAt)}</li>)}</ul></div>}</Modal>}
  </div>;
}
