"""The Python engine must reproduce the TypeScript domain exactly.

contracts/parity/cases.json is generated from TypeScript code; see
src/application/parity-contract.test.ts. Any divergence fails here.
"""

import json
from pathlib import Path

import pytest

from aerqon_engine import compute_metrics, evaluate_rule, framework_coverage

CONTRACT = json.loads((Path(__file__).resolve().parents[2] / "contracts" / "parity" / "cases.json").read_text("utf-8"))


@pytest.mark.parametrize("case", CONTRACT["evaluations"], ids=lambda case: case["name"])
def test_evaluation_matches_typescript(case: dict) -> None:
    assert evaluate_rule(case["ruleId"], case["evidence"], case["context"]) == case["expected"]


@pytest.mark.parametrize("case", CONTRACT["metrics"], ids=lambda case: case["name"])
def test_metrics_match_typescript(case: dict) -> None:
    actual = compute_metrics(case["input"]["evaluations"], case["input"]["findings"])
    assert json.loads(json.dumps(actual)) == case["expected"]


def test_contract_is_substantial() -> None:
    assert len(CONTRACT["evaluations"]) >= 400
    states = {case["expected"]["evaluationState"] for case in CONTRACT["evaluations"]}
    assert len(states) == 7


def test_rule_definitions_match_typescript() -> None:
    from aerqon_engine.rules import CONFIDENCE_POLICY, REFERENCES, RULES

    expected = CONTRACT["rules"]
    assert sorted(RULES) == sorted(expected)
    for rule_id, rule in expected.items():
        assert {**RULES[rule_id], "confidencePolicy": CONFIDENCE_POLICY, "references": list(REFERENCES)} == rule


@pytest.mark.parametrize("case", CONTRACT["frameworkCoverage"], ids=lambda case: case["name"])
def test_framework_coverage_matches_typescript(case: dict) -> None:
    assert framework_coverage(case["evaluations"]) == case["expected"]


def test_framework_catalog_matches_typescript() -> None:
    from aerqon_engine.frameworks import FRAMEWORKS, REFERENCES, RULE_MAP
    from aerqon_engine.rules import RULES

    assert CONTRACT["frameworks"] == {"definitions": FRAMEWORKS, "references": REFERENCES, "ruleMap": RULE_MAP}
    assert sorted(RULE_MAP) == sorted(RULES)
