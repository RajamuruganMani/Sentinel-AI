# Sentinel AI

Sentinel AI is a local-first, evidence-first incident investigation project
for synthetic application incidents. The long-term goal is to correlate
bounded telemetry and reviewed runbooks, publish traceable hypotheses, and
support only explicitly approved actions in an isolated simulator.

## Current Project Status

**Phase 0 is complete. Phase 1 is in progress. Phases 1.1 through 1.6 are
implemented on the local `dev` branch. Phases 2–7 are planned.**

Implemented and locally validated:

- FastAPI application configuration, structured request logging, request IDs,
  and liveness/readiness endpoints.
- PostgreSQL persistence using SQLAlchemy and Alembic, with service and incident
  foundation models, incident events, and idempotency records.
- Local authentication with Argon2id password hashes, JWT access cookies,
  rotating opaque refresh tokens, refresh-session revocation and reuse
  detection, CSRF and Origin checks, and server-side role dependencies.
- Admin user listing, creation, and role/account-status updates.
- Admin-only service creation and updates; role-checked service and incident reads.
- Manual incident creation and detail/list APIs, cursor pagination, optimistic
  lifecycle updates, annotations, timeline events, and incident idempotency.
- Password-prompting local user bootstrap command; no default passwords.
- PostgreSQL-only Lite Compose service and CI workflow configured for `main`
  and `dev`.

Still not implemented: RAG, investigation workers, simulator, live LLM providers,
approved remediation, public replay, and Docker Compose integration for the
frontend. Phase 1.6 provides the Next.js console and existing backend APIs only.

### Phase 1.6 validation

- Frontend lint: passed.
- Frontend TypeScript typecheck: passed.
- Frontend Vitest: 24 tests passed across API, authentication, RBAC,
  incident, log, login, protected-route and error-handling coverage.
- Frontend layout refinement: persistent desktop shell, mobile drawer,
  independently scrollable desktop data regions, sticky table headers,
  human-readable incident timeline events and constrained dialog scrolling.
- Added defect regressions for incident service filtering, lifecycle
  reason validation, log import outcome presentation, and source filtering.
- Frontend production build: passed; all implemented routes prerendered.
- Backend pytest: 38 passed using the isolated `sentinel_test` PostgreSQL database.
- Backend Ruff and mypy: passed.
- Playwright: 7 tests passed using locally installed Google Chrome:
  mocked login, direct protected-route navigation, four viewport layouts,
  and the live `sentinel_test` login/incident-create/log-import/logout workflow.
  The live synthetic account and records were removed after the run.

Latest local validation: **38 backend tests passed**, including all three PostgreSQL
integration tests against the dedicated `sentinel_test` database; no integration
tests were skipped. Ruff and mypy passed. OpenAPI validation confirmed 20 unique
operations with correct tags,
role descriptions, CSRF headers, and idempotency headers. Pytest reported one
dependency deprecation warning. The CI workflow is
configured, but this statement is local validation, not a claim that a GitHub
Actions run has completed.

## Implemented Features

- `GET /api/v1/health/live` and `GET /api/v1/health/ready`.
- Cookie-based authentication endpoints and Admin user-management endpoints.
- Admin, Developer, and Viewer role enforcement.
- CSRF-protected mutations with an OpenAPI-documented header and error shape.
- PostgreSQL schema foundations for services, incidents, users, and refresh
  sessions.
- Alembic migrations and synthetic-fixture tests.

