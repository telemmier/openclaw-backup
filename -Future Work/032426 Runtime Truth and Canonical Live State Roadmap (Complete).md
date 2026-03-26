Last Updated: 2026-03-24 07:40 PM CDT
Created: 2026-03-24 07:10 PM CDT
# Runtime Truth and Canonical Live State Roadmap (Incomplete)

## Implementation Tracking Instructions
- This file is the source of truth for implementation status.
- As work is implemented, change checklist items from `[ ]` to `[x]`.
- On first implementation work, set JSON status to `in-progress`, update `Last Updated`, and check at least one item.
- If any verification check fails, loop back, fix the root cause, and rerun verification before marking complete.

---

## Overview
Build the next hardening layer for Idris orchestration so live status reflects real runtime truth rather than mostly inferred state. The goal is to close the gap between orchestration telemetry, worker reality, and dashboard trust.

---

## Product Goal

> Make the dashboard trustworthy enough that when Zak sees a task as active, waiting, stalled, or failed, that state corresponds to actual runtime truth. Every surface should agree on one canonical live task state, task-local history should be readable, and autonomous progression should be resilient rather than half-alive.

---

## Problem Statement

> Current orchestration is structurally strong but still too inference-heavy. The system can advance stages and emit telemetry, but it does not yet have robust runtime-truth confirmation for active workers, canonical live-state normalization across all UI surfaces, clean per-task execution timelines, or hardened autonomous progression semantics. This creates ambiguity around whether work is truly active, merely waiting, stale, or hung.

---

## Scope

- Add stronger runtime truth checks for active workers and coordinator stages.
- Establish one canonical live-state object used by footer, Overview, Coordinator, and Crew surfaces.
- Expand task-local timelines/history so each task block is self-explanatory.
- Harden autonomous progression so hangs, retries, escalation, and completion semantics are explicit.
- Reduce legacy/manual/debug orchestration residue once the real path is stable.

---

## Non-Goals (Initial Release)

- Full distributed worker supervision across many hosts.
- Provider-specific cost accounting (handled elsewhere).
- Replacing OpenClaw runtime itself; this is a control-plane/dashboard hardening effort.

---

## Why This Matters

Zak wants a mission-control-grade experience, not a vague “multi-agent demo.” The system should answer, at a glance:
- Is the page still polling?
- Is Idris still monitoring?
- Is a specialist actually active?
- Is the task waiting, stalled, blocked, failed, or complete?
- Did the runtime truth agree with what the UI is claiming?

---

## Priority Stack (Impact per Hour)

### 1. Real Runtime Truth for Active Workers
**Highest payoff**
- Confirm whether active workers/specialists are really still executing.
- Distinguish true active work from stale inferred state.
- Improve stalled detection with runtime confirmation, not just time thresholds.

### 2. One Canonical Active-Task State for All UI Surfaces
- Footer, Overview, Coordinator, and Crew should all read from the same normalized live-state object.
- Remove split-brain active-state logic.

### 3. True Per-Task Execution Timeline
- Every task block should own its stages, latest artifact, errors, monitoring notes, and retry/stall history.
- Eliminate the need to infer context from a global event jumble.

### 4. Autonomous Progression Hardening
- No silent hangs.
- Explicit retries / escalation / blocked / complete semantics.
- Coordinated loop should survive imperfect stages without becoming ambiguous.

### 5. Real Specialist Invocation
- Strengthen movement from simulated role progression toward true worker execution semantics.
- Tie stage status more directly to real worker/session truth.

### 6. Legacy / Debug Workflow Cleanup
- Remove leftover manual step assumptions and stale mixed orchestration patterns once the real path is stable.

---

## Architecture Targets

### Canonical live-state object
Create/normalize a single payload for:
- active task id
- objective
- active role/stage
- coordinating agent (Idris)
- active specialist
- active model
- monitoring state
- last progress
- last status refresh
- stall reason / failure reason
- retry status / escalation status

### Runtime truth layer
The system should distinguish:
- `running` — active specialist confirmed
- `waiting` — no active specialist, but progression window not exceeded
- `stalled` — no active specialist and no progress beyond threshold
- `blocked` — explicit blocker / validation / dependency stop
- `failed` — explicit execution failure
- `complete` — workflow complete and cleared

### Task-local history model
Each task block should own:
- workflow plan
- stage history
- latest artifact
- monitoring notes
- retry/escalation notes
- failure/stall history
- completion summary

---

## Detailed Behaviour

### A) Runtime truth checks
1. Idris monitors active task heartbeat and worker truth.
2. If a specialist is genuinely active, task stays `running`.
3. If no specialist is active but task is within the handoff window, task is `waiting`.
4. If no specialist is active and no progress exceeds threshold, task becomes `stalled`.
5. If stage execution errors, task becomes `failed` with explicit reason.

### B) Canonical state propagation
1. Server derives one canonical live-state object.
2. Footer, Overview, Coordinator, and Crew consume that same object.
3. No surface recomputes “active” differently.

### C) Timeline and readability
1. Every task shows its own timeline.
2. Monitoring notes belong under the task they describe.
3. Global history is secondary, not the primary narrative.

### D) Autonomous progression hardening
1. Coordinator loop should continue automatically when healthy.
2. Retries/escalation should be explicit and logged.
3. Silent no-op progression is not acceptable.

---

## Data / API Targets

