# Gatehouse

> A multi-vendor marketplace in which the entire identity, authentication, and authorization layer lives outside the application code — in Ory OSS components.

[![CI](https://github.com/s3ba-b/gatehouse-marketplace/actions/workflows/ci.yml/badge.svg)](https://github.com/s3ba-b/gatehouse-marketplace/actions/workflows/ci.yml)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](LICENSE)

> **Not affiliated with Ory.** Gatehouse is an independent open-source project that
> *uses* the Ory OSS components. It is not endorsed by, sponsored by, or connected
> to Ory Corp. "Ory" is their trademark and appears here only descriptively.

## Overview

Gatehouse is a proof of concept for a single architectural claim: **identity is
infrastructure, not an application feature.** The .NET services contain no login,
password-reset, MFA, token-issuance, or permission-checking code. Ory Kratos, Hydra,
Keto, and Oathkeeper handle those concerns instead.

The design covers three user populations: retail customers, vendor organizations with
internal roles, and external applications integrating over OAuth2. The marketplace
itself (catalog, orders, vendor accounts) is deliberately shallow.

## Status

The project is in progress. [ROADMAP.md](ROADMAP.md) defines each milestone.

| Area | Works today | Planned |
|---|---|---|
| **Identity (Kratos)** | Registration, login, email verification, account recovery, password and profile change, two-factor login (TOTP); separate schemas for customers and vendor staff | Optional: passkeys, social login |
| **Gateway (Oathkeeper)** | Checks the Kratos session and mints a signed JWT for the service | Permission check through Keto (M2), Hydra tokens (M4) |
| **Services (.NET)** | Catalog with placeholder data; rejects requests that bypass the gateway | Orders, vendor accounts, stored data (M3) |
| **Permissions (Keto)** | — | Vendor roles and per-resource permissions (M2) |
| **Partner integrations (Hydra)** | — | OAuth2/OIDC, consent screen, token revocation (M4) |

## Tech stack

- **Front-end:** Angular, Tailwind CSS
- **Back-end:** .NET 10, ASP.NET Core Minimal API, OpenTelemetry
- **Identity layer:** Ory Kratos and Oathkeeper, self-hosted with pinned image versions
- **Orchestration:** Docker Compose, with PostgreSQL and MailHog
- **Testing:** xUnit, Playwright
- **Planned:** Ory Keto, Ory Hydra, EF Core, Redis

## Run locally

You need only Docker, with roughly **8 GB of RAM** available.

Kratos flows are stateful and cookie-based, and the SPA calls Kratos and the gateway
directly from the browser — so they all need to live under one shared base domain
(subdomains), or the session cookie and CORS silently break (CHARTER.md). Add these
entries to your hosts file (`/etc/hosts` on Linux/macOS, `C:\Windows\System32\drivers\etc\hosts`
on Windows) — they all resolve to loopback, no real DNS involved:

```
127.0.0.1 kratos.gatehouse.test
127.0.0.1 gateway.gatehouse.test
127.0.0.1 storefront.gatehouse.test
```

Create the dev-only environment file (once):

```bash
cp .env.example .env
```

Start everything:

```bash
docker compose up -d --build
```

Once every container reports healthy (`docker compose ps`), open:

- the Storefront: `http://storefront.gatehouse.test:4200`
- MailHog, which receives the verification and recovery mail: `http://localhost:8025`

A cold start measured about 55 seconds on a clean checkout with no cached images. A
slower connection needs more time to pull the base images.

Stop with `docker compose down` (add `-v` to also drop the Postgres volume).

To change the code, debug a service, or run the tests, see
[CONTRIBUTING.md](CONTRIBUTING.md#development-setup).

## Architecture

```text
Browser (Angular) ──► Kratos                       registration, login, account
Browser (Angular) ──► Oathkeeper ──► .NET service  API calls, with a signed JWT
```

The .NET service verifies the JWT signature, so a request that skips Oathkeeper is
rejected. Today the gateway lets every logged-in user through; Keto will make that
decision from M2.

## Documentation

| Document | Content |
|---|---|
| [CHARTER.md](CHARTER.md) | Goals, scope, constraints, risks |
| [ROADMAP.md](ROADMAP.md) | Milestones and success measures |
| [docs/adr/](docs/adr/) | Architecture decisions and their reasons |
| [GLOSSARY.md](GLOSSARY.md) | Domain and technical terms |
| [PRIVACY.md](PRIVACY.md) | How personal data is handled |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Development setup, tests, workflow |
| [SECURITY.md](SECURITY.md) | How to report a vulnerability |

## License

Licensed under the [GNU Affero General Public License v3.0](LICENSE).

Anyone may self-host and study Gatehouse, but anyone offering it as a service must
publish their source. The Ory components are Apache-2.0 and there is no conflict:
Gatehouse never links Ory code, it talks to separate container processes over HTTP.

Some organizations have blanket policies against AGPL-licensed code and may be unable to
reuse, or even clone, this repository. That cost is accepted knowingly.
