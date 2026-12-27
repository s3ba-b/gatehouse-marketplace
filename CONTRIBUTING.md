# Contributing to Gatehouse

Thanks for your interest in contributing! This document describes how work flows
through the project.

## Workflow: issue → branch → PR → merge

1. **Start from an issue.** Every change should map to a GitHub issue. If one
   doesn't exist, open it first using the issue templates. Only the **current**
   milestone is pre-populated with issues — see [ROADMAP.md](ROADMAP.md) for how
   to break down the next milestone once the current one's issues are closed.
2. **Branch off `main`.** Use a descriptive branch name:
   - `feat/<short-description>` for features
   - `fix/<short-description>` for bug fixes
   - `chore/<short-description>` for maintenance
   - `docs/<short-description>` for documentation
3. **Commit in small, logical units.** Write clear commit messages in the
   imperative mood (e.g. "Add tenant resolution middleware").
4. **Open a pull request** against `main`. Fill in the PR template and link the
   issue with `Closes #<n>`.
5. **CI must pass** and the PR must be reviewed before merge.
6. **Merge** — prefer squash merge to keep `main` history clean. Delete the
   branch after merge.

Direct commits to `main` are not allowed; `main` is protected.

## Development setup

You need Docker with roughly 8 GB of RAM available, the
[.NET 10 SDK](https://dotnet.microsoft.com/download), and Node.js 22+. First follow
[README.md "Run locally"](README.md#run-locally) for the hosts-file entries and the
`.env` file.

### Develop

Run the backend in Docker and the Storefront from source, with live reload. Naming
`oathkeeper` starts it and everything it depends on, but not the Storefront container,
which would take the same port 4200 (if it is running: `docker compose stop storefront`).

```bash
docker compose up -d --build --wait oathkeeper

cd src/Storefront
npm install
npm start
```

Open `http://storefront.gatehouse.test:4200`.

Read logs with `docker compose logs -f` (add a service name to narrow it down).

### Debug the Catalog service

To hit breakpoints in the Catalog service, run it on your machine and point Oathkeeper
at it instead of at the container:

```bash
CATALOG_UPSTREAM_URL=http://host.docker.internal:5080 docker compose up -d --wait oathkeeper
```

Then start `src/Gatehouse.Catalog` from your IDE with the `http` launch profile, or:

```bash
dotnet run --project src/Gatehouse.Catalog
```

Requests still go through Oathkeeper, so authentication behaves as usual. Go back to the
container with `docker compose up -d --wait oathkeeper`. With Docker Engine on Linux,
containers can't reach a service that listens only on `localhost`, so also start Catalog
with `--urls http://0.0.0.0:5080`.

### Mail (dev)

Kratos's courier is wired to send real SMTP mail to [MailHog](https://github.com/mailhog/MailHog),
a local dev-only sink — no real provider, no credentials. Registration sends a
verification mail automatically (issue #25), and the Storefront's recovery page
(`/recovery`, issue #26) sends a recovery mail on request. Read the delivered message,
including the verification/recovery code, at MailHog's web UI:
**http://localhost:8025**.

### Account settings

A logged-in customer changes their password and profile traits at `/settings` (issue
#27, linked from the products page), rendered from Kratos's settings flow — one section
per method group, so a newly enabled method shows up there on its own. Changing the
password more than 15 minutes after logging in (`privileged_session_max_age` in
`kratos.yml`) first asks for the password again, then returns to the settings page to
save.

### Two-factor login (TOTP)

The same page adds or removes an authenticator app (issue #28): scan the QR code, or
type the secret into the app, then confirm with a code. From then on, login asks for a
code after the password. Until the code is accepted, Kratos and Oathkeeper both reject
the session, because `required_aal: highest_available` in `kratos.yml` demands the
second factor from every account that has one. There are no backup codes yet, so losing
the app locks the account. In development, remove the second factor through the admin
API:

```bash
curl -s -X DELETE http://127.0.0.1:4434/admin/identities/<identity-id>/credentials/totp
```

### Identity schemas

Kratos registers two identity schemas (issue #23) — `customer`
([customer.schema.json](infra/kratos/customer.schema.json), the
`default_schema_id`) and `vendor-staff`
([vendor-staff.schema.json](infra/kratos/vendor-staff.schema.json)) —
each with the profile traits its population needs (GLOSSARY.md). The Storefront
registration flow targets the customer schema. There is no Vendor Back-office UI yet
(that's M2, once Keto org membership exists), so a vendor-staff identity is created
directly through Kratos's admin API instead, against the
admin port at `127.0.0.1:4434`:

```bash
curl -s -X POST http://127.0.0.1:4434/admin/identities \
  -H 'Content-Type: application/json' \
  -d '{
    "schema_id": "vendor-staff",
    "traits": { "email": "staff@example.test", "name": { "first": "Jane", "last": "Doe" } }
  }'
```

## Running tests

```bash
# Backend, incl. the security gate. The tests call a running stack and fail if it is
# down. docker-compose.test.yml publishes Catalog on 127.0.0.1:5081, so the tests can
# bypass the gateway. Needs a .env file (`cp .env.example .env`).
docker compose -f docker-compose.yml -f docker-compose.test.yml up -d --build --wait oathkeeper
dotnet test

# Storefront unit tests — no running stack needed
(cd src/Storefront && npm install && npm test -- --watch=false)

# E2E (Playwright) — needs Kratos, Oathkeeper, and the Catalog service already
# running (the backend command from this block or from "Develop"). Starts the Storefront
# itself if it isn't running.
cd src/Storefront
npx playwright install chromium   # once
npm run e2e
```

CI runs the same `npm run e2e` command as a blocking gate against the Docker
Compose reference run (`.github/workflows/ci.yml`, job `e2e-gate`) — a red e2e
run fails the pipeline the same way a red `dotnet test` does.

## The core architectural rule

**No request reaches a .NET service without passing through Ory Oathkeeper, and no
vendor can ever see another vendor's data.** This is the project's central thesis —
if it breaks, Gatehouse demonstrates nothing. It is enforced three ways, and all
three are mandatory:

1. **An automated security test suite wired into CI as a blocking gate.** A failing
   isolation or gateway-bypass test blocks the merge and blocks the release.
2. **A checklist line in the feature issue template**, so every relevant PR has to
   state how it addresses the rule.
3. **This document and [CLAUDE.md](CLAUDE.md)**, so both human and AI contributors
   carry the rule forward.

In practice, for any change that adds or touches a protected endpoint or a
vendor-scoped entity:

- The endpoint must be covered by an **Oathkeeper access rule**, and by a **negative
  test** proving that a request bypassing the gateway is rejected (JWT signature
  verified against JWKS).
- Every vendor-scoped entity must ship with a **cross-vendor isolation test**
  proving vendor A cannot read or mutate vendor B's data.
- Authorization decisions belong in **Keto relation tuples and Oathkeeper policy**,
  never in a hand-rolled `if` inside a service. Services enforce decisions; they do
  not make them.

## Changing the project charter

[CHARTER.md](CHARTER.md) is a living document, but it is also the reference point for
scope and success, so change it deliberately. Put each kind of change where it belongs:

| What changes | Where it goes |
|---|---|
| Objectives, scope, success measures, main constraints | `CHARTER.md`, in its own PR that explains why |
| A technology choice and its rationale | An ADR in `docs/adr/`; at most a short mention with a link in `CHARTER.md` |
| A version number | `docker-compose.yml` or the package file, and an ADR if the choice needs explaining; not `CHARTER.md` |
| A risk | The risks table in `CHARTER.md`, without version numbers |

Never relax a success measure just because the project is missing it.

## Code style

- Follow the conventions of the language/framework in use, and run the project's
  formatter before pushing — CI enforces it as a gate (CSharpier for .NET, Prettier
  and ESLint for Angular).
- **Never commit secrets.** Hydra signing keys, OAuth2 client secrets, and database
  credentials come from environment variables and `.env.example` locally, and from
  GitHub Secrets in CI. Development defaults are unacceptable in production and must
  be marked as such.
- No authentication or authorization code in the .NET services — see the rule above.
- Keep changes focused; avoid unrelated refactors in the same PR.

## Reporting bugs

Open an issue using the **Bug report** template.

## Security

Please do not file security vulnerabilities as public issues. See
[SECURITY.md](SECURITY.md).

## Contributor sign-off (DCO)

Contributions from anyone other than the project maintainer are accepted under the
[Developer Certificate of Origin](https://developercertificate.org/). Sign off
your commits with `git commit -s` to certify you wrote the contribution (or have
the right to submit it) and agree to license it under this project's license. The
maintainer's own commits don't need a sign-off. CI checks every commit in a pull request
from anyone else, and a missing sign-off blocks the merge.
