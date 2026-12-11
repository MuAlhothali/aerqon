"use client";
import { useState } from "react";
import type { PrototypeProjection } from "../application/prototype-workflow";
import { frameworkCoverage, referenceStatuses, type FrameworkCoverage, type ReferenceCoverage, type ReferenceStatus } from "../application/framework-coverage";
import { controlReferences, frameworkDefinitions, mainControlOf, type FrameworkId, mappingLimitation, mappingLimitationAr, referencesForRule } from "../domain/frameworks";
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
  FAILURE_OBSERVED: ["Needs fixing", "يحتاج إصلاح"],
  EVIDENCE_GAP: ["Missing evidence", "ينقصه دليل"],
  NO_FAILURE_OBSERVED: ["No issue found", "لا توجد مشكلة"],
  NOT_ASSESSED: ["Not checked", "لم يُفحص"],
};
const color = (status: ReferenceStatus) => `var(--chart-${statusTone[status]})`;

// Plain names a non-specialist recognises; the official code stays visible but quiet.
const plainNames: Record<FrameworkId, { name: [string, string]; issuer: [string, string] }> = {
  "NCNICC-1:2025": { name: ["Private sector controls", "ضوابط القطاع الخاص"], issuer: ["National Cybersecurity Authority", "الهيئة الوطنية للأمن السيبراني"] },
  "ECC-2:2024": { name: ["Essential controls", "الضوابط الأساسية"], issuer: ["National Cybersecurity Authority", "الهيئة الوطنية للأمن السيبراني"] },
  "CCC-2:2024": { name: ["Cloud controls", "ضوابط الحوسبة السحابية"], issuer: ["National Cybersecurity Authority", "الهيئة الوطنية للأمن السيبراني"] },
  "PDPL": { name: ["Personal data protection", "حماية البيانات الشخصية"], issuer: ["Saudi Data and AI Authority (SDAIA)", "الهيئة السعودية للبيانات والذكاء الاصطناعي (سدايا)"] },
};

// Arabic count nouns after "من": 1 فحص واحد, 2 فحصين, 3-10 فحوص, 11+ فحصًا.
const arChecks = (n: number) => n === 1 ? "فحص واحد" : n === 2 ? "فحصين" : n <= 10 ? `${n} فحوص` : `${n} فحصًا`;
const enChecks = (n: number) => n === 1 ? "1 check" : `${n} checks`;

export function referenceDetail(item: ReferenceCoverage, language: Language): string {
  const total = item.pass + item.fail + item.inconclusive;
  if (item.status === "NOT_ASSESSED") return pick(language, "No automated check yet", "لا يوجد فحص آلي بعد");
  if (item.status === "FAILURE_OBSERVED") return pick(language, `Issue found in ${item.fail} of ${enChecks(total)}`, `مشكلة في ${item.fail} من ${arChecks(total)}`);
  if (item.status === "EVIDENCE_GAP") return pick(language, `${item.inconclusive} of ${enChecks(total)} could not be confirmed`, `${item.inconclusive} من ${arChecks(total)} بلا دليل كافٍ`);
  return pick(language, total === 1 ? "The one check passed" : `All ${total} checks passed`, `نجحت الفحوص كلها، وعددها ${total}`);
}

export function coverageNote(framework: FrameworkCoverage, language: Language): string {
  const references = framework.references.map((item) => controlReferences[item.referenceId]);
  const total = frameworkDefinitions[framework.frameworkId].publishedMainControls;
  const mains = new Set(references.map(mainControlOf));
  const n = framework.referencesMapped;
  if (total !== null && !mains.has(null)) return pick(language, `Automated checks cover part of ${mains.size} of its ${total} controls`, `الفحص الآلي يغطي جزءًا من ${mains.size} ضوابط من أصل ${total}`);
  if (references.some((item) => item.level === "SUBDOMAIN")) return pick(language, `Automated checks cover part of ${n} of its areas`, `الفحص الآلي يغطي جزءًا من ${n} مجالات فيه`);
  return pick(language, `Automated checks cover part of ${n === 1 ? "one article" : `${n} articles`}`, n === 1 ? "الفحص الآلي يغطي جزءًا من مادة واحدة" : `الفحص الآلي يغطي جزءًا من ${n} مواد`);
}

