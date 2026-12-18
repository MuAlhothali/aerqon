"""Regression tests for malformed requests that used to escape as HTTP 500.

Every hostile body must get a JSON 4xx answer with the security headers, never
an unhandled exception.
"""

import json

import pytest
from fastapi.testclient import TestClient

from aerqon_engine.api import create_app
from aerqon_engine.cli import MAX_FILE_BYTES, main
from aerqon_engine.jsonsafe import BoundedJsonError, parse_bounded
from aerqon_engine.metrics import MetricsError, compute_metrics

client = TestClient(create_app(), raise_server_exceptions=False)
JSON = {"content-type": "application/json"}
FINDING = {"severity": "HIGH", "remediationState": "OPEN", "detectedAt": "2026-01-01T00:00:00.000Z",
           "evidenceFreshness": "FRESH", "origin": "BASELINE"}


def raw(path: str, body: bytes) -> object:
    return client.post(path, content=body, headers=JSON)


def test_integer_beyond_python_digit_limit_is_malformed_not_a_crash() -> None:
    with pytest.raises(BoundedJsonError):
        parse_bounded(b"1" * 5000, 1_048_576)
    response = raw("/v1/evaluate", b'{"ruleId":"SG-001","evidence":' + b"1" * 5000 + b"}")
    assert response.status_code == 400


@pytest.mark.parametrize("rule_id", [["SG-001"], {"a": 1}, 7, None, True])
def test_non_string_rule_ids_are_rejected(rule_id: object) -> None:
    response = raw("/v1/evaluate", json.dumps({"ruleId": rule_id, "context": {}, "evidence": []}).encode())
    assert response.status_code == 422


def test_non_string_rule_ids_in_exclusions_are_rejected() -> None:
    body = {"assessmentId": "a", "evaluatedAt": "2026-01-01T00:00:00.000Z", "evidence": [],
            "excludedChecks": [{"ruleId": ["SG-001"], "resourceId": "r"}]}
    assert raw("/v1/assessments/evaluate", json.dumps(body).encode()).status_code == 422


@pytest.mark.parametrize("missing", ["severity", "remediationState", "detectedAt", "evidenceFreshness", "origin"])
def test_findings_missing_a_required_field_are_rejected(missing: str) -> None:
    finding = {key: value for key, value in FINDING.items() if key != missing}
    response = raw("/v1/metrics", json.dumps({"evaluations": [], "findings": [finding]}).encode())
    assert response.status_code == 422


def test_year_zero_timestamps_match_javascript() -> None:
    # Date.parse("0000-01-01T00:00:00.000Z") === -62167219200000 in JavaScript.
    resolved = {**FINDING, "remediationState": "RESOLVED", "detectedAt": "0000-01-01T00:00:00.000Z",
                "resolvedAt": "0000-01-01T01:00:00.000Z"}
    assert compute_metrics([], [resolved])["meanHoursToVerifiedResolution"] == 1
    response = raw("/v1/metrics", json.dumps({"evaluations": [], "findings": [resolved]}).encode())
    assert response.status_code == 200


def test_unicode_digit_content_length_is_refused() -> None:
    # "²".isdigit() is True in Python, but int("²") raises; send the raw bytes.
    response = client.post("/v1/evaluate", content=b"{}",
                           headers=[(b"content-type", b"application/json"), (b"content-length", "\u00b2".encode())])
    assert response.status_code == 413


def test_unexpected_errors_return_json_with_security_headers() -> None:
    app = create_app()

    @app.get("/boom")
    def boom() -> None:
        raise RuntimeError("internal detail that must not leak")

    response = TestClient(app, raise_server_exceptions=False).get("/boom")
    assert response.status_code == 500
    assert response.json() == {"error": "Internal error."}
    assert "internal detail" not in response.text
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["cache-control"] == "no-store"


def test_unknown_severity_is_a_metrics_error() -> None:
    with pytest.raises(MetricsError):
        compute_metrics([], [{**FINDING, "severity": "BANANA"}])


def test_cli_reads_at_most_the_limit(tmp_path, capsys) -> None:  # type: ignore[no-untyped-def]
    path = tmp_path / "big.json"
    path.write_bytes(b"[" + b" " * (MAX_FILE_BYTES + 10) + b"]")
    assert main(["assess", str(path), "--assessment", "a", "--at", "2026-01-01T00:00:00.000Z"]) == 2
    assert "size limit" in capsys.readouterr().err
