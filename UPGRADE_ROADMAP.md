# NudgeXR Upgrade Roadmap

## Objective
Move from a UI prototype to a safe collaboration/workflow product without pretending that local workflow definitions are an execution engine.

## Priority map (each tier ordered easiest → hardest)

### P0 — Workflow integrity
1. Persist workflow definitions in a versioned local schema. **Done.**
2. Validate node IDs, edge references and acyclic graphs. **Done.**
3. Keep automatic execution disabled and make the prototype limitation explicit. **Done.**
4. Add import/export validation and bounded workflow size. **Implemented: editor exposes version-1 JSON import/export; imports validate all graphs, enforce 256 KiB/100-workflow limits and reject duplicate workflow IDs without executing imported definitions.**

### P1 — Editor completeness
1. Add explicit edge creation/deletion. **Implemented:** source/destination controls add validated edges; existing edges can be removed, with tests for duplicate, dangling, self and cyclic connections. Keyboard-accessible node operations remain open.
2. Add undo/redo and autosave recovery.
3. Add workflow version history and diff/restore.
4. Add schema migration tests for older local workflow versions.

### P2 — Collaboration architecture
1. Add a backend API with authenticated ownership and per-workspace authorization.
2. Add server-side persistence, audit events and conflict resolution.
3. Add provider adapters for CRM, calendar and document systems with least-privilege scopes.
4. Add approval checkpoints and idempotent task execution.

### P3 — XR and automation
1. Integrate actual WebXR device capability detection and graceful non-XR fallback.
2. Add multi-user session transport and presence.
3. Add a sandboxed execution engine with budgets, audit trails and operator stop controls.

## Non-linear implementation workflow
Keep the editor usable while backend and XR integrations are developed independently. Complete one vertical slice (editor → schema → tests → documentation) before starting another.

## Exit criteria
Workflow graphs remain valid across edits and upgrades; no external action executes without authenticated scope, approval and audit evidence.


## Implementation update — 2026-12-13

### Workflow node lifecycle
- Added a validated node-removal helper that removes incident edges, preserves immutable input state, and rejects unknown node identifiers. The editor now uses the shared helper.

This slice is committed to `main`. CI and regression-test status are tracked in the implementation batch report; unresolved higher-priority roadmap items remain open.


## Implementation update — 2026-12-13 (accessible node creation)

- Added keyboard-accessible Add controls for every workflow node type; drag-and-drop remains available as an alternative.
- Keyboard-created nodes use the first available non-overlapping canvas slot and report when the bounded layout is full.
- The shared node insertion path is used by both drag-and-drop and the accessible controls.
- Validation gate: workflow-store tests, lint and production build all passed in CI.


## Implementation update — 2026-12-13 (bounded undo and redo)

- Added immutable workflow history snapshots with a 50-entry bound, undo/redo transitions, and redo-branch invalidation after a new edit.
- Integrated Undo and Redo controls into the editor; history changes are persisted through the existing versioned local workflow store.
- Added tests for snapshot isolation, undo/redo, no-op boundaries, history limits and redo invalidation.
- Workflow definitions remain local data only; undo/redo does not enable workflow execution.


## Implementation update — 2026-12-13 (autosave crash recovery)

- Workflow saves now write a validated pending snapshot before replacing the primary local-storage record, then remove the pending key after commit.
- Startup prefers a valid pending snapshot and best-effort promotes it; malformed pending data is ignored in favor of the primary store.
- Added tests for primary-write interruption and invalid recovery data.
- Recovery is local-browser storage only; it is not a synchronized backup, version history, or protection against browser storage eviction.


## Implementation update — 2026-12-13 (bounded workflow version history)

- Added validated local version snapshots with a 20-snapshot retention bound and duplicate-content suppression.
- Added structural workflow-level diff output for added, removed and modified workflows.
- Added validated selective restore by snapshot identifier; restored data is cloned and revalidated before return.
- Added local-storage load/save helpers with malformed-history fallback and explicit storage-unavailable errors.
- Added regression tests for retention, immutability, diff classification, restore validation and storage round trips.
- Version history remains browser-local; it is not a remote backup, tamper-evident audit log, or workflow execution feature.


## Implementation update — 2026-12-13 (workflow version history UI)

- Integrated the bounded local version-history store into the workflow editor.
- Successful editor commits, undo and redo now append immutable validated snapshots when content changes; identical content is deduplicated and retention remains capped at 20.
- Added a version-history panel with timestamps, workflow counts and explicit restore actions. Restores pass through workflow validation and are recorded as a new revision rather than rewriting history.
- Version history remains browser-local and is not a cloud backup or cross-device synchronization mechanism. No workflow execution is triggered by restore.


## Implementation update — 2026-12-13 (version comparison UI)

- Added a comparison selector to the version-history panel. Users can select any retained earlier snapshot and compare it with the latest saved snapshot.
- The editor displays workflow-level additions, removals and modifications using the existing validated `diffVersions` helper.
- Empty comparisons are explicit; the selector is disabled until at least two snapshots exist.
- The current diff granularity is workflow-level. Individual node-property and connection-level diff visualization remains open. Version history is still local-only.

## Implementation update — 2026-12-14 (granular workflow diffs)

- Added validated, deterministic workflow-level diffs for additions/removals, workflow metadata, individual node fields, and connection additions/removals.
- The helper rejects invalid snapshots, clones returned values, and does not mutate either input. UI presentation and selective restore remain separate follow-up work.


## Implementation update — 2026-12-14 (granular comparison UI)

