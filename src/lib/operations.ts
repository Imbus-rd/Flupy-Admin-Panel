import { REPORTING_TIME_ZONE } from "./timezone";

export type Person = { region: string; code: string; name: string; supervisorCode: string; supervisor: string };
type RecordBase = { person: number; day: string };
type Punch = RecordBase & { status: "ON_TIME" | "LATE" | "ABSENT" | "MOVEMENT"; time: string; event: string };
type Job = RecordBase & { number: string; process: string; uploaded: boolean };
type QualityError = RecordBase & { number: string; id: string };
export type Operations = { region: string; people: Person[]; attendance: Punch[]; orders: Job[]; errors: QualityError[] };

export const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: REPORTING_TIME_ZONE }).format(new Date());
export const defaults = { region: "", supervisor: "", technician: "", attendance: "DAILY", match: "", process: "", order: "", quality: "" };
const key = (value: string) => value.trim().toUpperCase();
const supervisorId = (p: Person) => key(p.supervisorCode || p.supervisor);
const technicianId = (p: Person) => key(p.code || p.name);
export const display = (name: string, code: string) => [name, code].filter(Boolean).join(" · ") || "—";
export const percent = (part: number, total: number) => total ? (part * 100 / total).toFixed(2) + "%" : "—";

function options<T>(items: T[], value: (p: T) => string, label: (p: T) => string) {
  const choices = new Map<string, string>();
  for (const p of items) {
    const id = value(p);
    if (id && !choices.has(id)) choices.set(id, label(p));
  }
  return Array.from(choices).sort((a, b) => a[1].localeCompare(b[1], "es"));
}

export function selectOperations(data: Operations, f: typeof defaults) {
  const people = data.people;
  const regions = options(people, p => key(p.region), p => p.region);
  const regional = people.filter(p => !f.region || key(p.region) === f.region);
  const supervisors = options(regional, supervisorId, p => display(p.supervisor, p.supervisorCode));
  const team = regional.filter(p => !f.supervisor || supervisorId(p) === f.supervisor);
  const technicians = options(team, technicianId, p => display(p.name, p.code));
  const selected = new Set(team.filter(p => !f.technician || technicianId(p) === f.technician));
  const included = (r: RecordBase) => selected.has(people[r.person]);
  const attendance = data.attendance.filter(r => included(r) && (f.attendance === "DAILY"
    ? r.status !== "MOVEMENT" : !f.attendance || f.attendance === r.status));
  const onTime = attendance.filter(a => a.status === "ON_TIME").length;
  const late = attendance.filter(a => a.status === "LATE").length;
  const absent = attendance.filter(a => a.status === "ABSENT").length;
  const jobs = data.orders.filter(included);
  const processes = options(jobs, j => key(j.process), j => j.process);
  // Support counts each work number once after applying the production filters.
  const seen = new Set<string>();
  const orders = jobs.filter(j => {
    const number = key(j.number);
    if (!number || seen.has(number) || !number.includes(key(f.order)) ||
        (f.process && key(j.process) !== f.process) || (f.match && j.uploaded !== (f.match === "YES"))) return false;
    seen.add(number);
    return true;
  });
  const uploaded = orders.filter(j => j.uploaded).length;
  const errors = data.errors.filter(r => included(r) && key(r.number).includes(key(f.quality)));
  const summary = new Map<string, { name: string; total: number }>();
  for (const r of errors) {
    const p = people[r.person];
    const id = supervisorId(p);
    const item = summary.get(id) ?? { name: display(p.supervisor, p.supervisorCode), total: 0 };
    item.total++;
    summary.set(id, item);
  }
  return { regions, supervisors, technicians, processes, attendance, onTime, late, absent, orders, uploaded, errors,
    summary: [...summary.values()].sort((a, b) => b.total - a.total) };
}
