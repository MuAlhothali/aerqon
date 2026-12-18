# AERQON | إيركون

Cloud security evidence and remediation assurance for small SaaS teams using AWS.

**Console demos: DEMO DATA / SYNTHETIC ENVIRONMENT / NOT CUSTOMER DATA.** Since 1.6.0 an account owner can also run a read-only collector in their own AWS account and evaluate the result locally; AERQON itself never holds AWS credentials.

AERQON turns supplied cloud configuration observations into an explainable remediation plan and verifies fixes only with fresh, matching evidence. Detection is not verification: a reported fix alone never resolves a finding.

**Current release: [v1.6.0](https://github.com/MuAlhothali/aerqon/releases/tag/v1.6.0)** · [Changelog](CHANGELOG.md)

It is a **local prototype**. It is not another connected scanner. Commercial demand, customer adoption and production readiness are not validated.

---

## Contents

1. [What is implemented](#what-is-implemented)
2. [See the prototype](#see-the-prototype)
3. [Tech stack](#tech-stack)
4. [Repository structure](#repository-structure)
5. [Quick start with Docker](#quick-start-with-docker)
6. [Local development](#commands)
7. [Assurance metrics](#assurance-metrics)
8. [Two languages, one contract](#two-languages-one-contract)
9. [Domain hardening contract](#domain-hardening-contract)
10. [Prototype limitations](#prototype-limitations)

---

## What is implemented

Evidence → validation → evaluation → prioritization → action → recheck → verification → evidence package.

| Capability | Status |
| --- | --- |
| Three synthetic source adapters (direct AWS format, Security Hub format, Prowler format) | Implemented |
| Seven versioned configuration rules (including SG-003 database ports) with seven distinct evaluation states | Implemented |
| Rule packs: each assessment pins the rules it evaluates (`aerqon-core-1.4`, `aerqon-core-1.5`) | Implemented |
| Two synthetic workspaces: Northstar SaaS and the Meridian platform, with a workspace switcher | Implemented |
| Framework alignment view: AWS FSBP, CIS AWS v5.0.0, NIST SP 800-53 r5, NCA ECC-2:2024 (informative, not compliance) | Implemented |
| Exact evidence-to-source bindings, replay checks and same-assessment recheck | Implemented |
| Assurance metrics computed from evidence and the verified workflow | Implemented |
| Python evidence engine (CLI and HTTP service) pinned to the TypeScript domain by a parity contract | Implemented |
| Assessment dashboard: KPI tiles, evaluation and remediation charts, baseline vs recheck bars, control matrix, verification stages | Implemented |
| Console in English and Arabic, light and dark themes, Ctrl+K quick search, four printable reports with computed metrics | Implemented |
| PostgreSQL store: 14 tables, append-only evidence and history, trust rules enforced by database triggers, read-only viewer role | Implemented (1.6.0) |
| Read-only collector for the owner's own AWS account (CloudShell) and importer into evidence, reports and SQL | Implemented (1.6.0) |
| Docker Compose for the console, engine and database; CI for both languages, the database and the images | Implemented |
| Authenticated hosted AWS connector (IAM role, External ID, STS AssumeRole) | FUTURE / NOT IMPLEMENTED |
| Accounts, tenancy, audit log, billing | FUTURE / NOT IMPLEMENTED |

## See the prototype

![Assessment dashboard: KPI tiles, evaluation results, baseline vs recheck, remediation status](docs/images/dashboard-overview.png)

![Control matrix: every resource against every rule, with the evaluation state in each cell](docs/images/control-matrix.png)

![Synthetic SG-001 recheck showing baseline FAIL, fresh PASS, and verified RESOLVED](docs/images/sg-001-recheck.png)

**Detection is not verification.** In the synthetic Northstar example, SG-001 resolves only after fresh compatible evidence supports PASS.

![Meridian workspace: pre-launch review of the synthetic Meridian platform](docs/images/meridian-overview.png)

![Framework alignment: each rule related to AWS FSBP, CIS AWS v5.0, NIST SP 800-53 and NCA ECC-2:2024 (informative only)](docs/images/framework-alignment.png)

![Meridian recheck: the PostgreSQL port fix verified by fresh PASS evidence, split-range SSH still open](docs/images/meridian-recheck.png)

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
- PostgreSQL: `127.0.0.1:5432`, database `aerqon` (viewer login `aerqon_reader`, local demo password `reader_local_demo_only`; set `AERQON_READER_PASSWORD` and `AERQON_DB_PASSWORD` to change them)

## PostgreSQL store

`db/init/001_schema.sql` implements the report's ER model as 14 tables in schema `aerqon`. `db/init/002_seed.sql` is generated from the domain engine (`src/infrastructure/postgres/seed-sql.ts`, checked by a test) and loads both synthetic workspaces. The database enforces the trust rules a second time, independently of the application:

- evidence, evaluations, evidence bindings and timeline events are append-only (UPDATE and DELETE are rejected by triggers);
- a composite foreign key makes it impossible to bind evidence under a source other than the one that collected it;
- a finding can only come from a FAIL (never from ACCESS_DENIED, PARTIAL_EVIDENCE or a PASS);
- RESOLVED needs a later PASS of the same rule on the same resource; a remediation action can never mark itself resolved.

`db/tests/trust-rules.sql` attempts each of these and fails if the database accepts it; CI runs it on PostgreSQL 17. `db/queries/showcase.sql` has ready queries for HeidiSQL or psql (findings in plain words, resolution proof, coverage, the evidence behind one finding, framework alignment, timelines). The port is published on 127.0.0.1 only: AERQON's own "Open database ports" check would flag it otherwise.

## Owner-account mode (read-only)

For an AWS account you own or are authorised to assess:

```bash
# In AWS CloudShell (uses your console sign-in; no keys are created or exported)
curl -fsSLO https://raw.githubusercontent.com/MuAlhothali/aerqon/main/collector/aerqon_collect.py
python3 aerqon_collect.py --out baseline.json          # every enabled region
# ... fix something, then collect again
python3 aerqon_collect.py --out recheck.json

# Anywhere with the engine installed
aerqon-engine import-aws baseline.json --assessment my-review         # JSON report
aerqon-engine export-sql --baseline baseline.json --recheck recheck.json --assessment my-review > my-review.sql
docker compose exec -T db psql -U aerqon -d aerqon < my-review.sql   # view it in HeidiSQL
```

The collector calls only an allowlist of read-only APIs (DescribeRegions, DescribeSecurityGroups, DescribeDBInstances, ListBuckets, GetBucketLocation, GetPublicAccessBlock, GetBucketPolicyStatus, GetBucketEncryption, GetBucketAcl, GetCallerIdentity; the managed `SecurityAudit` policy covers them) and writes raw responses to one file. The importer maps documented "not configured" errors to complete observations, AccessDenied to ACCESS_DENIED, and never expands managed prefix lists (those rules stay PARTIAL_EVIDENCE). Account IDs are masked to the last four digits in evidence, reports and SQL.

**Field test (15 December 2026, the author's own new AWS account):** 17 enabled regions, 17 default security groups, 51 network checks, all PASS. That run exposed a model gap: a group whose rules only trust other groups produced no address-range evidence, so it evaluated as missing evidence instead of PASS; 1.6.0 adds an explicit `noAddressIngress` observation to both engines and the parity contract. A deliberately misconfigured, unattached test group (SSH and PostgreSQL open to 0.0.0.0/0) was then flagged FAIL on both checks, restricted to 10.0.0.0/16, rechecked, and verified RESOLVED by the database triggers. The test resources were deleted afterwards.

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

## Two languages, one contract

The console's domain is TypeScript; the evidence engine is Python, so the same rules can run as a service, a CLI or in data pipelines. Two implementations of a security decision are only safe if they cannot drift apart, so both are pinned to `contracts/parity/cases.json`:

- `src/application/parity-contract.test.ts` regenerates the contract from the TypeScript domain and fails if the committed file is stale. Update it with `UPDATE_PARITY=1 npx vitest run src/application/parity-contract.test.ts`.
- `engine/tests/test_parity.py` requires Python to reproduce every case exactly, including deterministic evaluation IDs, the rule definitions and the metrics.

The contract holds 695 evaluation cases: hostile input, CIDR edge cases (including a one-address gap), per-port database exposure, every evaluation state, and the full Northstar and Meridian baselines and rechecks.

## Domain hardening contract

- Evidence validation copies only the approved envelope fields into a deeply frozen object. JSON data is bounded to depth 16, 128 keys per object, 256 array items, 10,000 characters per string, 5,000 values, and 100,000 total key/value characters per evidence object. Evaluation accepts at most 256 objects. Accessors, exotic objects, cycles, prototype-like keys, malformed booleans, and unexpected envelope fields are rejected.
- Rule-required observations determine completeness; a caller-supplied `COMPLETE` flag alone cannot establish PASS. Explicit permission denial gives `ACCESS_DENIED`; generic unavailability gives `PARTIAL_EVIDENCE`. Malformed observations give `UNKNOWN`.
- Each evaluation covers one assessment/account/region/service/resource. All relevant API observations are considered. Identical duplicate IDs are deduplicated; conflicting IDs or scalar observations produce uncertainty. Evidence/source IDs and evaluation IDs use deterministic ordering. No wall clock or randomness is used.
- SG-001 accepts TCP names/numbers and intervals containing 22. A source is unrestricted when the combined CIDRs of the relevant ingress rules cover the whole IPv4 or IPv6 address space, so `0.0.0.0/0`, `::/0` and split ranges such as `0.0.0.0/1` + `128.0.0.0/1` all fail; host bits are masked to the network. SG-002 applies the same coverage test to all-protocol ingress. Legacy `fromPort` without `toPort` explicitly denotes a single port. All-protocol ingress includes TCP. Unrecognized CIDR forms produce uncertainty. No attachment, reachability, or exploitation is inferred. The completeness of the supplied ingress-rule set is not independently established.
- S3-001 (**1.3.0**) requires a boolean `publicAccessBlockEnabled` from `GetPublicAccessBlock` and a boolean `isPublic` from `GetBucketPolicyStatus`. A public policy fails. With Public Access Block fully enabled, a non-public policy passes, because public ACLs are ignored. With it disabled or partly enabled, a boolean `aclPublic` from `GetBucketAcl` (a grant to AllUsers or AuthenticatedUsers) is also required: a public ACL fails, a private ACL passes, and a missing ACL observation stays PARTIAL_EVIDENCE. 1.2.0 read the policy only and passed buckets made public by their ACL. Enabled PAB plus public policy is treated conservatively as inconsistent/UNKNOWN. This is a simplified contract, not a complete AWS public-access model (object ACLs, access points and account-level Public Access Block are not evaluated).
- RDS findings describe public-access configuration only. Encryption rules require actual boolean observations, never truthy/falsy coercion.
- `generateFinding(evaluation, evidence, now, context?)` replays the evaluation, checks evidence/source/resource/rule/version identity, and derives rule wording internally. Unsupported or altered proofs are rejected. `findingEligible` replaces the premature `findingCreated` flag.
- `verifyResolution(finding, { evaluation, evidence }, verifiedAt)` requires a matching deterministic PASS and fresh observations made strictly after the finding was last seen. Naked booleans and customer reports cannot resolve findings. Phase 2.1 permits verification within the same assessment/resource lineage only; cross-assessment recheck association is intentionally deferred.
- Priority context is optional and caller-supplied from known assessment facts. Missing context is explicitly unavailable/neutral. The pure policy lives in `domain`; `application/prioritize.ts` retains a compatibility re-export. Actual comparators include stable string keys and return new sorted arrays. Bands remain an internal heuristic, not a validated risk score; no numeric score is exposed.
- Each rule explicitly requires its service, resource type (`AWS::EC2::SecurityGroup`, `AWS::S3::Bucket`, or `AWS::RDS::DBInstance`), and required API observations together. An API name alone never establishes applicability. No matching observation yields `NOT_APPLICABLE`; malformed input and cross-assessment/mixed-resource guards retain their existing uncertainty states.
- Canonical, deeply frozen `evidenceBindings` preserve each `evidenceId` → `sourceId` pair in stable ID order. Identical input duplicates are normalized. Compatibility ID arrays derive from these bindings, which also participate in evaluation identity. Finding and remediation verification replay and compare exact bindings; missing, additional, duplicate, or swapped proof bindings are rejected. These are local consistency checks, not cryptographic authentication of source claims.
- SG-003 (**1.0.0**) applies the same coverage test to TCP or all-protocol ingress on the database ports 1433, 1434, 3306 and 5432 (the database subset of AWS Security Hub EC2.19). Coverage is computed per port: split ranges on different ports never combine.
- Rules are versioned independently and frozen. S3-001 is **1.3.0** because ACL grants changed its semantics; 1.2.0 stays in the database catalogue so earlier evaluations still load, and cannot prove a 1.3.0 finding. S3-002, RDS-001 and RDS-002 are **1.2.0**. SG-001 and SG-002 are **1.3.0** because split-range coverage changed their semantics. SG-003 is **1.0.0**.
- Assessments pin a rule pack. Northstar uses `aerqon-core-1.4` (six rules) and keeps its figures; Meridian uses `aerqon-core-1.5` (seven rules). Adding a rule never rewrites an earlier assessment. Historical evaluations under superseded versions are not migrated or silently accepted under current verification semantics.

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

There are six baseline findings: SG-001 also applies to the all-protocol group. Final workflow: one resolved, four open, one in progress. Optional cost-hygiene examples are not included. Rule versions: SG-001 and SG-002 **v1.3.0**; S3-001, S3-002, RDS-001 and RDS-002 **v1.2.0**. Northstar is pinned to the six-rule pack `aerqon-core-1.4`, so SG-003 (which would also flag the all-protocol group) is not part of this assessment.

## Meridian demonstration

Meridian is a **synthetic** three-tier web platform (Next.js, NestJS, PostgreSQL 16, S3) modelled as an AWS deployment. It is not a real organisation; no AWS account, deployment or data exists. Baseline: 1 December 2026; fresh recheck: 3 December 2026 (fixture constants). Region `me-central-1` is a placeholder.

| Resource / rule | Baseline | Recheck | Remediation |
| --- | --- | --- | --- |
| `sg-meridian-postgres` / SG-003 | FAIL (5432 open to the internet) | PASS (VPC only) | RESOLVED by verified evidence |
| `meridian-postgres-prod` / RDS-001 | FAIL | PASS | RESOLVED by verified evidence |
| `sg-meridian-bastion` / SG-001 | FAIL (`0.0.0.0/1` + `128.0.0.0/1`) | FAIL | OPEN |
| `meridian-postgres-staging` / RDS-002 | FAIL | FAIL | IN_PROGRESS |
| `meridian-public-site` / S3-001 | FAIL | PARTIAL_EVIDENCE | IN_PROGRESS, not falsely resolved |
| `meridian-audit-archive` / S3-002 | ACCESS_DENIED | ACCESS_DENIED | No finding |
| `sg-meridian-web-alb`, `sg-meridian-api`, `meridian-document-store` | PASS | PASS | No finding |

Computed metrics: 5 findings, verified resolution 40.0% (2 / 5), conclusive coverage 90.0% (18 / 20), 3 open high-severity findings, mean time to verified resolution 48.0 h. These describe one synthetic assessment only.

## Framework alignment

The Frameworks view relates each rule to published controls: AWS Foundational Security Best Practices (EC2.13, EC2.18, EC2.19, S3.2, S3.8, S3.17, RDS.2, RDS.3), CIS AWS Foundations Benchmark v5.0.0 (2.1.4, 2.2.1, 2.2.3, 5.3/5.4), NIST SP 800-53 Rev. 5 and NCA ECC-2:2024 (2-5-3, 2-7, 2-8-3). Each link is marked equivalent, partial or related. AWS and CIS identifiers come from the AWS Security Hub documentation; NIST and NCA references are interpretive and not endorsed by either body. The view counts mapped controls with failing evidence, passing evidence only, or no conclusive evidence. It is **not** a compliance score, certification or attestation.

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
- Seven simplified configuration controls; no account inventory, complete compliance assessment, workload attachment, exploitation or end-to-end reachability proof. Coverage is not a posture percentage or certification.
- Priority bands are transparent heuristics, not validated risk scores. No revenue, customer validation or savings claims.
- Reports are printable HTML, not signed attestations. Arabic translates product copy and control explanations; identifiers, source payloads, team names and technical policy diagnostics retain their original language.
- The console shows the synthetic workspaces only. Owner-account results are viewed through the engine report or the database, not the console.
- The collector is run by the account owner with their own session; there is no hosted connector, IAM deployment, authentication, multi-tenancy, billing, AI/LLM, automatic remediation or external telemetry integration.
- The local database is rebuilt from the seed on every start (tmpfs); it is a store and a second line of integrity checks, not a production audit system.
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

`.github/workflows/ci.yml` runs on pushes to `main` and on pull requests with read-only permissions and SHA-pinned actions. Four jobs: the console (`npm audit`, typecheck, lint, unit tests, webpack build, Playwright on Node.js 24), the Python engine (ruff, strict mypy, pytest including the parity contract and the AWS importer), the database (schema, seed, viewer role and every trust-rule attack on PostgreSQL 17) and the container images (`docker compose up --wait`, then health and security-header checks).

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

