"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CalendarDateField } from "@/components/CalendarDateField";
import { InspectionPhotoLightbox } from "@/components/InspectionPhotoLightbox";
import { InspectionPhotoReview } from "@/components/InspectionPhotoReview";
import { inspectionPhotoReview, inspectionPhotoTitle, inspectionFindingCount, type InspectionReviewPhoto } from "@/lib/inspectionPhotoReview";
import { OnlineInspectionTargets } from "@/components/OnlineInspectionTargets";
import { InspectionToolConfiguration } from "@/components/InspectionToolConfiguration";
import { useProductionSync } from "@/components/useProductionSync";
import { QualityErrorCatalogAdmin } from "@/components/QualityErrorCatalogAdmin";
import { OnlineAccompanimentReview, type AccompanimentReview } from "@/components/OnlineAccompanimentReview";
import { apiFetch, ApiError, mediaUrl } from "@/lib/api";
import { useAuth } from "@/lib/AuthProvider";
import { useI18n } from "@/lib/i18n";
import { downloadInspectionPdf } from "@/lib/inspectionPdf";
import { inspectionLocationLabel, type InspectionOrderLocation } from "@/lib/inspectionOrderLocation";

type GroupKey =
  | "ATTENDANCE" | "PROFESSIONAL_IMAGE" | "VEHICLE" | "TOOLS" | "DRIVING"
  | "CUSTOMER_SERVICE" | "FIELD_SKILLS" | "EXTERNAL_LIMITATIONS" | "WORK_CLOSURE";

export type InspectionMode = "ONLINE" | "OFFLINE" | "VALIDATED";

type QualityIndicator = {
  id: string;
  card: string;
  name: string;
  okSamples: number;
  criticalSamples: number;
  nonCriticalSamples?: number;
  unclassifiedSamples?: number;
  unclassified?: number;
  evaluatedSamples: number;
  compliancePercent: number | null;
  errorPhotoCount: number;
};

type InspectionRow = {
  id: string;
  accompanimentId?: string;
  accompanimentReview?: AccompanimentReview | null;
  mode: string;
  status: string;
  employeeStatus: string;
  technicianCard: string;
  technicianName: string;
  supervisorCard: string;
  supervisorName: string;
  auditorCard: string;
  auditorName: string;
  profileName: string;
  region: string;
  orderNumber: string;
  inspectionDate: string;
  startedAt: string;
  completedAt?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  orderLocation?: InspectionOrderLocation | null;
  completedGroups: number;
  averageRating?: number | null;
  lowRatingGroups: number;
  photoCount: number;
  missingTools: number;
  photoFindingCount?: number;
  findingsCount?: number;
  okSamples: number;
  criticalSamples: number;
  nonCriticalSamples?: number;
  unclassifiedSamples?: number;
  unclassified?: number;
  evaluatedSamples: number;
  compliancePercent: number | null;
  groupRatings: Record<GroupKey, number | null>;
};

type ReportResponse = {
  items: InspectionRow[];
  accompanimentReviews?: AccompanimentReview[];
  qualityByTechnician: QualityIndicator[];
  qualityBySupervisor: QualityIndicator[];
  qualityByAuditor: QualityIndicator[];
  truncated?: boolean;
  summary: {
    total: number;
    completed: number;
    inProgress: number;
    cancelled: number;
    withFindings: number;
    averageRating?: number | null;
    okSamples: number;
    criticalSamples: number;
  nonCriticalSamples?: number;
  unclassifiedSamples?: number;
  unclassified?: number;
    evaluatedSamples: number;
    compliancePercent: number | null;
    errorPhotoCount: number;
  };
};

type Options = {
  regions: string[];
  supervisors: PersonOption[];
  auditors: PersonOption[];
  profiles: { id: string; name: string }[];
  statuses: string[];
};

type PersonOption = { id: string; employee_code: string; full_name: string };

type InspectionDetail = {
  inspection: InspectionRow;
  groups: {
    id: string;
    groupKey: GroupKey;
    rating: number;
    comment?: string | null;
    answers: {
      criterionKey: string;
      valueText?: string | null;
      valueBoolean?: boolean | null;
      valueNumber?: number | null;
    }[];
  }[];
  photos: InspectionReviewPhoto[];
  tools: { toolId: string; toolName: string; required: boolean; hasTool: boolean }[];
};

type Filters = {
  fromDate: string;
  toDate: string;
  orderNumber: string;
  technician: string;
  supervisorId: string;
  auditorId: string;
  region: string;
  profileId: string;
  status: string;
};

const emptyFilters: Filters = {
  fromDate: "", toDate: "", orderNumber: "", technician: "", supervisorId: "",
  auditorId: "", region: "", profileId: "", status: ""
};

const emptyOptions: Options = { regions: [], supervisors: [], auditors: [], profiles: [], statuses: [] };

const groupKeys: GroupKey[] = [
  "ATTENDANCE", "PROFESSIONAL_IMAGE", "VEHICLE", "TOOLS", "DRIVING",
  "CUSTOMER_SERVICE", "FIELD_SKILLS", "EXTERNAL_LIMITATIONS", "WORK_CLOSURE"
];

