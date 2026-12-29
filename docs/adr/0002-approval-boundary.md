# ADR-0002: Human approval boundary

- Status: Accepted for Phase 0
- Date: 2026-12-29

## Context

Incident analysis and remediation are materially different responsibilities.
The LLM must not gain unrestricted execution or repository-write capability.

## Decision

Keep graph tools read-only and scoped. A Developer may propose an enumerated
sanitizer action or GitHub issue. An independent Admin must review an immutable
canonical payload and explicitly approve it.

Approval is revalidated before execution. The executor gets only a dedicated
credential and can perform exact allowlisted operations. Unknown outcomes are
reconciled rather than retried blindly.

## Consequences

- Self-approval and stale/tampered proposals fail closed.
- Approval, execution and verification remain appendable/auditable state
  transitions.
- The public replay cannot expose live mutation controls.

