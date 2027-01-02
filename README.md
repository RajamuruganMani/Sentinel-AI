# Sentinel AI

### Autonomous IT Incident Investigator

[![Sentinel AI CI](https://github.com/RajamuruganMani/Sentinel-AI/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/RajamuruganMani/Sentinel-AI/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Python 3.12](https://img.shields.io/badge/Python-3.12-blue.svg)](backend/pyproject.toml)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-black.svg)](frontend/package.json)

<p>
  <a href="https://rajamuruganmani.github.io/Sentinel-AI/">
    <img src="https://img.shields.io/badge/Launch%20Interactive%20Demo-deployment%20pending-yellow?style=for-the-badge" alt="Launch Interactive Demo - deployment pending">
  </a>
</p>

> **GitHub Pages deployment is pending.** The URL above is reserved for the
> public static demo and is not represented as a verified live site.

Sentinel AI is a local-first incident investigation workspace. The current
foundation provides a real authenticated application for managing synthetic
services, incidents and logs. Evidence retrieval, AI investigation and
controlled remediation are planned capabilities, not implemented features.

**Current status:** Phase 0 complete; Phase 1.1-1.7 complete and merged into
`main`; Phase 1.8 implemented and locally validated, with public deployment
pending. The first release is planned as `v0.1.0`; no release has been
published.

## Contents

- [Project overview](#project-overview)
- [Interactive public demo](#interactive-public-demo)
- [Project status and releases](#project-status-and-releases)
- [Implemented functionality](#implemented-functionality)
- [Architecture](#architecture)
- [Technology stack](#technology-stack)
- [Roadmap](#roadmap)
- [Repository structure](#repository-structure)
- [Getting started: real application](#getting-started-real-application)
- [Local demo development](#local-demo-development)
- [Authentication and permissions](#authentication-and-permissions)
- [API reference](#api-reference)
- [Testing and validation](#testing-and-validation)
- [CI/CD and deployment](#cicd-and-deployment)
- [Resource usage and cost](#resource-usage-and-cost)
- [Security, privacy and limitations](#security-privacy-and-limitations)
- [Troubleshooting](#troubleshooting)
- [License, contributions and author](#license-contributions-and-author)

## Project overview

When an application fails, engineers often have to collect logs, check service
health, inspect deployments, review runbooks and correlate events across
separate tools. That manual process can delay a useful diagnosis and make it
difficult to distinguish observed evidence from assumptions.

Sentinel AI is intended to bring those tasks into an evidence-first workspace:
normalize telemetry, retrieve relevant reviewed documentation, organize
bounded analysis and present hypotheses with citations and uncertainty. Any
future remediation is intended to require independent human approval and an
isolated, allowlisted action worker.

The intended users are local Admins, Developers and Viewers, including
incident responders and people evaluating the engineering portfolio. The
development objective is a local-first system with no required paid service
or hosting subscription. The public demo is a separate static, synthetic-only
experience.

### Implemented today

The working foundation includes the FastAPI/PostgreSQL application, local
authentication and server-enforced RBAC, service and incident management,
bounded log import, a responsive Next.js dashboard, Docker Compose integration
and a browser-local static demo.

### Planned, not implemented

Autonomous investigation, agent orchestration, RAG, live telemetry collection,
automatic incident detection, real AI-provider analysis and remediation are
future milestones. The name describes the project direction; it is not a
claim that the current application performs autonomous AI investigation.

## Interactive public demo

### Access

**[Launch Interactive Demo - deployment pending](https://rajamuruganmani.github.io/Sentinel-AI/)**

Once deployed, the static demo is intended to require:

- No installation, login credentials, Docker or backend.
- No paid subscription from visitors.
- No real backend, external AI or external action execution.

The current working build uses simulated data stored in the browser's
`localStorage`. Its deterministic seed contains **5 synthetic services, 10
synthetic incidents and 70 synthetic log records**. Visitor changes remain in
that browser and can be removed with **Reset demo**.

Demo role switching illustrates UI behavior only. It is not authentication,
authorization for the real application or a security boundary. All service,
incident, log and import operations in demo mode use the browser-local
simulated adapter.

### Walkthrough

1. Open the public demo URL after deployment.
2. Select **Launch demo** and inspect the Overview dashboard.
3. Open Incidents and create an incident or edit an existing one.
4. Change an allowed lifecycle status and inspect the incident timeline.
5. Explore service management.
6. Search and filter synthetic logs.
7. Open the bundled import fixtures.
8. Try a successful import and a partial-rejection import.
9. Import the Duplicate-only fixture with the default Order Processing
   Service, Upload source and UTC timezone; inspect the duplicate count.
10. Try the fully rejected fixture to see validation errors.
11. Switch between simulated Admin, Developer and Viewer roles.
12. Select **Reset demo** to restore the seed data and Admin role.

The four bundled import scenarios are **Successful import**, **Partial
rejection**, **Duplicate-only import** and **Fully rejected import**. They
simulate ingestion outcomes; they do not call the real log-import API.

## Project status and releases

Phase 1 provides the functional application foundation. The full autonomous
incident-investigation platform remains under development.

| Area | Status |
|---|---|
| Phase 0 - project decisions and setup | Complete |
| Phase 1.1-1.7 - backend, database, auth/RBAC, incident and log workflows, frontend and Compose foundation | Complete and merged into `main` |
| Phase 1.8 - public static demo milestone, added after the original Phase 1 plan | Implemented and locally validated; Pages deployment pending |
| First release | `v0.1.0` planned, not released |
| Phases 2-7 | Planned |

Development is intended to pause temporarily after the foundation release and
public demo deployment. The GitHub Pages URL is not considered live until the
deployment and published site have both been verified.

### Planned release progression

| Version | Intended scope | Status |
|---|---|---|
| `v0.1.0` | Core application foundation | Planned; no release exists |
| `v0.2.0` | Agent and evidence-first RAG capabilities | Planned |
| `v1.0.0` | Advanced, verified portfolio release | Planned |

These are roadmap targets, not published tags or releases.

## Implemented functionality

### Backend and persistence

- FastAPI REST API with request validation, structured request logging and
  liveness/readiness checks.
- PostgreSQL persistence through SQLAlchemy; Alembic migrations.
- Service, incident, incident-event, user, refresh-session, ingestion and
  normalized-log persistence.
- Idempotency support on applicable mutations and bounded API responses.

### Authentication and security

- Local login with Argon2id password hashing.
- JWT access cookies, rotating opaque refresh tokens, revocation and reuse
  detection.
- CSRF token and exact-origin checks for cookie-authenticated mutations.
- Server-side Admin, Developer and Viewer role dependencies.
- Password-prompting local account bootstrap; no default application
  passwords.

### Incident and service management

- Create, list, filter and view incidents.
- Edit supported incident fields and apply validated lifecycle transitions.
- Require a reason when resolving or reopening an incident.
- Add annotations and review ordered incident timeline events.
- View related sanitized log evidence in an incident's evidence window.
- Admin service creation, editing and enable/disable management.

### Log management

- Import bounded `.jsonl`, `.txt` and `.log` files.
- Validate and normalize records, redact sensitive values and report
  accepted, rejected and duplicate counts with sanitized row errors.
- Filter and search sanitized log records; use cursor pagination.
- Upload limits are configured at 5 MiB, 10,000 lines and 16 KiB per line.

### Frontend and infrastructure

- Responsive Next.js dashboard with Overview, Incidents, Logs, Services and
  Settings routes.
- Responsive navigation, independently scrollable table regions, dialogs and
  local loading, empty and error states.
- Normal Docker Compose application with PostgreSQL, a one-shot migration
  service, FastAPI and Next.js.
- Persistent named database volume and container health checks.
- GitHub Actions CI and a separate GitHub Pages workflow for the static demo.

No RAG pipeline, agent graph, autonomous detection, simulator, AI inference
workflow or remediation executor is currently implemented.

## Architecture

### A. Current real application

The real application is a local Docker Compose deployment. Browser requests
use a same-origin Next.js proxy; the migration service upgrades the schema
before the API starts.

```mermaid
flowchart LR
    Browser["Browser"]
    subgraph Compose["Docker Compose - local real application"]
        Frontend["Next.js frontend"]
        API["FastAPI API"]
        Migrate["Alembic migration service"]
        DB[("PostgreSQL 16")]
        Frontend -->|"/api/v1/* same-origin proxy"| API
        Migrate -->|"upgrade head"| DB
        API --> DB
    end
    Browser -->|"HTTPS or local HTTP session cookies"| Frontend
```

### B. Public static demo

The Pages build contains no API route or provider connection. Its simulated
adapter reads and writes only browser-local state.

```mermaid
flowchart LR
    Browser["Visitor browser"]
    Pages["GitHub Pages static frontend - deployment pending"]
    Adapter["Simulated data adapter"]
    Storage[("Browser localStorage")]
    RealApp["Real FastAPI and PostgreSQL application - not contacted"]
    Browser --> Pages
    Pages --> Adapter
    Adapter --> Storage
```

### C. Planned full Sentinel AI architecture

This is the PRD target, not a diagram of currently running components.

```mermaid
flowchart LR
    Sources["Synthetic service and approved telemetry sources"]
    Collectors["Bounded collectors"]
    Detector["Deterministic incident detection"]
    Store[("PostgreSQL - events, incidents, jobs")]
    Queue["Durable scheduler and worker"]
    Graph["Bounded LangGraph orchestration"]
    Retrieval["Evidence retrieval and RAG"]
    Vectors[("Self-hosted Qdrant")]
    Embeddings["Local Sentence Transformers"]
    Providers["Typed provider boundary"]
    Mock["Explicit mock provider"]
    Ollama["Local Ollama"]
    Groq["Groq Free - opt-in"]
    Report["Evidence-linked investigation report"]
    Reviewer["Independent Admin approval"]
    Executor["Isolated non-LLM allowlisted worker"]
    Simulator["Fictional Spring Boot simulator"]

    Sources --> Collectors
    Collectors --> Store
    Store --> Detector
    Detector --> Queue
    Queue --> Graph
    Graph -->|"read-only evidence queries"| Store
    Graph --> Retrieval
    Embeddings --> Vectors
    Retrieval --> Vectors
    Retrieval --> Graph
    Graph --> Providers
    Providers --> Mock
    Providers --> Ollama
    Providers --> Groq
    Graph --> Report
    Report --> Reviewer
    Reviewer -->|"approve exact reviewed proposal"| Executor
    Executor -->|"enumerated sandbox action only"| Simulator
    Simulator -->|"verification telemetry"| Collectors
```

The planned graph remains read-only. Only a separate, non-LLM worker may
execute enumerated sandbox actions after independent Admin approval. Public
demo interactions never enter this planned execution path.

## Technology stack

| Area | Implemented technology and locked version |
|---|---|
| Backend runtime and API | Python 3.12, FastAPI 0.115.12, Pydantic v2, Uvicorn 0.34.2 |
| Persistence and migrations | PostgreSQL 16 (`postgres:16-alpine`), SQLAlchemy 2.0.40, Alembic 1.15.2, psycopg 3.2.7 |
| Settings and security | Pydantic Settings 2.9.1, PyJWT 2.10.1, pwdlib 0.2.1 with Argon2 |
| Python tooling | `uv` with `uv.lock`; pytest 8.3.5, Ruff 0.11.10, mypy 1.15.0 |
| Frontend | Node.js 22 (validated with 22.24.0), Next.js 16.5.3, React 19.3.1, TypeScript 5.9.3 |
| UI and data | Tailwind CSS 4.3.3, TanStack Query 5.90.20, Lucide React 0.468.0, Recharts 3.6.0 |
| Frontend quality | ESLint 9.39.5, Vitest 4.1.12, jsdom 27.0.1, Vite 7.3.8, `@vitejs/plugin-react` 4.7.0, Playwright 1.57.0 |
| Packaging and delivery | Docker, Docker Compose, GitHub Actions, GitHub Pages static export |

Backend pins are in [backend/pyproject.toml](backend/pyproject.toml) and
[backend/uv.lock](backend/uv.lock). Frontend declarations and exact lockfile
resolutions are in [frontend/package.json](frontend/package.json) and
[frontend/package-lock.json](frontend/package-lock.json). Node and Python
container/CI baselines are defined in the Dockerfiles and workflows.

### Planned AI and telemetry technologies

LangGraph, LangChain retrieval, local Sentence Transformers embeddings,
self-hosted Qdrant, optional Valkey, Groq Free and local Ollama, Prometheus,
the Spring Boot simulator, Grafana and Langfuse are future or optional
technologies. They are not dependencies of the current application runtime.

## Roadmap

The original phase names and milestone scope follow
[PRD.md](PRD.md#20-implementation-roadmap-copilot-sized-milestones).
M1-08 is an additional portfolio milestone for the public static demo.

| Phase | Scope | Status |
|---|---|---|
| 0 - Decisions and setup | Local-first architecture, cost constraints, ADRs and repository setup | Complete |
| 1 - Backend/UI foundation | REST API, database, authentication, incidents, logs, frontend and Compose | M1-01 through M1-07 complete and merged; M1-08 locally validated, deployment pending |
| 2 - Evidence-first RAG | Knowledge versions, retrieval, embeddings, graph state and evidence-linked reports | Planned |
| 3 - Live incident system | Simulator, collectors, metrics, deterministic detection and durable workers | Planned |
| 4 - Real provider and richer analysis | Explicit Groq/Ollama adapters, specialist analysis, budgets and verification | Planned |
| 5 - Controlled remediation and GitHub | Independent approval, isolated executor, audit and scoped GitHub integration | Planned |
| 6 - Evaluation and hardening | Held-out evaluations, grounding, safety, performance and privacy checks | Planned |
| 7 - Portfolio launch | Reviewed replay export, deployment, documentation and portfolio materials | Planned; M1-08 demo implementation is locally available, public deployment pending |

| Phase 1 milestone | Scope | Status |
|---|---|---|
| M1-01 | FastAPI foundation, configuration, request logging and health endpoints | Complete; merged into `main` |
| M1-02 | PostgreSQL schema, migrations and service/incident models | Complete; merged into `main` |
| M1-03 | JWT authentication and server-side RBAC | Complete; merged into `main` |
| M1-04 | Incident API, lifecycle rules and idempotency | Complete; merged into `main` |
| M1-05 | Synthetic log fixtures, sanitization and bounded imports | Complete; merged into `main` |
| M1-06 | Next.js application, auth UI and incident/log workflows | Complete; merged into `main` |
| M1-07 | Docker Compose integration, startup migrations, runbook and CI | Complete; merged into `main` |
| M1-08 | Static public demo, browser-local adapter and Pages deployment workflow | Additional portfolio milestone; implementation locally validated, deployment pending |

## Repository structure

```text
.
|-- .github/
|   `-- workflows/
|       |-- ci.yml
|       `-- pages-demo.yml
|-- backend/
|   |-- app/
|   |   |-- api/v1/          # Auth, health, admin, services, incidents and logs
|   |   |-- auth/            # Cookies, JWT, CSRF, sessions and RBAC
|   |   |-- domain/          # SQLAlchemy models and Pydantic schemas
|   |   |-- logs/            # Log parsing and normalization
|   |   `-- observability/   # Request logging and redaction
|   |-- migrations/          # Alembic revisions
|   |-- scripts/             # User bootstrap and synthetic fixture generation
|   `-- tests/
|-- collector/                # Reserved; no collector implementation yet
|-- docs/
|   |-- adr/
|   |-- architecture.md
|   `-- cost-and-limits.md
|-- evals/datasets/           # Reserved for future evaluation datasets
|-- fixtures/scenarios/       # Synthetic SC-01, SC-02, SC-07 and SC-10 samples
|-- frontend/
|   |-- e2e/                  # Normal and static-demo Playwright tests
|   |-- scripts/              # Demo build/dev and static preview helpers
|   |-- src/app/              # Overview, incidents, logs, services and settings
|   |-- src/components/
|   |-- src/lib/              # API clients, auth and browser-local demo adapter
|   `-- tests/                # Vitest and Testing Library
|-- infrastructure/           # Reserved for future infrastructure files
|-- scripts/validate-compose.ps1
|-- simulator/src/            # Scaffold only; no running simulator yet
|-- compose.yaml
|-- compose.ci.yaml
|-- .env.example
|-- PRD.md
|-- THIRD_PARTY_NOTICES.md
`-- LICENSE
```

The collector and infrastructure directories are currently empty/future-use
locations. The simulator and evaluation directories contain scaffolding only;
they are not running project components.

## Getting started: real application

### Prerequisites

- Git.
- Docker with Docker Compose v2.
- For non-containerized development: Python 3.12 with `uv`, and Node.js 22
  with npm.

The default real application runs locally. No public backend or paid service
is required.

### Fresh clone and configuration

From Windows PowerShell:

```powershell
git clone https://github.com/RajamuruganMani/Sentinel-AI.git
Set-Location Sentinel-AI
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Edit the new `.env` locally. Set a unique `POSTGRES_PASSWORD`, a matching
password in both database URLs, and a `JWT_SECRET` of at least 32 bytes. You
can generate a candidate locally with:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Never commit `.env` or paste real credentials into source, issues, screenshots
or logs. URL-encode special characters in database usernames/passwords.

The two database URLs serve different network namespaces:

- `DATABASE_URL` is for backend processes running on the host and uses
  `127.0.0.1:5432`.
- `CONTAINER_DATABASE_URL` is required by Compose services and uses the
  Compose DNS name `postgres:5432`.

The provided `.env.example` contains placeholder values. Docker Compose needs
the local values in `.env`; verify the resolved configuration before starting:

```powershell
docker compose config --quiet
docker compose up -d --build
docker compose ps
docker compose exec postgres pg_isready -U sentinel_app -d sentinel
Invoke-RestMethod http://localhost:3000/api/v1/health/ready
```

The `migrate` service automatically runs `alembic upgrade head`; the API
waits for migrations and PostgreSQL health. The frontend is available at
<http://localhost:3000>. Only the frontend port is published to the host by
default; PostgreSQL and FastAPI remain inside the Compose network.

### Create local accounts once

On a fresh database, bootstrap local accounts from the API container. The
interactive command prompts for separate passwords without echoing them:

```powershell
docker compose exec api /app/.venv/bin/python -m scripts.bootstrap_users
```

Bootstrap is for initial provisioning, not a normal restart step. It is
idempotent, but running it again updates the supplied accounts' passwords and
roles and revokes their refresh sessions. There are no default passwords.

### Operate and preserve data

```powershell
docker compose ps
docker compose logs --tail=100 api migrate frontend
docker compose logs -f api
docker compose restart api
docker compose stop
docker compose down
```

`docker compose down` stops and removes the containers/network while preserving
the `sentinel_postgres_data` volume. **Do not use `docker compose down -v` for
ordinary shutdown**: `-v` deletes the database volume and its data.

### Upgrade an existing installation safely

Do not overwrite an existing `.env`, delete/recreate the named volume or run
bootstrap as part of a routine upgrade. Back up data using your normal safe
backup procedure, review the migration/release notes, then use:

```powershell
docker compose config --quiet
docker compose up -d --build
docker compose ps
docker compose exec migrate /app/.venv/bin/alembic current
Invoke-RestMethod http://localhost:3000/api/v1/health/ready
```

If upgrading an older local `.env`, add a correct `CONTAINER_DATABASE_URL`
without changing its existing `DATABASE_URL`, database credentials or volume.
The deployment uses a single local API instance; restarting the backend
invalidates existing sessions (see [Authentication and permissions](#authentication-and-permissions)).

### Run the backend directly on the host

The Compose stack does not expose FastAPI's port. For direct local development,
start PostgreSQL, set the host `DATABASE_URL` and `JWT_SECRET` in the current
PowerShell environment, then from `backend`:

```powershell
uv sync --locked
uv run alembic upgrade head
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000
```

When the backend is started this way, Swagger UI and OpenAPI are at
<http://127.0.0.1:8000/docs> and <http://127.0.0.1:8000/openapi.json>.
Do not expose the database or backend ports publicly.

## Local demo development

From the `frontend` directory, install the locked npm dependencies once:

```powershell
Set-Location frontend
npm ci
```

Use the supported commands:

```powershell
npm run demo:dev
npm run demo:build
npm run demo:preview
npm run demo:e2e
```

- `demo:dev` runs Next.js in demo mode for local interactive development.
  Open <http://localhost:3000/Sentinel-AI/>.
- `demo:build` creates the static export in `frontend/out/`.
- `demo:preview` serves that export locally at
  <http://127.0.0.1:4173/Sentinel-AI/>.
- `demo:e2e` builds the static export, starts its preview server and runs the
  browser regression suite against the exported files.

The `demo:*` scripts set `NEXT_PUBLIC_SENTINEL_DEMO=true`; this selects the
static export, `/Sentinel-AI` base path and browser-local data adapter. Normal
Docker/host mode leaves this flag unset, uses Next.js standalone output and
the server-controlled `/api/v1/*` proxy to FastAPI. Demo navigation and
simulated roles do not replace the real application's authentication.

## Authentication and permissions

| Capability | Viewer | Developer | Admin |
|---|:---:|:---:|:---:|
| Read services, incidents and sanitized logs | Yes | Yes | Yes |
| Create/update services | No | No | Yes |
| Create/update incidents, transition lifecycle and annotate | No | Yes | Yes |
| Import logs | No | Yes | Yes |
| Manage local user accounts | No | No | Yes |

The API enforces these permissions server-side; hiding a UI control is not the
security control. Normal frontend protected routes redirect unauthenticated
visitors to login, while the API independently enforces session and role
checks. Mutating cookie-authenticated API requests validate CSRF and the
configured `Origin`.

Access tokens are short-lived JWTs in HttpOnly cookies; refresh tokens are
opaque, rotated, stored as digests and revocable. The configured defaults are
15 minutes for access and seven days for refresh. There is no public
registration. On startup, the single FastAPI instance rotates its in-memory
session generation, invalidating previously issued sessions. Restarting only
the frontend does not rotate backend sessions; restarting the API or full
Compose stack requires users to sign in again. Coordinated multi-replica
session generation is not implemented.

In the public demo, Admin/Developer/Viewer switching is simulated in
browser-local code. It does not issue JWTs, call the real API or provide
security for any real resource.

## API reference

The local FastAPI application currently exposes:

| Method | Path | Access |
|---|---|---|
| `GET` | `/api/v1/health/live` | Public liveness |
| `GET` | `/api/v1/health/ready` | Public readiness |
| `POST` | `/api/v1/auth/login` | Public local login |
| `POST` | `/api/v1/auth/refresh` | Refresh cookie and CSRF |
| `POST` | `/api/v1/auth/logout` | Authenticated; CSRF |
| `GET` | `/api/v1/auth/me` | Authenticated |
| `GET`, `POST` | `/api/v1/admin/users` | Admin; CSRF on create |
| `PATCH` | `/api/v1/admin/users/{user_id}` | Admin; CSRF |
| `GET` | `/api/v1/services` | Viewer, Developer or Admin |
| `POST` | `/api/v1/services` | Admin; CSRF |
| `PATCH` | `/api/v1/services/{service_id}` | Admin; CSRF |
| `GET`, `POST` | `/api/v1/incidents` | Read: all roles; create: Developer/Admin |
| `GET`, `PATCH` | `/api/v1/incidents/{incident_id}` | Read: all roles; update: Developer/Admin |
| `POST` | `/api/v1/incidents/{incident_id}/annotations` | Developer/Admin; CSRF |
| `GET` | `/api/v1/logs` | Viewer, Developer or Admin |
| `POST` | `/api/v1/logs/import` | Developer/Admin; CSRF and `Idempotency-Key` |
| `GET` | `/api/v1/ingestions/{batch_id}` | Admin; Developer for their own batch |

Incident creation supports idempotency keys. Log import accepts multipart
`service_id`, `source`, optional `source_timezone` (UTC by default), and a
`.jsonl`, `.txt` or `.log` file. Log list filters include service, source,
level, time range and search, with bounded cursor pagination.

In the normal Docker deployment, the browser talks to Next.js and Next.js
proxies same-origin `/api/v1/*` requests to FastAPI. The API port is not
published by default. Swagger/OpenAPI URLs above apply when running FastAPI
directly on the host; they are not public hosted API endpoints. The static
demo has no API endpoints.

## Testing and validation

### Backend

From `backend`:

```powershell
uv sync --locked
uv run ruff check app tests migrations scripts
uv run mypy app tests scripts
uv run pytest -m "not integration" tests
```

For PostgreSQL integration tests, use a dedicated `sentinel_test` database,
not the normal application database. Start the local PostgreSQL container and
create `sentinel_test` once if it does not already exist. With the default
Compose user, the one-time create command is:

```powershell
docker compose exec postgres psql -U sentinel_app -d postgres -c "CREATE DATABASE sentinel_test OWNER sentinel_app;"
```

If the test database already exists, keep it; do not drop or recreate it. From
`backend`, direct migrations and tests to that database:

```powershell
$rootEnv = Get-Content "..\.env"
$baseUrl = (($rootEnv | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1) -split '=', 2)[1]
$env:DATABASE_URL = $baseUrl -replace '/[^/?]+(?=\?.*$|$)', '/sentinel_test'
uv run alembic upgrade head
uv run pytest -m integration tests/test_database.py
uv run pytest
```

The full pytest run includes integration tests, so keep `DATABASE_URL` pointed
only at the isolated test database for that run.

### Frontend and browser

From `frontend`:

```powershell
npm ci
npm run lint
npm run typecheck
npm run test
npm run build
npm run e2e
npm run demo:build
npm run demo:e2e
```

`npm run e2e` runs the normal mocked UI suite. Its live test-database scenario
is opt-in through `PLAYWRIGHT_LIVE=true` and requires an isolated test account
and database. `npm run demo:e2e` exercises the exported static demo and its
browser-local state.

### Disposable Docker Compose smoke

From the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/validate-compose.ps1
```

This script uses a separate Compose project, loopback port and named disposable
volume, validates migrations/health/bootstrap/RBAC/import/restart persistence,
then removes that test stack and its own volume. It is not the ordinary
application shutdown procedure.

### Latest recorded validation

Frontend dependency, build and browser results below were run on 2027-01-02
with Node.js 22.24.0 and npm 10.9.9. Backend, Ruff/mypy, manual responsive
acceptance and Compose results are earlier local runs; they were not rerun
for this frontend dependency update.

| Validation | Recorded result |
|---|---|
| Clean `npm ci` | Passed with the updated lockfile |
| `npm audit` / `npm audit --omit=dev` | 0 vulnerabilities in both reports |
| ESLint / TypeScript typecheck | Passed |
| Vitest | 36 passed with Vitest 4.1.12 and jsdom 27.0.1 |
| Normal Next.js production build | Passed |
| Static demo build | Passed |
| Normal Playwright | 6 passed; 1 optional live-database test skipped |
| Static demo Playwright | 15 passed |
| Backend pytest | 40 passed, including PostgreSQL integration tests against an isolated disposable database |
| Ruff and mypy | Passed |
| Manual demo acceptance | 12/12 passed |
| Responsive browser checks | No page-level horizontal overflow at 390x844, 768x1024, 1366x768 and 1920x1080 |
| Docker Compose smoke | Passed with disposable resources |

These results do not imply that a GitHub Actions workflow or public Pages
deployment has completed. The existing CI frontend commands and Pages
`npm ci`/static-build path were checked against this Node 22 lockfile locally;
the remote workflows were not run. No coverage percentage or AI accuracy
claim is made.

The normal Playwright run starts the frontend without FastAPI; Next.js logged
API proxy connection refusals to `127.0.0.1:8000` during the run, but all
non-live tests passed. The optional live-database test remained skipped.

## CI/CD and deployment

### GitHub Actions

- [`ci.yml`](.github/workflows/ci.yml) runs on pushes and pull requests for
  `main` and `dev`. It validates frontend lint/typecheck/unit tests and builds,
  builds the static demo, runs normal mocked Playwright tests, and checks the
  backend against PostgreSQL including migrations, Ruff, mypy and pytest.
  A separate Compose smoke job uses disposable resources.
- [`pages-demo.yml`](.github/workflows/pages-demo.yml) builds the static demo
  and publishes through the GitHub Pages artifact/deploy actions. Pushes are
  configured for `main`; the deploy job also checks that the ref is `main`.
  The workflow grants `contents: read`, `pages: write` and `id-token: write`.

For a future Pages deployment, repository **Settings > Pages > Build and
deployment** must use **GitHub Actions**. The intended URL is
<https://rajamuruganmani.github.io/Sentinel-AI/>. **Deployment remains
pending until the workflow has deployed from `main` and the public route and
assets have been smoke-tested.**

Intended flow: feature branch -> CI -> pull request -> `main` -> static demo
deployment. GitHub Pages hosts only the static frontend; it does not host
FastAPI, PostgreSQL, Docker or live AI.

## Resource usage and cost

A Phase 1.7 local measurement recorded these application-container memory
values:

| Container | Point-in-time memory |
|---|---:|
| FastAPI | 67.02 MiB |
| Next.js | 39.80 MiB |
| PostgreSQL | 26.77 MiB |
| Combined | 133.59 MiB |

This is a point-in-time measurement, not a load test, capacity target or
guaranteed requirement. It excludes Docker Desktop and WSL2 overhead.

The project targets zero required hosting or AI-provider spend. The current
real application is intended to run locally; the portfolio demo is a static
export for public hosting. Future hosted inference and optional components
have no guaranteed cost or capacity. Groq is planned as explicit Free-tier
opt-in only; Ollama is planned for local inference. No paid fallback is
intended.

## Security, privacy and limitations

- Keep real application data and credentials local. Never commit `.env`,
  passwords, JWT secrets or private/company data.
- Public demo data is synthetic and browser-local. The static demo does not
  call FastAPI, external AI providers or remediation services.
- Demo role switching is not real authentication. The public build makes no
  server-side authorization claim.
- The normal application enforces JWT sessions, CSRF, Origin validation and
  RBAC in the backend. Its restart invalidation policy is for one local API
  instance, not a coordinated multi-replica deployment.
- AI investigation, RAG, automated detection, collectors, the simulator and
  remediation are not implemented. Future graph tools are intended to be
  read-only; only isolated workers may execute explicitly approved actions.
- No independent penetration-test or comprehensive application security
  certification is claimed.

### Frontend dependency audit

The latest `npm audit` and `npm audit --omit=dev` runs on 2027-01-02 both
reported **0 vulnerabilities**. The installed test-tool versions are Vitest
4.1.12, `@vitest/mocker` 4.1.12, jsdom 27.0.1 and parse5 8.1.1. The resolved
dependency tree no longer contains Tinypool. Both audits are point-in-time
checks, not proof that the application is vulnerability-free.

The prior lockfile report contained five vulnerable package entries (2
critical, 2 high and 1 moderate). The advisories are resolved in the current
lockfile as follows:

| Advisory | Resolution |
|---|---|
| [GHSA-5xrq-8626-4rwp](https://github.com/advisories/GHSA-5xrq-8626-4rwp) | Vitest 4.1.12 is beyond the affected versions. The current suite uses `vitest run`, not the affected UI/Browser Mode server. |
| [GHSA-5gmw-xhrv-c9v3](https://github.com/advisories/GHSA-5gmw-xhrv-c9v3), [GHSA-85c8-ppgw-ccpr](https://github.com/advisories/GHSA-85c8-ppgw-ccpr) | Vitest 4.1.12 no longer brings in Tinypool. |
| [GHSA-82fw-gwwq-j7x9](https://github.com/advisories/GHSA-82fw-gwwq-j7x9), [GHSA-qxg6-89mg-rqv8](https://github.com/advisories/GHSA-qxg6-89mg-rqv8) | `@vitest/mocker` 4.1.12 includes the patched versions for both advisories. |
| [GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84) | jsdom 27.0.1 resolves parse5 8.1.1, outside the affected range. |

These packages are development/test dependencies; they are not shipped in the
public static demo or used by the normal application runtime. Re-run both
audits before release because registry advisories and lockfile resolutions can
change.

## Troubleshooting

| Symptom | Check |
|---|---|
| Docker commands cannot connect | Start Docker Desktop/Engine and verify `docker compose version`. |
| Compose reports missing variables | Create `.env` only if absent, fill required local placeholders, then rerun `docker compose config --quiet`. |
| API cannot connect to PostgreSQL | Container `CONTAINER_DATABASE_URL` must use `postgres:5432`; host `DATABASE_URL` uses `127.0.0.1:5432`. Match credentials to `POSTGRES_USER`/`POSTGRES_PASSWORD`. |
| Migration or API startup fails | Inspect `docker compose logs --tail=200 migrate api postgres`; do not delete the volume or downgrade against data as a first response. |
| Container health stays unhealthy | Check `docker compose ps` and service logs; readiness checks include database availability. |
| Login is rejected after API restart | This is expected for the single-instance startup-generation policy; sign in again. A frontend-only restart does not invalidate the backend session. |
| Demo build or preview fails | From `frontend`, run `npm ci`, `npm run demo:build`, then `npm run demo:preview`; open `/Sentinel-AI/` on port 4173. |
| GitHub Pages route/assets fail | Confirm deployment from `main`, Pages source is GitHub Actions, and repository base path is `/Sentinel-AI/`. Do not treat the URL as live until smoke-tested. |
| Demo state is unexpected | Select **Reset demo** in the sidebar or Settings; this clears browser-local demo changes and restores seed data. |

## License, contributions and author

Sentinel AI is licensed under the [MIT License](LICENSE). See
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the current dependency
and license inventory.

Contributions should remain aligned with [PRD.md](PRD.md) and the
[architecture decision records](docs/adr/): work on one milestone at a time,
use synthetic fixtures, add focused tests, document deliberate architecture
changes, and do not submit secrets or real company data. Open a pull request
with the relevant requirement/milestone, validation performed and any known
limitations.

**Author:** Rajamurugan Mani

**GitHub:** [github.com/RajamuruganMani](https://github.com/RajamuruganMani)
