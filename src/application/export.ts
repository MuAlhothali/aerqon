import type { AssessmentProjection } from "./assessment-projection";
import { compareText } from "../domain/evaluate";
import { referencesForRule } from "../domain/frameworks";

// CSV export of evaluations. Spreadsheet apps execute cells that start with
// =, +, -, @, tab or carriage return as formulas (CSV injection), so such
// cells are prefixed with an apostrophe. Every cell is quoted and inner quotes
// are doubled (RFC 4180). Line breaks are CRLF.
export function csvCell(value: string | number | boolean | null | undefined): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

export function toCsv(rows: readonly (readonly (string | number | boolean | null | undefined)[])[]): string {
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export const evaluationCsvHeader = ["assessmentId", "snapshotGeneratedAt", "resourceId", "service", "resourceType", "region", "ruleId", "ruleVersion",
  "evaluationState", "diagnosticCode", "severity", "confidence", "evidenceCompleteness", "evidenceIds", "frameworkReferences", "classification"] as const;

export function evaluationsCsv(projection: AssessmentProjection): string {
  const rows = projection.evaluations
    .filter((item) => item.resource)
    .map((item) => [projection.assessment.assessmentId, projection.generatedAt, item.resource!.resourceId, item.resource!.service,
      item.resource!.resourceType, item.resource!.region, item.ruleId, item.ruleVersion, item.evaluationState, item.diagnosticCode,
      item.severity, item.confidence, item.evidenceCompleteness, item.evidenceIds.join(" "), referencesForRule(item.ruleId).map((reference) => reference.referenceId).join("; "), "DEMO DATA / SYNTHETIC ENVIRONMENT / NOT CUSTOMER DATA"])
    .sort((a, b) => compareText(String(a[2]), String(b[2])) || compareText(String(a[6]), String(b[6])));
  return toCsv([evaluationCsvHeader, ...rows]);
}
