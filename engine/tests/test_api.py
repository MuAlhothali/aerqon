import json

from fastapi.testclient import TestClient

from aerqon_engine.api import MAX_BODY_BYTES, create_app
from aerqon_engine.cli import main
from aerqon_engine.rules import RULE_PACKS

client = TestClient(create_app())


def post(path: str, payload: object) -> object:
    return client.post(path, content=json.dumps(payload), headers={"content-type": "application/json"})


def test_health_carries_synthetic_labels_and_security_headers() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["cloudAccess"] == "NO LIVE AWS"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["cache-control"] == "no-store"
    assert "server" not in {key.lower() for key in response.headers if key.lower() == "x-powered-by"}


def test_docs_are_disabled_by_default() -> None:
    assert client.get("/docs").status_code == 404
    assert client.get("/openapi.json").status_code == 404


def test_rules_manifest() -> None:
    rules = client.get("/v1/rules").json()["rules"]
    versions = {rule["ruleId"]: rule["version"] for rule in rules}
    assert versions["SG-002"] == "1.3.0"
    assert versions["SG-003"] == "1.0.0"


def test_assessment_endpoint_returns_evaluations_and_computed_metrics(northstar_evidence: list[dict]) -> None:
    response = post("/v1/assessments/evaluate", {"assessmentId": "assessment-northstar-baseline",
                                                 "evaluatedAt": "2026-09-09T01:00:00.000Z", "evidence": northstar_evidence,
                                                 "ruleIds": list(RULE_PACKS["aerqon-core-1.4"])})
    assert response.status_code == 200
    body = response.json()
    assert body["coverage"]["counts"]["FAIL"] == 6
    assert body["metrics"]["findings"] == 6
    full = post("/v1/assessments/evaluate", {"assessmentId": "assessment-northstar-baseline",
                                             "evaluatedAt": "2026-09-09T01:00:00.000Z", "evidence": northstar_evidence}).json()
    assert full["coverage"]["counts"]["FAIL"] == 7
    assert post("/v1/assessments/evaluate", {"assessmentId": "a", "evaluatedAt": "2026-09-09T01:00:00.000Z",
                                              "evidence": [], "ruleIds": ["XX-1"]}).status_code == 422
    assert body["metrics"]["verifiedResolution"]["percent"] == 0
    assert body["classification"] == "DEMO DATA"


def test_evaluate_endpoint_matches_contract(contract: dict) -> None:
    case = contract["evaluations"][0]
    response = post("/v1/evaluate", {"ruleId": case["ruleId"], "context": case["context"], "evidence": case["evidence"]})
    assert response.json()["evaluation"] == case["expected"]


def test_metrics_endpoint_matches_contract(contract: dict) -> None:
    case = contract["metrics"][0]
    assert post("/v1/metrics", case["input"]).json()["metrics"] == case["expected"]


def test_hostile_requests_are_refused() -> None:
    assert client.post("/v1/evaluate", content="{}", headers={"content-type": "text/plain"}).status_code == 415
    assert client.post("/v1/evaluate", content="x" * (MAX_BODY_BYTES + 1),
                       headers={"content-type": "application/json"}).status_code == 413
    assert client.post("/v1/evaluate", content='{"ruleId": NaN}',
                       headers={"content-type": "application/json"}).status_code == 400
    assert post("/v1/evaluate", {"ruleId": "SG-001", "extra": 1}).status_code == 400
    assert post("/v1/evaluate", {"ruleId": "XX-1", "context": {}, "evidence": []}).status_code == 422
    assert post("/v1/assessments/evaluate", {"assessmentId": "a", "evaluatedAt": "2026-09-09T01:00:00.000Z",
                                              "evidence": [{"evil": True}]}).status_code == 422
    assert post("/v1/metrics", {"evaluations": [{"evaluationState": "MAYBE"}], "findings": []}).status_code == 422


def test_cli_assess(tmp_path, northstar_evidence: list[dict], capsys) -> None:  # type: ignore[no-untyped-def]
    path = tmp_path / "evidence.json"
    path.write_text(json.dumps(northstar_evidence), "utf-8")
    assert main(["assess", str(path), "--assessment", "assessment-northstar-baseline", "--at", "2026-09-09T01:00:00.000Z"]) == 0
    report = json.loads(capsys.readouterr().out)
    assert report["metrics"]["openHighSeverity"] == 7
    assert main(["assess", str(path), "--assessment", "assessment-northstar-baseline", "--at", "2026-09-09T01:00:00.000Z",
                 "--pack", "aerqon-core-1.4"]) == 0
    assert json.loads(capsys.readouterr().out)["metrics"]["openHighSeverity"] == 6
    assert main(["assess", str(tmp_path / "missing.json"), "--assessment", "a", "--at", "2026-09-09T01:00:00.000Z"]) == 2
