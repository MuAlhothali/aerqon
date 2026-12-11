# Changelog

All notable changes to AERQON. Versions follow [Semantic Versioning](https://semver.org/).
Every release remains a local synthetic prototype: **DEMO DATA / SYNTHETIC ENVIRONMENT / NOT CUSTOMER DATA / NO LIVE AWS**.

## [Unreleased]

### Changed

- **New visual identity, taken from the JUSOOR project.** Warm paper background, deep green for actions, gold for the brand and the selected page, Cairo for text and Bebas Neue for the large numbers, with a light sidebar. Light and dark themes both follow it.
- **The Saudi regulations card speaks plain language.** Each framework shows its everyday name ("Private sector controls"), the authority that issued it, coloured status badges (needs fixing, missing evidence, no issue found, not checked) and a sentence per requirement ("Issue found in 1 of 2 checks"). Official codes stay visible but quiet, and the symbol strings are gone.
- **The Assessment page is a dashboard.** Six KPI tiles (confirmed findings, open high severity, verified resolution, conclusive coverage, evidence gaps, mean time to verified resolution), an evaluation-results donut, baseline vs recheck bars, a remediation donut, a control matrix (every resource against every rule, switchable between baseline and recheck, failed cells open their finding), verification stages, the active remediation queue and findings by service. Every figure is computed from the projections. Charts carry text labels and counts, so no state is shown by color alone.
- The assurance chain and the separate metrics panel are folded into the dashboard.
- Arabic copy reviewed: plural units under counts (فحوص، عمليات رصد), "عمليات الرصد" for observations so it no longer collides with findings (الملاحظات), "المُراجِع" for reviewer, and a repeated phrase removed.

### Added

- **Saudi framework references.** Every rule is mapped to the Saudi references it produces technical evidence for: NCNICC-1:2025 (private sector, subcontrol level; 3 of 65 main controls touched), ECC-2:2024 and CCC-2:2024 (subdomain level, plus tenant control 2-7-T-1-1) and PDPL Article 19. A dashboard card shows per-framework and per-reference status for the baseline or the recheck (failure observed, evidence gap, no failure observed, not assessed). Findings list their references, and the CSV export gains a `frameworkReferences` column. The wording never says a control is met; AERQON does not certify compliance.
- Python engine: `GET /v1/frameworks` and `POST /v1/frameworks/coverage`, with the catalog and eight coverage cases pinned in the parity contract.
- **CSV export** of the control matrix for the selected snapshot. Every cell is quoted, and cells that start with `=`, `+`, `-`, `@`, tab or carriage return are prefixed so spreadsheet apps cannot run them as formulas (CSV injection).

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
