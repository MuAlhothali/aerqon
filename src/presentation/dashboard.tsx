"use client";
import { useState, type CSSProperties, type ReactNode } from "react";
import type { FindingDetailProjection, PrototypeProjection } from "../application/prototype-workflow";
import type { AssessmentProjection } from "../application/assessment-projection";
import { workflowMetrics, type Ratio } from "../application/metrics";
import { evaluationStates, type EvaluationState, type RuleEvaluation } from "../domain/types";
import { compareText } from "../domain/evaluate";
import { evaluationsCsv } from "../application/export";
import { CountUp } from "./count-up";
import { evaluationTones } from "./distribution";
import { translate, type Language, type MessageKey } from "./i18n";

// Every figure on this dashboard is derived from the pipeline projections and
// the verified workflow. Colors are state colors, so each mark also carries a
// text label (legend, cell glyph or value), never color alone.

type View = "actions" | "findings" | "recheck" | "coverage";
const tone = (key: string) => `var(--chart-${evaluationTones[key] ?? "neutral"})`;
const pick = (language: Language, en: string, ar: string) => language === "ar" ? ar : en;

export function Card({ title, aside, children, className = "" }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={"dash-card " + className} aria-label={title}>
    <header className="dash-card-head"><h2>{title}</h2>{aside}</header>{children}
  </section>;
}

function Ring({ ratio, tone: color = "var(--accent)" }: { ratio: Ratio; tone?: string }) {
  return <svg className="kpi-ring" viewBox="0 0 36 36" aria-hidden="true">
    <circle className="kpi-ring-track" cx="18" cy="18" r="15" pathLength={100} />
    <circle className="kpi-ring-fill" cx="18" cy="18" r="15" pathLength={100} style={{ stroke: color, strokeDashoffset: 100 - (ratio.percent ?? 0) }} />
  </svg>;
}

// ---------- KPI row ----------
export function KpiRow({ model, language, onNavigate }: { model: PrototypeProjection; language: Language; onNavigate: (view: View) => void }) {
  const t = (key: MessageKey) => translate(language, key);
  const metrics = workflowMetrics(model);
  const open = model.summary.open + model.summary.inProgress + model.summary.reopened;
  const pct = (ratio: Ratio) => ratio.percent === null ? t("notAvailable") : ratio.percent.toFixed(1) + "%";
  const hours = metrics.meanHoursToVerifiedResolution;
  const tiles: { key: string; label: string; value: ReactNode; aria: string; sub: string; view: View; ring?: Ratio; ringTone?: string }[] = [
    { key: "findings", label: t("confirmed"), value: <CountUp value={metrics.findings} />, aria: String(metrics.findings),
      sub: pick(language, `${open} open · ${model.summary.resolved} resolved`, `${open} مفتوحة · ${model.summary.resolved} معالجة`), view: "findings" },
    { key: "high", label: t("openHighSeverity"), value: <CountUp value={metrics.openHighSeverity} />, aria: String(metrics.openHighSeverity),
      sub: pick(language, "High or critical, still open", "عالية أو حرجة، ما زالت مفتوحة"), view: "actions" },
    { key: "verified", label: t("verifiedResolutionRate"), value: <><CountUp value={metrics.verifiedResolution.percent ?? 0} decimals={1} /><small>%</small></>,
      aria: pct(metrics.verifiedResolution), sub: `${metrics.verifiedResolution.numerator} / ${metrics.verifiedResolution.denominator}`, view: "recheck",
      ring: metrics.verifiedResolution, ringTone: "var(--chart-positive)" },
    { key: "coverage", label: t("conclusiveCoverage"), value: <><CountUp value={metrics.conclusiveCoverage.percent ?? 0} decimals={1} /><small>%</small></>,
      aria: pct(metrics.conclusiveCoverage), sub: `${metrics.conclusiveCoverage.numerator} / ${metrics.conclusiveCoverage.denominator}`, view: "coverage", ring: metrics.conclusiveCoverage },
    { key: "gaps", label: t("checksNeedEvidence"), value: <CountUp value={metrics.evidenceGaps} />, aria: String(metrics.evidenceGaps),
      sub: pick(language, "access denied or incomplete data", "وصول مرفوض أو بيانات ناقصة"), view: "coverage" },
    { key: "mttv", label: t("meanTimeToVerify"), value: hours === null ? "—" : <><CountUp value={hours} decimals={1} /><small>{t("hoursShort")}</small></>,
      aria: hours === null ? t("notAvailable") : hours.toFixed(1) + " " + t("hours"), sub: pick(language, "from detection to a passing recheck", "من الاكتشاف حتى نجاح إعادة الفحص"), view: "recheck" },
  ];
  return <section className="kpi-row" aria-label={t("assuranceMetrics")}>
    {tiles.map((tile) => <button key={tile.key} className={"kpi kpi-" + tile.key} onClick={() => onNavigate(tile.view)}
      aria-label={`${tile.label}: ${tile.aria}. ${tile.sub}`}>
      <span className="kpi-label">{tile.label}</span>
      <span className="kpi-body">
        <strong className="kpi-value" aria-label={tile.aria}>{tile.value}</strong>
        {tile.ring && <Ring ratio={tile.ring} tone={tile.ringTone} />}
      </span>
      <span className="kpi-sub"><bdi>{tile.sub}</bdi></span>
    </button>)}
  </section>;
}

