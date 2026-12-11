"use client";
import { useState } from "react";
import type { PrototypeProjection } from "../application/prototype-workflow";
import { frameworkCoverage, referenceStatuses, type ReferenceStatus } from "../application/framework-coverage";
import { controlReferences, frameworkDefinitions, mainControlOf, mappingLimitation, mappingLimitationAr, referencesForRule } from "../domain/frameworks";
import { evaluationTones } from "./distribution";
import { translate, type Language } from "./i18n";

// Saudi framework references for the current assessment. The card reports
// what the automated checks observed per reference; it never says a control
// is met. Each status carries a text label next to its color.

const pick = (language: Language, en: string, ar: string) => language === "ar" ? ar : en;
const statusTone: Record<ReferenceStatus, string> = {
  FAILURE_OBSERVED: evaluationTones.FAIL, EVIDENCE_GAP: evaluationTones.PARTIAL_EVIDENCE,
  NO_FAILURE_OBSERVED: evaluationTones.PASS, NOT_ASSESSED: evaluationTones.NOT_EVALUATED,
};
export const statusLabels: Record<ReferenceStatus, [string, string]> = {
  FAILURE_OBSERVED: ["Failure observed", "رُصد إخفاق"],
  EVIDENCE_GAP: ["Evidence gap", "نقص في الأدلة"],
  NO_FAILURE_OBSERVED: ["No failure observed", "لم يُرصد إخفاق"],
  NOT_ASSESSED: ["Not assessed", "لم يُقيَّم"],
};
const color = (status: ReferenceStatus) => `var(--chart-${statusTone[status]})`;

export function FrameworkCoverageCard({ model, language }: { model: PrototypeProjection; language: Language }) {
  const [snapshot, setSnapshot] = useState<"baseline" | "current">("current");
  const coverage = frameworkCoverage(model[snapshot].evaluations);
  const title = pick(language, "Saudi framework references", "المرجعيات التنظيمية السعودية");
  return <section className="dash-card framework-card" aria-label={title}>
    <header className="dash-card-head">
      <h2>{title}</h2>
      <div className="segmented compact" role="group" aria-label={translate(language, "snapshot")}>
        {(["baseline", "current"] as const).map((key) => <button key={key} aria-pressed={snapshot === key} onClick={() => setSnapshot(key)}>
          {key === "baseline" ? translate(language, "baseline") : pick(language, "Recheck", "إعادة التحقق")}</button>)}
      </div>
    </header>
    <ul className="chart-key framework-key">{referenceStatuses.map((status) => <li key={status}><span style={{ background: color(status) }} />{pick(language, ...statusLabels[status])}</li>)}</ul>
    <div className="framework-rows">{coverage.map((framework) => {
      const definition = frameworkDefinitions[framework.frameworkId];
      // "x of N main controls" counts the main controls that the mapped
      // subcontrols belong to; subdomain and article references are counted
      // as references.
      const references = framework.references.map((item) => controlReferences[item.referenceId]);
      const n = framework.referencesMapped;
      const mains = new Set(references.map(mainControlOf));
      const scopeNote = definition.publishedMainControls !== null && !mains.has(null)
        ? pick(language, `${mains.size} of ${definition.publishedMainControls} main controls touched (${n} subcontrols)`,
          `${mains.size} من ${definition.publishedMainControls} ضابطًا أساسيًا (${n} ضوابط فرعية)`)
        : references.some((item) => item.level === "SUBDOMAIN") ? pick(language, `${n} subdomain-level references mapped`, `${n} مرجعيات مرتبطة على مستوى المكوّن الفرعي`)
        : n === 1 ? pick(language, "1 reference mapped", "مرجعية واحدة مرتبطة")
        : pick(language, `${n} references mapped`, `${n} مرجعيات مرتبطة`);
      return <details className="framework-row" key={framework.frameworkId}>
        <summary>
          <span className="framework-name"><bdi dir="ltr" className="technical">{framework.frameworkId}</bdi><span>{pick(language, definition.name, definition.nameAr)}</span></span>
          <span className="framework-bar" aria-hidden="true">{referenceStatuses.filter((status) => framework.statusCounts[status] > 0)
            .map((status) => <span key={status} style={{ flexGrow: framework.statusCounts[status], background: color(status) }} />)}</span>
          <span className="framework-counts">{referenceStatuses.filter((status) => framework.statusCounts[status] > 0)
            .map((status) => <span key={status}>{pick(language, ...statusLabels[status])} <strong>{framework.statusCounts[status]}</strong></span>)}</span>
          <span className="framework-scope">{scopeNote}</span>
        </summary>
        <table className="framework-table">
          <caption className="sr-only">{framework.frameworkId}</caption>
          <thead><tr><th scope="col">{pick(language, "Reference", "المرجع")}</th><th scope="col">{pick(language, "Requirement", "المتطلب")}</th><th scope="col">{pick(language, "Rules", "القواعد")}</th><th scope="col">{pick(language, "Status", "الحالة")}</th></tr></thead>
          <tbody>{framework.references.map((item) => {
            const reference = controlReferences[item.referenceId];
            return <tr key={item.referenceId}>
              <td><bdi dir="ltr" className="technical">{item.controlId}</bdi></td>
              <td>{pick(language, reference.title, reference.titleAr)}</td>
              <td><bdi dir="ltr" className="technical">{item.ruleIds.join(", ")}</bdi></td>
              <td><span className="framework-status"><span className="legend-swatch" aria-hidden="true" style={{ background: color(item.status) }} />{pick(language, ...statusLabels[item.status])}
                <small>{pick(language, `FAIL ${item.fail} · gap ${item.inconclusive} · PASS ${item.pass}`, `إخفاق ${item.fail} · نقص ${item.inconclusive} · نجاح ${item.pass}`)}</small></span></td>
            </tr>;
          })}</tbody>
        </table>
      </details>;
    })}</div>
    <p className="framework-note">{pick(language, mappingLimitation, mappingLimitationAr)}</p>
  </section>;
}

export function FindingFrameworkReferences({ ruleId, language }: { ruleId: string; language: Language }) {
  const references = referencesForRule(ruleId);
  if (!references.length) return null;
  return <div className="finding-frameworks">
    <h3>{pick(language, "Saudi framework references", "المرجعيات التنظيمية السعودية")}</h3>
    <ul>{references.map((reference) => <li key={reference.referenceId}>
      <bdi dir="ltr" className="technical">{reference.referenceId}</bdi><span>{pick(language, reference.title, reference.titleAr)}</span>
    </li>)}</ul>
    <p>{pick(language, mappingLimitation, mappingLimitationAr)}</p>
  </div>;
}
