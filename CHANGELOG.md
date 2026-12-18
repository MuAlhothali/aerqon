# Changelog

All notable changes to AERQON. Versions follow [Semantic Versioning](https://semver.org/).
Every release remains a local synthetic prototype: **DEMO DATA / SYNTHETIC ENVIRONMENT / NOT CUSTOMER DATA / NO LIVE AWS**.

## [Unreleased]

### Security

- **Database trust rules close six gaps.** A finding could be RESOLVED by a PASS from another assessment, by a PASS of another rule version, or by a PASS bound to no evidence; an evaluation could bind evidence of another resource or evidence observed after it; `TRUNCATE` erased the append-only tables; and a resolution could predate detection. Triggers and checks now refuse all of them, and `db/tests/trust-rules.sql` has a test for each.
- **Engine service no longer fails with HTTP 500 on malformed input.** A `ruleId` that is not a string, an integer past Python's digit limit, a finding without `severity` or another required field, a non-ASCII `Content-Length` and a year `0000` timestamp each produced an unhandled server error. They now get a JSON 4xx answer, and any unexpected error returns a generic JSON 500 with the security headers and no internal detail.
- **`import-aws` and `export-sql` refuse malformed collector files with a message** instead of a Python traceback (wrong types at any level, or JSON nested too deeply). Files are read up to the size limit only.
- CSV export also neutralises formulas after leading whitespace, after a line feed, and with full-width `＝ ＋ － ＠` signs.
- `.gitignore` keeps real AWS data out of this public repository: collector output (`aerqon-evidence-*.json`, which holds the full account ID) and `local-data/`.
- `semver` upgraded to 7.8.6 / 6.3.2 (moderate ReDoS advisory GHSA-rfgr-cjwv-66j6, development dependency only).

- **S3-001 1.3.0: a bucket made public by its ACL no longer passes.** End-to-end testing of the collector against a simulated AWS account found that S3-001 1.2.0 returned PASS for a bucket readable by AllUsers through its ACL, because it read the bucket policy only. The collector (1.1.0) now reads `GetBucketAcl` (covered by `SecurityAudit`). A grant to AllUsers or AuthenticatedUsers fails unless Public Access Block is fully enabled, and with Public Access Block off a missing ACL observation stays PARTIAL_EVIDENCE instead of passing. TypeScript, Python, the parity contract and the database catalogue are updated together; 1.2.0 stays in the catalogue as a retired version so earlier owner exports still load.

### Fixed

- Two database trust tests could pass for the wrong reason: the "PASS from another assessment" test built a PASS with no evidence, so the no-evidence check refused it first. Each test now changes one condition against an otherwise valid PASS, and a positive control proves that valid PASS is accepted (found by the Graphify review on this pull request).
- A missing `ListBuckets` entry in a collector file is reported as not collected, like the regional calls.
- `export-sql` marks a remediation action IN_PROGRESS only when the recheck observed the fix; otherwise it stays OPEN.
- Buckets whose `GetBucketLocation` returns the legacy `EU` value were queried in a region named "EU", which failed. The collector and importer now map `EU` to `eu-west-1` (S3 API reference).
- A security-group or RDS call missing from a collector file was read as "no resources in this region". It is now reported as not collected.
- `export-sql` used the same surrogate keys for every assessment, so a second owner assessment could not be loaded into the same database, and a second assessment of the same account collided on its resources. Each assessment now gets its own key block, and existing resources are reused.
- `export-sql` gave every finding priority P1 and the security-group remediation text. It now uses the band from `src/domain/prioritize.ts` and each rule's own remediation guidance and verification condition.
- A security group with more observations than the per-resource limit now fails with an error that names it.
- The cross-language parity test failed on Windows checkouts because of CRLF line endings. The test compares content, and `.gitattributes` keeps the contract, shell scripts and Dockerfiles on LF.
- TypeScript metrics refuse unknown severities and impossible dates such as `2026-02-30`, matching the Python engine.

## [1.6.0] - 2026-12-15

A real database and a first contact with real AWS data, both read-only and both guarded by the same trust rules.

### Added

- **PostgreSQL store** (`db/`): the report's 14-table ER model, a seed generated from the domain engine, views for findings, coverage and resolution proof, and a SELECT-only `aerqon_reader` role. Triggers make evidence, evaluations, bindings and timelines append-only, refuse findings that do not come from a FAIL, and refuse RESOLVED without a later PASS of the same rule on the same resource. A composite foreign key blocks source swapping. Thirteen attack tests plus one proof check run in CI on PostgreSQL 17. Docker Compose adds the database on 127.0.0.1 only.
- **Read-only collector** (`collector/aerqon_collect.py`) for the owner's own account, run in AWS CloudShell, with an allowlist of nine read-only APIs.
- **Importer** (`aerqon-engine import-aws`, `aerqon-engine export-sql`): raw AWS responses to evidence, a JSON report and SQL. Account IDs are masked to the last four digits.
- Parity contract: five cases for the new `noAddressIngress` observation.

### Fixed

- A security group whose complete rule set has no IPv4/IPv6 address sources (every default group) now evaluates to PASS through an explicit `noAddressIngress` observation instead of "missing evidence". Found by running the collector against a real AWS account. The marker next to any address rule is treated as contradictory (UNKNOWN).

### Verified on real data

- 17 regions and 17 default security groups: 51 checks, all PASS. A deliberately open, unattached test group: SSH and PostgreSQL FAIL, then RESOLVED after the rules were restricted and a fresh collection returned PASS.

## [1.5.1] - 2026-12-15

### Changed

- The second synthetic workspace is now **Meridian Platform**, a fictional three-tier web platform. Resource names, fixtures, tests, the parity contract and documentation were renamed; rules, evaluation results and metrics are unchanged.

## [1.5.0] - 2026-12-14

A second synthetic workspace, a seventh rule and an informative mapping to published control catalogues. Still a local synthetic prototype; nothing here is a compliance claim.

### Added

- **SG-003 v1.0.0 — unrestricted database-port ingress.** Flags TCP or all-protocol ingress to 1433, 1434, 3306 or 5432 (the database subset of the AWS Security Hub EC2.19 high-risk port list) when the combined source ranges cover the whole IPv4 or IPv6 space. Coverage is computed **per port**, so `0.0.0.0/1` on 5432 plus `128.0.0.0/1` on 3306 never combine into a false FAIL, while the same split on one port does fail. Implemented in TypeScript and Python and pinned by the parity contract.
- **Rule packs.** An assessment pins the rules it evaluates (`ruleIds` pipeline option; `aerqon-core-1.4` and `aerqon-core-1.5`). Adding a rule to the catalogue never silently rewrites an earlier assessment: Northstar stays on the six-control pack and keeps its documented figures. The Python engine accepts the same pin (`rule_ids`, `"ruleIds"` in the HTTP API, `--pack` in the CLI) and validates it.
- **Second synthetic workspace (Meridian since 1.5.1).** A synthetic three-tier web platform (Next.js, NestJS, PostgreSQL 16, S3) modelled on AWS assessed under `aerqon-core-1.5`. Its PostgreSQL security group is open to the internet on 5432, a common Docker Compose habit; the fix is verified only by fresh PASS evidence. It also shows split-range SSH staying open, denied evidence staying out of findings and partial S3 evidence not resolving a finding.
- **Workspace switcher** in the sidebar. Each workspace keeps its own projection and the console remounts on switch, so no view state leaks between assessments.
- **Frameworks view and dashboard panel.** Every rule is aligned to AWS Foundational Security Best Practices, CIS AWS Foundations Benchmark v5.0.0, NIST SP 800-53 Rev. 5 and NCA ECC-2:2024, marked as equivalent, partial or related. Per framework the console counts mapped controls with failing evidence, with passing evidence only and without conclusive evidence. NOT_APPLICABLE pairs are never counted as passing. NCA and NIST references are labelled interpretive and not endorsed.
- Parity contract grows from 428 to 695 cases (ten database-port edge cases, the Meridian baseline and recheck, and the Meridian metrics).
- **CSV export** of the control matrix for the selected snapshot. Every cell is quoted, and cells that start with `=`, `+`, `-`, `@`, tab or carriage return are prefixed so spreadsheet apps cannot run them as formulas (CSV injection).

### Changed

- Workspace name, review trigger and scope now come from a workspace profile instead of fixed Northstar copy, in English and Arabic.
- **The Assessment page is a dashboard.** Six KPI tiles (confirmed findings, open high severity, verified resolution, conclusive coverage, evidence gaps, mean time to verified resolution), an evaluation-results donut, baseline vs recheck bars, a remediation donut, a control matrix (every resource against every rule, switchable between baseline and recheck, failed cells open their finding), verification stages, the active remediation queue and findings by service. Every figure is computed from the projections. Charts carry text labels and counts, so no state is shown by color alone.
- The assurance chain and the separate metrics panel are folded into the dashboard.
- Arabic copy reviewed: plural units under counts (فحوص، عمليات رصد), "عمليات الرصد" for observations so it no longer collides with findings (الملاحظات), "المُراجِع" for reviewer, and a repeated phrase removed.

### Security

- `SECURITY.md` with a private reporting route, Dependabot for npm, pip, Docker and GitHub Actions, and CodeQL analysis for TypeScript, Python and workflows.

## [1.4.0] - 2026-12-11

The first release with a second implementation language, computed metrics and container packaging. The version jumps from 0.1.3 to 1.4.0 to mark the scope of the change; it is not a production-readiness claim.

### Security

- **Fixed a false PASS in SG-001 and SG-002.** Split source ranges that together cover the internet (for example `0.0.0.0/1` + `128.0.0.0/1`) were treated as restricted, so open SSH or all-protocol ingress could be verified as RESOLVED. The rules now check whether the union of exposed source ranges covers the whole IPv4 or IPv6 space. Host bits are masked to the network, never widened. Both rules are now **v1.3.0**; evaluations under v1.2.0 are no longer accepted as proof for them.
- **Stricter recheck freshness.** Recheck evidence must be observed strictly after the finding was last seen. An observation made at the same instant could be a subset of the snapshot that produced the finding.
- **Dependencies.** Next.js 16.3.4 → 16.5.1 (critical advisories), Vitest 4.1.12, Playwright 1.66.0, patched transitive packages. `npm audit` reports 0 vulnerabilities.
- **HTTP security headers.** Content Security Policy (no off-origin loads, `frame-ancestors 'none'`, `object-src 'none'`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`; `X-Powered-By` removed.

### Added

- **Python evidence engine** (`engine/`): the same six rules, seven evaluation states and metrics as the TypeScript domain, as an `aerqon-engine` CLI and a stateless FastAPI service with size-capped, bounded-JSON request handling.
- **Cross-language parity contract** (`contracts/parity/cases.json`): 428 evaluation cases generated from the TypeScript domain. The Python engine must reproduce each one exactly, including deterministic evaluation IDs, rule definitions and metrics.
- **Assurance metrics computed from evidence**: conclusive coverage, verified resolution, fresh recheck evidence, mean time to verified resolution and open high-severity findings. Shown on the Assessment page and in the Executive and Recheck reports.
- **Assurance chain** on the Assessment page: observe, evaluate, act, recheck, verify, with every count derived from the assessment.
- **Quick search** (Ctrl/Cmd + K) across pages and findings, in English and Arabic, fully keyboard operable.
- **Docker**: console and engine images (non-root, read-only file systems, no capabilities, localhost ports) and `docker-compose.yml`.
- **Continuous integration**: console, Python engine and container jobs; read-only permissions; actions pinned to commit SHAs.
- `CHANGELOG.md`, and a test that keeps the release version identical across the console, lockfile, engine and changelog.

### Changed

- Rules are versioned independently: SG-001 and SG-002 are v1.3.0; S3-001, S3-002, RDS-001 and RDS-002 remain v1.2.0.
- End-to-end tests run against the production server.
- Limitation text keeps sentences as prose and groups classification labels (`DEMO DATA / SYNTHETIC ENVIRONMENT / NOT CUSTOMER DATA`) instead of running them together.
- README restructured with screenshots, tech stack, repository structure and Docker quick start.

### Known limitations

- The completeness of a supplied security-group ingress-rule set is not independently established.
- The engine's HTTP service is unauthenticated and intended for local use only. Authentication, tenancy, persistence and live AWS collection are FUTURE / NOT IMPLEMENTED.

## [0.1.3] - 2026-09-13

Public demo checkpoint: README screenshot, public demo and validation guide, dotenv protection, patched Vitest, 0 audit vulnerabilities.

## [0.1.2] - 2026-09-13

Public demo release of the Northstar synthetic prototype.

[1.4.0]: https://github.com/MuAlhothali/aerqon/releases/tag/v1.4.0
[0.1.3]: https://github.com/MuAlhothali/aerqon/releases/tag/v0.1.3-public-demo
[0.1.2]: https://github.com/MuAlhothali/aerqon/releases/tag/v0.1.2-public-demo