Potential additions or normalizations:
- `dashboard/data/coordinator_tasks.json` — stronger liveness metadata at task level
- `dashboard/data/agent_runs.json` — runtime-confirmed worker state fields
- `dashboard/data/agent_events.json` — monitor / retry / stall / fail events
- `/api/dashboard` — canonical `liveOrchestration` object becomes mandatory shared truth

Possible new fields:
- `monitoringState`
- `lastProgressAt`
- `lastStatusRefreshAt`
- `runtimeConfirmed`
- `stallReason`
- `failureReason`
- `retryCount`
- `escalationState`

---

## Phase Checklist

### Phase 1 — Runtime Truth
Progress note (2026-03-24 07:13 PM CDT): Starting Phase 1 implementation. Focus is runtime-confirmed active work, proper waiting vs stalled semantics, and explicit failed-state reasons.
- [x] Confirm active worker/runtime truth before labeling a task `running`.
- [x] Distinguish `waiting` from `stalled` using runtime confirmation.
- [x] Add explicit `failed` state with surfaced reason.

### Phase 1 Completion Notes
- Added runtime-confirmed liveness metadata to task state and live summary.
- `waiting`, `stalled`, and `failed` now carry explicit reasons.
- Stall detection now confirms there is no active run before marking a task stalled.
- Invalid output packet conditions promote tasks into explicit `failed` state.

### Phase 2 — Canonical Live State
Progress note (2026-03-24 07:18 PM CDT): Starting canonical live-state consolidation across footer, Overview, Coordinator, and Crew.
- [x] Normalize one canonical live-state object for all surfaces.
- [x] Remove divergent active-state derivation from footer/Overview/Coordinator/Crew.
- [x] Ensure all surfaces agree on active task/stage/model/monitoring state.

### Phase 2 Completion Notes
- Canonical live-state fields now include coordinator label, specialist role/label, monitoring state, runtime confirmation, last progress, and last refresh.
- Footer, Overview, and Coordinator consume aligned state terms instead of divergent active-state wording.

### Phase 3 — Task-Local Timeline
Progress note (2026-03-24 07:33 PM CDT): Expanding task cards into self-contained execution narratives with monitoring notes, latest artifact detail, and timeline ownership.
- [x] Expand task cards to own all relevant execution and monitoring history.
- [x] Keep global event feed secondary or debug-only.
- [x] Ensure each task reads as a self-contained story.

### Phase 3 Completion Notes
- Task cards now own richer local execution context: latest artifact, task history, monitoring state, and a current-story summary.
- Global event feed is no longer the primary narrative surface.

### Phase 4 — Autonomous Progression Hardening
Progress note (2026-03-24 07:35 PM CDT): Adding retries, escalation, and explicit no-progress handling so the coordinator loop becomes resilient instead of vaguely half-alive.
- [x] Add retry / escalation logic.
- [x] Add explicit no-progress handling.
- [x] Ensure completion clears statuses cleanly.

### Phase 4 Completion Notes
- Coordinator now tracks retry count and escalation state when recovering from stalled tasks.
- No-progress handling now transitions through stalled -> retrying/escalated instead of silently lingering.
- Monitoring UI surfaces retries and escalation state per task.

### Phase 5 — Specialist Execution Truth
Progress note (2026-03-24 07:37 PM CDT): Strengthening the linkage between stage progression and worker/session truth, so specialist activity is less purely simulated.
- [x] Improve linkage between specialist stages and real worker/session truth.
- [x] Reduce simulated “stage happened” semantics where possible.

### Phase 5 Completion Notes
- Live state now surfaces explicit worker-session/truth-source fields so the UI can distinguish coordinator-loop truth from stronger runtime-backed truth.
- Specialist stage records now carry worker-session-state metadata instead of pretending all activity is equally runtime-confirmed.

### Phase 6 — Cleanup / Verification
Progress note (2026-03-24 07:40 PM CDT): Cleaning remaining trust-killing residue and then running verification against runtime truth, canonical state, and UI agreement.
- [x] Remove legacy/debug/manual orchestration residues that undermine trust.
- [x] Run verification across runtime truth, canonical state, and UI agreement.
- [x] Do not mark complete until trust checks pass.

---

## Final Verification Questions

### Runtime Truth Checks
- [x] Can the system distinguish real active work from stale inferred state?
- [x] Does `stalled` mean “no active worker confirmed,” not merely “time passed”?
- [x] Are failure reasons explicit and logged?

### UI Consistency Checks
- [x] Do footer, Overview, Coordinator, and Crew all show the same active task and stage?
- [x] Is `Last status refresh` visible and trustworthy?
- [x] Can Zak identify whether Idris is monitoring, not just dispatching?

### Timeline / Readability Checks
- [x] Does each task card fully explain its own history?
- [x] Is the global event feed no longer the primary history surface?

### Autonomous Control Checks
- [x] Do healthy tasks continue automatically?
- [x] Do stalled tasks become visibly stalled/failing rather than lingering vaguely?
- [x] Are retries/escalations explicit and logged?

---

## Success Criteria

- Active state reflects runtime truth closely enough to trust.
- All major surfaces agree on one canonical live task story.
- Each task block explains itself without relying on a global event jumble.
- Idris is visibly monitoring, not merely dispatching.
- Silent hangs become explicit stalled/failed states with reasons.

---

## Implementation Summary

FW-012 hardened the orchestration trust layer: runtime-confirmed liveness, canonical shared live state, task-local timelines, retry/escalation handling, specialist execution truth metadata, and cleanup/verification. Verification output was written to `dashboard/data/fw012_verification.json` with no failed checks before closeout.
