"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Eye, RefreshCw, SlidersHorizontal } from "lucide-react";
import { CalendarDateField } from "@/components/CalendarDateField";
import { OperationAlerts } from "./OperationAlerts";
import { QualityLightbox, type LightboxPhoto } from "@/components/QualityLightbox";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/AuthProvider";
import { apiFetch } from "@/lib/api";
import { defaults, display, percent, selectOperations, today, type Operations } from "@/lib/operations";

type Tab = "attendance" | "orders" | "quality";
type Gallery = { id: string; orderId: string; photos: LightboxPhoto[]; index: number };
const input = "mt-1.5 block h-11 w-full min-w-0 rounded-lg border border-white/15 bg-[#090f19] px-3 text-sm text-white focus:border-teal-400";
const action = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-white/15 px-3 text-sm hover:bg-white/10 disabled:opacity-40";
const pageSize = 40;

function Select({ label, value, items, all, onChange }: {
  label: string; value: string; items: string[][]; all: string; onChange: (v: string) => void;
}) {
  return <label className="block min-w-0 text-xs font-medium text-slate-400">{label}
    <select className={input} value={value} onChange={e => onChange(e.target.value)}>
      <option value="">{all}</option>
      {items.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
    </select>
  </label>;
}

async function download(headers: string[], records: string[][], name: string) {
  const { Workbook } = await import("exceljs");
  const book = new Workbook();
  const sheet = book.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.addRow(headers);
  sheet.addRows(records);
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF135C64" } };
  sheet.columns.forEach((column, i) => { column.width = i === 1 || i === 2 ? 38 : 23; });
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
  const url = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]));
  const a = document.createElement("a");
  a.href = url;
  a.download = name + ".xlsx";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export default function OperationsPage() {
  const { locale, t } = useI18n();
  const { token } = useAuth();
  const tr = (es: string, en: string) => locale === "es" ? es : en;
  const [tab, setTab] = useState<Tab>("attendance");
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [request, setRequest] = useState({ from, to });
  const [filters, setFilters] = useState(defaults);
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState(true);
  const [data, setData] = useState<Operations | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [gallery, setGallery] = useState<Gallery | null>(null);
  const dirty = from !== request.from || to !== request.to;
  const badRange = !from || !to || from > to || Date.parse(to) - Date.parse(from) >= 93 * 86400000;
  const result = useMemo(() => data && selectOperations(data, filters), [data, filters]);
  const tabs = { attendance: t("navAttendance"), orders: tr("Seguimiento de órdenes", "Order tracking"), quality: tr("Errores de calidad", "Quality errors") };
  const status = { ON_TIME: t("onTime"), LATE: t("late"), ABSENT: tr("No ponchó", "No check-in"), MOVEMENT: t("attendanceMovements") };
  const all = tr("Todos", "All");
  const work = tr("Número de trabajo", "Work number");
  const supervisor = "Supervisor";
  const region = tr("Región", "Region");
  const common = [tr("Tarjeta", "Card"), tr("Técnico", "Technician"), supervisor, region, tr("Fecha", "Date")];
  const inFlupy = tr("En Flupy", "In Flupy");
  const pending = tr("Sin subir", "Not uploaded");
  const process = tr("Proceso", "Process");
  const eventName = (event: string) => {
    const label = t("event" + event);
    return !event ? "—" : label === "event" + event ? event : label;
  };

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ fromDate: request.from, toDate: request.to });
    apiFetch<Operations>("/admin/operations?" + params, { token, signal: controller.signal })
      .then(snapshot => {
        if (controller.signal.aborted) return;
        setData(snapshot);
        setFilters(prev => {
          const next = { ...prev };
          if (!snapshot.people.some(p => p.region.toUpperCase() === next.region)) next.region = "";
          if (next.supervisor && !selectOperations(snapshot, next).supervisors.some(([id]) => id === next.supervisor)) next.supervisor = "";
          if (next.technician && !selectOperations(snapshot, next).technicians.some(([id]) => id === next.technician)) next.technician = "";
          if (next.process && !selectOperations(snapshot, next).processes.some(([id]) => id === next.process)) next.process = "";
          return next;
        });
      })
      .catch(e => { if (!controller.signal.aborted) setError(e.message || t("errorLoad")); });
    return () => controller.abort();
  }, [token, request, t]);

  function refresh(start = from, end = to) {
    setError(""); setNotice(""); setData(null); setPage(0);
    setRequest({ from: start, to: end });
  }

  function change(patch: Partial<typeof defaults>) {
    setFilters(prev => ({ ...prev, ...patch }));
    setPage(0);
  }

  async function review(id: string) {
    setBusy(true); setNotice("");
    try {
      const detail = await apiFetch<Gallery & { customerMobile?: string }>(`/admin/quality/${encodeURIComponent(id)}`, { token });
      const photos = detail.photos.filter(p => p.photoUrl).map(p => ({ ...p, customerMobile: detail.customerMobile }));
      if (!photos.length) setNotice(t("qualityNoPhotos"));
      else setGallery({ ...detail, photos, index: Math.max(0, photos.findIndex(p => p.inspectorDecision === "ERROR")) });
    } catch { setNotice(t("errorLoad")); }
    finally { setBusy(false); }
  }

  function content(d: Operations, r: NonNullable<typeof result>) {
    const present = r.onTime + r.late;
    const stats: [string, string | number][] = tab === "attendance" ? filters.attendance === "MOVEMENT"
      ? [[t("attendanceMovements"), r.attendance.length]] : [
        [tr("Ponches", "Check-ins"), present], [status.ON_TIME, r.onTime], [status.LATE, r.late],
        [status.ABSENT, r.absent], [tr("Puntualidad", "Punctuality"), percent(r.onTime, present)]
      ] : tab === "orders" ? [
        [tr("Producción", "Production"), r.orders.length], [inFlupy, r.uploaded],
        [pending, r.orders.length - r.uploaded], [inFlupy + " %", percent(r.uploaded, r.orders.length)]
      ] : [[tr("Total de errores", "Total errors"), r.errors.length], [tr("Supervisores", "Supervisors"), r.summary.length]];
    const headers = tab === "attendance" ? [...common, t("eventType"), tr("Hora", "Time"), t("status")]
      : tab === "orders" ? [work, ...common, process, t("status")] : [tr("Orden", "Order"), ...common];
    function base(row: { person: number; day: string }) {
      const p = d.people[row.person];
      return [p.code, p.name, display(p.supervisor, p.supervisorCode), p.region, row.day];
    }
    const records = tab === "attendance" ? r.attendance : tab === "orders" ? r.orders : r.errors;
    function cells(row: typeof records[number]) {
      if ("event" in row) return [...base(row), eventName(row.event), row.time, status[row.status]];
      if ("uploaded" in row) return [row.number, ...base(row), row.process, row.uploaded ? inFlupy : pending];
      return [row.number, ...base(row)];
    }
    const pages = Math.max(1, Math.ceil(records.length / pageSize));
    const start = page * pageSize;
    return <>
      <div className="flex flex-wrap items-end gap-3">
        {tab === "attendance" ? <div className="w-full sm:w-56">
          <Select label={t("status")} all={t("attendanceStatusAll")} items={[[ "DAILY", tr("Resumen diario", "Daily summary") ], ...Object.entries(status)]}
            value={filters.attendance} onChange={attendance => change({ attendance })} />
        </div> : <>
          {tab === "orders" && <>
            <div className="w-full sm:w-48"><Select label={t("status")} all={all} items={[["YES", inFlupy], ["NO", pending]]}
              value={filters.match} onChange={match => change({ match })} /></div>
            <div className="w-full sm:w-52"><Select label={process} all={all} items={r.processes}
              value={filters.process} onChange={value => change({ process: value })} /></div>
          </>}
          <label className="w-full text-xs text-slate-400 sm:w-52">{work}
            <input type="search" className={input} value={tab === "orders" ? filters.order : filters.quality}
              onChange={e => change(tab === "orders" ? { order: e.target.value } : { quality: e.target.value })} />
          </label>
        </>}
        <div className="flex flex-wrap gap-2 sm:ml-auto">
        <OperationAlerts tab={tab} filters={filters} fromDate={request.from} toDate={request.to}
          count={tab === "attendance" ? r.late : tab === "orders" ? r.orders.length - r.uploaded : r.errors.length}/>
        <button className={action} disabled={busy || !records.length} onClick={async () => {
          setBusy(true); setNotice("");
          try { await download(headers, records.map(cells), tabs[tab]); }
          catch { setNotice(tr("No se pudo exportar el informe.", "Export failed.")); }
          finally { setBusy(false); }
        }}><Download size={16}/>{t("attendanceExportExcel")}</button>
        </div>
      </div>
      <dl className="flex flex-wrap gap-x-5 gap-y-4 border-y border-white/10 py-4">
        {stats.map(([title, value]) => <div className="min-w-28 flex-1" key={title}>
          <dt className="text-xs text-slate-400">{title}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums text-teal-200">{value}</dd>
        </div>)}
      </dl>
      {tab === "quality" && r.summary.length > 0 && <section>
        <h2 className="mb-2 text-sm font-semibold">{tr("Errores por supervisor", "Errors by supervisor")}</h2>
        <dl className="grid max-h-52 gap-x-8 overflow-auto sm:grid-cols-2">
          {r.summary.map(s => <div key={s.name} className="flex justify-between gap-3 border-b border-white/10 py-2 text-sm">
            <dt className="break-words text-slate-300">{s.name}</dt><dd className="font-semibold text-rose-300">{s.total}</dd>
          </div>)}
        </dl>
      </section>}
      {notice && <p role="alert" className="text-amber-300">{notice}</p>}
      {!records.length ? <p className="py-6 text-center text-slate-400">{tr("Sin registros para estos filtros.", "No matching records.")}</p> :
        <div className="overflow-x-auto">
          <table className="block w-full text-left text-sm xl:table">
            <thead className="hidden text-xs text-slate-400 xl:table-header-group"><tr>
              {headers.map(h => <th className="px-2 py-3" key={h}>{h}</th>)}
              {tab === "quality" && <th aria-label={tr("Revisar", "Review")} />}
            </tr></thead>
            <tbody className="block xl:table-row-group">
              {records.slice(start, start + pageSize).map((row, index) => <tr key={index}
                className="mb-4 block rounded-lg border border-white/10 p-2 hover:bg-white/[0.03] xl:table-row xl:border-x-0">
                {cells(row).map((value, i) => <td key={headers[i]} className="flex justify-between gap-3 px-2 py-1.5 text-right xl:table-cell xl:py-3 xl:text-left">
                  <span className="text-slate-400 xl:hidden">{headers[i]}</span>
                  <span className={"min-w-0 break-words " + (headers[i] !== t("status") ? "" :
                    [pending, status.ABSENT].includes(value) ? "text-rose-300" : value === status.LATE ? "text-amber-300" : "text-teal-200")}>{value || "—"}</span>
                </td>)}
                {"id" in row && <td className="block p-2 xl:table-cell">
                  <button className="inline-flex min-h-10 items-center gap-2 text-teal-300" disabled={busy} onClick={() => review(row.id)}>
                    <Eye size={16}/>{tr("Revisar", "Review")}
                  </button>
                </td>}
              </tr>)}
            </tbody>
          </table>
        </div>}
      {!!records.length && <div className="flex items-center justify-end gap-3 text-sm text-slate-300">
        {start + 1}–{Math.min(start + pageSize, records.length)} / {records.length}
        <button className={action} aria-label={tr("Anterior", "Previous")} disabled={!page} onClick={() => setPage(page - 1)}><ChevronLeft size={16}/></button>
        <button className={action} aria-label={tr("Siguiente", "Next")} disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}><ChevronRight size={16}/></button>
      </div>}
    </>;
  }

  return <div className="min-w-0 space-y-5">
    <div className="flex items-center justify-between gap-2">
      <h1 className="text-xl font-semibold sm:text-2xl">{t("navOperations")}</h1>
      <button className={action} title={tr("Actualizar", "Refresh")} aria-label={tr("Actualizar", "Refresh")}
        disabled={badRange} onClick={() => refresh()}><RefreshCw size={17}/></button>
    </div>
    {data?.region && <p className="text-sm text-amber-200">{tr("Región asignada", "Assigned region")}: {data.region}</p>}
    <button className="flex min-h-10 w-full items-center gap-2 text-left text-sm text-teal-200 sm:hidden"
      aria-controls="operation-filters" aria-expanded={expanded || dirty} disabled={dirty} onClick={() => setExpanded(!expanded)}>
      <SlidersHorizontal size={16}/>{tr("Filtros", "Filters")}
      <span className="ml-auto text-xs text-slate-300">{from === to ? from : from + " / " + to}</span>
    </button>
    <form id="operation-filters" className={(expanded || dirty ? "grid" : "hidden") + " items-end gap-3 sm:grid sm:grid-cols-2 xl:grid-cols-3"}
      onSubmit={e => { e.preventDefault(); if (!badRange) { refresh(); setExpanded(false); } }}>
      <CalendarDateField id="ops-from" label={tr("Desde", "From")} openLabel={t("openCalendar")} value={from} onChange={setFrom}/>
      <CalendarDateField id="ops-to" label={tr("Hasta", "To")} openLabel={t("openCalendar")} value={to} onChange={setTo}/>
      <Select label={region} value={filters.region} items={result?.regions ?? []} all={tr("Todas las autorizadas", "All authorized")}
        onChange={region => change({ region, supervisor: "", technician: "", process: "" })}/>
      <Select label={supervisor} value={filters.supervisor} items={result?.supervisors ?? []} all={all}
        onChange={supervisor => change({ supervisor, technician: "", process: "" })}/>
      <Select label={common[1]} value={filters.technician} items={result?.technicians ?? []} all={all}
        onChange={technician => change({ technician, process: "" })}/>
      <div className="flex flex-wrap gap-2">
        <button disabled={badRange} className="min-h-11 rounded-lg bg-teal-400 px-3 text-sm font-semibold text-slate-950 disabled:opacity-50">{t("attendanceApplyFilters")}</button>
        <button type="button" className={action} onClick={() => {
          const day = today();
          setFrom(day); setTo(day); setFilters(defaults); refresh(day, day);
        }}>{t("attendanceClearFilters")}</button>
      </div>
    </form>
    <div className="flex items-stretch border-b border-white/15" role="group" aria-label={t("navOperations")}>
      {(Object.keys(tabs) as Tab[]).map(id => <button key={id} aria-pressed={tab === id}
        className={"min-w-0 flex-1 border-b-2 px-1 py-3 text-xs font-semibold sm:flex-none sm:px-4 sm:text-sm " +
          (id === tab ? "border-teal-400 text-teal-200" : "border-transparent text-slate-400 hover:text-white")}
        onClick={() => { setPage(0); setNotice(""); setTab(id); }}>{tabs[id]}</button>)}
    </div>
    {badRange ? <p role="alert">{tr("Seleccione un rango válido de hasta 93 días.", "Select a valid range of up to 93 days.")}</p>
      : dirty ? <p>{tr("Aplica los filtros para consultar las nuevas fechas.", "Apply filters to load these dates.")}</p>
      : error ? <div role="alert" className="space-x-3 text-rose-300">{error} <button className={action} onClick={() => refresh()}>{t("retry")}</button></div>
      : data && result ? content(data, result) : <p role="status">{tr("Cargando…", "Loading…")}</p>}
    {gallery && <QualityLightbox open qualityId={gallery.id} orderId={gallery.orderId} photos={gallery.photos}
      token={token} index={gallery.index} onIndexChange={index => setGallery({ ...gallery, index })}
      onClose={() => setGallery(null)} readOnly onPhotoDecision={async () => false}/>}
  </div>;
}