// ---------- Donut ----------
interface Segment { key: string; label: string; value: number; color: string; }
export function Donut({ segments, centerLabel, title }: { segments: Segment[]; centerLabel: string; title: string }) {
  const [active, setActive] = useState<string>();
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const visible = segments.filter((segment) => segment.value > 0);
  const gap = visible.length > 1 ? 1.2 : 0;
  let offset = 0;
  const focus = segments.find((segment) => segment.key === active);
  return <div className="donut-wrap">
    <svg className="donut" viewBox="0 0 120 120" role="img" aria-label={`${title}: ${segments.filter((s) => s.value).map((s) => `${s.label} ${s.value}`).join(", ")}`}>
      <circle className="donut-track" cx="60" cy="60" r="46" pathLength={100} />
      {total > 0 && visible.map((segment) => {
        const length = (segment.value / total) * 100;
        const dash = Math.max(length - gap, 0.6);
        const node = <circle key={segment.key} className={"donut-seg" + (active && active !== segment.key ? " is-dim" : "")} cx="60" cy="60" r="46" pathLength={100}
          style={{ stroke: segment.color, strokeDasharray: `${dash} ${100 - dash}`, strokeDashoffset: -offset } as CSSProperties}
          onMouseEnter={() => setActive(segment.key)} onMouseLeave={() => setActive(undefined)} />;
        offset += length;
        return node;
      })}
    </svg>
    <div className="donut-center" aria-hidden="true">
      <strong>{focus ? focus.value : total}</strong>
      <span>{focus ? focus.label : centerLabel}</span>
    </div>
    <ul className="chart-legend">
      {segments.map((segment) => <li key={segment.key} className={segment.value ? "" : "is-zero"} tabIndex={0}
        onMouseEnter={() => setActive(segment.key)} onMouseLeave={() => setActive(undefined)} onFocus={() => setActive(segment.key)} onBlur={() => setActive(undefined)}>
        <span className="legend-swatch" style={{ background: segment.color }} aria-hidden="true" />
        <span className="legend-name">{segment.label}</span>
        <strong>{segment.value}</strong>
        <span className="legend-share">{total ? Math.round((segment.value / total) * 100) + "%" : "—"}</span>
      </li>)}
    </ul>
  </div>;
}

const conclusiveOrder: EvaluationState[] = ["PASS", "FAIL", "PARTIAL_EVIDENCE", "ACCESS_DENIED", "UNKNOWN", "NOT_EVALUATED"];

export function EvaluationDonut({ projection, language }: { projection: AssessmentProjection; language: Language }) {
  const title = pick(language, "Evaluation results", "نتائج التقييم");
  return <Card title={title} aside={<span className="dash-hint">{pick(language, "applicable checks", "فحوص منطبقة")}</span>}>
    <Donut title={title} centerLabel={pick(language, "checks", "فحوص")}
      segments={conclusiveOrder.map((key) => ({ key, label: translate(language, key), value: projection.coverage.counts[key], color: tone(key) }))} />
  </Card>;
}

export function RemediationDonut({ model, language }: { model: PrototypeProjection; language: Language }) {
  const states = [["RESOLVED", "positive"], ["IN_PROGRESS", "blue"], ["OPEN", "negative"], ["REOPENED", "unknown"]] as const;
  const title = translate(language, "remediation");
  return <Card title={title} aside={<span className="dash-hint">{pick(language, "finding records", "سجلات ملاحظات")}</span>}>
    <Donut title={title} centerLabel={pick(language, "findings", "ملاحظات")}
      segments={states.map(([key, color]) => ({ key, label: translate(language, key), value: model.details.filter((d) => d.finding.remediationState === key).length, color: `var(--chart-${color})` }))} />
  </Card>;
}

