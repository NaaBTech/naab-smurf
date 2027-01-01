# Security Policy

## Supported Versions

Only the latest release (currently the 1.x line) receives security fixes; older versions are not patched — please upgrade before reporting.

## Reporting a Vulnerability

Please report security issues privately — **do not open a public issue or pull request**.

- Preferred: use **GitHub Private Vulnerability Reporting** under the **Security** tab (`Report a vulnerability`).
- Alternative: email **[security@naabtech.ir](mailto:security@naabtech.ir)** with the subject line `Security report — naab-smurf` (avoid putting sensitive detail in the subject line).

Include the affected route/component, reproduction steps, and expected security impact. Consistent with the [organization security policy](https://github.com/NaaBTech/.github/blob/main/SECURITY.md), there is no binding response-time, triage-time, or remediation-time SLA commitment; best-effort updates and fix timing are communicated in the private report thread.

## Scope

**NaaB Smurf Draft Lab** is a 100% client-side static single-page application (no backend, database, authentication, or runtime API calls).

### In scope

- XSS, HTML injection, or unsafe handling of URL share payloads (`?d=`), `?mode=`, or legacy `#/lab` hashes.
- Local storage validation bypasses (`naab-smurf.draft.v1`) or prototype pollution in share/state deserialization.
- CSP, framing, or Apache routing misconfigurations in `public/.htaccess`.
- Supply-chain issues in build/data-update GitHub Actions workflows or bundled dependencies.

### Out of scope

- Availability or accuracy of external upstream sources used offline during build-time dataset updates (OpenDota API, Steam CDN).
- Denial of service against a visitor's own local browser session with forged local data.
