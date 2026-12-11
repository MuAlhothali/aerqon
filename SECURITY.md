# Security policy

AERQON is a local synthetic prototype: **DEMO DATA / SYNTHETIC ENVIRONMENT / NOT CUSTOMER DATA / NO LIVE AWS**. It holds no credentials, no customer data and no cloud access. Security reports are still welcome, especially anything that could make a rule pass when it should not.

## Supported versions

| Version | Supported |
| --- | --- |
| 1.4.x (latest release) | Yes |
| < 1.4 | No |

## Reporting a vulnerability

Report privately through GitHub: **Security → Report a vulnerability** on this repository. Do not open a public issue for a security problem.

Please include:

- what you found and where (file, rule ID or endpoint),
- steps or input that reproduce it,
- what you expected and what happened.

You can expect an acknowledgement within 7 days. Confirmed issues are fixed in a new release and credited in the changelog unless you ask otherwise.

## Scope

In scope: the evaluation rules and verification logic (`src/domain`, `engine/`), input validation and bounds (`src/schemas`, `engine/src/aerqon_engine/jsonsafe.py`), the HTTP security headers, the engine's HTTP service, the container images and the CI workflow.

Out of scope: findings that depend on the synthetic demo data being real, and the absence of authentication in the local-only engine service (documented as FUTURE / NOT IMPLEMENTED).

## How the project protects itself

- Dependencies are pinned exactly and audited in CI (`npm audit --audit-level=high`). Dependabot proposes updates weekly.
- CodeQL analyses TypeScript, Python and the workflows.
- CI runs with read-only permissions and actions pinned to commit SHAs.
- Containers run as non-root users on read-only file systems with no Linux capabilities.
- Every untrusted input is size-bounded and validated before use; source labels never become security decisions.
