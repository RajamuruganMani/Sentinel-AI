# Sentinel AI

Sentinel AI is an evidence-first incident investigation workspace for
synthetic application incidents. It combines bounded telemetry collection,
specialist investigation nodes, knowledge retrieval, report verification,
human-approved sandbox remediation and an immutable audit trail.

> Phase 0 is complete only as repository and decision setup. Application
> implementation will proceed in later Copilot-sized milestones.

## Public replay

Public replay availability: not yet created. The later public demo must state:

**Recorded demo - synthetic data; no live AI or external actions**

## Architecture

See [architecture.md](docs/architecture.md). The implementation is a modular
Python/FastAPI monolith with a separate worker/scheduler, PostgreSQL source of
truth, Qdrant retrieval, Valkey coordination, an optional Java Spring Boot
sample service and a static Next.js replay build.

## Technology

- Backend: Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2.x, Alembic
- Frontend: Node.js 22 LTS, Next.js, React, TypeScript, Tailwind CSS
- AI: LangGraph, LangChain, local Sentence Transformers, Groq Free or Ollama
- Data: PostgreSQL 16+, Qdrant, optional Valkey
- Simulator: Java 21 LTS, Spring Boot 3.x, Maven Wrapper
- Observability: Prometheus; optional Grafana OSS and local traces

Exact supported patches and application package versions are pinned in
`backend/pyproject.toml` and `backend/uv.lock`.

## Development

1. Review [PRD.md](PRD.md) and the [Phase 0 ADRs](docs/adr/).
2. Copy `.env.example` to `.env` and keep all credentials blank.
3. Install the Phase 0 baseline tools listed in
   [docs/cost-and-limits.md](docs/cost-and-limits.md).
4. Do not enable Groq, paid providers, live GitHub writes or action execution
   until the corresponding milestone and independent approval gates exist.

The planned setup commands and Compose profiles are defined in `PRD.md`,
sections 18 and 20. They are for later milestones and do not claim that the
full Compose stack is implemented yet.

## Backend foundation (M1-01)

```powershell
cd backend
uv sync --locked
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Health endpoints:

- `GET http://127.0.0.1:8000/api/v1/health/live`
- `GET http://127.0.0.1:8000/api/v1/health/ready`

The default provider is `mock`; Groq and Ollama are not invoked by M1-01.

## Synthetic-only boundaries

- No real employer systems or production targets
- No real customer data or hidden model reasoning
- No shell, browser, SQL, Docker socket or arbitrary network tools in the graph
- No action execution or issue creation without independent approval
- No paid fallback or silent substitution of fake output for live provider output

## Repository records

- [Architecture](docs/architecture.md)
- [Cost and limits](docs/cost-and-limits.md)
- [Third-party notices](THIRD_PARTY_NOTICES.md)
- [Phase 0 ADRs](docs/adr/)
- [PRD](PRD.md)

