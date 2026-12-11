# AERQON | إيركون

Cloud security evidence and remediation assurance for small SaaS teams using AWS.

**DEMO DATA / SYNTHETIC ENVIRONMENT / NOT CUSTOMER DATA / NO LIVE AWS**

AERQON turns supplied cloud configuration observations into an explainable remediation plan and verifies fixes only with fresh, matching evidence. Detection is not verification: a reported fix alone never resolves a finding.

**Current release: [v1.4.0](https://github.com/MuAlhothali/aerqon/releases/tag/v1.4.0)** · [Changelog](CHANGELOG.md)

It is a **local synthetic prototype**. It is not another connected scanner. Commercial demand, customer adoption and production readiness are not validated.

---

## Contents

1. [What is implemented](#what-is-implemented)
2. [See the prototype](#see-the-prototype)
3. [Tech stack](#tech-stack)
4. [Repository structure](#repository-structure)
5. [Quick start with Docker](#quick-start-with-docker)
6. [Local development](#commands)
7. [Assurance metrics](#assurance-metrics)
8. [Saudi framework references](#saudi-framework-references)
9. [Two languages, one contract](#two-languages-one-contract)
10. [Domain hardening contract](#domain-hardening-contract)
11. [Prototype limitations](#prototype-limitations)

---

## What is implemented

Evidence → validation → evaluation → prioritization → action → recheck → verification → evidence package.

| Capability | Status |
| --- | --- |
| Three synthetic source adapters (direct AWS format, Security Hub format, Prowler format) | Implemented |
| Six versioned configuration rules with seven distinct evaluation states | Implemented |
| Exact evidence-to-source bindings, replay checks and same-assessment recheck | Implemented |
| Assurance metrics computed from evidence and the verified workflow | Implemented |
| Python evidence engine (CLI and HTTP service) pinned to the TypeScript domain by a parity contract | Implemented |
| Assessment dashboard: KPI tiles, evaluation and remediation charts, baseline vs recheck bars, control matrix, verification stages | Implemented |
| Saudi framework references: each rule mapped to NCNICC-1:2025, ECC-2:2024, CCC-2:2024 and PDPL Article 19, with per-reference status in the dashboard, finding detail, CSV export and the Python API | Implemented |
| Console in English and Arabic, light and dark themes, Ctrl+K quick search, four printable reports with computed metrics | Implemented |
| Docker Compose for the console and engine; CI for both languages and the images | Implemented |
| Authenticated read-only AWS connector (IAM role, External ID, STS AssumeRole) | FUTURE / NOT IMPLEMENTED |
| Accounts, tenancy, durable history, audit log, billing | FUTURE / NOT IMPLEMENTED |

## See the prototype

![Assessment dashboard: KPI tiles, evaluation results, baseline vs recheck, remediation status](docs/images/dashboard-overview.png)

![Control matrix: every resource against every rule, with the evaluation state in each cell](docs/images/control-matrix.png)

![Synthetic SG-001 recheck showing baseline FAIL, fresh PASS, and verified RESOLVED](docs/images/sg-001-recheck.png)

**Detection is not verification.** In the synthetic Northstar example, SG-001 resolves only after fresh compatible evidence supports PASS.

![Dashboard in dark mode](docs/images/dashboard-dark.png)

![Quick search (Ctrl+K) filtering findings](docs/images/quick-search.png)

[Follow the product walkthrough](#product-walkthrough) · [Run locally](#commands) · [Public demo and validation guide](docs/public-demo-and-validation.md)

## Tech stack

| Layer | Technology |
| --- | --- |
| Console | Next.js 16, React 19, TypeScript 5.9 |
| Domain (reference) | TypeScript, pure functions, no runtime dependencies |
| Evidence engine | Python 3.11+, standard library core, FastAPI service, `aerqon-engine` CLI |
| Tests | Vitest and Testing Library, Playwright, pytest |
| Quality gates | ESLint, `tsc --noEmit`, ruff, mypy (strict), `npm audit` |
| Deployment | Docker Compose (non-root, read-only containers), GitHub Actions |

## Repository structure

```
aerqon/
├── src/
│   ├── domain/            Rules, evaluation, findings, priority, remediation verification
│   ├── schemas/           Bounded JSON copying and evidence/source validation
│   ├── infrastructure/    Synthetic-format source adapters
│   ├── application/       Pipeline, workflow, projections, assurance metrics
│   ├── demo/              Northstar synthetic fixtures and composition root
│   ├── presentation/      Console, dashboard charts, finding detail, reports, quick search
│   └── app/               Next.js page, layout and styles
├── engine/                Python evidence engine (see engine/README.md)
│   ├── src/aerqon_engine/ jsonsafe, evidence, rules, evaluate, metrics, api, cli
│   └── tests/             Parity, engine, API and CLI tests
├── contracts/parity/      cases.json: the cross-language contract
├── e2e/                   Playwright journeys
├── test/                  Shared fixtures and the parity corpus builder
├── Dockerfile             Console image
├── docker-compose.yml     Console + engine
└── .github/workflows/     CI
```

## Quick start with Docker

```bash
docker compose up --build
```

- Console: http://127.0.0.1:3000
- Engine: http://127.0.0.1:8000/health

Both containers run as non-root users with read-only file systems and no Linux capabilities, and they listen on localhost only.

## Assurance metrics

The Assessment dashboard shows figures computed from the evaluations and the verified workflow (`src/application/metrics.ts`), never typed in. For the synthetic Northstar assessment:

| Metric | Value | Definition |
| --- | --- | --- |
| Conclusive coverage | 86.7% (13 / 15) | In-scope applicable checks that reached PASS or FAIL |
| Verified resolution | 16.7% (1 / 6) | Findings closed by fresh PASS evidence |
| Fresh recheck evidence | 100% (6 / 6) | Baseline findings rechecked with new observations |
| Mean time to verified resolution | 24.0 h | Detection to fresh PASS evidence |
| Open high-severity findings | 5 | Unresolved HIGH or CRITICAL findings |

These describe one synthetic assessment. They are not a posture score, benchmark, compliance percentage or customer result.

## Saudi framework references

Saudi regulation now reaches most private companies, not only government and critical infrastructure. The NCA adopted the Non-CNI Private Sector Entities Cybersecurity Controls (NCNICC-1:2025) on 28 December 2025: large entities carry 65 main controls and small and medium entities 26. The Personal Data Protection Law (Article 19) requires technical measures to protect personal data in every company that processes it.

AERQON maps each rule to the references it produces technical evidence for (`src/domain/frameworks.ts`). NCNICC references are subcontrols (for example 2-5-1-5 under main control 2-5-1); ECC-2:2024 and CCC-2:2024 references are at subdomain level, except the CCC tenant control 2-7-T-1-1 (strong encryption), which was confirmed in the published text. The six rules touch 3 of the 65 NCNICC main controls.

| Rule | NCNICC-1:2025 | ECC-2:2024 | CCC-2:2024 | PDPL |
| --- | --- | --- | --- | --- |
| SG-001, SG-002 | 2-5-1-5 Ports, protocols and services | 2-5 | 2-4 | |
| S3-001 | 2-2-1-3 Least privilege | 2-7 | 2-6 | Art. 19 |
| S3-002, RDS-002 | 2-8-1-1 Encryption at rest and in transit | 2-8 | 2-7-T-1-1 | Art. 19 |
| RDS-001 | 2-5-1-2 Network segmentation | 2-5 | 2-4 | Art. 19 |

![Saudi framework references card in the AERQON dashboard](docs/images/saudi-frameworks.png)

The dashboard reports each reference as **failure observed**, **evidence gap**, **no failure observed** or **not assessed**. One FAIL outweighs any number of PASS results, and an inconclusive evaluation can never make a reference look clean. The statuses avoid the word "compliant" on purpose: a mapped rule is partial technical evidence, every control also has policy, process and people requirements, and AERQON does not certify compliance. The Python engine serves the same catalog at `GET /v1/frameworks` and computes the same statuses at `POST /v1/frameworks/coverage`, pinned by the parity contract.

## Two languages, one contract

The console's domain is TypeScript; the evidence engine is Python, so the same rules can run as a service, a CLI or in data pipelines. Two implementations of a security decision are only safe if they cannot drift apart, so both are pinned to `contracts/parity/cases.json`:

- `src/application/parity-contract.test.ts` regenerates the contract from the TypeScript domain and fails if the committed file is stale. Update it with `UPDATE_PARITY=1 npx vitest run src/application/parity-contract.test.ts`.
- `engine/tests/test_parity.py` requires Python to reproduce every case exactly, including deterministic evaluation IDs, the rule definitions, the metrics and the Saudi framework catalog and coverage.

The contract holds 428 evaluation cases: hostile input, CIDR edge cases (including a one-address gap), every evaluation state, and the full Northstar baseline and recheck.

## Domain hardening contract

- Evidence validation copies only the approved envelope fields into a deeply frozen object. JSON data is bounded to depth 16, 128 keys per object, 256 array items, 10,000 characters per string, 5,000 values, and 100,000 total key/value characters per evidence object. Evaluation accepts at most 256 objects. Accessors, exotic objects, cycles, prototype-like keys, malformed booleans, and unexpected envelope fields are rejected.
- Rule-required observations determine completeness; a caller-supplied `COMPLETE` flag alone cannot establish PASS. Explicit permission denial gives `ACCESS_DENIED`; generic unavailability gives `PARTIAL_EVIDENCE`. Malformed observations give `UNKNOWN`.
- Each evaluation covers one assessment/account/region/service/resource. All relevant API observations are considered. Identical duplicate IDs are deduplicated; conflicting IDs or scalar observations produce uncertainty. Evidence/source IDs and evaluation IDs use deterministic ordering. No wall clock or randomness is used.
- SG-001 accepts TCP names/numbers and intervals containing 22. A source is unrestricted when the combined CIDRs of the relevant ingress rules cover the whole IPv4 or IPv6 address space, so `0.0.0.0/0`, `::/0` and split ranges such as `0.0.0.0/1` + `128.0.0.0/1` all fail; host bits are masked to the network. SG-002 applies the same coverage test to all-protocol ingress. Legacy `fromPort` without `toPort` explicitly denotes a single port. All-protocol ingress includes TCP. Unrecognized CIDR forms produce uncertainty. No attachment, reachability, or exploitation is inferred. The completeness of the supplied ingress-rule set is not independently established.
- S3-001 requires both a boolean `publicAccessBlockEnabled` from `GetPublicAccessBlock` and boolean `isPublic` from `GetBucketPolicyStatus`. Disabled PAB plus public policy fails; non-public policy with complete PAB evidence passes. Missing observations remain partial; enabled PAB plus public policy is treated conservatively as inconsistent/UNKNOWN. This is a simplified synthetic contract, not a complete AWS public-access model.
- RDS findings describe public-access configuration only. Encryption rules require actual boolean observations, never truthy/falsy coercion.
- `generateFinding(evaluation, evidence, now, context?)` replays the evaluation, checks evidence/source/resource/rule/version identity, and derives rule wording internally. Unsupported or altered proofs are rejected. `findingEligible` replaces the premature `findingCreated` flag.
- `verifyResolution(finding, { evaluation, evidence }, verifiedAt)` requires a matching deterministic PASS and fresh observations made strictly after the finding was last seen. Naked booleans and customer reports cannot resolve findings. Phase 2.1 permits verification within the same assessment/resource lineage only; cross-assessment recheck association is intentionally deferred.
- Priority context is optional and caller-supplied from known assessment facts. Missing context is explicitly unavailable/neutral. The pure policy lives in `domain`; `application/prioritize.ts` retains a compatibility re-export. Actual comparators include stable string keys and return new sorted arrays. Bands remain an internal heuristic, not a validated risk score; no numeric score is exposed.
- Each rule explicitly requires its service, resource type (`AWS::EC2::SecurityGroup`, `AWS::S3::Bucket`, or `AWS::RDS::DBInstance`), and required API observations together. An API name alone never establishes applicability. No matching observation yields `NOT_APPLICABLE`; malformed input and cross-assessment/mixed-resource guards retain their existing uncertainty states.
- Canonical, deeply frozen `evidenceBindings` preserve each `evidenceId` → `sourceId` pair in stable ID order. Identical input duplicates are normalized. Compatibility ID arrays derive from these bindings, which also participate in evaluation identity. Finding and remediation verification replay and compare exact bindings; missing, additional, duplicate, or swapped proof bindings are rejected. These are local consistency checks, not cryptographic authentication of source claims.
- Rules are versioned independently and frozen. S3-001, S3-002, RDS-001 and RDS-002 are **1.2.0**. SG-001 and SG-002 are **1.3.0** because split-range coverage changed their semantics. Historical evaluations under superseded versions are not migrated or silently accepted under current verification semantics.

## Architecture

| Area | Responsibility |
| --- | --- |
| `src/domain` | Pure versioned rules, proof verification, findings, priority policy, remediation verification |
| `src/schemas` | Bounded JSON copying and runtime evidence/source validation |
| `src/infrastructure/synthetic` | Direct AWS, Security Hub and Prowler **synthetic-format** adapters; normalize observations, never decide outcomes |
| `src/application` | Evidence pipeline, source/rule manifests, assessment/coverage projections, workflow, comparisons and report descriptors |
| `src/demo` | Composition root and deterministic source factories; baseline and fresh same-assessment snapshots |
| `src/presentation` | Shared console, finding detail, reports, semantic English/Arabic messages and browser preferences |
| `src/app` | Next.js server page builds projections; interactive console consumes serializable data without evaluating rules |
| `src/application/metrics.ts` | Assurance metrics derived from evaluations and verified workflow outcomes |
| `engine/` | Python evidence engine: same rules and metrics as a CLI and stateless HTTP service |
| `contracts/parity` | Cross-language contract that pins the Python engine to the TypeScript domain |

The pipeline rejects unsafe envelopes and undeclared/cross-assessment sources. Invalid observations or conflicting evidence IDs yield an `INCOMPLETE` projection: valid observations remain inspectable, but **all conclusions are withheld** to avoid falsely passing after dropping malformed evidence. Canonical evidence identity includes assessment, source, original observation ID and observation time. Baseline and recheck evidence cannot overwrite one another.

Source manifests retain source type/name/version, importer version and collection time. Vendor PASS/RESOLVED labels are preserved as original data but ignored as security decisions. The three formats are deliberately controlled fixture contracts, **not general ASFF/Prowler file compatibility claims**. Adapters are trusted application code; source data is untrusted.

Workflow resolution uses a fresh snapshot in the **same assessment**, not relabeled cross-assessment evidence. The six baseline findings retain their original evidence and gain verified current outcomes. Generic comparisons also carry PASS → FAIL, UNKNOWN → PASS and ACCESS_DENIED → UNKNOWN. Newly detected FAIL findings, including new resources, enter the same Action Plan, summary and reports without inventing baseline failures. The domain's `verifyRecheck` additionally supports RESOLVED → REOPENED using fresh compatible FAIL proof. The Action Plan separates unresolved work from verified outcomes. Historical observations remain visible with an explicit freshness label and cannot establish fresh verification, including for still-open failures. Original imports come from the pipeline-owned immutable snapshot. A persistent multi-cycle case-management system is not implemented.

## Northstar demonstration

Baseline observations: 9 September 2026. Fresh recheck: 10 September 2026. Dates are fixture constants, not a live clock. Scope declares `us-east-1` and `eu-west-1`; current fixture resources are in `us-east-1`, so this does not claim regional inventory completeness.

| Resource / rule | Baseline | Recheck | Remediation |
| --- | --- | --- | --- |
| `sg-demo-admin` / SG-001 | FAIL | PASS | RESOLVED by verified evidence |
| `sg-demo-all` / SG-002 | FAIL | FAIL | OPEN |
| `northstar-demo-public-assets` / S3-001 | FAIL | PARTIAL_EVIDENCE | IN_PROGRESS, not falsely resolved |
| `northstar-demo-logs` / S3-001 | PASS | PASS | No finding |
| `northstar-demo-archive` / S3-002 | ACCESS_DENIED | ACCESS_DENIED | No finding |
| `northstar-demo-prod-db` / RDS-001 | FAIL | FAIL | OPEN; configured public access, not proven reachability |
| `northstar-demo-legacy-db` / RDS-002 | FAIL | FAIL | OPEN |
| `northstar-demo-logs` / S3-002 | NOT_EVALUATED | NOT_EVALUATED | Explicitly excluded resource/control |
| Incompatible resource/control pairs | NOT_APPLICABLE | NOT_APPLICABLE | No finding |

There are six baseline findings: SG-001 also applies to the all-protocol group. Final workflow: one resolved, four open, one in progress. Optional cost-hygiene examples are not included. Rule versions: SG-001 and SG-002 **v1.3.0**; S3-001, S3-002, RDS-001 and RDS-002 **v1.2.0**.

## Product walkthrough

1. Open Assessment: review remaining work, evidence gaps and the separate verified-outcomes rail. Open `sg-demo-admin` from that rail.
2. Inspect separate severity/confidence explanations, original imported observations, normalized evidence, exact source bindings, ownership and verification conditions.
3. Open Recheck: SSH resolves, legacy RDS remains open, and partial S3 evidence does not resolve its finding.
4. Open Evidence and Coverage to compare baseline/current observations and all seven evaluation states. The matrix can include incompatible resource/control pairs.
5. Open Reports: Executive Report, Technical Appendix, Evidence Package and Recheck Report share the console's verified workflow. Use **Print report** for browser printing; there is no PDF-generation service.
6. Switch English/Arabic and Light/Dark/System. Only these preferences persist in browser local storage; assessment data and navigation reset on reload.

The interface uses semantic status text (not color alone), separate confidence treatment, keyboard focus, a skip link, accessible labels, reduced-motion support, logical RTL layout and locally scrollable dense tables. Raw evidence stays LTR and is rendered as escaped text. No external fonts or runtime service calls are needed.

## Prototype limitations

- Deterministic, read-only synthetic workflow: owners and actions are fixture assignments, not persisted editable tasks. No uploads, live evidence refresh or background monitoring.
- Same-assessment verification only; no cross-assessment migration or historical rule-version migration.
- Provenance checks establish local consistency, not cryptographic authenticity. Collection APIs and metadata are synthetic claims, not authenticated AWS responses.
- Six simplified configuration controls; no account inventory, complete compliance assessment, workload attachment, exploitation or end-to-end reachability proof. Coverage is not a posture percentage or certification.
- Priority bands are transparent heuristics, not validated risk scores. No revenue, customer validation or savings claims.
- Reports are printable HTML, not signed attestations. Arabic translates product copy and control explanations; identifiers, source payloads, team names and technical policy diagnostics retain their original language.
- No AWS SDK/connectivity, IAM deployment, database, authentication, multi-tenancy, billing, AI/LLM, automatic remediation, customer data or external telemetry integration.
- The Python engine HTTP service is stateless and unauthenticated; it is for local use only. Authentication is FUTURE / NOT IMPLEMENTED.
- Assurance metrics describe the synthetic Northstar assessment only.

## Tooling

- Next.js 16.5.1, React 19.2.0, and TypeScript 5.9.3
- ESLint 9.38.0
- Vitest 4.1.12 with React Testing Library
- Playwright 1.66.0

All direct dependencies are pinned exactly in `package.json`; `package-lock.json` records the resolved transitive tree. `npm audit` reports no known vulnerabilities in the locked tree.

## Security headers

`next.config.ts` sends a restrictive Content Security Policy (no off-origin loads, `frame-ancestors 'none'`, `object-src 'none'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, a restrictive `Permissions-Policy` and `Cross-Origin-Opener-Policy`, and removes `X-Powered-By`. Inline scripts remain allowed because Next.js emits inline bootstrap scripts for static pages. An end-to-end test checks the headers and that the page raises no CSP violations.

## Continuous integration

`.github/workflows/ci.yml` runs on pushes to `main` and on pull requests with read-only permissions and SHA-pinned actions. Three jobs: the console (`npm audit`, typecheck, lint, unit tests, webpack build, Playwright on Node.js 24), the Python engine (ruff, strict mypy, pytest including the parity contract) and the container images (`docker compose up --wait`, then health and security-header checks).

## Commands

Use Node.js 24 or newer. On a new machine, install the locked dependencies once with `npm ci`, then install the Playwright Chromium binary if running E2E. Neither is needed again when already provisioned.

```powershell
npm ci
npm run dev
# Or production preview:
npm run build
npm run start
# Quality gates:
npm audit --audit-level=high
npm run typecheck
npm run lint
npm test
npm run build -- --webpack
npm run test:e2e
```

Run `npx playwright install chromium` once before the end-to-end test on a new machine.

Python engine:

```bash
cd engine
python -m venv .venv && . .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
pytest && ruff check src tests && mypy src
aerqon-engine serve
```

The Playwright configuration starts the production `next start` server, so build first (`npm run build -- --webpack`). It uses port 3000 by default; set `E2E_PORT` to use another port. Outside CI it may reuse an existing server; do not terminate an unrelated process occupying that port.

### Local environment note

On the current machine, the global `npm` launcher resolves to a missing copy of npm under `%APPDATA%`. The project is valid, but run commands through the healthy npm bundled with Node until that machine-level installation is repaired:

```powershell
node "C:\Program Files\nodejs\node_modules\npm\bin\npm-cli.js" run build
```

## Quality gate

`npm run verify` runs typecheck, lint, unit tests, and production build. The end-to-end suite is separate because it requires the Playwright Chromium binary.

Unit/integration tests cover bounded hostile input, three adapters, source-brand neutrality, applicability, conflicting observations/IDs, exact source-binding swaps, lineage/version/freshness rejection, immutable snapshots, state transitions and report consistency. Component tests cover filtering, language, RTL, theme preferences and escaped hostile report text. Playwright covers the six primary product journeys plus keyboard navigation, coverage, print styling and narrow English/Arabic layouts.

On resource-constrained Windows machines, `npm run test -- --maxWorkers=2` avoids concurrent worker startup timeouts. If another process owns port 3000, use a separate Playwright configuration with an unused local port and a known production `next start` server; do not terminate unrelated processes or reuse an unknown server. Generated `.next`, test results, dependency directories, and local visual QA artifacts are ignored by Git.

