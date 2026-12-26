# 0003: Which Ory components are used, and which are not

## Status

Accepted (M1). Records in one place the component choices made in
[CHARTER.md](../../CHARTER.md). Kratos and Oathkeeper are running; Keto arrives in M2 and
Hydra in M4 ([ROADMAP.md](../../ROADMAP.md)).

## Context

Gatehouse keeps identity, authentication, and authorization out of the .NET services. The
system has three user populations (retail customers, vendor staff, and partner
applications), and each needs a different access model.

## Decision

Use four Ory OSS components, each for one problem:

| Component | Problem it solves | Alternative | Why not the alternative |
|---|---|---|---|
| **Kratos** | Accounts, passwords, MFA, recovery | Write it in the .NET services | Expensive and error-prone; spreads personal data across services |
| **Oathkeeper** | One entry point that checks every request | Checks inside each service | Scattered and hard to audit |
| **Keto** | Vendor roles and per-resource permissions | A `UserRoles` table | Hardcodes roles in the application instead of modelling relationships |
| **Hydra** | Access for partner applications | Shared API keys | No scopes, no user consent, no per-partner revocation |

Two Ory projects are not used:

- **Ladon: rejected.** It is a Go library, functionally superseded by Keto. A Go library
  does not fit a .NET project, while Keto is a separate server reached over HTTP.
- **Polis (SAML / enterprise SSO): deferred** to an optional M5+ extension. It is worth
  adding only when an enterprise vendor with its own identity provider appears.

## Consequences

- The components are containers, so running the project requires Docker.
- Kratos and Hydra ship no UI. Login, registration, recovery, and consent screens are
  built in Angular.
- There are no official Ory SDKs for .NET or Angular at the level of Go or Node, so
  integration costs more work.
- Oathkeeper can be replaced without redesigning the authorization model.
  [ADR 0001](0001-oathkeeper-gateway-chain.md) describes the exit path.
