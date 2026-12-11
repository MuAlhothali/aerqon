"use client";
import type { AssuranceMetrics, Ratio } from "../application/metrics";
import { CountUp } from "./count-up";
import { translate, type Language, type MessageKey } from "./i18n";

function format(value: number, language: Language, decimals = 0): string {
  return new Intl.NumberFormat(language === "ar" ? "ar-SA-u-nu-latn" : "en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value);
}

function Ring({ ratio }: { ratio: Ratio }) {
  const value = ratio.percent ?? 0;
  return <svg className="assurance-ring" viewBox="0 0 36 36" aria-hidden="true">
    <circle className="ring-track" cx="18" cy="18" r="15.5" pathLength={100} />
    <circle className="ring-fill" cx="18" cy="18" r="15.5" pathLength={100} style={{ strokeDashoffset: 100 - value }} />
  </svg>;
}

// Every figure is computed from evaluations and the verified workflow
// (src/application/metrics.ts); the Python engine computes the same values.
export function AssuranceMetricsPanel({ metrics, language }: { metrics: AssuranceMetrics; language: Language }) {
  const t = (key: MessageKey) => translate(language, key);
  const ratios: [MessageKey, MessageKey, Ratio][] = [
    ["conclusiveCoverage", "conclusiveCoverageNote", metrics.conclusiveCoverage],
    ["verifiedResolutionRate", "verifiedResolutionNote", metrics.verifiedResolution],
    ["freshRecheck", "freshRecheckNote", metrics.freshRecheckEvidence],
  ];
  const hours = metrics.meanHoursToVerifiedResolution;
  return <section className="assurance-metrics" aria-labelledby="assurance-metrics-title">
    <div className="assurance-heading">
      <div><p className="eyebrow">{t("computedFromEvidence")}</p><h2 id="assurance-metrics-title">{t("assuranceMetrics")}</h2></div>
      <span className="assurance-badge">{"DEMO DATA · SYNTHETIC"}</span>
    </div>
    <div className="assurance-grid">
      {ratios.map(([label, note, ratio]) => <div className="assurance-card" key={label}>
        <Ring ratio={ratio} />
        <div>
          <span className="assurance-label">{t(label)}</span>
          <strong className="assurance-value" aria-label={ratio.percent === null ? t("notAvailable") : format(ratio.percent, language, 1) + "%"}>
            {ratio.percent === null ? "—" : <><CountUp value={ratio.percent} decimals={1} /><small>%</small></>}
          </strong>
          <span className="assurance-fraction"><bdi dir="ltr">{ratio.numerator} / {ratio.denominator}</bdi> · {t(note)}</span>
        </div>
      </div>)}
      <div className="assurance-card">
        <svg className="assurance-glyph" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="7.5" /><path d="M12 9v4l2.5 2 M10 2.5h4 M12 2.5v3" /></svg>
        <div>
          <span className="assurance-label">{t("meanTimeToVerify")}</span>
          <strong className="assurance-value" aria-label={hours === null ? t("notAvailable") : format(hours, language, 1) + " " + t("hours")}>
            {hours === null ? "—" : <><CountUp value={hours} decimals={1} /><small>{t("hoursShort")}</small></>}
          </strong>
          <span className="assurance-fraction">{t("meanTimeNote")}</span>
        </div>
      </div>
    </div>
    <dl className="assurance-ledger">
      <div><dt>{t("applicableEvaluations")}</dt><dd>{metrics.applicableEvaluations}</dd></div>
      <div><dt>{t("checksNeedEvidence")}</dt><dd>{metrics.evidenceGaps}</dd></div>
      <div><dt>{t("openHighSeverity")}</dt><dd>{metrics.openHighSeverity}</dd></div>
      <div><dt>{t("confirmed")}</dt><dd>{metrics.findings}</dd></div>
    </dl>
    <p className="assurance-note">{t("metricsDisclaimer")}</p>
  </section>;
}
