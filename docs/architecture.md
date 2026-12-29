# Sentinel AI Architecture

## Phase 0 decision

Sentinel AI is a local-first, modular monolith. FastAPI owns HTTP, authorization,
domain rules and the source-of-truth writes. A separate scheduler and worker
process use the same domain modules. Investigation graph nodes are bounded and
read-only; only a separately isolated executor may perform an allowlisted
sandbox action or approved GitHub issue write.

## Logical components

```mermaid
flowchart TB
    U[Local browser / roles] --> UI[Next.js dashboard]
    UI --> API[FastAPI REST API / SSE]
    API --> PG[(PostgreSQL)]
    API --> V[(Valkey cache)]
    API --> J[Durable jobs]
    J --> G[LangGraph investigation]
    G --> L[Read-only telemetry tools]
    G --> KB[Retrieval + local embeddings]
    KB --> Q[(Qdrant)]
    G --> P[Provider interface]
    P --> GR[Groq Free - opt-in]
    P --> OL[Ollama - local]
    P --> MOCK[Mock - default]
    G --> PG
    API --> AP[Approval policy + audit]
    AP --> EX[Allowlisted executor]
    EX --> SIM[Isolated Spring Boot simulator]
```

PostgreSQL is authoritative. Qdrant is rebuildable, Valkey is expendable and
the browser is untrusted. Public replay is a separate static Next.js export;
it has no API, provider, simulator or mutation routes.

## Core boundaries

- Backend and frontend use typed, versioned API contracts.
- Investigation state is bounded, typed and checkpointed by run UUID.
- Graph tools are scoped, allowlisted read operations.
- The model receives no executor, SQL, shell, URL or repository-override tools.
- Approval payloads are immutable and canonicalized with a payload digest.
- A proposal creator cannot approve their own proposal.
- An action is claimed and executed at most once; unknown outcomes reconcile.
- Synthetic fixtures and ground truth are separate; replay truth is not sent to
  the graph.

## Deployment profiles

- Lite: mock/Groq inference, core services, optional Qdrant local mode.
- Standard: core plus Valkey, simulator and Prometheus.
- Optional: Grafana; separate Langfuse project; Ollama or Langfuse not co-located
  with resource-heavy services unless capacity is verified.

Phase 0 has not installed or verified Docker, Compose or application runtimes.

