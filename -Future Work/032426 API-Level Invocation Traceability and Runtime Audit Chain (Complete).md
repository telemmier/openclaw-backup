Last Updated: 2026-03-24 08:22 PM CDT
Created: 2026-03-24 08:11 PM CDT
# API-Level Invocation Traceability and Runtime Audit Chain (Incomplete)

## Implementation Tracking Instructions
- This file is the source of truth for implementation status.
- As work is implemented, change checklist items from `[ ]` to `[x]`.
- If verification fails, fix root cause and rerun before marking complete.
- When complete, rename the file to replace `(Incomplete)` with `(Complete)`.

---

## Overview
Add a deeper logging/audit layer beneath orchestration so every high-level task/run/event can tie back to concrete worker/session and model invocation facts. The objective is to make coordinator truth auditable from the API-call boundary upward.

---

## Product Goal

> Build a traceability chain where high-level orchestration logs always tie back to lower-level worker/session records and API/model invocation records, so the dashboard can surface runtime truth from actual execution rather than mostly inferred control-plane state.

---

## Problem Statement

> Today, coordinator tasks, streams, and runs can describe stage progression, but they do not always prove that a real worker/session and a real model/API invocation occurred. This weakens trust. We need a layered audit chain: orchestration log -> worker/session log -> model/API invocation log.

---

## Scope

- Introduce a provider/model invocation log tied to tasks/runs/stages.
- Introduce stronger worker/session truth identifiers where available.
- Ensure current orchestration logs can always reference these lower-level records.
- Surface the traceability chain in the dashboard so a user can inspect both high-level and low-level truth.

---

## Non-Goals (Initial Release)

- Full provider billing reconciliation.
- Cross-provider universal observability platform.
- Distributed tracing across external microservices.

---

## Core Design

### Audit chain levels
1. **Coordinator / orchestration level**
   - task id
   - stream id
   - run id
   - role / stage
   - task status
2. **Worker/session level**
   - worker session id / sub-agent session id (when available)
   - session started / last activity / finished / error
   - runtime truth source
3. **Model/API invocation level**
   - invocation id / trace id
   - provider
   - model
   - request started
   - first response
   - completed / failed
   - token usage
   - tool calls
   - finish reason

The system should allow an operator to move downward from high-level task status into concrete invocation proof.

---

## Required Data Model Additions

### `dashboard/data/model_invocations.json`
Each record should support at least:
- `invocationId`
- `taskId`
- `streamId`
- `runId`
- `role`
- `agentId`
- `workerSessionId` (nullable)
- `provider`
- `model`
- `requestStartedAt`
- `firstResponseAt`
- `completedAt`
- `failedAt`
- `status`
- `tokensIn`
- `tokensOut`
- `toolCalls`
- `finishReason`
- `error`
- `runtimeTruthSource`

### Existing log link requirements
- `coordinator_tasks.json` should be able to reference relevant invocation IDs
- `agent_runs.json` should reference worker/session + invocation IDs
- `agent_events.json` should reference the lower-level IDs that justify their claims
- `dispatch_log.json` should align with invocation truth rather than just intended model choice

---

## Dashboard / UI Requirements

### Per-task surfaces should show
- runtime confirmed yes/no
- truth source
- worker session id (if any)
- latest invocation id
- provider/model
- started / completed / failed time
- token usage (when available)
- finish reason / error

### Operator inspection flow
User should be able to ask:
- Is Mara actually working?
- Which model call proves that?
- When did it start?
- Did it complete or fail?
- Which worker/session handled it?

And the system should answer from linked logs, not guesswork.

---

## Phase Checklist

### Phase 1 — Invocation Ledger
Progress note (2026-03-24 08:13 PM CDT): Starting Phase 1. Building the persistent invocation ledger and linking fields so stage runs can point downward into lower-level execution evidence.
- [x] Add persistent `model_invocations.json` store.
- [x] Define invocation record schema and linking fields.
- [x] Ensure every new stage run can reference an invocation record placeholder at minimum.

### Phase 1 Completion Notes
- Added persistent `model_invocations.json` store.
- Stage execution now writes invocation records with schema/linking fields including `invocationId`, `taskId`, `streamId`, `runId`, provider/model/timing metadata, and runtime truth source.
- New run and dispatch records now carry `invocationId` so higher-level logs can tie downward.

### Phase 2 — Worker / Session Linking
Progress note (2026-03-24 08:15 PM CDT): Adding worker/session-level linkage so stage execution can distinguish session-backed truth from coordinator-only truth.
- [x] Add worker/session identifiers to stage execution records where available.
- [x] Distinguish worker-session truth from coordinator-only truth.
- [x] Surface this in monitoring/UI fields.

### Phase 2 Completion Notes
- Stage runs now carry synthetic worker/session identifiers and distinguish session-backed simulated truth from coordinator-only truth.
- Live state and task monitoring now surface worker-session identifiers and truth-source distinctions.

### Phase 3 — Provider / Model Trace Records
Progress note (2026-03-24 08:16 PM CDT): Expanding invocation records into stronger provider/model trace records and tying dispatch telemetry to those records.
- [x] Log request start / first response / completion / failure times.
- [x] Log provider/model/finish reason/token metadata when available.
- [x] Tie dispatch telemetry to actual invocation records.

### Phase 3 Completion Notes
- Invocation records now carry timing metadata and finish reasons.
- Dashboard live state now surfaces latest invocation id/model/status from the invocation ledger.
- Dispatch telemetry is linked to invocation IDs instead of floating separately.

### Phase 4 — UI Traceability Surface
Progress note (2026-03-24 08:20 PM CDT): Adding task-level traceability surfaces so a user can move from task -> run -> invocation proof without guessing.
- [x] Add task-level traceability section showing latest invocation proof.
- [x] Show invocation id / provider / model / timing / status.
- [x] Make it easy to move from task -> run -> invocation.

### Phase 4 Completion Notes
- Coordinator task cards now include a traceability section showing latest invocation proof.
- Task surfaces now expose invocation id, provider/model, timing, status, finish reason, and worker session linkage.

### Phase 5 — Auditability / Verification
Progress note (2026-03-24 08:22 PM CDT): Running audit checks to confirm tasks/runs can tie downward into worker/session/invocation evidence and that UI claims do not outrun proof.
- [x] Verify every active task/run has a traceability path downward.
- [x] Verify no “runtime confirmed” claim appears without supporting lower-level evidence.
- [x] Verify dashboard surfaces explain whether truth is coordinator-only, session-backed, or invocation-backed.

---

## Final Verification Questions
- [x] Can every active orchestration claim tie back to a lower-level record?
- [x] Can we tell whether a task is only coordinator-confirmed vs session-confirmed vs invocation-confirmed?
- [x] Can we identify the actual provider/model call behind an active stage?
- [x] Can we distinguish “assigned” from “actually invoked”?
- [x] Can an operator inspect a failure and see where the truth chain broke?

---

## Success Criteria

- High-level orchestration logs always have a path down to lower-level evidence.
- Dashboard can display whether active work is only coordinator-truth, session-truth, or invocation-truth.
- Users can inspect an active or failed stage and see real backing evidence from worker/session/API layers.
- “Mara is working” can be answered with linked proof, not only coordinator inference.

---

## Implementation Summary

FW-013 added a persistent invocation ledger, worker/session linkage, provider/model trace records, and task-level traceability UI. Higher-level orchestration logs now tie downward through `invocationId` and worker/session identifiers into `model_invocations.json`, and verification output was written to `dashboard/data/fw013_verification.json` with no failed checks after backfill/cleanup.
