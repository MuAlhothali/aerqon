import type { PrototypeProjection } from "../application/prototype-workflow";
import type { Language } from "./i18n";

// AERQON's core logic as a sequence: OBSERVE → EVALUATE → ACT → RECHECK → VERIFY.
// Every count is derived from the projection; the last stage is the only one
// that proves anything, so it is the only one given emphasis.
interface Stage { key: string; en: [string, string]; ar: [string, string]; count: number; }

export function chainStages(model: PrototypeProjection): Stage[] {
  const applicable = model.baseline.evaluations.filter((item) => item.evaluationState !== "NOT_APPLICABLE").length;
  const owners = new Set(model.details.map((item) => item.action.owner)).size;
  const rechecked = model.details.filter((item) => item.origin === "BASELINE" && item.evidenceFreshness === "FRESH").length;
  return [
    { key: "observe", count: model.baseline.evidence.length,
      en: ["Observe", `observations from ${model.baseline.sourceManifest.length} sources`], ar: ["الرصد", `ملاحظة من ${model.baseline.sourceManifest.length} مصادر`] },
    { key: "evaluate", count: applicable,
      en: ["Evaluate", `applicable checks, ${model.baseline.findings.length} failed`], ar: ["التقييم", `فحصًا منطبقًا، فشل منها ${model.baseline.findings.length}`] },
    { key: "act", count: model.details.length,
      en: ["Act", `findings assigned to ${owners} owners`], ar: ["المعالجة", `ملاحظات أُسندت إلى ${owners} فرق`] },
    { key: "recheck", count: rechecked,
      en: ["Recheck", "findings re-observed with fresh evidence"], ar: ["إعادة الفحص", "ملاحظات أُعيد رصدها بأدلة حديثة"] },
    { key: "verify", count: model.summary.resolved,
      en: ["Verify", "resolved by fresh PASS evidence"], ar: ["التحقق", "عولجت بدليل PASS حديث"] },
  ];
}

export function AssuranceChain({ model, language }: { model: PrototypeProjection; language: Language }) {
  const stages = chainStages(model);
  const title = language === "ar" ? "سلسلة التحقق" : "Assurance chain";
  const note = language === "ar"
    ? "كل مرحلة تعتمد على السابقة. الإبلاغ عن الإصلاح لا يتجاوز مرحلة التحقق."
    : "Each stage depends on the one before. A reported fix never skips verification.";
  return <section className="assurance-chain" aria-labelledby="assurance-chain-title">
    <div className="chain-heading"><h2 id="assurance-chain-title">{title}</h2><p>{note}</p></div>
    <ol className="chain-track">
      {stages.map((stage, index) => {
        const [name, caption] = language === "ar" ? stage.ar : stage.en;
        return <li key={stage.key} className={"chain-stage chain-" + stage.key} style={{ "--stage": index } as React.CSSProperties}>
          <span className="chain-node" aria-hidden="true">{stage.key === "verify"
            ? <svg viewBox="0 0 24 24"><path d="M6.5 12.5 10.5 16.5 17.5 8.5" /></svg> : index + 1}</span>
          <span className="chain-name">{name}</span>
          <strong className="chain-count">{stage.count}</strong>
          <span className="chain-caption">{caption}</span>
        </li>;
      })}
    </ol>
  </section>;
}
