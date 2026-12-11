"""HTTP service for the evidence engine (FastAPI).

Read-only and stateless: requests are evaluated and discarded. No AWS calls, no
credentials, no persistence. Every body is size-capped before parsing and then
passes the same bounded-JSON validation as the TypeScript domain.

FUTURE / NOT IMPLEMENTED: authentication, tenancy, durable history.
"""

from __future__ import annotations

import os
from collections.abc import Awaitable, Callable
from typing import Any, Final

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response

from . import __version__
from .evaluate import EVALUATION_STATES, EvaluationContextError, evaluate_assessment, evaluate_rule
from .frameworks import FRAMEWORKS, REFERENCES, RULE_MAP, framework_coverage
from .jsonsafe import BoundedJsonError, is_timestamp, nonempty, parse_bounded
from .metrics import MetricsError, compute_metrics
from .rules import CONFIDENCE_POLICY, RULES

MAX_BODY_BYTES: Final = 1_048_576
LABELS: Final = {
    "classification": "DEMO DATA",
    "environment": "SYNTHETIC ENVIRONMENT",
    "customerData": "NOT CUSTOMER DATA",
    "cloudAccess": "NO LIVE AWS",
}
_SECURITY_HEADERS: Final = {
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
}


class RequestError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


def create_app() -> FastAPI:
    docs = os.environ.get("AERQON_ENABLE_DOCS") == "1"
    app = FastAPI(
        title="AERQON Evidence Engine",
        version=__version__,
        description="Synthetic prototype. DEMO DATA / SYNTHETIC ENVIRONMENT / NOT CUSTOMER DATA / NO LIVE AWS.",
        docs_url="/docs" if docs else None, redoc_url=None, openapi_url="/openapi.json" if docs else None,
    )

    @app.middleware("http")
    async def harden(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        response = await call_next(request)
        for name, value in _SECURITY_HEADERS.items():
            if not (docs and request.url.path == "/docs" and name == "Content-Security-Policy"):
                response.headers[name] = value
        return response

    @app.exception_handler(RequestError)
    async def request_error(_: Request, error: RequestError) -> JSONResponse:
        return JSONResponse({"error": error.message}, status_code=error.status)

    async def body(request: Request) -> dict[str, Any]:
        if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
            raise RequestError(415, "Expected application/json.")
        declared = request.headers.get("content-length")
        if declared is not None and (not declared.isdigit() or int(declared) > MAX_BODY_BYTES):
            raise RequestError(413, "Request body exceeds the size limit.")
        chunks: list[bytes] = []
        size = 0
        async for chunk in request.stream():
            size += len(chunk)
            if size > MAX_BODY_BYTES:
                raise RequestError(413, "Request body exceeds the size limit.")
            chunks.append(chunk)
        try:
            data = parse_bounded(b"".join(chunks), MAX_BODY_BYTES)
        except BoundedJsonError as error:
            raise RequestError(400, "Body is malformed, unsafe, or exceeds documented limits.") from error
        if not isinstance(data, dict):
            raise RequestError(400, "Expected a JSON object.")
        return data

    def only(data: dict[str, Any], *keys: str) -> None:
        if any(key not in keys for key in data):
            raise RequestError(400, "Unexpected field.")

    @app.get("/health")
    def health() -> dict[str, Any]:
        return {"status": "ok", "engine": __version__, **LABELS}

    @app.get("/v1/rules")
    def rules() -> dict[str, Any]:
        return {"rules": [{**RULES[key], "confidencePolicy": CONFIDENCE_POLICY} for key in sorted(RULES)], **LABELS}

    @app.post("/v1/evaluate")
    async def evaluate(request: Request) -> dict[str, Any]:
        data = await body(request)
        only(data, "ruleId", "context", "evidence")
        if data.get("ruleId") not in RULES:
            raise RequestError(422, "Unsupported rule.")
        try:
            evaluation = evaluate_rule(data["ruleId"], data.get("evidence"), data.get("context"))  # type: ignore[arg-type]
        except EvaluationContextError as error:
            raise RequestError(422, str(error)) from error
        return {"evaluation": evaluation, **LABELS}

    @app.post("/v1/assessments/evaluate")
    async def assess(request: Request) -> dict[str, Any]:
        """Evaluate every rule for every observed resource and compute snapshot metrics."""
        data = await body(request)
        only(data, "assessmentId", "evaluatedAt", "evidence", "excludedChecks")
        if not nonempty(data.get("assessmentId")) or not is_timestamp(data.get("evaluatedAt")):
            raise RequestError(422, "Invalid assessment context.")
        excluded_raw = data.get("excludedChecks", [])
        if not isinstance(excluded_raw, list) or not all(
            isinstance(item, dict) and set(item) == {"ruleId", "resourceId"}
            and item["ruleId"] in RULES and nonempty(item["resourceId"]) for item in excluded_raw
        ):
            raise RequestError(422, "Invalid explicit resource/control scope.")
        excluded = {(item["ruleId"], item["resourceId"]) for item in excluded_raw}
        try:
            evaluations = evaluate_assessment(
                data.get("evidence"), data["assessmentId"], data["evaluatedAt"],
                lambda rule_id, resource_id: (rule_id, resource_id) in excluded,
            )
        except EvaluationContextError as error:
            raise RequestError(422, str(error)) from error
        counts = dict.fromkeys(EVALUATION_STATES, 0)
        for item in evaluations:
            counts[item["evaluationState"]] += 1
        # A single snapshot has no verified workflow yet: every FAIL is an open finding.
        findings = [{"severity": item["severity"], "remediationState": "OPEN", "detectedAt": item["evaluatedAt"],
                     "evidenceFreshness": "FRESH", "origin": "BASELINE"}
                    for item in evaluations if item["evaluationState"] == "FAIL"]
        return {"evaluations": evaluations, "coverage": {"counts": counts, "total": len(evaluations)},
                "metrics": compute_metrics(evaluations, findings), **LABELS}

    @app.get("/v1/frameworks")
    def frameworks() -> dict[str, Any]:
        return {"frameworks": FRAMEWORKS, "references": REFERENCES, "ruleMap": RULE_MAP,
                "limitation": "Mapped rules supply partial technical evidence only; AERQON does not certify compliance.",
                **LABELS}

    @app.post("/v1/frameworks/coverage")
    async def coverage(request: Request) -> dict[str, Any]:
        data = await body(request)
        only(data, "evaluations")
        evaluations = data.get("evaluations")
        if not isinstance(evaluations, list) or not all(
                isinstance(e, dict) and set(e) == {"ruleId", "evaluationState"} and nonempty(e["ruleId"])
                and e["evaluationState"] in EVALUATION_STATES for e in evaluations):
            raise RequestError(422, "Expected evaluations of {ruleId, evaluationState}.")
        return {"coverage": framework_coverage(evaluations), **LABELS}

    @app.post("/v1/metrics")
    async def metrics(request: Request) -> dict[str, Any]:
        data = await body(request)
        only(data, "evaluations", "findings")
        evaluations, findings = data.get("evaluations"), data.get("findings")
        if not isinstance(evaluations, list) or not isinstance(findings, list):
            raise RequestError(422, "Expected evaluations and findings arrays.")
        try:
            _check_metrics_input(evaluations, findings)
            return {"metrics": compute_metrics(evaluations, findings), **LABELS}
        except MetricsError as error:
            raise RequestError(422, str(error)) from error

    return app


def _check_metrics_input(evaluations: list[Any], findings: list[Any]) -> None:
    if not all(isinstance(e, dict) and set(e) == {"evaluationState"} and e["evaluationState"] in EVALUATION_STATES
               for e in evaluations):
        raise MetricsError("Invalid evaluation state.")
    states = ("OPEN", "ACKNOWLEDGED", "IN_PROGRESS", "RISK_ACCEPTED", "RESOLVED", "REOPENED")
    allowed = {"severity", "remediationState", "detectedAt", "resolvedAt", "evidenceFreshness", "origin"}
    for finding in findings:
        if (not isinstance(finding, dict) or not set(finding) <= allowed
                or finding.get("remediationState") not in states
                or finding.get("evidenceFreshness") not in ("FRESH", "HISTORICAL", "MISSING")
                or finding.get("origin") not in ("BASELINE", "RECHECK")
                or not is_timestamp(finding.get("detectedAt"))
                or ("resolvedAt" in finding and not is_timestamp(finding["resolvedAt"]))):
            raise MetricsError("Invalid finding.")


app = create_app()
