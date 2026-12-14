"use client";
import { frameworks, projectAlignment, type AlignmentStrength, type ControlReference, type FrameworkId } from "../application/control-alignment";
import type { AssessmentProjection } from "../application/assessment-projection";
import { ruleArabic, translate, type Language, type MessageKey } from "./i18n";
import { Card } from "./dashboard";
import { Technical } from "./primitives";

const shortName: Record<FrameworkId, readonly [string, string]> = {
  AWS_FSBP: ["AWS FSBP", "AWS FSBP"], CIS_AWS_5: ["CIS AWS v5.0", "CIS AWS v5.0"], NIST_800_53: ["NIST 800-53 r5", "NIST 800-53 r5"], NCA_ECC: ["NCA ECC-2:2024", "NCA ECC-2:2024"],
};

function Reference({ item, language }: { item: ControlReference; language: Language }) {
  const label = translate(language, item.strength as MessageKey);
  return <span className="control-chip" data-strength={item.strength} title={[item.title, item.note].filter(Boolean).join(" — ")}>
    <bdi dir="ltr" className="technical">{item.controlId}</bdi><span className="sr-only"> · {label}</span><span aria-hidden="true" className="chip-strength">{strengthMark(item.strength)}</span>
  </span>;
}
const strengthMark = (strength: AlignmentStrength) => strength === "EQUIVALENT" ? "=" : strength === "PARTIAL" ? "≈" : "~";

// Summary bars per framework: mapped controls split by the evidence AERQON holds.
export function FrameworkSummaryRow({ projection, language, onOpen }: { projection: AssessmentProjection; language: Language; onOpen?: () => void }) {
  const t = (key: MessageKey) => translate(language, key);
  const { summaries } = projectAlignment(projection.evaluations, projection.ruleManifest.map((rule) => rule.ruleId));
  return <Card title={t("frameworkAlignment")} className="framework-card" aside={onOpen && <button className="text-link" onClick={onOpen}>{t("viewFrameworks")} <span className="direction-arrow" aria-hidden="true">→</span></button>}>
    <ul className="framework-summary" aria-label={t("frameworkAlignment")}>{summaries.map((item) => {
      const total = Math.max(item.mappedControls, 1);
      return <li key={item.framework.id}>
        <div className="framework-summary-head"><strong>{shortName[item.framework.id][language === "ar" ? 1 : 0]}</strong><span><bdi dir="ltr">{item.mappedControls}</bdi> {t("mappedControls")}</span></div>
        <div className="framework-bar" role="img" aria-label={`${item.withFailingEvidence} ${t("failingEvidence")}, ${item.withPassingEvidenceOnly} ${t("passingEvidence")}, ${item.withoutConclusiveEvidence} ${t("inconclusiveEvidence")}`}>
          <span data-kind="fail" style={{ inlineSize: `${(item.withFailingEvidence / total) * 100}%` }} />
          <span data-kind="pass" style={{ inlineSize: `${(item.withPassingEvidenceOnly / total) * 100}%` }} />
          <span data-kind="unknown" style={{ inlineSize: `${(item.withoutConclusiveEvidence / total) * 100}%` }} />
        </div>
        <dl className="framework-counts"><div><dt>{t("failingEvidence")}</dt><dd>{item.withFailingEvidence}</dd></div><div><dt>{t("passingEvidence")}</dt><dd>{item.withPassingEvidenceOnly}</dd></div><div><dt>{t("inconclusiveEvidence")}</dt><dd>{item.withoutConclusiveEvidence}</dd></div></dl>
      </li>;
    })}</ul>
  </Card>;
}

export function FrameworkAlignment({ projection, language }: { projection: AssessmentProjection; language: Language }) {
  const t = (key: MessageKey) => translate(language, key);
  const { rows } = projectAlignment(projection.evaluations, projection.ruleManifest.map((rule) => rule.ruleId));
  const title = (ruleId: string) => language === "ar" ? ruleArabic[ruleId]?.title : projection.ruleManifest.find((rule) => rule.ruleId === ruleId)?.title;
  return <>
    <FrameworkSummaryRow projection={projection} language={language} />
    <Card title={t("alignmentMatrix")} className="alignment-card">
      <div className="table-wrap" role="region" tabIndex={0} aria-label={t("alignmentMatrix")}>
        <table className="alignment-table"><caption className="sr-only">{t("alignmentMatrix")}</caption>
          <thead><tr><th>{t("rule")}</th><th>{t("evaluation")}</th>{frameworks.map((item) => <th key={item.id}><bdi dir="ltr">{shortName[item.id][0]}</bdi></th>)}</tr></thead>
          <tbody>{rows.map((row) => <tr key={row.ruleId}>
            <th scope="row"><Technical>{row.ruleId} v{row.ruleVersion}</Technical><span className="table-sub">{title(row.ruleId)}</span></th>
            <td><div className="alignment-counts">
              <span data-status="PASS">{t("PASS")} <bdi dir="ltr">{row.counts.PASS}</bdi></span>
              <span data-status="FAIL">{t("FAIL")} <bdi dir="ltr">{row.counts.FAIL}</bdi></span>
              {row.counts.UNCERTAIN > 0 && <span data-status="UNKNOWN">{t("uncertainChecks")} <bdi dir="ltr">{row.counts.UNCERTAIN}</bdi></span>}
            </div></td>
            {frameworks.map((framework) => <td key={framework.id}><div className="chip-row">{row.references.filter((item) => item.framework === framework.id).map((item) => <Reference key={item.controlId} item={item} language={language} />)}</div></td>)}
          </tr>)}</tbody>
        </table>
      </div>
      <p className="alignment-legend" dir="ltr"><span>= {translate(language, "EQUIVALENT")}</span><span>≈ {translate(language, "PARTIAL")}</span><span>~ {translate(language, "RELATED")}</span></p>
    </Card>
    <div className="limitations"><h3>{t("limitations")}</h3><p>{t("alignmentDisclaimer")}</p>
      <ul className="source-links">{frameworks.map((item) => <li key={item.id}><a href={item.url} rel="noreferrer noopener" target="_blank">{item.name} · {item.version}</a> <span className="muted">({item.publisher})</span></li>)}</ul></div>
  </>;
}