See the [API documentation](#api-documentation) for implemented routes and
the [development roadmap](#development-roadmap) for planned capabilities.

## Public Replay

No public replay is published yet. Any future public demo must be a static,
secret-free export containing only recorded synthetic data, with no live
inference or external actions. It must clearly display:

**Recorded demo — synthetic data; no live AI or external actions**

## Technology Stack

### Implemented

- Python 3.12, FastAPI, Pydantic v2, Uvicorn
- SQLAlchemy 2.x, Alembic, PostgreSQL 16+, psycopg
- PyJWT and pwdlib with Argon2id
- `uv`, pytest, HTTPX, Ruff, and mypy
- Docker Compose with PostgreSQL as the only service
- Next.js App Router, React, TypeScript, Tailwind CSS
- TanStack Query, Lucide icons, typed local API client
- Vitest, Testing Library, and Playwright test tooling

Pinned backend versions are in [backend/pyproject.toml](backend/pyproject.toml)
and [backend/uv.lock](backend/uv.lock).

### Planned

- Next.js, React, TypeScript, and a typed API client
- LangGraph and LangChain retrieval with local Sentence Transformers and
  self-hosted Qdrant
- Optional Valkey, Prometheus, and a synthetic Spring Boot simulator
- Explicitly selected mock, local Ollama, or eligible Groq Free inference;
  mock remains the default and no paid fallback is allowed
- Optional OSS Grafana and local tracing

Planned technologies are not part of the current running application.

## Architecture

### Current implementation

The current system is a small FastAPI backend. It exposes health, authentication,
and Admin user routes; SQLAlchemy persists application records in PostgreSQL.
Alembic manages schema changes. The test suite also uses isolated in-memory
SQLite for API/auth tests and a separate PostgreSQL database for integration
tests.

### Planned architecture

The target remains a modular monolith with separate durable scheduler/worker
processes, read-only investigation tools, local retrieval, and an isolated
allowlisted action executor. Qdrant, Valkey, the frontend, simulator, telemetry
collection, and investigation graph have not been implemented. PostgreSQL is
the intended source of truth; public replay will be a separate static export.
See [docs/architecture.md](docs/architecture.md) and the
[local-first ADR](docs/adr/0001-local-first.md).

## Repository Structure

```text
.
|-- .github/
|   |-- copilot-instructions.md
|   `-- workflows/ci.yml
|-- backend/
|   |-- app/
|   |   |-- api/v1/       # health, auth, and Admin user routes
|   |   |-- auth/         # JWT, password, cookie, CSRF, and RBAC helpers
|   |   `-- domain/       # SQLAlchemy models
|   |-- migrations/       # Alembic environment and versioned migrations
|   |-- scripts/          # local user bootstrap CLI
|   `-- tests/
|-- frontend/
|   |-- src/app/           # login, overview, incident, log, service and settings routes
|   |-- src/components/    # application shell and shared states
|   |-- src/lib/           # typed API client, auth and shared types
|   |-- tests/             # Vitest and Testing Library
|   `-- e2e/               # Playwright browser journeys
|-- docs/
|   |-- adr/
|   |-- architecture.md
|   `-- cost-and-limits.md
|-- compose.yaml          # PostgreSQL only
|-- .env.example
|-- PRD.md
`-- THIRD_PARTY_NOTICES.md
```

There is no worker, simulator, or vector database directory yet. The M1-06
frontend is under `frontend/`.

## Local Development Setup

Windows requirements: Python 3.12, `uv`, and Docker Compose v2. From
PowerShell at the repository root:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
# Configure POSTGRES_PASSWORD and a matching DATABASE_URL in .env.
# Generate a local JWT secret with: python -c "import secrets; print(secrets.token_urlsafe(48))"
# Put the generated value in JWT_SECRET; do not commit .env.

docker compose config --quiet
docker compose up -d postgres
docker compose ps
```

PostgreSQL is bound to loopback port 5432 and uses the named volume
`sentinel_postgres_data`. Stop it without deleting data with
`docker compose down`. Do not use `docker compose down -v` unless you
intentionally want to delete the local database volume.

From `backend`, install dependencies and pass the root `.env` values needed by
the backend process. The application reads `.env` from its current working
directory, so export the connection URL and JWT secret when the file is in the
repository root:

```powershell
cd "D:\GenAI Projects\Sentinal AI\backend"
uv sync --locked
$rootEnv = Get-Content "..\.env"
$env:DATABASE_URL = (($rootEnv | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1) -split '=',2)[1]
$env:JWT_SECRET = (($rootEnv | Where-Object { $_ -match '^JWT_SECRET=' } | Select-Object -First 1) -split '=',2)[1]
$env:SAME_ORIGIN = (($rootEnv | Where-Object { $_ -match '^SAME_ORIGIN=' } | Select-Object -First 1) -split '=',2)[1]
uv run alembic upgrade head
uv run alembic current
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000
```

The commands above use the database configured by `DATABASE_URL`; do not run
them against a database containing records you need to preserve when testing
migrations. Do not downgrade to `base` on a database with data.

### Isolated PostgreSQL integration tests

Create a separate test database once (the default local Compose role is
`sentinel_app`):

```powershell
docker compose exec -T postgres psql -U sentinel_app -d postgres -c "CREATE DATABASE sentinel_test OWNER sentinel_app;"
```

If it already exists, keep it and do not recreate or drop it. Then, from
`backend`, direct migrations and tests to that database only:

```powershell
$rootEnv = Get-Content "..\.env"
$baseUrl = (($rootEnv | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1) -split '=',2)[1]
$env:DATABASE_URL = $baseUrl -replace '/[^/?]+(?=\?.*$|$)', '/sentinel_test'
$env:JWT_SECRET = (($rootEnv | Where-Object { $_ -match '^JWT_SECRET=' } | Select-Object -First 1) -split '=',2)[1]
uv run alembic upgrade head
uv run pytest -m integration tests/test_database.py
uv run pytest
uv run ruff check app tests migrations scripts
uv run mypy app tests scripts
```

The integration test writes and removes only its synthetic fixture rows in
`sentinel_test`. Never point test runs at the normal application database.

### Frontend development

With Node.js 22 and npm available, run the frontend in a second PowerShell:

```powershell
cd "D:\GenAI Projects\Sentinal AI\frontend"
npm ci
$env:SENTINEL_BACKEND_URL = "http://127.0.0.1:8000"
npm run dev
```

Open `http://localhost:3000`. Keep `SAME_ORIGIN=http://localhost:3000` in the
root `.env` used by the FastAPI process. The Next.js `/api/v1/*` rewrites proxy
only to the server-controlled `SENTINEL_BACKEND_URL`; browser requests remain
same-origin and preserve cookies, CSRF, idempotency, and upload bodies.

Frontend validation commands:

```powershell
npm run lint
npm run typecheck
npm run test
npm run build
npm run e2e
```

### Phase 1.6 manual browser checklist

1. Start Docker PostgreSQL and migrate the application database.
2. Start FastAPI on `127.0.0.1:8000` with `SAME_ORIGIN=http://localhost:3000`.
3. Start Next.js on `http://localhost:3000`.
4. Use a locally bootstraped Admin, Developer or Viewer account; do not use
   application credentials in documentation or fixtures.
5. Verify login, session refresh, logout, role labels, and protected-route redirect.
6. Verify Developers and Admins can create incidents; Viewers cannot.
7. Open `/incident?id=<uuid>` and verify title/severity edits, lifecycle controls,
   stale-version conflict messaging, annotations, timeline and evidence-window logs.
   Resolving or reopening must show a required-reason dialog; cancel leaves status
   and version unchanged, and confirmation records the entered reason in timeline.
8. Verify incident service filters by UUID, combined filters, empty results and
   all-services reset. Verify log source dropdown filtering and cursor pagination.
9. Verify log filters and cursor pagination, then import a small synthetic `.txt`,
   `.log`, or `.jsonl` file and inspect accepted/rejected/duplicate counts.
10. Verify the Services page is read-only for Developer and Viewer users.
11. As Admin, create and edit a service through the existing service APIs.
12. Verify browser network requests use relative `/api/v1/*` URLs and do not expose
    JWT, refresh-token or database-secret values.
13. Check 390x844, 768x1024, 1366x768 and 1920x1080 layouts for no page-level
    horizontal overflow, accessible mobile navigation and visible dialogs/tables.
14. Verify desktop listings keep titles/filter actions accessible while table
    content scrolls locally. Confirm sticky headers and cursor pagination remain
    available.
15. Open incident details and confirm the timeline and related logs scroll
    independently on desktop. Expand timeline raw details and verify audit payload
    information remains available.

## API Documentation

FastAPI serves the generated OpenAPI schema and Swagger UI at:

- `http://127.0.0.1:8000/openapi.json`
- `http://127.0.0.1:8000/docs`

Implemented routes:

| Method | Path | Access |
|---|---|---|
| GET | `/api/v1/health/live` | Public |
| GET | `/api/v1/health/ready` | Public |
| POST | `/api/v1/auth/login` | Public local login |
| POST | `/api/v1/auth/refresh` | Refresh cookie + CSRF |
| POST | `/api/v1/auth/logout` | CSRF; revokes refresh session |
| GET | `/api/v1/auth/me` | Authenticated user |
| GET | `/api/v1/admin/users` | Admin |
| POST | `/api/v1/admin/users` | Admin + CSRF |
| PATCH | `/api/v1/admin/users/{user_id}` | Admin + CSRF |
| GET | `/api/v1/services` | Viewer, Developer, or Admin |
| POST | `/api/v1/services` | Admin + CSRF |
| PATCH | `/api/v1/services/{id}` | Admin + CSRF |
| GET | `/api/v1/incidents` | Viewer, Developer, or Admin |
| POST | `/api/v1/incidents` | Developer or Admin + CSRF |
| GET | `/api/v1/incidents/{id}` | Viewer, Developer, or Admin |
| PATCH | `/api/v1/incidents/{id}` | Developer or Admin + CSRF |
| POST | `/api/v1/incidents/{id}/annotations` | Developer or Admin + CSRF |
| POST | `/api/v1/logs/import` | Developer or Admin + CSRF + `Idempotency-Key` |
| GET | `/api/v1/ingestions/{id}` | Developer or Admin |
| GET | `/api/v1/logs` | Viewer, Developer, or Admin |

Incident creation requires `Idempotency-Key`. Annotation creation also supports
the header. Repeated keys are actor-and-operation scoped; the same canonical
payload returns the existing resource and a different payload returns `409`.

## Synthetic Log Fixtures and Import

From `backend`, generate the deterministic synthetic fixtures with `uv`:

```powershell
cd "D:\GenAI Projects\Sentinal AI\backend"
uv run python -m scripts.generate_fixtures --scenario SC-01 --seed 42
uv run python -m scripts.generate_fixtures --scenario SC-02 --seed 42
uv run python -m scripts.generate_fixtures --scenario SC-07 --seed 42
uv run python -m scripts.generate_fixtures --scenario SC-10 --seed 42
```

Supported scenario identifiers are `SC-01`, `SC-02`, `SC-07`, and `SC-10`.
Outputs are written under `fixtures/scenarios/<scenario-id>/` and are synthetic,
redacted fixture data only. `SC-01` includes a UTF-8 text log for manual import
testing.

`POST /api/v1/logs/import` accepts multipart fields `service_id`, `source`,
and optional `source_timezone` (default `UTC`), plus an uploaded file named
with `.jsonl`, `.txt`, or `.log`. The bounded defaults are 5 MiB per upload,
10,000 lines, and 16 KiB per line. Processing is inline: a `202` response
means the batch completed and contains accepted, rejected, and duplicate
counts. The endpoint requires authentication, Developer/Admin role, CSRF,
Origin validation, and `Idempotency-Key`.

`GET /api/v1/logs` is available to Viewer, Developer, and Admin users. It
supports `service_id`, `source`, `level`, `from`, `to`, `search`, `limit`
(maximum `200`), and cursor pagination. Responses contain only normalized,
redacted message/attribute fields; raw upload content is not returned.

### Manual Swagger test

1. Start the backend locally and open `http://127.0.0.1:8000/docs`.
2. For Swagger-only testing, configure `SAME_ORIGIN=http://127.0.0.1:8000`
   in the backend process, then log in with a local
   Developer or Admin account through `POST /api/v1/auth/login`.
3. Copy the `sentinel_csrf` cookie value into `X-CSRF-Token`.
4. Use `GET /api/v1/services` and copy the fixture service UUID.
5. For JSONL, execute `POST /api/v1/logs/import` with:
   - `file`: `fixtures/scenarios/SC-01/logs.jsonl`
   - `service_id`: the registered service UUID
   - `source`: `fixture`
   - `source_timezone`: `UTC`
   - Header `Idempotency-Key`: a unique test key
6. Expected `202` body shape:
   `{"batch_id":"<uuid>","status":"COMPLETED","accepted":6,"rejected":0,"duplicates":0,"inline_processing":true}`.
7. For UTF-8 text, repeat using
   `fixtures/scenarios/SC-01/order-processing.txt`; the representative fixture
   should return `accepted:6` on the first import.
8. Execute `GET /api/v1/ingestions/{batch_id}` with the returned batch UUID.
9. Execute `GET /api/v1/logs` with a service filter and optional
   `level=ERROR&search=acquisition&limit=25`. Viewer access is sufficient for this
   read route. Follow `next_cursor` until it is `null`.
10. Repeat a JSONL request with the same `Idempotency-Key` and payload to confirm
    the existing batch is returned. A changed payload with the same key returns
    `409 IDEMPOTENCY_CONFLICT`.

Fixture paths:

- `fixtures/scenarios/SC-01/manifest.json`
- `fixtures/scenarios/SC-01/logs.jsonl`
- `fixtures/scenarios/SC-01/order-processing.txt`
- `fixtures/scenarios/SC-02/manifest.json`
- `fixtures/scenarios/SC-02/logs.jsonl`
- `fixtures/scenarios/SC-07/manifest.json`
- `fixtures/scenarios/SC-07/logs.jsonl`
- `fixtures/scenarios/SC-10/manifest.json`
- `fixtures/scenarios/SC-10/logs.jsonl`

## Authentication and RBAC

Local authentication uses 15-minute JWT access tokens in HttpOnly cookies and
opaque refresh tokens with a configurable seven-day lifetime. Refresh tokens
are stored as digests and rotated; reuse revokes the token family. Passwords
use Argon2id hashes. There is no public registration and tokens are not stored
in browser localStorage.

- **Admin:** manages users and has Developer/Viewer application access.
- **Developer:** may access protected application resources; cannot manage users.
- **Viewer:** read-only; cannot manage users or perform protected mutations.

Role checks run server-side. State-changing cookie-authenticated requests
validate the exact configured Origin and compare `X-CSRF-Token` with the
`sentinel_csrf` cookie. In Swagger UI, first log in, then copy that cookie's
value into the documented header field. To use docs served from
`http://127.0.0.1:8000`, configure `SAME_ORIGIN` to that exact origin and open
Swagger at the same host and port. The backend reads environment values from
its current directory; when using the root `.env`, set this in the backend
PowerShell session before starting FastAPI:

```powershell
$env:SAME_ORIGIN = "http://127.0.0.1:8000"
```

Missing or invalid CSRF values return `403 CSRF_INVALID`.

Create or update local users with the secure prompt:

```powershell
cd "D:\GenAI Projects\Sentinal AI\backend"
$rootEnv = Get-Content "..\.env"
$env:DATABASE_URL = (($rootEnv | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1) -split '=',2)[1]
$env:JWT_SECRET = (($rootEnv | Where-Object { $_ -match '^JWT_SECRET=' } | Select-Object -First 1) -split '=',2)[1]
uv run python -m scripts.bootstrap_users
```

The CLI prompts for separate account passwords without echoing them; it does
not accept passwords as command-line arguments or contain default credentials.

## Testing and CI/CD

The local backend suite covers configuration, health, auth, RBAC, CSRF, refresh
rotation/reuse, logout cookie deletion, service and incident APIs, lifecycle
rules, idempotency, log JSONL/text parsing, redaction, duplicate/import counts,
upload boundaries, timeline events, OpenAPI, and PostgreSQL migration/model
integration. Latest local result: **37 passed** against the disposable
`sentinel_test` PostgreSQL database and in-memory SQLite API fixtures; no tests
were skipped. One third-party AnyIO deprecation warning was reported. Ruff and
mypy passed. Alembic reached revision `20261230_0004`, and the disposable
database passed migration `0003 -> 0004`, downgrade `0004 -> 0003`, and
upgrade `0003 -> 0004`. OpenAPI contains exactly 20 unique operations with
domain-specific tags, role descriptions, CSRF headers, and applicable
idempotency headers.

The GitHub Actions workflow runs on pushes and pull requests targeting `dev`
and `main`. It validates the PostgreSQL Compose configuration, applies
migrations, runs Ruff and mypy, executes non-integration tests, and runs the
PostgreSQL integration tests against its ephemeral CI service. Public CI
results are not claimed here.

The only Compose service currently implemented is PostgreSQL. There are no
additional Docker services or paid-service dependencies in the development
path. The default LLM provider remains `mock`; optional providers are not
automatically selected.

## Development Roadmap

The major phases and exit criteria below follow
[Section 20 of the PRD](PRD.md#20-implementation-roadmap-copilot-sized-milestones).
The initial M1 and M2 milestones are shown as numbered subphases, not as
additional major phases.

The PRD's 8–12 week part-time duration is a planning suggestion, not a
guaranteed estimate. Each milestone is expected to leave runnable software,
tests, documentation, and a demo checkpoint; P0/P1 completion defines v1.

| Phase | Name | Deliverables | Exit criteria | Status |
|---:|---|---|---|---|
| 0 | Decisions & setup | Confirm RAM, tool compatibility, model/version/license inventory, GitHub Free/Pages, optional Groq limits; ADRs and repository. | No paid dependencies; cost-and-limits documentation recorded; lint/hello-world CI. | Complete |
| 1 | Backend/UI foundation | FastAPI, SQLAlchemy/Alembic, PostgreSQL, React/Next, auth/RBAC, services, incident CRUD, fixture log import, basic dashboard, and Compose. | AC-01, schema tests, local login, sample logs visible, and roles enforced. | In progress |
| 2 | Evidence-first RAG | Knowledge-base versions, chunking, embeddings/Qdrant, log analysis, mock provider, graph state/publisher, and report JSON/visual evidence. | AC-02/07 core; inspectable citations and offline tests. | Planned |
| 3 | Live incident system | Spring simulator, bounded faults, collector, Prometheus, detector/rules, durable scheduler/worker, SSE, and metrics. | AC-03/11; synthetic incident auto-investigates without duplicates and missing data is labeled. | Planned |
| 4 | Real provider + richer analysis | Opt-in Groq Free and local Ollama adapters, deployment/DB specialists, hybrid RAG, budgets, circuit breaking, and verification. | AC-08; optional provider smoke test or clearly labeled partial result; no false output. | Planned |
| 5 | Controlled remediation & GitHub | Approval policy, executor isolation, idempotent action catalog, audit, GitHub adapter, and issue review/approval. | AC-04/05/06/09; stub mandatory, real dedicated-repository test optional. | Planned |
| 6 | Evaluation and hardening | Dataset splits, accuracy/grounding/retrieval tests, prompt-attack checks, performance, backups, optional Grafana/Langfuse, dependency/privacy scans. | AC-12; measured metrics and limitations, critical tests pass, optional observability does not block. | Planned |
| 7 | Portfolio launch | Replay exporter, public static demo, CI/CD, runbook, architecture, README, screenshots, and video. | AC-10; public URL and local setup tested, with an honest release report. | Planned |

### Phase 0 subphases — Decisions & setup

| Subphase | Work | Status |
|---:|---|---|
| 0.1 (M0-01) | Repository, PRD, README outline, license, ADRs, `.gitignore`, and third-party notices. | Completed |
| 0.2 (M0-02) | Hardware review, cost-and-limits documentation, and local environment template. | Completed |

### Phase 1 subphases — Backend/UI foundation

| Subphase | Work | Status |
|---:|---|---|
| 1.1 (M1-01) | FastAPI configuration, logging, health endpoints, and tests. | Completed locally |
| 1.2 (M1-02) | PostgreSQL migrations and service/incident models. | Completed locally |
| 1.3 (M1-03) | JWT authentication, RBAC, and permission tests. | Completed locally |
| 1.4 (M1-04) | Incident CRUD and idempotency. | Completed locally |
| 1.5 (M1-05) | Synthetic log generation, redaction, bounded import, and tests. | Planned |
| 1.6 (M1-06) | Typed frontend API, local login, incident/log views. | Planned |
| 1.7 (M1-07) | Compose integration, fresh-clone runbook, and CI. | Partially implemented locally: PostgreSQL-only Compose, backend CI, and setup documentation exist; full application integration remains. |

### Phase 2 subphases — Evidence-first RAG

| Subphase | Work | Status |
|---:|---|---|
| 2.1 (M2-01) | Versioned evidence/report schemas. | Planned |
| 2.2 (M2-02) | Knowledge base and tested retrieval. | Planned |
| 2.3 (M2-03) | Mock provider and LangGraph using actual collectors. | Planned |
| 2.4 (M2-04) | Report publishing/export, evidence drawer, and acceptance test. | Planned |

Phases 3–7 remain planned as complete major deliverables above. Subsequent
phase work will be broken into requirement-based tasks. A phase is marked
complete only after its deliverables, tests, documentation, and acceptance
criteria have been satisfied; locally completed subphases do not mean Phase 1
is complete.

## Security and Zero-Cost Boundaries

- Use synthetic data only; never use employer systems, production connections,
  or credentials from other projects.
- Keep `.env` local and untracked. Do not paste credentials into source,
  frontend bundles, tests, logs, or model prompts.
- The default and CI provider is `mock`. Groq is optional, Free-tier-only and
  explicit opt-in; Ollama is local-only. No paid fallback is allowed.
- Future investigation tools remain read-only. Only a separate, isolated
  executor may perform enumerated actions after independent Admin approval.
- Never add arbitrary shell, SQL, browser, or production-execution tools.
- Public replay remains static, synthetic, secret-free, and read-only.

## Project References

- [Product requirements](PRD.md)
- [Architecture](docs/architecture.md)
- [Cost and limits](docs/cost-and-limits.md)
- [Architecture decision records](docs/adr/)
- [Third-party notices](THIRD_PARTY_NOTICES.md)