function buildQuery(filters: Filters, mode: InspectionMode) {
  const query = new URLSearchParams();
  query.set("mode", mode);
  Object.entries(filters).forEach(([key, value]) => { if (value.trim()) query.set(key, value.trim()); });
  return query.toString();
}

function statusTone(status: string) {
  if (status === "COMPLETED") return "bg-teal-400/10 text-teal-200";
  if (status === "CANCELLED") return "bg-rose-400/10 text-rose-200";
  return "bg-amber-400/10 text-amber-200";
}

export default function InspectionsPage() {
  const pathname = usePathname();
  const mode: InspectionMode = pathname.endsWith("/offline")
    ? "OFFLINE"
    : pathname.endsWith("/validated")
      ? "VALIDATED"
      : "ONLINE";
  const { token, employee } = useAuth();
  const { t, locale } = useI18n();
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [rows, setRows] = useState<InspectionRow[]>([]);
  const [summary, setSummary] = useState<ReportResponse["summary"]>({
    total: 0, completed: 0, inProgress: 0, cancelled: 0, withFindings: 0, averageRating: null,
    okSamples: 0, criticalSamples: 0, evaluatedSamples: 0, compliancePercent: null, errorPhotoCount: 0
  });
  const [qualityByTechnician, setQualityByTechnician] = useState<QualityIndicator[]>([]);
  const [qualityBySupervisor, setQualityBySupervisor] = useState<QualityIndicator[]>([]);
  const [qualityByAuditor, setQualityByAuditor] = useState<QualityIndicator[]>([]);
  const [accompanimentReviews,setAccompanimentReviews]=useState<AccompanimentReview[]>([]);
  const [options, setOptions] = useState<Options>(emptyOptions);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [detail, setDetail] = useState<InspectionDetail | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);
  const [photoViewerIndex, setPhotoViewerIndex] = useState<number | null>(null);
  const [targetsRefresh, setTargetsRefresh] = useState(0);

  const loadOptions = useCallback(async () => {
    if (!token) return;
    try {
      setOptions(await apiFetch<Options>(`/quality-inspection-reports/options?mode=${mode}`, { token }));
    } catch {
      setOptions(emptyOptions);
    }
  }, [mode, token]);

  const load = useCallback(async (next: Filters) => {
    if (!token) return;
    setBusy(true);
    setMessage(null);
    try {
      const query = buildQuery(next, mode);
      const data = await apiFetch<ReportResponse>(`/quality-inspection-reports${query ? `?${query}` : ""}`, { token });
      setRows(data.items || []);
      setSummary(data.summary);
      setQualityByTechnician(data.qualityByTechnician || []);
      setQualityBySupervisor(data.qualityBySupervisor || []);
      setQualityByAuditor(data.qualityByAuditor || []);
      setAccompanimentReviews(data.accompanimentReviews || []);
      setTruncated(Boolean(data.truncated));
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : t("errorLoad"));
    } finally {
      setBusy(false);
    }
  }, [mode, token, t]);

  useEffect(() => {
    if (!token) return;
    void loadOptions();
    void load(emptyFilters);
  }, [token, load, loadOptions]);

  async function refresh() {
    setTargetsRefresh(value => value + 1);
    await Promise.all([loadOptions(), load(filters)]);
  }

  const sync = useProductionSync({ disabled: busy, allowSupervisor: mode === "ONLINE", onSynced: refresh });

  async function openDetail(id: string) {
    if (!token) return;
    setDetailBusy(true);
    setMessage(null);
    try {
      setDetail(await apiFetch<InspectionDetail>(`/quality-inspections/${id}`, { token }));
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : t("errorLoad"));
    } finally {
      setDetailBusy(false);
    }
  }

  async function exportExcel() {
    const ExcelJS = (await import("exceljs")).default;
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(t("inspectionSheetName"));
    sheet.columns = [
      { header: t("date"), key: "date", width: 15 },
      { header: t("order"), key: "order", width: 18 },
      { header: t("inspectionTechnician"), key: "technician", width: 30 },
      { header: t("employeeCode"), key: "technicianCard", width: 16 },
      { header: t("supervisor"), key: "supervisor", width: 28 },
      { header: t("inspectionAuditor"), key: "auditor", width: 28 },
      { header: t("employeesRegion"), key: "region", width: 18 },
      { header: t("inspectionProfile"), key: "profile", width: 34 },
      { header: t("status"), key: "status", width: 18 },
      ...(mode === "ONLINE" ? [
        { header: "Acompañamiento", key: "accompaniment", width: 40 },
        { header: "Evaluación administrativa", key: "review", width: 25 },
        { header: "Comentario de evaluación", key: "reviewComment", width: 55 }
      ] : []),
      { header: t("inspectionAverage"), key: "average", width: 15 },
      { header: t("inspectionFindings"), key: "findings", width: 16 },
      { header: t("inspectionMissingTools"), key: "missingTools", width: 18 },
      { header: t("inspectionPhotos"), key: "photos", width: 14 },
      { header: t("inspectionCoordinates"), key: "coordinates", width: 26 },
      { header: t("inspectionOkSamples"), key: "okSamples", width: 15 },
      { header: t("inspectionCriticalSamples"), key: "criticalSamples", width: 18 },
      { header: "Muestras no críticas", key: "nonCriticalSamples", width: 20 },
      { header: "Sin clasificar", key: "unclassifiedSamples", width: 18 },
      { header: t("inspectionEvaluatedSamples"), key: "evaluatedSamples", width: 18 },
      { header: t("inspectionCompliance"), key: "compliance", width: 18 },
      ...groupKeys.map((key) => ({ header: t(`inspectionGroup${key}`), key, width: 24 }))
    ];
    rows.forEach((row) => sheet.addRow({
      date: row.inspectionDate,
      order: row.orderNumber,
      technician: row.technicianName,
      technicianCard: row.technicianCard,
      supervisor: `${row.supervisorName} (${row.supervisorCard})`,
      auditor: `${row.auditorName} (${row.auditorCard})`,
      region: row.region,
      profile: row.profileName,
      status: t(`inspectionStatus${row.status}`),
      accompaniment: row.accompanimentId || row.id,
      review: row.accompanimentReview?.decision === "ERROR" ? "Error crítico" : row.accompanimentReview?.decision || "Pendiente",
      reviewComment: row.accompanimentReview?.comment || "",
      average: row.averageRating ?? "",
      findings: inspectionFindingCount(row),
      missingTools: row.missingTools,
      photos: row.photoCount,
      coordinates: row.latitude != null && row.longitude != null ? `${row.latitude}, ${row.longitude}` : "",
      okSamples: row.okSamples,
      criticalSamples: row.criticalSamples,
      nonCriticalSamples: row.nonCriticalSamples || 0,
      unclassifiedSamples: row.unclassifiedSamples || 0,
      evaluatedSamples: row.evaluatedSamples,
      compliance: row.compliancePercent == null ? t("inspectionNoSample") : `${row.compliancePercent.toFixed(2)}%`,
      ...Object.fromEntries(groupKeys.map((key) => [key, row.groupRatings[key] ?? ""]))
    }));
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).height = 28;
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.autoFilter = { from: "A1", to: `${sheet.getColumn(sheet.columnCount).letter}${Math.max(1, rows.length + 1)}` };
    if(mode === "ONLINE") {
      const sampleSheet=workbook.addWorksheet("Acompañamientos");
      sampleSheet.columns=[{header:"Acompañamiento",key:"id",width:40},{header:"Auditor",key:"auditor",width:35},{header:"Tarjeta",key:"card",width:18},{header:"Resultado",key:"decision",width:22},{header:"Comentario",key:"comment",width:55},{header:"Calidad",key:"quality",width:16}];
      accompanimentReviews.forEach(r=>sampleSheet.addRow({id:r.accompanimentId,auditor:r.auditorName,card:r.auditorCard,decision:r.decision==="ERROR"?"Error crítico":r.decision||"Pendiente",comment:r.comment||"",quality:r.compliancePercent==null?"Sin muestra":r.compliancePercent/100}));
      sampleSheet.getColumn("quality").numFmt="0.00%";
      const auditSheet=workbook.addWorksheet("Calidad por auditor");
      auditSheet.columns=[{header:"Auditor",key:"name",width:35},{header:"Tarjeta",key:"card",width:18},{header:"OK",key:"ok",width:14},{header:"Críticas",key:"critical",width:14},{header:"Evaluadas",key:"total",width:16},{header:"Calidad",key:"quality",width:16}];
      qualityByAuditor.forEach(r=>auditSheet.addRow({name:r.name,card:r.card,ok:r.okSamples,critical:r.criticalSamples,total:r.evaluatedSamples,quality:r.compliancePercent==null?"Sin muestra":r.compliancePercent/100}));
      auditSheet.getColumn("quality").numFmt="0.00%";
      for(const s of [sampleSheet,auditSheet]){s.getRow(1).font={bold:true};s.views=[{state:"frozen",ySplit:1}];}
    }
    if (mode === "OFFLINE") {
      const addQualitySheet = (name: string, values: QualityIndicator[]) => {
        const qualitySheet = workbook.addWorksheet(name);
        qualitySheet.columns = [
          { header: t("name"), key: "name", width: 34 },
          { header: t("employeeCode"), key: "card", width: 18 },
          { header: t("inspectionOkSamples"), key: "ok", width: 16 },
          { header: t("inspectionCriticalSamples"), key: "critical", width: 18 },
          { header: t("inspectionNonCriticalSamples"), key: "nonCritical", width: 20 },
          { header: t("inspectionUnclassified"), key: "unclassified", width: 18 },
          { header: t("inspectionEvaluatedSamples"), key: "total", width: 18 },
          { header: t("inspectionCompliance"), key: "compliance", width: 18 },
          { header: t("inspectionErrorPhotos"), key: "errorPhotos", width: 18 }
        ];
        values.forEach((value) => qualitySheet.addRow({
          name: value.name,
          card: value.card,
          ok: value.okSamples,
          critical: value.criticalSamples,
          nonCritical: value.nonCriticalSamples || 0,
          unclassified: value.unclassified || 0,
          total: value.evaluatedSamples,
          compliance: value.compliancePercent == null ? t("inspectionNoSample") : `${value.compliancePercent.toFixed(2)}%`,
          errorPhotos: value.errorPhotoCount
        }));
        qualitySheet.getRow(1).font = { bold: true };
        qualitySheet.views = [{ state: "frozen", ySplit: 1 }];
      };
      addQualitySheet(t("inspectionQualityByTechnician"), qualityByTechnician);
      addQualitySheet(t("inspectionQualityBySupervisor"), qualityBySupervisor);
      addQualitySheet(t("inspectionQualityByAuditor"), qualityByAuditor);
    }
    const buffer = await workbook.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buffer as BlobPart], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `flupy-inspecciones-${mode.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.xlsx`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function exportDetailPdf() {
    if (!detail) return;
    const answerValue = (answer: InspectionDetail["groups"][number]["answers"][number]) => formatAnswer(answer);
    const findings: { title: string; comment: string }[] = [];
    detail.groups.forEach((group) => {
      const failed = group.answers.filter((answer) => answer.criterionKey !== "fuel_restock_minutes" && answer.valueBoolean === false);
      failed.forEach((answer) => findings.push({
        title: `${t(`inspectionGroup${group.groupKey}`)} - ${t(`inspectionCriterion${answer.criterionKey}`)}`,
        comment: group.comment || t("inspectionNoComment")
      }));
      if (group.rating < 5 && !failed.length) findings.push({
        title: `${t(`inspectionGroup${group.groupKey}`)} (${group.rating}/5)`,
        comment: group.comment || t("inspectionNoComment")
      });
    });
    detail.tools.filter((tool) => !tool.hasTool).forEach((tool) => findings.push({
      title: `${t("inspectionMissingToolFinding")}: ${tool.toolName}`,
      comment: detail.groups.find((group) => group.groupKey === "TOOLS")?.comment || t("inspectionNoComment")
    }));
    detail.photos.forEach(photo => {
      const review = inspectionPhotoReview(photo, locale);
      if (review.finding) findings.push({
        title: `${inspectionPhotoTitle(photo, t(`inspectionPhoto${photo.photoType}`), locale)} - ${review.label}`,
        comment: review.comment || t("inspectionNoComment")
      });
    });
    const date = new Date(detail.inspection.inspectionDate).toLocaleDateString(locale);
    await downloadInspectionPdf({
      title: t("inspectionPdfTitle"),
      subtitle: `${t("order")}: ${detail.inspection.orderNumber}`,
      fileName: `inspeccion-${detail.inspection.orderNumber}-${String(detail.inspection.inspectionDate).slice(0, 10)}.pdf`,
      generatedAtLabel: t("inspectionPdfGeneratedAt"),
      generatedAt: new Date().toLocaleString(locale),
      generalTitle: t("inspectionPdfGeneralData"),
      scoreTitle: t("inspectionPdfScores"),
      findingsTitle: t("inspectionPdfFindings"),
      noFindingsText: t("inspectionPdfNoFindings"),
      signatureTitle: t("inspectionPdfSignatureSection"),
      inspectorLabel: t("inspectionAuditor"),
      cardLabel: t("employeeCode"),
      signatureLabel: t("inspectionPdfInspectorSignature"),
      general: [
        { label: t("date"), value: date },
        { label: t("order"), value: detail.inspection.orderNumber },
        { label: t("inspectionTechnician"), value: `${detail.inspection.technicianName} (${detail.inspection.technicianCard})` },
        { label: t("supervisor"), value: `${detail.inspection.supervisorName} (${detail.inspection.supervisorCard})` },
        { label: t("inspectionAuditor"), value: `${detail.inspection.auditorName} (${detail.inspection.auditorCard})` },
        { label: t("employeesRegion"), value: detail.inspection.region },
        { label: t("inspectionProfile"), value: detail.inspection.profileName },
        { label: t("status"), value: t(`inspectionStatus${detail.inspection.status}`) },
        { label: t("inspectionCoordinates"), value: detail.inspection.latitude != null && detail.inspection.longitude != null ? `${detail.inspection.latitude}, ${detail.inspection.longitude}` : "-" },
        ...(detail.inspection.mode === "ONLINE" ? [{ label: locale === "es" ? "Proximidad OT (100 m)" : "Order proximity (100 m)", value: inspectionLocationLabel(detail.inspection.orderLocation, locale) }] : [])
      ],
      groups: detail.groups.map((group) => ({
        name: t(`inspectionGroup${group.groupKey}`),
        rating: group.rating,
        comment: group.comment || "",
        answers: group.answers.map((answer) => ({
          label: t(`inspectionCriterion${answer.criterionKey}`),
          value: answerValue(answer)
        }))
      })),
      findings,
      inspectorName: detail.inspection.auditorName,
      inspectorCard: detail.inspection.auditorCard
    });
  }

  function formatAnswer(answer: InspectionDetail["groups"][number]["answers"][number]) {
    if (answer.criterionKey === "fuel_restock_minutes" && answer.valueText === "NOT_APPLICABLE") {
      return t("inspectionNotApplicable");
    }
    if (answer.valueBoolean != null) {
      return answer.valueBoolean ? t("inspectionComplies") : t("inspectionDoesNotComply");
    }
    if (answer.valueNumber != null) {
      return answer.criterionKey.endsWith("_minutes")
        ? t("inspectionMinutesValue", { value: answer.valueNumber })
        : String(answer.valueNumber);
    }
    if (answer.criterionKey === "limitations" && answer.valueText) {
      try {
        const values = JSON.parse(answer.valueText);
        if (Array.isArray(values)) {
          return values.map((value) => t(`inspectionLimitation${String(value)}`)).join(", ");
        }
      } catch {
        return answer.valueText;
      }
    }
    return answer.valueText || "—";
  }

  const field = "min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[rgba(3,6,14,0.7)] px-3 py-2 text-sm text-white outline-none focus:border-teal-400/40";
  const cards = [
    ["inspectionTotal", summary.total, "text-white"],
    ["inspectionCompleted", summary.completed, "text-teal-300"],
    ["inspectionInProgress", summary.inProgress, "text-amber-300"],
    ["inspectionWithFindings", summary.withFindings, "text-rose-300"],
    ["inspectionAverage", summary.averageRating == null ? "—" : `${summary.averageRating}/5`, "text-sky-300"]
  ];
  const modeTitle = t(`inspections${mode}Title`);
  const modeSubtitle = t(`inspections${mode}Subtitle`);

  const qualityTable = (title: string, values: QualityIndicator[]) => <section className="ui-card overflow-hidden">
    <div className="border-b border-white/[0.06] px-4 py-3"><h3 className="font-semibold text-white">{title}</h3></div>
    <div className="overflow-x-auto"><table className="min-w-full text-left text-sm">
      <thead className="bg-white/[0.04] text-xs uppercase text-slate-500"><tr>
        <th className="px-3 py-3">{t("name")}</th><th className="px-3 py-3">{t("employeeCode")}</th>
        <th className="px-3 py-3">{t("inspectionOkSamples")}</th><th className="px-3 py-3">{t("inspectionCriticalSamples")}</th>
        <th className="px-3 py-3">{t("inspectionNonCriticalSamples")}</th><th className="px-3 py-3">{t("inspectionUnclassified")}</th><th className="px-3 py-3">{t("inspectionEvaluatedSamples")}</th><th className="px-3 py-3">{t("inspectionCompliance")}</th><th className="px-3 py-3">{t("inspectionErrorPhotos")}</th>
      </tr></thead>
      <tbody className="divide-y divide-white/[0.06]">{values.map((value) => <tr key={value.id || value.card}>
        <td className="px-3 py-3 text-slate-100">{value.name}</td><td className="px-3 py-3 font-mono text-slate-400">{value.card}</td>
        <td className="px-3 py-3 text-teal-300">{value.okSamples}</td><td className="px-3 py-3 text-rose-300">{value.criticalSamples}</td>
        <td className="px-3 py-3 text-amber-200">{value.nonCriticalSamples || 0}</td><td className="px-3 py-3">{value.unclassified || 0}</td><td className="px-3 py-3">{value.evaluatedSamples}</td><td className="px-3 py-3 font-semibold text-sky-300">{value.compliancePercent == null ? t("inspectionNoSample") : `${value.compliancePercent.toFixed(2)}%`}</td><td className="px-3 py-3 text-rose-200">{value.errorPhotoCount}</td>
      </tr>)}{!values.length && <tr><td colSpan={9} className="px-4 py-8 text-center text-slate-500">{t("inspectionNoSample")}</td></tr>}</tbody>
    </table></div>
  </section>;

  return <div className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-white">{modeTitle}</h1>
        <p className="mt-1 text-sm text-slate-400">{modeSubtitle}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {mode === "ONLINE" && employee?.role === "ADMIN" && token && <InspectionToolConfiguration token={token}/>}
        {mode === "ONLINE" && sync.button}
        {mode === "OFFLINE" && employee?.role === "ADMIN" && token && <QualityErrorCatalogAdmin token={token}/>}
        <button onClick={() => void refresh()} disabled={busy || sync.running} className="rounded-lg border border-white/10 px-4 py-2 text-sm text-slate-200 hover:border-teal-400/30 disabled:opacity-40">{busy ? t("loading") : t("inspectionRefresh")}</button>
        <button onClick={() => void exportExcel()} disabled={!rows.length} className="rounded-lg bg-teal-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-teal-400 disabled:opacity-40">{t("inspectionExport")}</button>
      </div>
    </header>
    {mode === "ONLINE" && sync.feedback}

    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {cards.map(([key, value, color]) => <div key={String(key)} className="ui-card p-4"><p className="text-xs uppercase text-slate-500">{t(String(key))}</p><p className={`mt-1 text-2xl font-bold ${color}`}>{value}</p></div>)}
    </section>

    {mode === "ONLINE" && <OnlineInspectionTargets refreshKey={targetsRefresh} />}
    {mode === "ONLINE" && <section className="border-y border-white/10 py-5">
      <h2 className="text-lg font-semibold">Calidad de acompañamientos por auditor</h2>
      <div className="my-4 flex flex-wrap gap-6 text-sm"><span>OK: {summary.okSamples}</span><span>Críticas: {summary.criticalSamples}</span><span>Evaluadas: {summary.evaluatedSamples}</span><strong className={(summary.compliancePercent??100)<96?"text-rose-300":"text-teal-200"}>{summary.compliancePercent==null?"Sin muestra":`${summary.compliancePercent.toFixed(2)}%`}</strong></div>
      <p className="mb-3 text-xs text-slate-400">Una muestra por acompañamiento. Calidad = (OK × 100 + críticas × 30) / evaluadas.</p>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-xs text-slate-400"><tr>{["Auditor","Tarjeta","OK","Críticas","Evaluadas","Calidad"].map(c=><th className="p-3" key={c}>{c}</th>)}</tr></thead><tbody>{qualityByAuditor.map(r=><tr key={r.id} className="border-t border-white/10"><td className="p-3">{r.name}</td><td className="p-3">{r.card}</td><td className="p-3">{r.okSamples}</td><td className="p-3">{r.criticalSamples}</td><td className="p-3">{r.evaluatedSamples}</td><td className={`p-3 ${(r.compliancePercent??100)<96?"text-rose-300":"text-teal-200"}`}>{r.compliancePercent==null?"Sin muestra":`${r.compliancePercent.toFixed(2)}%`}</td></tr>)}</tbody></table></div>
    </section>}

    {mode === "OFFLINE" && <>
      <section className="ui-card p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div><p className="text-xs uppercase tracking-wide text-slate-500">{t("inspectionGeneralCompliance")}</p>
            <p className={`mt-1 text-4xl font-bold ${(summary.compliancePercent ?? 100) < 96 ? "text-rose-300" : "text-teal-300"}`}>{summary.compliancePercent == null ? t("inspectionNoSample") : `${summary.compliancePercent.toFixed(2)}%`}</p></div>
          <div className="grid grid-cols-2 gap-6 text-center sm:grid-cols-4">
            <div><p className="text-xs text-slate-500">{t("inspectionOkSamples")}</p><p className="mt-1 text-xl font-semibold text-teal-300">{summary.okSamples}</p></div>
            <div><p className="text-xs text-slate-500">{t("inspectionCriticalSamples")}</p><p className="mt-1 text-xl font-semibold text-rose-300">{summary.criticalSamples}</p></div>
            <div><p className="text-xs text-slate-500">{t("inspectionNonCriticalSamples")}</p><p className="mt-1 text-xl font-semibold text-amber-200">{summary.nonCriticalSamples || 0}</p></div>
            <div><p className="text-xs text-slate-500">{t("inspectionUnclassified")}</p><p className="mt-1 text-xl font-semibold text-slate-300">{summary.unclassifiedSamples || 0}</p></div>
            <div><p className="text-xs text-slate-500">{t("inspectionEvaluatedSamples")}</p><p className="mt-1 text-xl font-semibold text-white">{summary.evaluatedSamples}</p></div>
            <div><p className="text-xs text-slate-500">{t("inspectionErrorPhotos")}</p><p className="mt-1 text-xl font-semibold text-rose-300">{summary.errorPhotoCount}</p></div>
          </div>
        </div>
        <p className="mt-4 text-xs text-slate-500">{t("inspectionComplianceFormula")}</p>
      </section>
    </>}

    <section className="ui-card p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
        <CalendarDateField id="inspection-from" label={t("filterFromDate")} value={filters.fromDate} onChange={(value) => setFilters((current) => ({ ...current, fromDate: value }))} openLabel={t("openCalendar")} />
        <CalendarDateField id="inspection-to" label={t("filterToDate")} value={filters.toDate} onChange={(value) => setFilters((current) => ({ ...current, toDate: value }))} openLabel={t("openCalendar")} />
        <input className={field} placeholder={t("order")} value={filters.orderNumber} onChange={(event) => setFilters((current) => ({ ...current, orderNumber: event.target.value }))} />
        <input className={field} placeholder={t("inspectionTechnicianFilter")} value={filters.technician} onChange={(event) => setFilters((current) => ({ ...current, technician: event.target.value }))} />
        <select className={field} value={filters.supervisorId} onChange={(event) => setFilters((current) => ({ ...current, supervisorId: event.target.value }))}><option value="">{t("warehouseAllSupervisors")}</option>{options.supervisors.map((person) => <option key={person.id} value={person.id}>{person.full_name} ({person.employee_code})</option>)}</select>
        <select className={field} value={filters.auditorId} onChange={(event) => setFilters((current) => ({ ...current, auditorId: event.target.value }))}><option value="">{t("inspectionAllAuditors")}</option>{options.auditors.map((person) => <option key={person.id} value={person.id}>{person.full_name} ({person.employee_code})</option>)}</select>
        <select className={field} value={filters.region} onChange={(event) => setFilters((current) => ({ ...current, region: event.target.value }))}><option value="">{t("warehouseAllRegions")}</option>{options.regions.map((region) => <option key={region}>{region}</option>)}</select>
        <select className={field} value={filters.profileId} onChange={(event) => setFilters((current) => ({ ...current, profileId: event.target.value }))}><option value="">{t("inspectionAllProfiles")}</option>{options.profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}</select>
        <select className={field} value={filters.status} onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))}><option value="">{t("inspectionAllStatuses")}</option>{options.statuses.map((status) => <option key={status} value={status}>{t(`inspectionStatus${status}`)}</option>)}</select>
      </div>
      <div className="mt-4 flex gap-2">
        <button onClick={() => void load(filters)} className="rounded-lg bg-teal-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-teal-400">{t("filterApply")}</button>
        <button onClick={() => { setFilters(emptyFilters); void load(emptyFilters); }} className="rounded-lg border border-white/10 px-4 py-2 text-sm text-slate-200 hover:border-teal-400/30">{t("filterClear")}</button>
      </div>
    </section>

    {mode === "OFFLINE" && <div className="grid gap-4 xl:grid-cols-3">
      {qualityTable(t("inspectionQualityByTechnician"), qualityByTechnician)}
      {qualityTable(t("inspectionQualityBySupervisor"), qualityBySupervisor)}
      {qualityTable(t("inspectionQualityByAuditor"), qualityByAuditor)}
    </div>}

    {message && <div className="rounded-lg border border-rose-400/20 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">{message}</div>}
    {truncated && <div className="rounded-lg border border-amber-400/20 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">{t("inspectionResultsLimited")}</div>}

    <section className="ui-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-white/[0.04] text-xs uppercase text-slate-500"><tr>{["date", "order", "inspectionTechnician", "supervisor", "inspectionAuditor", "employeesRegion", "inspectionProfile", "status", "inspectionAverage", "inspectionFindings", "actions"].map((key) => <th key={key} className="px-3 py-3">{t(key)}</th>)}</tr></thead>
          <tbody className="divide-y divide-white/[0.06]">
            {rows.map((row) => <tr key={row.id} className="hover:bg-white/[0.025]">
              <td className="whitespace-nowrap px-3 py-3">{new Date(row.inspectionDate).toLocaleDateString(locale)}</td>
              <td className="px-3 py-3 font-mono text-teal-200">{row.orderNumber}</td>
              <td className="px-3 py-3"><div>{row.technicianName}</div><div className="text-xs text-slate-500">{row.technicianCard}</div></td>
              <td className="px-3 py-3"><div>{row.supervisorName}</div><div className="text-xs text-slate-500">{row.supervisorCard}</div></td>
              <td className="px-3 py-3"><div>{row.auditorName}</div><div className="text-xs text-slate-500">{row.auditorCard}</div></td>
              <td className="px-3 py-3">{row.region}</td>
              <td className="min-w-56 px-3 py-3">{row.profileName}</td>
              <td className="px-3 py-3"><span className={`whitespace-nowrap rounded-full px-2 py-1 text-xs ${statusTone(row.status)}`}>{t(`inspectionStatus${row.status}`)}</span>{mode==="ONLINE"&&<p className={`mt-2 text-xs ${row.accompanimentReview?.decision==="ERROR"?"text-rose-300":"text-slate-300"}`}>{row.accompanimentReview?.decision==="ERROR"?"Error crítico":row.accompanimentReview?.decision||"Sin evaluar"}</p>}</td>
              <td className="px-3 py-3 font-semibold">{row.averageRating == null ? "—" : `${row.averageRating}/5`}</td>
              <td className="px-3 py-3">{inspectionFindingCount(row) ? <span className="text-rose-300">{inspectionFindingCount(row)}</span> : <span className="text-teal-300">0</span>}</td>
              <td className="px-3 py-3"><button onClick={() => void openDetail(row.id)} disabled={detailBusy} className="whitespace-nowrap text-teal-300 hover:text-teal-200">{t("inspectionView")}</button></td>
            </tr>)}
            {!rows.length && !busy && <tr><td colSpan={11} className="px-4 py-10 text-center text-slate-500">{t("inspectionNoResults")}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>

    {detail && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 p-4" onClick={() => setDetail(null)}>
      <div className="max-h-[92vh] w-full max-w-6xl overflow-y-auto rounded-xl border border-white/[0.12] bg-[#070b13] p-5 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-xl font-semibold">{t("inspectionDetailTitle")}</h2><p className="mt-1 text-sm text-slate-400">{detail.inspection.technicianName} · {detail.inspection.orderNumber}</p></div><div className="flex gap-2"><button onClick={() => void exportDetailPdf()} className="rounded-lg bg-teal-400 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-teal-300">{t("inspectionExportPdf")}</button><button onClick={() => setDetail(null)} className="rounded-lg border border-white/10 px-3 py-2 text-sm">{t("close")}</button></div></div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[
          [t("inspectionTechnician"), `${detail.inspection.technicianName} (${detail.inspection.technicianCard})`],
          [t("supervisor"), detail.inspection.supervisorName], [t("inspectionAuditor"), detail.inspection.auditorName],
          [t("employeesRegion"), detail.inspection.region], [t("inspectionProfile"), detail.inspection.profileName],
          [t("status"), t(`inspectionStatus${detail.inspection.status}`)], [t("date"), new Date(detail.inspection.inspectionDate).toLocaleDateString(locale)],
          [t("inspectionCoordinates"), detail.inspection.latitude != null && detail.inspection.longitude != null ? `${detail.inspection.latitude}, ${detail.inspection.longitude}` : "—"]
        ].map(([label, value]) => <div key={label} className="rounded-lg border border-white/[0.08] bg-[#0b111b] p-3"><p className="text-xs uppercase text-slate-500">{label}</p><p className="mt-1 text-sm text-slate-100">{value}</p></div>)}</div>
        {detail.inspection.mode === "ONLINE" && <p className={`mt-4 border-y border-white/10 py-3 text-sm ${detail.inspection.orderLocation?.status === "MATCH" ? "text-teal-200" : "text-amber-200"}`}>{locale === "es" ? "Proximidad OT (100 m): " : "Order proximity (100 m): "}{inspectionLocationLabel(detail.inspection.orderLocation, locale)}</p>}
        {detail.inspection.mode === "ONLINE" && token && <OnlineAccompanimentReview id={detail.inspection.id} token={token} editable={employee?.role==="ADMIN"} onSaved={()=>void load(filters)}/>}
        <h3 className="mt-6 text-base font-semibold">{t("inspectionGroupResults")}</h3>
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{detail.groups.map((group) => <div key={group.id} className="rounded-lg border border-white/[0.08] bg-[#0b111b] p-4"><div className="flex items-center justify-between"><p className="font-medium">{t(`inspectionGroup${group.groupKey}`)}</p><span className="text-lg font-bold text-teal-300">{group.rating}/5</span></div><p className="mt-2 text-sm text-slate-400">{group.comment || t("inspectionNoComment")}</p><div className="mt-3 space-y-1 text-xs text-slate-500">{group.answers.map((answer) => <div key={answer.criterionKey} className="flex justify-between gap-3"><span>{t(`inspectionCriterion${answer.criterionKey}`)}</span><span className="text-right text-slate-300">{formatAnswer(answer)}</span></div>)}</div></div>)}</div>
        {!!detail.tools.length && <><h3 className="mt-6 text-base font-semibold">{t("inspectionTools")}</h3><div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{detail.tools.map((tool) => <div key={tool.toolId} className={`rounded-lg border bg-[#0b111b] px-3 py-2 text-sm ${tool.hasTool ? "border-teal-400/20 text-teal-200" : "border-rose-400/20 text-rose-200"}`}>{tool.toolName}: {tool.hasTool ? t("yes") : t("no")}</div>)}</div></>}
        {!!detail.photos.length && <><h3 className="mt-6 text-base font-semibold">{t("inspectionPhotos")}</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {detail.photos.map((photo, index) => <button type="button" disabled={!photo.photoUrl} onClick={() => setPhotoViewerIndex(index)} key={photo.id} className="min-w-0 overflow-hidden rounded-lg border border-white/[0.08] bg-[#0b111b] text-left hover:border-teal-400/40">
              {photo.photoUrl ? <Image unoptimized src={mediaUrl(photo.photoUrl)} alt={inspectionPhotoTitle(photo, t(`inspectionPhoto${photo.photoType}`), locale)} width={900} height={650} className="aspect-[4/3] w-full object-cover" />
                : <span className="block p-4 text-slate-400">{locale === "es" ? "Imagen eliminada" : "Image deleted"}</span>}
              <div className="p-3"><p className="text-xs text-slate-400">{inspectionPhotoTitle(photo, t(`inspectionPhoto${photo.photoType}`), locale)}</p><InspectionPhotoReview photo={photo} locale={locale} /></div>
            </button>)}
          </div>
        </>}
      </div>
    </div>}
    {detail && photoViewerIndex != null && <InspectionPhotoLightbox
      photos={detail.photos.filter(photo => photo.photoUrl)}
      initialIndex={detail.photos.slice(0,photoViewerIndex).filter(photo => photo.photoUrl).length}
      imageUrl={(photo) => mediaUrl(photo.photoUrl)}
      photoLabel={(photo) => inspectionPhotoTitle(photo, t(`inspectionPhoto${photo.photoType}`), locale)}
      closeLabel={t("close")}
      onClose={() => setPhotoViewerIndex(null)}
    />}
  </div>;
}
