# ADR-0003: Provider abstraction and explicit degradation

- Status: Accepted for Phase 0
- Date: 2026-12-29

## Context

Free hosted model quotas are mutable and local hardware is limited. Tests and
public replay must not depend on external inference.

## Decision

Use a typed `LLMProvider` protocol with explicit mock, Groq and Ollama adapters.
Mock is the default in tests and offline development. Groq requires Free-tier
confirmation and synthetic-only opt-in. Ollama is local-only.

No provider fallback is implicit. Missing credentials, quotas or unavailable
providers return visible partial/unavailable states. Replay is a separate
fixture adapter, never a silent replacement for live inference.

## Consequences

- Standard CI requires no LLM secret or billable API call.
- Provider identity, usage and outcome are recorded.
- Live accuracy is reported separately and never inferred from mock tests.
