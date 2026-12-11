import json
from pathlib import Path

import pytest

CONTRACT_PATH = Path(__file__).resolve().parents[2] / "contracts" / "parity" / "cases.json"


@pytest.fixture(scope="session")
def contract() -> dict:
    return json.loads(CONTRACT_PATH.read_text("utf-8"))


@pytest.fixture(scope="session")
def northstar_evidence(contract: dict) -> list[dict]:
    """Every distinct baseline observation from the synthetic Northstar fixture."""
    seen: dict[str, dict] = {}
    for case in contract["evaluations"]:
        if case["name"].startswith("northstar-baseline"):
            for item in case["evidence"]:
                seen[item["evidenceId"]] = item
    return list(seen.values())