// ---------- Baseline vs recheck bars ----------
export function SnapshotComparison({ model, language }: { model: PrototypeProjection; language: Language }) {
  const rows = conclusiveOrder.map((key) => ({ key, baseline: model.baseline.coverage.counts[key], current: model.current.coverage.counts[key] }));
  const max = Math.max(1, ...rows.flatMap((row) => [row.baseline, row.current]));
  const title = pick(language, "Baseline vs recheck", "الأساسي مقابل إعادة التحقق");
  return <Card title={title} aside={<ul className="chart-key"><li><span className="key-baseline" />{translate(language, "baseline")}</li><li><span className="key-current" />{pick(language, "Recheck", "إعادة التحقق")}</li></ul>}>
    <table className="bar-table">
      <caption className="sr-only">{title}</caption>
      <thead className="sr-only"><tr><th>{translate(language, "evaluation")}</th><th>{translate(language, "baseline")}</th><th>{pick(language, "Recheck", "إعادة التحقق")}</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.key}>
        <th scope="row"><span className="legend-swatch" style={{ background: tone(row.key) }} aria-hidden="true" />{translate(language, row.key)}</th>
        <td><div className="bar-pair">
          <span className="bar bar-baseline" style={{ inlineSize: (row.baseline / max) * 100 + "%" }} />
          <span className="bar-value">{row.baseline}</span>
          <span className="bar bar-current" style={{ inlineSize: (row.current / max) * 100 + "%" }} />
          <span className="bar-value">{row.current}</span>
        </div></td>
      </tr>)}</tbody>
    </table>
  </Card>;
}

// ---------- Findings by service ----------
export function ServiceBars({ model, language }: { model: PrototypeProjection; language: Language }) {
  const services = ["EC2", "S3", "RDS"].map((service) => {
    const items = model.details.filter((d) => d.finding.service === service);
    return { service, resolved: items.filter((d) => d.finding.remediationState === "RESOLVED").length, open: items.filter((d) => d.finding.remediationState !== "RESOLVED").length };
  });
  const max = Math.max(1, ...services.map((s) => s.open + s.resolved));
  const title = pick(language, "Findings by service", "الملاحظات حسب الخدمة");
  return <Card title={title} aside={<ul className="chart-key"><li><span style={{ background: "var(--chart-negative)" }} />{pick(language, "Unresolved", "غير معالجة")}</li><li><span style={{ background: "var(--chart-positive)" }} />{translate(language, "RESOLVED")}</li></ul>}>
    <table className="bar-table">
      <caption className="sr-only">{title}</caption>
      <tbody>{services.map((s) => <tr key={s.service}>
        <th scope="row">{s.service}</th>
        <td><div className="bar-stack" style={{ inlineSize: ((s.open + s.resolved) / max) * 100 + "%" }}>
          {s.open > 0 && <span style={{ flexGrow: s.open, background: "var(--chart-negative)" }} />}
          {s.resolved > 0 && <span style={{ flexGrow: s.resolved, background: "var(--chart-positive)" }} />}
        </div><span className="bar-value"><bdi>{s.open + s.resolved}</bdi></span></td>
      </tr>)}</tbody>
    </table>
  </Card>;
}

// ---------- Verification funnel ----------
export function funnelStages(model: PrototypeProjection) {
  return [
    { key: "observe", value: model.baseline.evidence.length },
    { key: "evaluate", value: model.baseline.evaluations.filter((item) => item.evaluationState !== "NOT_APPLICABLE").length },
    { key: "act", value: model.details.length },
    { key: "recheck", value: model.details.filter((item) => item.origin === "BASELINE" && item.evidenceFreshness === "FRESH").length },
    { key: "verify", value: model.summary.resolved },
  ];
}
const stageNames: Record<string, [string, string, string, string]> = {
  observe: ["Observed", "observations", "الرصد", "عمليات رصد"],
  evaluate: ["Evaluated", "applicable checks", "التقييم", "فحوص منطبقة"],
  act: ["Actioned", "findings with owners", "المعالجة", "ملاحظات لها مسؤول"],
  recheck: ["Rechecked", "with fresh evidence", "إعادة الفحص", "أُعيد فحصها بأدلة حديثة"],
  verify: ["Verified", "resolved by PASS", "التحقق", "تأكدت معالجتها بدليل PASS"],
};
export function VerificationFunnel({ model, language }: { model: PrototypeProjection; language: Language }) {
  const stages = funnelStages(model);
  const max = Math.max(1, ...stages.map((stage) => stage.value));
  const title = pick(language, "Verification stages", "مراحل التحقق");
  return <Card title={title} className="funnel-card" aside={<span className="dash-hint">{pick(language, "baseline → recheck", "الأساسي ← إعادة التحقق")}</span>}>
    <ol className="funnel">{stages.map((stage) => {
      const [en, enUnit, ar, arUnit] = stageNames[stage.key];
      return <li key={stage.key} className={"funnel-" + stage.key}>
        <span className="funnel-name">{pick(language, en, ar)}</span>
        <span className="funnel-track"><span className="funnel-bar" style={{ inlineSize: Math.max((stage.value / max) * 100, 3) + "%" }} /></span>
        <strong className="funnel-value">{stage.value}</strong>
        <span className="funnel-unit">{pick(language, enUnit, arUnit)}</span>
      </li>;
    })}</ol>
  </Card>;
}

