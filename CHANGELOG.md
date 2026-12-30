# Changelog

What changed in each release of Gatehouse, written for people who run or study it.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
version numbers follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
Each closed milestone in [ROADMAP.md](ROADMAP.md) gets its own release: M0 is 0.1.0, M1
will be 0.2.0. Before 1.0.0, any release may contain breaking changes.

## [Unreleased]

### M1 — Identity

- Two-factor login with an authenticator app (TOTP). Customers turn it on or off in
  account settings. Once it's on, the password alone no longer opens the account or
  passes the gateway.

## [0.1.0] - 2026-12-26

The first release. It contains all of milestone M0 and the finished part of M1.

**For local use only.** The repository contains development secrets and a development
signing key that anyone can read. Replace them before you put Gatehouse on a public
address.

### M0 — Walking skeleton (complete)

- Registration and login pages in the Storefront, built on Kratos self-service flows.
- An Oathkeeper gateway that checks the Kratos session and passes a signed JWT to the
  service.
- A Catalog service that returns placeholder products, and only to requests with a valid
  JWT. Tests check that a request that bypasses the gateway is rejected.
- One command, `docker compose up -d --build`, that starts the whole stack.

### M1 — Identity (in progress)

- Email verification with a code sent by email.
- Account recovery with a code sent by email.
- An account settings page for changing the password and profile. Changing the password
  requires a recent login.
- Separate identity schemas for customers and vendor staff.
- MailHog, which catches all outgoing email during development.
- Playwright tests for these flows. A failing test blocks the merge.

### Licensing

- The Storefront links to its source code and to the licenses of the third-party
  libraries it contains.

### Known limitations

- The gateway lets every logged-in user through. Permission checks through Keto come
  in M2.
- Two-factor login (TOTP), passkeys, and social login aren't available yet. TOTP is
  the rest of M1; passkeys and social login are optional and not tied to a milestone.
- Products are hardcoded. Orders and vendor accounts don't exist yet.

[0.1.0]: https://github.com/s3ba-b/gatehouse-marketplace/releases/tag/v0.1.0
