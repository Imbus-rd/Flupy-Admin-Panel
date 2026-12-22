"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, ChevronDown, ChevronLeft, ChevronRight, ListChecks, Mail, Send, X } from "lucide-react";
import { useAuth } from "@/lib/AuthProvider";
import { useI18n } from "@/lib/i18n";
import { apiFetch } from "@/lib/api";
import type { defaults } from "@/lib/operations";

type Request = {
  tab: "attendance" | "orders" | "quality";
  filters: typeof defaults;
  fromDate: string;
  toDate: string;
  count: number;
};
type Issue = {
  status: "SKIPPED" | "FAILED";
  reason: string;
  channel: "push" | "email";
  recipient: "employee" | "supervisor" | "copy" | "channel";
  records: { employee: string; supervisor: string; day: string; region: string; number?: string; time?: string }[];
};
type Preview = {
  id?: string;
  count: number;
  email: number;
  push: number;
  omissions: Record<string, number>;
  issues?: Issue[];
  SENT: number;
  SKIPPED: number;
  FAILED: number;
  running: boolean;
  interrupted?: boolean;
};
const endpoint = "/admin/operations/notifications";
const button = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-white/15 px-3 text-sm hover:bg-white/10 disabled:opacity-40";

function DeliveryIssues({ issues }: { issues: Issue[] }) {
  const { locale } = useI18n();
  const tr = (es: string, en: string) => locale === "es" ? es : en;
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const recipients = {
    employee: tr("Técnico", "Technician"), supervisor: "Supervisor",
    copy: tr("Copia adicional", "Additional recipient"), channel: tr("Configuración", "Settings"),
  };
  const query = search.trim().toLowerCase();
  const rows = open ? issues.flatMap(issue => issue.records.map(record => ({ issue, record })))
    .filter(({ issue, record }) => !query || [issue.reason, record.employee, record.supervisor, record.region,
      record.day, record.number].join(" ").toLowerCase().includes(query)) : [];
  const size = 5;
  const start = page * size;
  return <section className="mt-3 border-y border-white/10">
    <button type="button" aria-expanded={open} aria-controls="delivery-issues"
      onClick={() => setOpen(!open)} className="flex min-h-11 w-full items-center justify-between gap-2 text-left font-medium text-teal-200">
      {open ? tr("Ocultar detalles", "Hide details") : tr("Ver detalles", "View details")} ({issues.length})
      <ChevronDown size={18} className={open ? "rotate-180" : ""}/>
    </button>
    <div id="delivery-issues" hidden={!open}>
      {issues.reduce((n, i) => n + i.records.length, 0) > size && <input type="search"
        className="mb-2 h-10 w-full rounded-lg border border-white/20 bg-black/25 px-3 text-sm"
        value={search} onChange={e => { setSearch(e.target.value); setPage(0); }}
        aria-label={tr("Buscar en detalles", "Search details")} placeholder={tr("Tarjeta, nombre, OT o motivo", "Card, name, order or reason")}/>}
      <ul className="divide-y divide-white/10">
        {rows.slice(start, start + size).map(({ issue, record }, index) => <li key={start + index} className="space-y-1 py-3 [overflow-wrap:anywhere]">
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-300">
            {issue.channel === "push" ? <Bell size={14}/> : <Mail size={14}/>}
            {issue.channel === "push" ? "Push" : tr("Correo", "Email")} · {recipients[issue.recipient]}
            <span className={issue.status === "FAILED" ? "ml-auto text-rose-300" : "ml-auto text-amber-200"}>
              {issue.status === "FAILED" ? tr("Fallido", "Failed") : tr("Omitido", "Skipped")}
            </span>
          </div>
          <p className="font-semibold text-white">{issue.reason}</p>
          <p><span className="text-slate-400">{tr("Empleado", "Employee")}: </span>{record.employee}</p>
          <p><span className="text-slate-400">Supervisor: </span>{record.supervisor || tr("Sin asignar", "Unassigned")}</p>
          <p className="text-xs text-slate-300">
            {[record.number && "OT " + record.number, record.region, record.day, record.time].filter(Boolean).join(" · ")}
          </p>
        </li>)}
      </ul>
      {!rows.length && <p className="pb-3 text-slate-400">{tr("Sin coincidencias", "No matches")}</p>}
      {rows.length > size && <div className="flex items-center justify-end gap-2 pb-3 text-xs">
        {start + 1}–{Math.min(start + size, rows.length)} / {rows.length}
        <button className={button} disabled={!page} aria-label={tr("Anteriores", "Previous")} onClick={() => setPage(page - 1)}><ChevronLeft size={16}/></button>
        <button className={button} disabled={start + size >= rows.length} aria-label={tr("Siguientes", "Next")} onClick={() => setPage(page + 1)}><ChevronRight size={16}/></button>
      </div>}
    </div>
  </section>;
}