// ---------- Control matrix ----------
const glyph: Record<EvaluationState, string> = { PASS: "✓", FAIL: "✕", PARTIAL_EVIDENCE: "!", ACCESS_DENIED: "⊘", UNKNOWN: "?", NOT_EVALUATED: "–", NOT_APPLICABLE: "" };
export function ControlMatrix({ model, language, onFinding }: { model: PrototypeProjection; language: Language; onFinding: (detail: FindingDetailProjection) => void }) {
  const [snapshot, setSnapshot] = useState<"baseline" | "current">("current");
  const projection = model[snapshot];
  const rules = projection.ruleManifest.map((rule) => rule.ruleId);
  const byResource = new Map<string, Map<string, RuleEvaluation>>();
  for (const evaluation of projection.evaluations) {
    if (!evaluation.resource) continue;
    const row = byResource.get(evaluation.resource.resourceId) ?? new Map<string, RuleEvaluation>();
    row.set(evaluation.ruleId, evaluation);
    byResource.set(evaluation.resource.resourceId, row);
  }
  const resources = [...byResource.keys()].sort(compareText);
  const title = pick(language, "Control matrix", "مصفوفة القواعد");
  const detailFor = (evaluation: RuleEvaluation) => model.details.find((d) => d.finding.ruleId === evaluation.ruleId && d.finding.resourceId === evaluation.resource?.resourceId);
  function download() {
    const url = URL.createObjectURL(new Blob(["\uFEFF" + evaluationsCsv(projection)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url; link.download = `aerqon-${snapshot === "baseline" ? "baseline" : "recheck"}-evaluations.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  return <Card title={title} className="matrix-card" aside={<div className="matrix-actions">
    <div className="segmented compact" role="group" aria-label={translate(language, "snapshot")}>
      {(["baseline", "current"] as const).map((key) => <button key={key} aria-pressed={snapshot === key} onClick={() => setSnapshot(key)}>{key === "baseline" ? translate(language, "baseline") : pick(language, "Recheck", "إعادة التحقق")}</button>)}
    </div>
    <button className="export-button" onClick={download}>{pick(language, "Export CSV", "تصدير CSV")}</button>
  </div>}>
    <div className="table-wrap matrix-wrap" role="region" aria-label={title} tabIndex={0}>
      <table className="matrix">
        <caption className="sr-only">{title}</caption>
        <thead><tr><th scope="col">{translate(language, "resource")}</th>{rules.map((rule) => <th scope="col" key={rule}><bdi dir="ltr">{rule}</bdi></th>)}</tr></thead>
        <tbody>{resources.map((resource) => <tr key={resource}>
          <th scope="row"><bdi dir="ltr">{resource}</bdi></th>
          {rules.map((rule) => {
            const evaluation = byResource.get(resource)?.get(rule);
            const state = evaluation?.evaluationState ?? "NOT_APPLICABLE";
            const label = `${rule}: ${translate(language, state)}`;
            const detail = evaluation && state === "FAIL" ? detailFor(evaluation) : undefined;
            const content = <span className="cell-mark" aria-hidden="true">{glyph[state]}</span>;
            return <td key={rule} className={"cell cell-" + state.toLowerCase()} data-status={state} style={{ "--cell": tone(state) } as CSSProperties} title={`${resource} · ${label}${evaluation ? " · " + evaluation.diagnosticCode : ""}`}>
              {detail ? <button className="cell-button" aria-label={label} onClick={() => onFinding(detail)}>{content}</button>
                : <span className="cell-static" role="img" aria-label={label}>{content}</span>}
            </td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
    <ul className="matrix-legend">{evaluationStates.map((state) => <li key={state}>
      <span className={"cell-chip cell-" + state.toLowerCase()} style={{ "--cell": tone(state) } as CSSProperties} aria-hidden="true">{glyph[state] || "·"}</span>
      {translate(language, state)} <strong>{projection.coverage.counts[state]}</strong>
    </li>)}</ul>
  </Card>;
}
