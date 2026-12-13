# Cloud experiment map

## P0 — Workflow portability
- Easy: formalize workflow schema and versioned export.
- Easy: deterministic conversion for supported trigger/condition/action nodes.
- Medium: export supported workflows to AWS Step Functions ASL; report unsupported nodes.
- Hard: sandbox execution with idempotent actions, audit trail and human approval.

## P1 — Persistence and collaboration
- Easy: persistence adapter and migration format.
- Medium: S3 + DynamoDB or PostgreSQL for versioned history; AppSync/WebSocket collaboration.
- Hard: concurrent edits, conflict resolution, durable replay and rollback.

## P2 — Alternatives
Step Functions vs Temporal vs Inngest; S3/DynamoDB vs Supabase/Neon; AppSync vs Ably/Pusher.

## Non-absolute path
Schema/export can ship independently of cloud execution. Keep auto-execution disabled; no generated ASL execution without explicit environment approval.

## Acceptance
Round-trip validation, unsupported-node report, idempotent execution, human approval, immutable audit history.

## Mumbai-region AWS options

- **Lambda Durable Functions** are available in ap-south-1. Compare code-first checkpoint/replay with Step Functions' visual multi-service orchestration and Temporal's portable workflow runtime. The current exporter intentionally emits non-executable Pass-state drafts only. https://aws.amazon.com/about-aws/whats-new/2025/12/lambda-durable-functions-14-additional-regions/.
