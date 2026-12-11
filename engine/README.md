# AERQON evidence engine (Python)

The evaluation engine and assurance metrics of AERQON, implemented in Python
alongside the TypeScript domain that powers the console.

**DEMO DATA / SYNTHETIC ENVIRONMENT / NOT CUSTOMER DATA / NO LIVE AWS**

## Why two languages

The console is TypeScript. The engine is Python so the same rules can run as a
service, from the command line, or in data pipelines. Two implementations of a
security decision are only safe if they cannot drift apart, so both are pinned
to one contract: `../contracts/parity/cases.json`.

- The TypeScript test `src/application/parity-contract.test.ts` generates the
  contract from the TypeScript domain and fails if the committed file is stale.
- The Python test `tests/test_parity.py` requires the engine to reproduce every
  case exactly: evaluation state, diagnostic code, rationale, evidence bindings
  and the deterministic evaluation ID. It also checks the rule definitions and
  the metrics.

The contract holds 430+ evaluation cases (hostile input, CIDR edge cases,
every evaluation state, the full Northstar baseline and recheck) and 3
metrics cases.

## Layout

| Module | Responsibility |
| --- | --- |
| `jsonsafe.py` | Bounded JSON copy and JavaScript-compatible string, number and timestamp rules |
| `evidence.py` | Runtime validation of untrusted evidence objects |
| `rules.py` | Six versioned rules (SG-001/SG-002 v1.3.0, the others v1.2.0) |
| `evaluate.py` | Deterministic evaluation, CIDR coverage, per-resource assessment |
| `metrics.py` | Assurance metrics computed from evaluations and workflow outcomes |
| `api.py` | Stateless FastAPI service |
| `cli.py` | `aerqon-engine` command |

## Metrics

All figures are computed from evidence, never typed in:

| Metric | Definition |
| --- | --- |
| Conclusive coverage | PASS or FAIL among in-scope applicable evaluations |
| Evidence gaps | UNKNOWN, PARTIAL_EVIDENCE or ACCESS_DENIED evaluations |
| Verified resolution | Findings resolved by fresh PASS evidence, out of all findings |
| Open high severity | Unresolved HIGH or CRITICAL findings |
| Mean time to verified resolution | Hours from detection to verified resolution |
| Fresh recheck evidence | Baseline findings whose recheck evidence postdates detection |

They describe one synthetic assessment. They are not a posture score,
benchmark, compliance percentage or customer result.

## Run

```bash
python -m venv .venv && . .venv/bin/activate
pip install -e ".[dev]"
pytest
ruff check src tests && mypy src

aerqon-engine rules
aerqon-engine assess evidence.json --assessment assessment-1 --at 2026-09-09T01:00:00.000Z
aerqon-engine serve            # http://127.0.0.1:8000
```

## HTTP API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Liveness and synthetic labels |
| GET | `/v1/rules` | Versioned rule manifest |
| POST | `/v1/evaluate` | One rule against one evidence set |
| POST | `/v1/assessments/evaluate` | Every rule for every observed resource, with coverage and metrics |
| POST | `/v1/metrics` | Metrics for supplied evaluations and findings |

Bodies must be `application/json`, at most 1 MiB, and pass the same bounded
validation as the TypeScript domain. Unexpected fields are refused. Responses
carry `no-store`, `nosniff`, `DENY` framing and a `default-src 'none'` CSP.
Interactive docs are off unless `AERQON_ENABLE_DOCS=1`.

FUTURE / NOT IMPLEMENTED: authentication, tenancy, persistence, live AWS collection.