export function FrameworkCoverageCard({ model, language }: { model: PrototypeProjection; language: Language }) {
  const [snapshot, setSnapshot] = useState<"baseline" | "current">("current");
  const coverage = frameworkCoverage(model[snapshot].evaluations);
  const title = pick(language, "Saudi regulations", "الأنظمة السعودية");
  return <section className="dash-card framework-card" aria-label={title}>
    <header className="dash-card-head">
      <div>
        <h2>{title}</h2>
        <p className="framework-lead">{pick(language, "How the cloud checks line up with Saudi requirements. This is a partial technical reading, not a compliance certificate.", "كيف تبدو نتائج فحص السحابة أمام متطلبات الأنظمة السعودية. هذه قراءة تقنية جزئية، وليست شهادة امتثال.")}</p>
      </div>
      <div className="segmented compact" role="group" aria-label={translate(language, "snapshot")}>
        {(["baseline", "current"] as const).map((key) => <button key={key} aria-pressed={snapshot === key} onClick={() => setSnapshot(key)}>
          {key === "baseline" ? pick(language, "First check", "الفحص الأول") : pick(language, "After fixes", "بعد الإصلاح")}</button>)}
      </div>
    </header>
    <div className="framework-grid">{coverage.map((framework) => {
      const names = plainNames[framework.frameworkId];
      const shown = referenceStatuses.filter((status) => framework.statusCounts[status] > 0);
      return <article className="framework-tile" key={framework.frameworkId}>
        <div className="framework-tile-head">
          <div>
            <h3>{pick(language, ...names.name)}</h3>
            <p>{pick(language, ...names.issuer)}</p>
          </div>
          <bdi dir="ltr" className="framework-code">{framework.frameworkId}</bdi>
        </div>
        <div className="framework-bar" aria-hidden="true">{shown.map((status) => <span key={status} style={{ flexGrow: framework.statusCounts[status], background: color(status) }} />)}</div>
        <ul className="framework-badges">{shown.map((status) => <li key={status} className={`framework-badge tone-${statusTone[status]}`}>
          <span className="framework-dot" style={{ background: color(status) }} aria-hidden="true" />{pick(language, ...statusLabels[status])}<strong>{framework.statusCounts[status]}</strong></li>)}</ul>
        <p className="framework-scope">{coverageNote(framework, language)}</p>
        <details className="framework-details">
          <summary>{pick(language, "Show requirements", "عرض المتطلبات")}</summary>
          <ul className="framework-list">{framework.references.map((item) => {
            const reference = controlReferences[item.referenceId];
            return <li key={item.referenceId}>
              <div className="framework-req">
                <strong>{pick(language, reference.title, reference.titleAr)}</strong>
                <span>{referenceDetail(item, language)}</span>
              </div>
              <span className={`framework-badge tone-${statusTone[item.status]}`}><span className="framework-dot" style={{ background: color(item.status) }} aria-hidden="true" />{pick(language, ...statusLabels[item.status])}</span>
              <bdi dir="ltr" className="framework-code">{item.controlId}</bdi>
            </li>;
          })}</ul>
        </details>
      </article>;
    })}</div>
    <p className="framework-note">{pick(language, mappingLimitation, mappingLimitationAr)}</p>
  </section>;
}

export function FindingFrameworkReferences({ ruleId, language }: { ruleId: string; language: Language }) {
  const references = referencesForRule(ruleId);
  if (!references.length) return null;
  return <div className="finding-frameworks">
    <h3>{pick(language, "Related Saudi requirements", "متطلبات سعودية مرتبطة")}</h3>
    <ul>{references.map((reference) => <li key={reference.referenceId}>
      <span>{pick(language, reference.title, reference.titleAr)}</span><small>{pick(language, ...plainNames[reference.frameworkId].name)} · <bdi dir="ltr" className="framework-code">{reference.controlId}</bdi></small>
    </li>)}</ul>
    <p>{pick(language, mappingLimitation, mappingLimitationAr)}</p>
  </div>;
}