- Integrated the granular diff primitive into the version-history panel. Selecting an earlier snapshot now shows workflow-level change counts and, for the selected workflow, node additions/removals, individual node field changes, and connection additions/removals with before/after values.
- Comparison remains read-only; restoring still creates a new validated local revision. The browser-local history is not a tamper-evident audit log or remote backup.


## Cloud experimentation plan — 2026-12-14

A project-specific alternatives matrix and prioritized, non-linear implementation path is maintained in [docs/EXPERIMENTAL_ALTERNATIVES.md](docs/EXPERIMENTAL_ALTERNATIVES.md). The plan separates low-risk local contract work, opt-in cloud prototypes, and production-only validation. No paid AWS resources or external provider accounts were provisioned as part of this planning commit. Local/offline behavior remains the baseline; provider migrations require parity tests and explicit operational approval.


## Cloud experiment implementation — 2026-12-14

- Added a non-executable Step Functions ASL draft exporter for linear workflows. It emits Pass states only and rejects branching, condition semantics and disconnected graphs; it never deploys or executes a workflow.


## Implementation update — 2026-12-14 (deterministic frontend dependency installation)

- Switched CI from `npm install` to `npm ci`, making CI installs conform to the committed package lockfile and fail on lockfile/package manifest drift.
- This improves build reproducibility; dependency vulnerability review, lockfile refresh policy and browser-storage backup remain separate release gates.

## Implementation update — 2026-12-14 (workflow schema completeness)

- Tightened workflow validation to enforce the declared persisted contract: bounded workflow IDs, bounded non-empty trigger strings, boolean execution/notification/activity settings, valid modification timestamps, and required bounded node content.
- Added regression coverage for malformed metadata and oversized trigger values. This is local schema validation only; it does not add authenticated multi-user storage or server-side execution.


## Implementation update — 2026-12-15 (workflow timestamp contract)

- Tightened persisted workflow timestamps to require an RFC 3339 date-time with an explicit UTC designator or numeric offset.
- Rejects local-time timestamps, invalid calendar dates, out-of-range clock fields and malformed offsets before workflow persistence/import.
- Added positive UTC/offset cases and negative regression cases. This is schema validation only; it does not add a server-side identity boundary or execution engine.


## Implementation update — 2026-12-15 (bounded persisted workflow state)

- Persisted workflow and recovery snapshots are rejected when their UTF-8 representation exceeds 256 KiB, before JSON parsing and graph validation.
- Version-history loading is capped at 5 MiB; oversized state falls back to a fresh validated history. Saving also refuses to write a history exceeding that bound.
- Added regression coverage for oversized primary workflow state, oversized recovery state and oversized version history.
- Boundary: browser storage has already materialized the string before application validation; these limits bound parsing, cloning and downstream validation work, not the browser's underlying storage allocation. This is client-side data integrity, not an authenticated server-side workflow execution boundary.


## Implementation update — 2026-12-15 (keyboard-operable node positioning)

- Added four labeled, keyboard-focusable controls to move each workflow node left/right/up/down without drag-and-drop.
- Added a pure `moveNode` operation with integer-offset validation, a fixed visible-canvas boundary, immutable updates, and full workflow validation.
- Regression tests cover immutability, selected-node-only changes, canvas clamping, invalid offsets and missing node IDs.
- This improves editor operation without a pointer device. A complete WCAG audit, screen-reader testing and keyboard-only end-to-end browser testing remain separate qualification work.


## Implementation update — 2026-12-15 (undo/redo history validation)

- Added a shared validator for in-memory undo/redo history state. It checks the history object shape, bounds retained past/future snapshots to the same 50-entry limit, and validates every workflow collection before cloning or transitioning state.
- `recordHistory`, `undoHistory` and `redoHistory` now reject malformed state deterministically instead of relying on incidental property access or carrying invalid snapshots forward.
- Added regressions for malformed containers, invalid past/present/future snapshots and excessive retained history.
- This protects the local history transition API; it is not a tamper-evident audit log and does not make browser storage authoritative or trusted.


## Implementation update — 2026-12-15 (undo history aggregate resource bound)

- The in-memory undo/redo history validator now rejects retained state whose serialized representation exceeds the existing 5 MiB version-history ceiling.
- Non-JSON-serializable/cyclic retained state is rejected before snapshot cloning or undo/redo transitions.
- Added regressions for oversized aggregate history and cyclic retained state across validation, undo, redo and history recording.
- This bounds serialized history accepted by the state transition layer; it is not a tamper-evident audit log and does not make browser local storage a trusted persistence boundary.


## Implementation update — 2026-12-15 (aggregate workflow collection bound)

- Moved the 256 KiB serialized workflow-collection ceiling into the shared collection validator, so in-memory creation, version snapshots, exports, saves and history transitions reject oversized extension fields consistently before their subsequent cloning or state transitions.
- Cyclic and non-JSON-serializable extension state now fails closed through the same validator rather than leaking incidental clone/serialization errors.
- Added regressions for oversized extension payloads, cyclic state and BigInt values.
- The byte count is measured after JSON serialization, so the serialization itself still allocates a temporary string; this is an application-level downstream-work bound, not a strict pre-allocation memory quota.


## Implementation update — 2026-12-15 (version-history integrity)

- Version-history snapshots now require bounded unique IDs, non-empty bounded labels, and strict timezone-qualified RFC 3339 timestamps consistent with workflow metadata validation.
- Load and save paths reject duplicate snapshot IDs and malformed timestamps; corrupt persisted history falls back to a fresh validated baseline rather than exposing ambiguous version identities.
- Added regression coverage for duplicate IDs and impossible calendar dates. Existing 20-snapshot and 5 MiB aggregate limits remain unchanged.
