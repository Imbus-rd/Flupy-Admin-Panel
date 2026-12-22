"use client";

import { useEffect, useRef, useState } from "react";
import {
  Bell,
  Mail,
  History,
  SlidersHorizontal,
  Settings2,
  X,
  RotateCcw,
  RefreshCw,
  LockKeyhole,
  Search,
  Check,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/AuthProvider";
import { useI18n } from "@/lib/i18n";

type Rule = { email: boolean; push: boolean; sources: string[]; ids: string[]; external: string[] };
type EventRow = {
  channel?: "email" | "push";
  key: string;
  name: string;
  options: string[];
  rule: Rule;
  locked: boolean;
  custom: boolean;
  inherited: boolean;
  hidden: number;
};
type Config = {
  region: string;
  restricted: boolean;
  regions: string[];
  items: EventRow[];
  employees: { id: string; name: string; card: string; mail: boolean; device: boolean }[];
};
type Entry = {
  cursorId: string;
  sentAt: string;
  eventKey: string;
  region: string;
  channel: string;
  recipient: string;
  referenceNo: string;
  status: string;
  reason: string;
};
const base = "/admin/notifications";
const field =
  "min-w-0 w-full h-10 rounded-lg border border-white/15 bg-[#090e16] px-3 text-sm text-white focus:border-teal-400";
const btn =
  "inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-white/15 px-3 text-sm font-medium text-slate-200 hover:bg-white/10 disabled:opacity-50";
const primary =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-teal-400 px-4 text-sm font-semibold text-slate-950 hover:bg-teal-300 disabled:opacity-50";
const english: Record<string, string> = {
  OPS_ERROR: "Tracking · Quality error per order",
  OPS_AUTOQR: "Tracking · Missing AutoQR",
  OPS_MISSING: "Tracking · Missing orders summary",
  OPS_LATE: "Tracking · Late arrivals report",
  LATE: "Late arrival",
  REMINDER: "Workday reminder",
  CLOSED: "Automatic workday closure",
  DISPATCH: "Inspection assignment",
  OFFLINE: "Offline QR · Photo errors",
  VEHICLE: "Online QR · Vehicle",
  TOOLS: "Online QR · Missing tools",
  UNIFORM: "Online QR · Professional appearance",
  MATERIALS: "Online QR · Materials",
  QUALITY_ERROR: "Quality · Inspector error",
  QUALITY_COMPLETE: "Quality · Order completed",
  APPROVED: "Photo approved",
  REJECTED: "Photo rejected",
  ROUTE: "New support route",
  RESET: "Password recovery",
};
function useLabels() {
  const { locale } = useI18n();
  const tr = (es: string, en: string) => (locale === "es" ? es : en);
  const source: Record<string, string> = {
    employee: tr("Empleado", "Employee"),
    supervisor: tr("Supervisor", "Supervisor"),
    group: tr("Grupo de escalamiento (correo)", "Escalation group (email)"),
    assignee: tr("Responsable del despacho", "Assignee"),
  };
  const name = (item: EventRow) => tr(item.name, english[item.key] || item.name);
  return { tr, source, name };
}
function Toggle({ label, on, change }: { label: string; on: boolean; change?: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={on}
      disabled={!change}
      onClick={() => change?.(!on)}
      className={
        "inline-flex h-10 w-11 items-center justify-center rounded-lg " +
        (change ? "cursor-pointer" : "cursor-default")
      }
    >
      <span
        className={
          "flex h-[22px] w-10 items-center rounded-full p-[3px] " + (on ? "bg-teal-400" : "bg-slate-600")
        }
      >
        <span
          className={
            "size-4 rounded-full shadow transition-transform " +
            (on ? "translate-x-[18px] bg-slate-950" : "bg-white")
          }
        />
      </span>
    </button>
  );
}
const toggle = (values: string[], v: string) =>
  values.includes(v) ? values.filter((x) => x !== v) : [...values, v];

function Editor({
  item,
  config,
  close,
  submit,
}: {
  item: EventRow;
  config: Config;
  close: () => void;
  submit: (body: object) => Promise<void>;
}) {
  const { tr, name, source } = useLabels();
  const dialog = useRef<HTMLDialogElement>(null);
  const [rule, setRule] = useState(item.rule);
  const [addresses, setAddresses] = useState(rule.external.join(", "));
  const [search, setSearch] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reset, setReset] = useState(false);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const external = Array.from(new Set(addresses.split(/[,;\s]+/).filter(Boolean)));
  const selected = new Set(rule.ids);
  const users = config.employees
    .filter(
      (p) =>
        selected.has(p.id) || [p.card, p.name].join(" ").toLowerCase().includes(search.trim().toLowerCase()),
    )
    .sort((a, b) => Number(selected.has(b.id)) - Number(selected.has(a.id)));
  async function save() {
    setBusy(true);
    setError("");
    try {
      await submit(reset ? { reset: true } : { ...rule, external, confirmExternal: confirmed });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="event-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      className="m-auto max-h-[92dvh] w-[min(94vw,560px)] rounded-lg border border-white/15 bg-[#101720] text-slate-100 shadow-2xl backdrop:bg-black/75"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="flex max-h-[90dvh] flex-col"
      >
        <header className="flex items-center justify-between gap-3 border-b border-white/10 p-4">
          <div>
            <p className="mb-1 text-xs text-teal-300">{config.region || tr("Empresa", "Company")}</p>
            <h2 id="event-title" className="font-semibold">
              {name(item)}
            </h2>
          </div>
          <button
            type="button"
            className={btn}
            disabled={busy}
            aria-label={tr("Cerrar", "Close")}
            onClick={close}
          >
            <X size={17} />
          </button>
        </header>
        {reset ? (
          <p className="p-5 text-sm">
            {tr(
              "¿Eliminar la configuración personalizada y volver a la regla predeterminada para este evento?",
              "Remove this override and restore the default for this event?",
            )}
          </p>
        ) : (
          <fieldset disabled={busy} className="min-w-0 space-y-5 overflow-y-auto p-4 text-sm">
            {item.hidden > 0 && (
              <p className="text-amber-200">
                {tr(
                  "Esta regla sustituirá la regla de empresa, incluidas sus copias adicionales.",
                  "This override replaces the company rule, including its additional recipients.",
                )}
              </p>
            )}
            <div className="grid grid-cols-2 gap-5 border-b border-white/10 pb-2">
              {(["email", "push"] as const).map((k) => (
                <div key={k} className="flex items-center justify-between">
                  {k === "email" ? tr("Correo", "Email") : "Push"}
                  <Toggle
                    label={k === "email" ? tr("Correo", "Email") : "Push"}
                    on={rule[k]}
                    change={item.channel && item.channel !== k ? undefined : (v) => setRule({ ...rule, [k]: v })}
                  />
                </div>
              ))}
            </div>
            <div>
              <h3 className="mb-2 font-semibold">
                {tr("Destinatarios automáticos", "Automatic recipients")}
              </h3>
              {item.options.map((s) => (
                <label key={s} className="flex min-h-8 items-center gap-2">
                  <input
                    className="size-4 accent-teal-400"
                    type="checkbox"
                    checked={rule.sources.includes(s)}
                    onChange={() => setRule({ ...rule, sources: toggle(rule.sources, s) })}
                  />
                  {source[s]}
                </label>
              ))}
            </div>
            {item.channel !== "push" && <>
            <div>
              <label className="font-semibold" htmlFor="people">
                {tr("Usuarios adicionales", "Additional users")} ({selected.size})
              </label>
              <input
                id="people"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={field + " mt-2"}
                placeholder={tr("Nombre o tarjeta", "Name or employee code")}
              />
              <div className="mt-1 max-h-40 overflow-auto">
                {rule.ids
                  .filter((id) => !config.employees.some((p) => p.id === id))
                  .map((id) => (
                    <button
                      type="button"
                      className={btn}
                      key={id}
                      onClick={() => setRule({ ...rule, ids: toggle(rule.ids, id) })}
                    >
                      <X size={15} />
                      {tr("Quitar usuario no disponible", "Remove unavailable user")}
                    </button>
                  ))}
                {users.slice(0, 100).map((p) => (
                  <label key={p.id} className="flex min-h-9 items-center gap-2 border-b border-white/5 py-1">
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-teal-400"
                      checked={selected.has(p.id)}
                      onChange={() => setRule({ ...rule, ids: toggle(rule.ids, p.id) })}
                    />
                    <span className="min-w-0 flex-1 break-words">
                      {p.name} · {p.card}
                    </span>
                    <Mail
                      size={15}
                      aria-label={tr("Correo registrado", "Email registered")}
                      className={p.mail ? "text-teal-300" : "text-slate-600"}
                    />
                    <Bell
                      size={15}
                      aria-label={tr("Dispositivo registrado", "Device registered")}
                      className={p.device ? "text-teal-300" : "text-slate-600"}
                    />
                  </label>
                ))}
                {!users.length && (
                  <p className="py-2 text-slate-400">
                    {tr("Sin usuarios en este ámbito", "No users in this scope")}
                  </p>
                )}
              </div>
            </div>
            <label className="block font-semibold">
              {tr("Correos externos", "External email addresses")}
              <textarea
                value={addresses}
                onChange={(e) => {
                  setAddresses(e.target.value);
                  setConfirmed(false);
                }}
                className={field + " mt-2 min-h-16 py-2 font-normal"}
                placeholder="nombre@empresa.com, equipo@empresa.com"
              />
            </label>
            {external.length > 0 && (
              <label className="flex items-start gap-2 text-amber-200">
                <input
                  type="checkbox"
                  className="mt-1 size-4 shrink-0 accent-teal-400"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                {tr(
                  "Confirmo que estas direcciones están autorizadas a recibir los datos del evento, incluidas fotos, comentarios o ubicación.",
                  "I confirm these addresses are authorized to receive event data, including photos, comments or location.",
                )}
              </label>
            )}
            </>}
          </fieldset>
        )}
        {error && (
          <p role="alert" className="px-4 py-2 text-sm text-red-300">
            {error}
          </p>
        )}
        <footer className="flex flex-wrap justify-end gap-2 border-t border-white/10 p-4">
          {item.custom && !reset && (
            <button className={btn + " mr-auto"} type="button" disabled={busy} onClick={() => setReset(true)}>
              <RotateCcw size={15} />
              {tr("Restablecer", "Reset")}
            </button>
          )}
          <button
            className={btn}
            type="button"
            disabled={busy}
            onClick={() => (reset ? setReset(false) : close())}
          >
            {tr("Cancelar", "Cancel")}
          </button>
          <button className={primary} disabled={busy || (!reset && external.length > 0 && !confirmed)}>
            {busy ? tr("Guardando…", "Saving…") : reset ? tr("Confirmar", "Confirm") : tr("Guardar", "Save")}
          </button>
        </footer>
      </form>
    </dialog>
  );
}

const initialFilters = { from: "", to: "", event_key: "", status: "", channel: "", search: "" };
function DeliveryHistory({ config, token }: { config: Config; token: string }) {
  const { tr, name } = useLabels();
  const [draft, setDraft] = useState(initialFilters);
  const [filters, setFilters] = useState({ ...initialFilters });
  const [entries, setEntries] = useState<Entry[]>([]);
  const [more, setMore] = useState(false),
    [before, setBefore] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const status: Record<string, string> = {
    SENT: tr("Enviado", "Sent"),
    FAILED: tr("Fallido", "Failed"),
    SKIPPED: tr("Omitido", "Skipped"),
  };
  const names = Object.fromEntries(config.items.map((i) => [i.key, name(i)]));
  useEffect(() => {
    const c = new AbortController();
    const params = new URLSearchParams({ ...filters, region: config.region, before });
    apiFetch<{ items: Entry[]; more: boolean }>(base + "/history?" + params, { token, signal: c.signal })
      .then((data) => {
        if (!c.signal.aborted) {
          setEntries((old) => (before ? [...old, ...data.items] : data.items));
          setMore(data.more);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });
    return () => c.abort();
  }, [token, filters, config.region, before]);
  function apply(values: typeof filters) {
    setError("");
    setEntries([]);
    setBusy(true);
    setMore(false);
    setBefore("");
    setFilters({ ...values });
  }
  return (
    <section className="mt-5 space-y-4">
      <form
        className="grid grid-cols-2 items-end gap-3 text-xs text-slate-300 xl:grid-cols-4"
        onSubmit={(e) => {
          e.preventDefault();
          apply(draft);
        }}
      >
        {(["from", "to"] as const).map((key) => (
          <label key={key}>
            {key === "from" ? tr("Desde", "From") : tr("Hasta", "To")}
            <input
              type="date"
              className={field + " mt-1 [color-scheme:dark]"}
              value={draft[key]}
              onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
            />
          </label>
        ))}
        <label className="col-span-2">
          {tr("Evento", "Event")}
          <select
            className={field + " mt-1"}
            value={draft.event_key}
            onChange={(e) => setDraft({ ...draft, event_key: e.target.value })}
          >
            <option value="">{tr("Todos los eventos", "All events")}</option>
            {config.items.map((i) => (
              <option key={i.key} value={i.key}>
                {name(i)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {tr("Canal", "Channel")}
          <select
            className={field + " mt-1"}
            value={draft.channel}
            onChange={(e) => setDraft({ ...draft, channel: e.target.value })}
          >
            <option value="">{tr("Ambos", "Both")}</option>
            <option value="email">{tr("Correo", "Email")}</option>
            <option value="push">Push</option>
          </select>
        </label>
        <label>
          {tr("Estado", "Status")}
          <select
            className={field + " mt-1"}
            value={draft.status}
            onChange={(e) => setDraft({ ...draft, status: e.target.value })}
          >
            <option value="">{tr("Todos", "All")}</option>
            {Object.entries(status).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className="col-span-2 xl:col-span-1">
          {tr("Destinatario o referencia", "Recipient or reference")}
          <input
            type="search"
            maxLength={128}
            className={field + " mt-1"}
            value={draft.search}
            onChange={(e) => setDraft({ ...draft, search: e.target.value })}
          />
        </label>
        <div className="col-span-2 flex gap-2 xl:col-span-1">
          <button className={primary} disabled={busy}>
            <Search size={16} />
            {tr("Filtrar", "Filter")}
          </button>
          <button
            className={btn}
            type="button"
            title={tr("Limpiar filtros", "Clear filters")}
            onClick={() => {
              setDraft(initialFilters);
              apply(initialFilters);
            }}
          >
            <RotateCcw size={16} />
          </button>
          <button
            className={btn}
            type="button"
            disabled={busy}
            title={tr("Actualizar", "Refresh")}
            onClick={() => apply(filters)}
          >
            <RefreshCw size={16} />
          </button>
        </div>
      </form>
      <p className="text-xs text-slate-400">
        {tr(
          "Hora dominicana. Enviado indica aceptación por el proveedor, no lectura del mensaje.",
          "Dominican time. Sent means accepted by the provider, not read by the recipient.",
        )}
      </p>
      {error && (
        <p className="text-red-300" role="alert">
          {error}
        </p>
      )}
      {entries.length > 0 && (
        <div className="divide-y divide-white/10 border-y border-white/10">
          {entries.map((row) => (
            <article
              key={row.cursorId}
              className="grid gap-2 py-4 text-sm md:grid-cols-[1fr_1.4fr_1.4fr_1fr] md:gap-4"
            >
              <div>
                <time>{row.sentAt}</time>
                <p className="text-xs text-slate-400">{row.region}</p>
              </div>
              <div className="break-words">
                {names[row.eventKey] || row.eventKey}
                <p className="break-all text-xs text-slate-400">{row.referenceNo}</p>
              </div>
              <div className="break-all">
                {row.recipient}
                <p className="text-xs text-slate-400">
                  {row.channel === "push" ? "Push" : tr("Correo", "Email")}
                </p>
              </div>
              <div
                className={
                  row.status === "SENT"
                    ? "text-teal-300"
                    : row.status === "FAILED"
                      ? "text-red-300"
                      : "text-amber-300"
                }
              >
                {status[row.status]}
                <p className="text-xs text-slate-300">{row.reason}</p>
              </div>
            </article>
          ))}
        </div>
      )}
      {busy ? (
        <p role="status">{tr("Consultando…", "Loading…")}</p>
      ) : more ? (
        <button
          className={btn}
          onClick={() => {
            setBusy(true);
            setError("");
            setBefore(entries.at(-1)!.cursorId);
          }}
        >
          {tr("Ver más", "Load more")}
        </button>
      ) : (
        !entries.length &&
        !error && (
          <p className="py-8 text-center text-slate-400">
            {tr("Sin envíos para estos filtros.", "No sends match your filters.")}
          </p>
        )
      )}
    </section>
  );
}

export default function NotificationsPage() {
  const { token, employee } = useAuth();
  const { tr, name, source } = useLabels();
  const admin = employee?.role === "ADMIN";
  const [tab, setTab] = useState("rules");
  const [region, setRegion] = useState("");
  const [config, setConfig] = useState<Config | null>(null);
  const [editing, setEditing] = useState<EventRow | null>(null);
  const [error, setError] = useState(""),
    [saved, setSaved] = useState("");
  const [query, setQuery] = useState(""),
    [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!token || !admin) return;
    const c = new AbortController();
    apiFetch<Config>(base + "?" + new URLSearchParams({ region }), { token, signal: c.signal })
      .then((data) => {
        if (!c.signal.aborted) setConfig(data);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [token, region, admin, refresh]);
  if (!admin || !token) return <p>{tr("Acceso exclusivo para administradores.", "Administrators only.")}</p>;
  if (error)
    return (
      <div role="alert">
        {error}{" "}
        <button
          className={btn}
          onClick={() => {
            setError("");
            setRefresh(refresh + 1);
          }}
        >
          {tr("Reintentar", "Retry")}
        </button>
      </div>
    );
  if (!config) return <p role="status">{tr("Cargando notificaciones…", "Loading notifications…")}</p>;
  const items = config.items.filter((i) => name(i).toLowerCase().includes(query.toLowerCase().trim()));
  function edit(item: EventRow, channel?: "email" | "push") {
    setSaved("");
    setEditing(channel ? { ...item, rule: { ...item.rule, [channel]: !item.rule[channel] } } : item);
  }
  return (
    <div className="mx-auto max-w-6xl">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{tr("Notificaciones", "Notifications")}</h1>
        <label className="flex min-w-0 items-center gap-3 text-sm text-slate-400">
          {tr("Región", "Region")}
          <select
            className={field + " max-w-60"}
            disabled={config.restricted}
            value={config.region}
            onChange={(e) => {
              setSaved("");
              setConfig(null);
              setRegion(e.target.value);
            }}
          >
            {!config.restricted && (
              <option value="">
                {tab === "rules"
                  ? tr("Regla de empresa", "Company default")
                  : tr("Todas las regiones", "All regions")}
              </option>
            )}
            {config.regions.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
      </header>
      <nav className="mt-5 flex gap-5 border-b border-white/10 text-sm font-medium">
        {["rules", "history"].map((k) => (
          <button
            key={k}
            aria-pressed={tab === k}
            onClick={() => {
              setTab(k);
              setSaved("");
            }}
            className={
              "inline-flex items-center gap-2 border-b-2 py-3 " +
              (tab === k
                ? "border-teal-400 text-teal-300"
                : "border-transparent text-slate-400 hover:text-white")
            }
          >
            {k === "rules" ? (
              <>
                <SlidersHorizontal size={16} />
                {tr("Eventos", "Events")}
              </>
            ) : (
              <>
                <History size={16} />
                {tr("Historial", "History")}
              </>
            )}
          </button>
        ))}
      </nav>
      {tab === "history" ? (
        <DeliveryHistory config={config} token={token} />
      ) : (
        <>
          <div className="my-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-3 text-slate-400" size={16} />
              <input
                aria-label={tr("Buscar evento", "Search events")}
                type="search"
                className={field + " pl-9"}
                placeholder={tr("Buscar evento", "Search events")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            {saved && (
              <span role="status" className="flex items-center gap-2 text-sm text-teal-300">
                <Check size={16} />
                {saved}
              </span>
            )}
          </div>
          <div className="grid grid-cols-[1fr_56px_52px_40px] items-center gap-x-1 border-b border-white/10 pb-2 text-center text-xs font-medium text-slate-400 md:grid-cols-[1.3fr_1fr_76px_76px_52px]">
            <span className="text-left">{tr("Evento", "Event")}</span>
            <span className="hidden text-left md:block">{tr("Destinatarios", "Recipients")}</span>
            <span>{tr("Correo", "Email")}</span>
            <span>Push</span>
            <span />
          </div>
          {items.map((item) => {
            const count = item.rule.ids.length + item.rule.external.length + item.hidden;
            const targets = [
              ...item.rule.sources.map((s) => source[s]),
              ...(count ? [count + " " + tr("adicionales", "additional")] : []),
            ].join(" · ");
            return (
              <div
                key={item.key}
                className="grid grid-cols-[1fr_56px_52px_40px] items-center gap-x-1 border-b border-white/10 py-2 text-center text-sm hover:bg-white/[0.025] md:grid-cols-[1.3fr_1fr_76px_76px_52px]"
              >
                <div className="text-left font-medium">
                  {name(item)}
                  {(item.custom || item.inherited) && (
                    <p className="text-xs text-teal-300">
                      {item.custom
                        ? tr("Personalizado", "Custom")
                        : tr("Regla de empresa", "Company default")}
                    </p>
                  )}
                  <p className="mt-1 text-xs font-normal text-slate-400 md:hidden">{targets}</p>
                </div>
                <span className="hidden pr-2 text-left text-xs text-slate-300 md:block">
                  {targets || tr("Ninguno", "None")}
                </span>
                {(["email", "push"] as const).map((k) => (
                  <div key={k}>
                    <Toggle
                      label={name(item) + " · " + (k === "email" ? tr("Correo", "Email") : "Push")}
                      on={item.rule[k]}
                      change={item.locked || (item.channel && item.channel !== k) ? undefined : () => edit(item, k)}
                    />
                  </div>
                ))}
                {item.locked ? (
                  <span title={tr("Solo el titular de la cuenta", "Account owner only")}>
                    <LockKeyhole size={16} className="mx-auto text-slate-400" />
                  </span>
                ) : (
                  <button
                    className="mx-auto flex size-10 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-teal-300"
                    title={tr("Configurar", "Configure") + " · " + name(item)}
                    onClick={() => edit(item)}
                  >
                    <Settings2 size={18} />
                  </button>
                )}
              </div>
            );
          })}
          {!items.length && (
            <p className="py-8 text-center text-slate-400">
              {tr("No se encontraron eventos.", "No matching events.")}
            </p>
          )}
        </>
      )}
      {editing && (
        <Editor
          config={config}
          item={editing}
          close={() => setEditing(null)}
          submit={async (body) => {
            const next = await apiFetch<Config>(
              base + "/" + editing.key + "?" + new URLSearchParams({ region: config.region }),
              { method: "PUT", token, body: JSON.stringify(body) },
            );
            setConfig(next);
            setEditing(null);
            setSaved(tr("Configuración guardada", "Settings saved"));
          }}
        />
      )}
    </div>
  );
}
