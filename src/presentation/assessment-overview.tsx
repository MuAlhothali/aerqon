import type { FindingDetailProjection, PrototypeProjection } from "../application/prototype-workflow";
import { translate, type Language, type MessageKey } from "./i18n";
import { findingTitle } from "./finding-detail";
import { Status, Technical } from "./primitives";
import { FrameworkSummaryRow } from "./framework-alignment";
import { pick, useWorkspaceProfile } from "./workspace-profile";
import { Card, ControlMatrix, EvaluationDonut, KpiRow, RemediationDonut, ServiceBars, SnapshotComparison, VerificationFunnel } from "./dashboard";

interface Props {
  model: PrototypeProjection; language: Language;
  onFinding: (detail: FindingDetailProjection) => void;
  onNavigate: (view: "actions" | "findings" | "recheck" | "coverage" | "frameworks") => void;
}

// Assessment dashboard: figures first, prose last. Every number is computed
// from the baseline and recheck projections.
export function AssessmentOverview({ model, language, onFinding, onNavigate }: Props) {
  const t = (key: MessageKey) => translate(language, key);
  const ar = language === "ar";
  const profile = useWorkspaceProfile();
  const verified = model.details.filter((item) => item.verification === "VERIFIED_RESOLVED");
  const queue = model.actions.filter((d) => d.finding.remediationState !== "RESOLVED");
  const resources = new Set(model.baseline.evidence.map((item) => [item.accountPlaceholder, item.region, item.service, item.resourceType, item.resourceId].join("|"))).size;
  const context: [number | string, string][] = [
    [model.baseline.ruleManifest.length, ar ? "القواعد" : "Controls"], [resources, ar ? "الموارد" : "Resources"],
    [model.baseline.evidence.length, ar ? "عمليات الرصد" : "Observations"], [model.baseline.sourceManifest.length, ar ? "المصادر" : "Sources"],
    [`${new Set(model.baseline.evidence.map((e) => e.region)).size} / ${model.baseline.assessment.regions.length}`, ar ? "المناطق" : "Regions"],
  ];
  return <div className="dashboard">
    <section className="dash-context" aria-label={t("overview")}>
      <div className="dash-context-title"><h2>{pick(profile.review, language)}</h2>
        <span><bdi dir="ltr" className="technical">{model.baseline.generatedAt.slice(0, 10)} → {model.current.generatedAt.slice(0, 10)}</bdi></span></div>
      <dl className="dash-context-facts">{context.map(([value, label]) => <div key={label}><dt>{label}</dt><dd><bdi dir="ltr">{value}</bdi></dd></div>)}</dl>
    </section>

    <KpiRow model={model} language={language} onNavigate={onNavigate} />

    <div className="dash-grid dash-grid-charts">
      <EvaluationDonut projection={model.current} language={language} />
      <SnapshotComparison model={model} language={language} />
      <RemediationDonut model={model} language={language} />
    </div>

    <ControlMatrix model={model} language={language} onFinding={onFinding} />

    <div className="dash-grid dash-grid-work">
      <Card title={t("activeWork")} aside={<button className="text-link" onClick={() => onNavigate("actions")}>{t("actions")} <span className="direction-arrow" aria-hidden="true">→</span></button>}>
        <table className="queue-table">
          <caption className="sr-only">{t("activeWork")}</caption>
          <thead><tr><th>{t("priority")}</th><th>{t("rule")}</th><th>{t("resource")}</th><th>{t("owner")}</th><th>{t("remediation")}</th></tr></thead>
          <tbody>{queue.map((d) => <tr key={d.finding.findingId}>
            <td><span className="priority-band">{d.finding.priorityBand}</span></td>
            <td><button className="table-link" onClick={() => onFinding(d)}><Technical>{d.finding.ruleId}</Technical><span className="queue-title">{findingTitle(d, language)}</span></button></td>
            <td><Technical>{d.finding.resourceId}</Technical></td>
            <td>{d.action.owner}</td>
            <td><Status value={d.finding.remediationState} language={language} kind="remediation" /></td>
          </tr>)}</tbody>
        </table>
      </Card>
      <div className="dash-stack">
        <VerificationFunnel model={model} language={language} />
        <Card title={t("verifiedOutcomes")} className="outcome-card">
          {!verified.length && <p>{t("noVerified")}</p>}
          {verified.map((detail) => <div className="verified-outcome" key={detail.finding.findingId}>
            <div className="verified-head"><Status value={detail.verification} language={language} kind="verification" /><Technical>{detail.finding.ruleId} · v{detail.finding.ruleVersion}</Technical></div>
            <button className="table-link" onClick={() => onFinding(detail)}><Technical>{detail.finding.resourceId}</Technical></button>
            <div className="compact-transition"><Status value={detail.baselineEvaluation?.evaluationState ?? "NO_BASELINE"} language={language} /><span className="direction-arrow" aria-hidden="true">→</span><Status value={detail.currentEvaluation?.evaluationState ?? "UNKNOWN"} language={language} /></div>
          </div>)}
        </Card>
      </div>
    </div>

    <FrameworkSummaryRow projection={model.current} language={language} onOpen={() => onNavigate("frameworks")} />

    <div className="dash-grid dash-grid-two">
      <ServiceBars model={model} language={language} />
      <Card title={t("limitations")} className="limits-card">
        <p>{t("limitationSummary")}</p>
        <p>{t("excluded")}</p>
      </Card>
    </div>
  </div>;
}
