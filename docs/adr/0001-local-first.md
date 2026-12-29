# ADR-0001: Local-first modular monolith

- Status: Accepted for Phase 0
- Date: 2026-12-29

## Context

Sentinel AI must demonstrate enterprise incident investigation while remaining
zero-cost and locally runnable. A public full cloud deployment is not reliable
or required.

## Decision

Use Docker Compose for local development, a modular FastAPI monolith for HTTP
and domain behavior, separate scheduler/worker processes and a static public
replay deployment. PostgreSQL is the source of truth. Qdrant and Valkey are
rebuildable or expendable supporting stores.

## Consequences

- Implementation avoids unnecessary microservices and paid infrastructure.
- Durability, transactions and job leases remain testable in one repository.
- Public replay requires explicit sanitization and export tooling.
- Resource-heavy services are split into Lite, Standard and optional profiles.

