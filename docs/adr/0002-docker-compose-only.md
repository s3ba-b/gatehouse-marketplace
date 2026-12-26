# 0002: Docker Compose as the only orchestrator

## Status

Accepted (M1, issue #74). Amends the wiring described in
[ADR 0001](0001-oathkeeper-gateway-chain.md); its authenticator → authorizer →
mutator chain is unchanged.

## Context

M0 introduced two ways to run the same stack: .NET Aspire for development and Docker
Compose as the portable reference run. Both defined the same topology, so every image
tag, port, and startup flag had to be kept in sync by hand in `AppHost.cs` and
`docker-compose.yml`.

Aspire is most useful with several .NET services calling each other. This project has
one, and its focus is the Ory layer, which consists of container images either way.
Compose already ran the full system, including the Storefront, and backed the e2e gate
in CI.

## Decision

Remove Aspire. `docker-compose.yml` is the only definition of the topology, for
development, the reference run, and CI.

- Kratos and Oathkeeper config moves to `infra/`.
- The security tests call a running Compose stack instead of starting their own.
  `docker-compose.test.yml` publishes Catalog on loopback so they can bypass the
  gateway. The base file never publishes it.
- Oathkeeper's upstream for Catalog can be overridden with `CATALOG_UPSTREAM_URL`, so
  the service can be debugged from an IDE.
- `Gatehouse.ServiceDefaults` stays. It is plain OpenTelemetry, health check, service
  discovery, and HTTP resilience setup, with no dependency on Aspire.

## Alternatives considered

- **Keep both.** Rejected: the duplication grows with Keto and Hydra.
- **Keep only Aspire.** Rejected: running the project would then need the .NET
  toolchain.
- **Testcontainers for the security tests.** Rejected: it would define the topology a
  second time, in C#, which is the problem being solved.

## Consequences

- A topology change is made in one place.
- `dotnet test` alone no longer works: the stack has to be started first. If it is
  down, the tests fail rather than skip.
- There is no dashboard for logs and traces. Logs come from `docker compose logs`; a
  trace viewer such as Jaeger can be added when it is needed.
