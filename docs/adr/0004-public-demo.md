# ADR-0004: Static public demo boundary

## Status

Accepted for M1-08.

## Context

Sentinel AI requires a zero-cost, credential-free portfolio demonstration while
preserving the existing authenticated local FastAPI application.

## Decision

Use the existing Next.js application and typed API-client surface for both
modes. A build-time `NEXT_PUBLIC_SENTINEL_DEMO=true` flag selects a static
export, `/Sentinel-AI` base path, and browser-local simulated data adapter.
The normal Docker build continues to use `output: "standalone"`, real Next.js
rewrites, and `localApi`.

Demo state is namespaced under `sentinel-ai.demo-state.v1` and a separate role
key in localStorage. Demo roles are UI and adapter simulation only; they are
not authentication or a security boundary.

## Consequences

- The public artifact contains no backend URL, credentials, secrets or live AI
  provider.
- No public visitor action reaches FastAPI or an external service.
- The real application retains server-side JWT, CSRF and RBAC enforcement.
- Demo workflows share existing frontend components and API response types,
  avoiding a second complete application.
- Static nested routes use client-side query parameters and trailing-slash
  export paths compatible with GitHub Pages.
