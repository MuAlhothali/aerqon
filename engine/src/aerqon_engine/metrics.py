"""Assurance metrics computed from evaluations and verified workflow outcomes.

Mirrors ``src/application/metrics.ts``. Every figure is derived from supplied
evidence; none is typed in. They describe one assessment's evidence and are not
a posture score, benchmark or claim about a real customer. Rounding uses
integer arithmetic so both implementations produce identical decimals.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any, Final

from .jsonsafe import is_timestamp

SEVERITIES: Final = ("CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO")
_HOUR_MS: Final = 3_600_000


class MetricsError(ValueError):
    """Metrics input is inconsistent (for example, resolution before detection)."""


def ratio(numerator: int, denominator: int) -> dict[str, Any]:
    if numerator < 0 or denominator < 0 or numerator > denominator:
        raise MetricsError("Ratio requires 0 <= numerator <= denominator.")
    percent = None if denominator == 0 else ((numerator * 2000 + denominator) // (2 * denominator)) / 10
    return {"numerator": numerator, "denominator": denominator, "percent": _number(percent)}


def _number(value: float | None) -> int | float | None:
    """JSON numbers as JavaScript writes them: 100.0 is 100."""
    if value is None:
        return None
    return int(value) if float(value).is_integer() else value


def _milliseconds(timestamp: object) -> int:
    if not is_timestamp(timestamp):
        raise MetricsError("Invalid metrics timestamp.")
    assert isinstance(timestamp, str)
    # Integer arithmetic like JavaScript's Date.parse. datetime cannot represent
    # year 0000, which the shared timestamp format allows.
    year, month, day = int(timestamp[0:4]), int(timestamp[5:7]), int(timestamp[8:10])
    hour, minute, second, millis = int(timestamp[11:13]), int(timestamp[14:16]), int(timestamp[17:19]), int(timestamp[20:23])
    return ((_days_from_civil(year, month, day) * 24 + hour) * 60 + minute) * 60_000 + second * 1000 + millis


def _days_from_civil(year: int, month: int, day: int) -> int:
    """Days since 1970-01-01 in the proleptic Gregorian calendar (H. Hinnant)."""
    year -= month <= 2
    era = year // 400
    year_of_era = year - era * 400
    day_of_year = (153 * (month + (-3 if month > 2 else 9)) + 2) // 5 + day - 1
    day_of_era = year_of_era * 365 + year_of_era // 4 - year_of_era // 100 + day_of_year
    return era * 146_097 + day_of_era - 719_468


def compute_metrics(evaluations: Sequence[dict[str, Any]], findings: Sequence[dict[str, Any]]) -> dict[str, Any]:
    states = [item["evaluationState"] for item in evaluations]
    applicable = [state for state in states if state != "NOT_APPLICABLE"]
    in_scope = [state for state in applicable if state != "NOT_EVALUATED"]
    conclusive = sum(1 for state in in_scope if state in ("PASS", "FAIL"))
    gaps = sum(1 for state in states if state in ("UNKNOWN", "PARTIAL_EVIDENCE", "ACCESS_DENIED"))
    by_severity = dict.fromkeys(SEVERITIES, 0)
    for finding in findings:
        if finding["severity"] not in by_severity:
            raise MetricsError("Unknown severity.")
        by_severity[finding["severity"]] += 1
    resolved = [finding for finding in findings if finding["remediationState"] == "RESOLVED"]
    durations = []
    for finding in resolved:
        if not finding.get("resolvedAt"):
            raise MetricsError("A resolved finding requires its verification time.")
        span = _milliseconds(finding["resolvedAt"]) - _milliseconds(finding["detectedAt"])
        if span < 0:
            raise MetricsError("Resolution cannot precede detection.")
        durations.append(span)
    total, count = sum(durations), len(durations)
    baseline = [finding for finding in findings if finding["origin"] == "BASELINE"]
    return {
        "applicableEvaluations": len(applicable),
        "conclusiveCoverage": ratio(conclusive, len(in_scope)),
        "evidenceGaps": gaps,
        "findings": len(findings),
        "findingsBySeverity": by_severity,
        "verifiedResolution": ratio(len(resolved), len(findings)),
        "openHighSeverity": sum(
            1 for f in findings if f["remediationState"] != "RESOLVED" and f["severity"] in ("HIGH", "CRITICAL")
        ),
        "meanHoursToVerifiedResolution": _number(((total * 20 + count * _HOUR_MS) // (count * 2 * _HOUR_MS)) / 10)
        if count else None,
        "freshRecheckEvidence": ratio(sum(1 for f in baseline if f["evidenceFreshness"] == "FRESH"), len(baseline)),
    }
