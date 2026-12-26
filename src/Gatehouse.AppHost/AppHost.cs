var builder = DistributedApplication.CreateBuilder(args);

// Ory component versions are pinned deliberately (CHARTER.md) — bump only via a
// reviewed change against the Kratos changelog.
const string kratosImage = "oryd/kratos";
const string kratosImageTag = "v26.2.0";

// Same pinning discipline as Kratos — review the Oathkeeper changelog before
// bumping (CHARTER.md).
const string oathkeeperImage = "oryd/oathkeeper";
const string oathkeeperImageTag = "v0.40.9";

// Dev-only mail sink (CHARTER.md "Email (dev)", issue #22) — Kratos's courier sends
// real SMTP mail here instead of a real provider. Pinned like the other component
// images even though upstream barely tags releases.
const string mailhogImage = "mailhog/mailhog";
const string mailhogImageTag = "v1.0.1";

// The Postgres password is a fixed, committed, dev-only value (read from
// appsettings.json's Parameters section) rather than an Aspire-generated one, for
// two reasons:
//   1. Persistence: WithDataVolume() below keeps the data directory across
//      container (re)starts, and Postgres only applies POSTGRES_PASSWORD on first
//      initialization. Aspire's generated password changes on every (re)start, so
//      later starts fail authentication against the already-initialized volume
//      (Aspire docs: "Named volumes require a consistent password between app
//      launches"). Under Aspire orchestration the container is recreated more than
//      once per run, so this breaks even within a single CI run.
//   2. URI-safety: the value is interpolated into Kratos's bare postgres:// DSN
//      below, whose userinfo component rejects characters like '{' per RFC 3986
//      (Go's net/url then refuses to parse it). A fixed value kept to
//      URI-unreserved characters avoids percent-encoding.
// Same committed dev-only-secret posture as kratos.yml — never use in production.
var postgresPassword = builder.AddParameter("postgres-password", secret: true);

var postgres = builder
    .AddPostgres("postgres", password: postgresPassword)
    .WithImageTag("18.4")
    .WithDataVolume();

// Kratos gets its own database, separate from the future application domain database
// (CHARTER.md data layer: one Postgres database per Ory component).
var kratosDb = postgres.AddDatabase("kratos-db", "kratos");

var kratosDsn = ReferenceExpression.Create(
    $"postgres://{postgres.Resource.UserNameReference}:{postgres.Resource.PasswordParameter}@{postgres.Resource.Host}:{postgres.Resource.Port}/{kratosDb.Resource.DatabaseName}?sslmode=disable&max_conns=20&max_idle_conns=4"
);

// SMTP port for Kratos's courier (kratos.yml's courier.smtp.connection_uri targets
// this resource by name) and the web UI a developer (or Playwright) reads delivered
// mail from — no auth, dev-only, per CLAUDE.md.
var mailhog = builder
    .AddContainer("mailhog", mailhogImage, mailhogImageTag)
    .WithEndpoint(port: 1025, targetPort: 1025, name: "smtp", isProxied: false)
    .WithHttpEndpoint(port: 8025, targetPort: 8025, name: "ui", isProxied: false)
    .WithHttpHealthCheck(endpointName: "ui");

var kratosConfigPath = Path.Combine(builder.AppHostDirectory, "..", "..", "infra", "kratos");

var kratosMigrate = builder
    .AddContainer("kratos-migrate", kratosImage, kratosImageTag)
    .WithBindMount(kratosConfigPath, "/etc/config/kratos", isReadOnly: true)
    .WithEnvironment("DSN", kratosDsn)
    .WithArgs("migrate", "sql", "-e", "--yes")
    .WaitFor(kratosDb);

var kratos = builder
    .AddContainer("kratos", kratosImage, kratosImageTag)
    .WithBindMount(kratosConfigPath, "/etc/config/kratos", isReadOnly: true)
    .WithEnvironment("DSN", kratosDsn)
    // --dev: without it Kratos marks its session/CSRF cookies Secure, which browsers
    // refuse to send back over the plain-http gatehouse.test subdomains this local
    // setup uses (verified against a real container — see README.md "Run locally").
    // Dev-only, same posture as the committed secrets in kratos.yml.
    // --watch-courier: without it Kratos enqueues courier messages (e.g. the
    // verification mail, issue #25) but never dispatches them — confirmed against a
    // real container, where "Sending out verification email" logged but MailHog
    // stayed empty until this flag was added. Single-instance dev setup, so running
    // it as a background task inside the same process is fine.
    .WithArgs("serve", "--dev", "--watch-courier", "--config", "/etc/config/kratos/kratos.yml")
    // Not proxied: Kratos's own base_url (kratos.yml) bakes in these exact ports, and
    // self-service flows redirect to it, so the advertised and bound ports must match.
    .WithHttpEndpoint(port: 4433, targetPort: 4433, name: "public", isProxied: false)
    .WithHttpEndpoint(port: 4434, targetPort: 4434, name: "admin", isProxied: false)
    .WithHttpHealthCheck("/health/ready", endpointName: "public")
    .WaitFor(kratosDb)
    .WaitForCompletion(kratosMigrate)
    .WaitFor(mailhog);

// The first .NET service for M0's walking skeleton (CLAUDE.md). Oathkeeper below
// is the only intended way in; nothing else in the app model routes to it.
var catalog = builder.AddProject<Projects.Gatehouse_Catalog>("catalog");

var oathkeeperConfigPath = Path.Combine(builder.AppHostDirectory, "..", "..", "infra", "oathkeeper");

// Gateway in front of the Catalog service (issue #7 / ADR 0001): Kratos session
// cookie -> placeholder allow-all authorizer (Keto lands in M2) -> signed id_token
// mutator. Access rules are versioned config (access-rules.json.tmpl in this repo),
// not application code — but the `catalog` upstream address is only known once
// Aspire resolves the container tunnel to that (host-process) project, so the
// template is rendered into /tmp at container start rather than baked in.
builder
    .AddContainer("oathkeeper", oathkeeperImage, oathkeeperImageTag)
    .WithBindMount(oathkeeperConfigPath, "/etc/config/oathkeeper", isReadOnly: true)
    .WithReference(catalog)
    .WithEntrypoint("sh")
    .WithArgs(
        "-c",
        "sed \"s#__CATALOG_UPSTREAM_URL__#$services__catalog__http__0#\" "
            + "/etc/config/oathkeeper/access-rules.json.tmpl > /tmp/access-rules.json && "
            + "exec oathkeeper serve --config /etc/config/oathkeeper/oathkeeper.yml"
    )
    .WithHttpEndpoint(port: 4455, targetPort: 4455, name: "proxy", isProxied: false)
    .WithHttpEndpoint(port: 4456, targetPort: 4456, name: "api", isProxied: false)
    .WithHttpHealthCheck("/health/alive", endpointName: "api")
    .WaitFor(kratos)
    .WaitFor(catalog);

builder.Build().Run();