export function OperationAlerts({ count, ...input }: Request) {
  const { token } = useAuth();
  const { locale } = useI18n();
  const tr = (es: string, en: string) => locale === "es" ? es : en;
  const dialog = useRef<HTMLDialogElement>(null);
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [started, setStarted] = useState(false);
  const [batch, setBatch] = useState(input);
  const { tab, fromDate, toDate } = batch;
  const tracking = started && !!preview?.running && !error;
  const titles = {
    attendance: tr("Notificar tardanzas", "Notify late arrivals"),
    orders: tr("Notificar órdenes pendientes", "Notify missing orders"),
    quality: tr("Notificar errores", "Notify quality errors"),
  };
  const details = {
    attendance: tr("Listado de llegadas tardías por supervisor y copias regionales configuradas.",
      "Late arrivals by supervisor and configured regional copies."),
    orders: tr("Un push por orden sin AutoQR al técnico y un listado de pendientes por supervisor.",
      "One push per missing AutoQR to the technician and a list of missing orders per supervisor."),
    quality: tr("Un correo por orden con error al supervisor del técnico.",
      "One email per order with errors to the technician's supervisor."),
  };

  useEffect(() => {
    if (!preview?.running || !preview.id || error) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const result = await apiFetch<Preview>(endpoint + "/" + preview.id, { token, signal: controller.signal });
        setPreview(result);
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error).message);
      }
    }, 1500);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [preview, error, token]);

  async function submit(send: boolean) {
    if (busy || (send && (!preview?.id || started))) return;
    setBusy(true);
    setError("");
    if (!send) {
      setBatch(input);
      setStarted(false);
      setPreview(undefined);
      dialog.current?.showModal();
    } else setStarted(true);
    try {
      const url = send ? endpoint + "/" + preview?.id + "/send" : endpoint + "/preview";
      setPreview(await apiFetch<Preview>(url, { token, method: "POST", body: JSON.stringify(send ? { confirm: true } : input) }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button className={button + " border-teal-400/40 text-teal-200"} disabled={(!count && !tracking) || busy}
      onClick={() => tracking ? dialog.current?.showModal() : submit(false)}>
      <Send size={16}/>{tracking ? tr("Ver progreso", "View progress") : titles[input.tab]}
    </button>
    {started && !busy && !tracking && !!preview?.issues?.length && <button className={button}
      onClick={() => dialog.current?.showModal()} title={tr("Último envío", "Last batch")}
      aria-label={tr("Ver último envío", "View last batch")}><ListChecks size={17}/></button>}
    <dialog ref={dialog} aria-labelledby="alert-title" onCancel={e => { if (busy) e.preventDefault(); }}
      className="m-auto max-h-[90dvh] w-[min(94vw,490px)] overflow-y-auto rounded-lg border border-white/15 bg-[#0c131e] p-5 text-sm text-slate-200 backdrop:bg-black/75">
      <header className="flex items-center justify-between gap-2">
        <h2 id="alert-title" className="text-lg font-semibold">{titles[tab]}</h2>
        <button className={button} disabled={busy} onClick={() => dialog.current?.close()} aria-label={tr("Cerrar", "Close")}><X size={16}/></button>
      </header>
      <p className="mt-2 text-slate-400">{fromDate}{fromDate !== toDate && " / " + toDate}</p>
      <p className="my-4">{details[tab]}</p>
      {preview && <>
        <dl className="flex flex-wrap justify-between gap-3 border-y border-white/10 py-4">
          {[[tr("Registros", "Records"), preview.count], [tr("Correos", "Emails"), preview.email], ["Push", preview.push]].map(([label, n], i) =>
            <div key={label}><dt className="flex items-center gap-1 text-slate-300">
              {i === 1 && <Mail size={15}/>}{i === 2 && <Bell size={15}/>}{label}
            </dt><dd className="text-xl font-semibold text-teal-200">{n}</dd></div>)}
        </dl>
        {!started && preview.count !== count && <p className="mt-3 text-amber-300">{tr("Cambió la cantidad de registros. Actualice la página antes de enviar.", "The count changed. Refresh before sending.")}</p>}
        {Object.entries(preview.omissions).map(([reason, n]) => <p key={reason} className="mt-2 text-amber-200">{reason}: {n}</p>)}
        {started && !busy && !error && <div role="status" className="mt-4 space-y-2">
          <strong>{preview.interrupted ? tr("Envío interrumpido", "Interrupted") : preview.running ? tr("Enviando…", "Sending…") : tr("Envío finalizado", "Finished")}</strong>
          <p>{tr("Enviados", "Sent")}: {preview.SENT} · {tr("Omitidos", "Skipped")}: {preview.SKIPPED} · {tr("Fallidos", "Failed")}: {preview.FAILED}</p>
        </div>}
        {!!preview.issues?.length && <DeliveryIssues key={started ? "result" : "preview"} issues={preview.issues}/>}
      </>}
      {error && <p role="alert" className="mt-3 text-rose-300">{error}
        {started && tr(" Verifique el historial de Notificaciones antes de repetir el envío.", " Check notification history before resending.")}</p>}
      {busy && <p role="status" className="mt-3">{tr("Procesando…", "Processing…")}</p>}
      <footer className="mt-5 flex flex-wrap justify-end gap-2">
        <button className={button} disabled={busy} onClick={() => dialog.current?.close()}>
          {started || error ? tr("Cerrar", "Close") : tr("Cancelar", "Cancel")}
        </button>
        {!started && preview?.id && !error && <button className={button + " bg-teal-400 font-semibold text-slate-950 hover:bg-teal-300"}
          disabled={busy || preview.count !== count} onClick={() => submit(true)}><Send size={16}/>{tr("Confirmar envío", "Confirm send")}</button>}
      </footer>
    </dialog>
  </>;
}
