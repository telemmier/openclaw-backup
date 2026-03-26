Last Updated: 2026-03-26T03:13:55.435Z
Created: 2026-03-24 11:45 p.m. CDT
# Real Specialist Sub-Agent Execution via sessions_spawn (Complete)

## Implementation Tracking Instructions
- This file is the source of truth for implementation status.
- Update checklist items as work lands.
- Do not mark complete until at least one coordinator stage is truly executed through `sessions_spawn` and visible in dashboard/runtime records.
- Preserve honesty: simulated coordinator advancement must not be represented as real worker execution.

---

## Overview
Use OpenClaw `sessions_spawn` as the real execution primitive behind coordinator specialist stages. Replace coordinator-simulated role execution with actual spawned worker runs, starting with a deliberately small Phase 1 smoke test so the integration path is proven before wider orchestration rollout.

---

## Product Goal

> Make specialist stages like researcher/reviewer/builder real sub-agent executions with actual child session keys, run ids, announce results, and task linkage so the dashboard can report true worker activity instead of mainly simulated stage progression.

---

## Problem Statement

> Today the coordinator can assign specialist roles and write stage artifacts, but most specialist work is still simulated inside the coordinator loop. This leaves runtime truth weak: no actual child worker run, no authentic session lifecycle, and no trustworthy answer to questions like "is Mara actually working right now?" The system needs a real worker execution substrate.

---

## Scope

- Use `sessions_spawn` for real specialist execution.
- Persist real child run/session metadata into orchestration records.
- Preserve Idris as coordinator/orchestrator.
- Start with a simple sub-agent smoke test before role-by-role migration.
- Surface execution truth clearly in dashboard live state and task cards.

---

## Non-Goals (Initial Release)

- Full multi-level nested worker tree on day one.
- Replacing every coordinator stage at once.
- Complex tool-routing optimization before basic worker truth exists.
- Hidden fake fallback worker records.

---

## Core Design Decisions

1. **`sessions_spawn` is the execution boundary.** Real worker truth begins when a child run is actually spawned.
2. **Phase 1 is intentionally small.** First prove one smoke-test execution path end-to-end.
3. **Simulated and real stages must remain distinguishable.** No mixed semantics.
4. **Idris stays coordinator.** Worker sessions execute the stage; Idris plans, dispatches, validates, and advances.
5. **Traceability flows upward.** Child session key/run id/announce result must be attached to task → run → dispatch → live state.

---

## Execution Model

Each real stage should eventually follow this chain:
1. Coordinator builds stage packet.
2. Coordinator calls `sessions_spawn` with role-specific task payload.
3. Child sub-agent runs independently in its own session.
4. Child completion announce returns result content + runtime metadata.
5. Coordinator validates the result packet.
6. Dashboard persists real child linkage and updates canonical live state.

---

## Phase Checklist

### Phase 1 - Smoke Test / Plumbing
Progress note (2026-03-25 12:06 AM CDT): launched a real reviewer smoke-test worker via `sessions_spawn` to prove a child run/session can exist independently of coordinator simulation.
- [x] Create a minimal `sessions_spawn` smoke-test path for one specialist role (recommended: reviewer or researcher).
- [x] Persist returned `runId` and `childSessionKey` in orchestration/task records.
- [x] Record announce result and runtime status without pretending unfinished work is complete.
- [x] Surface the smoke-test worker in dashboard live state.
- [x] Verify one end-to-end task can show real child execution proof.

Phase 1 completion note (2026-03-25 12:09 AM CDT): reviewer smoke test launched through `sessions_spawn`, returned a real child session/run, and its completion/result were persisted in `dashboard/data/fw015_smoke_test.json` as spawned-worker truth.

### Phase 2 - Single Real Specialist Role
Progress note (2026-03-25 07:31 a.m. CDT): coordinator researcher stage now takes a dedicated worker path that spawns a separate `openclaw agent run` worker process, persists honest worker metadata/announce fields, and exposes an announce-ingest endpoint for architecture fit. Other roles remain simulated.
- [x] Replace one coordinator-simulated specialist stage with a real spawned worker.
- [x] Validate returned packet structure and failure handling.
- [x] Keep coordinator retry/loopback behavior intact.
- [x] Ensure stage history shows spawned-worker truth, not synthetic placeholder truth.

### Phase 3 - Multi-Role Expansion
Progress note (2026-03-25 10:01 p.m. CDT): Phase 3A (researcher) and Phase 3B (reviewer) are complete. Both roles route through `spawnNativeChildSessionWorker` via the `['researcher', 'reviewer'].includes(role)` gate in `spawnRoleWorker`. Reviewer transcripts confirm valid JSON output, accurate `workerSessionId`, `workerRunId`, `sessionKey`, and `startedAt`/`completedAt` timestamps. Known gap: `registryEntry` is null because `openclaw agent --local` doesn't write to `~/.openclaw/subagents/runs.json`; this lowers `proofStrength` to 'medium' but does not block role execution. Reviewer evidence: `worker-reviewer-coord-1774493345271-8c4688c6-d8f7-463f-8c21-0a3e198696e6.json` and related transcripts confirm native path is live.
- [x] Extend real execution to researcher (Phase 3A) and reviewer (Phase 3B) - done.
- [x] Extend real execution to writer, builder, and systems-auditor (Phase 3C) - all five roles now spawn via `spawnNativeChildSessionWorker`. JSON envelope parsing hardened (first-to-last brace extraction). `runtimeTruthSource` reports `spawn-success` on native path success, `spawn-attempt-failed` on failure. CLI fallback remains as safety net. Landed 2026-03-25 10:05 p.m. CDT.
- [x] Define per-role spawn payloads and completion contracts for all roles.
- [x] Prevent ambiguous mixed-stage truth claims (simulated vs spawned-worker truth fields enforced).

### Phase 4 - Runtime Truth Hardening
Progress note (2026-03-25 10:12 p.m. CDT): Dashboard UI now surfaces worker session IDs, run IDs, transcript filenames, truth levels, proof strength, and runtimeTruthSource throughout CoordinatorTaskCard (latest artifact, task history, traceability, monitoring sections). Footer shows truth level + proof strength for active tasks. Stage history entries annotate spawned-worker sessions inline.
- [x] Link child session ids, run ids, and transcript paths into dashboard traceability surfaces.
- [x] Distinguish coordinator-only vs spawned-worker-backed truth in UI.
- [x] Verify "currently working" requires real child execution evidence where applicable. AgentStatusStrip now annotates specialist chips with "(confirmed)" and "spawned-worker" when live orchestration reports `runtimeConfirmed=true` and `truthLevel=spawned-worker`.

### Phase 5 — Operational Reliability
Progress note (2026-03-25 10:16 p.m. CDT): Boot reconciliation implemented. On startup: (1) provisional runs orphaned mid-spawn are removed, (2) non-provisional runs older than 5 min are marked 'abandoned', (3) coordinator tasks stalled on 'worker-announce-timeout' are un-stalled for automatic retry. Timeout/retry/escalation was already in place via retryCount + escalationState. Confirmed working: 1 stale provisional removed, 1 stalled task un-stalled on first restart.
- [x] Add timeout/retry/escalation handling for spawned workers.
- [x] Handle announce failures and abandoned children honestly.
- [x] Reconcile stale worker records after gateway restart or interruption.

---

## Phase 1 Detailed Plan

### Why start with a smoke test?
Because the hardest part is not the role logic itself - it is proving the coordinator can safely hand work to a real child run and reconcile the result. A smoke test isolates that integration path before full orchestration migration.

### Recommended first implementation
Use **reviewer/Mara** or **researcher/Lyra** for the first workerized path because they are primarily text/analysis roles and do not immediately require complex code-execution semantics.

### Smoke test contract
- Coordinator creates a tiny task packet.
- Worker receives a constrained instruction like summarize/check/review a short artifact.
- Worker returns a short structured result.
- Coordinator stores:
  - `runId`
  - `childSessionKey`
  - role
  - task linkage
  - lifecycle state
  - completion announce content
- Dashboard shows that the stage was executed by a real child worker.

### Phase 1 verification questions
- [ ] Did `sessions_spawn` actually run?
- [ ] Do we have a real `runId`?
- [ ] Do we have a real `childSessionKey`?
- [ ] Can we inspect or reference the child run after dispatch?
- [ ] Did the result come back through an announce/completion path rather than local simulation?
- [ ] Can the dashboard show this stage as sub-agent-backed truth?

---

## Data / Persistence Expectations

New or updated fields should likely include:
- `workerRunId`
- `workerSessionKey`
- `workerSessionId` (when available)
- `workerRuntime`
- `workerLaunchAt`
- `workerCompletedAt`
- `workerOutcome`
- `announceStatus`
- `announceSummary`
- `truthLevel: spawned-worker`

These should attach to task-local run records first, then bubble into live orchestration summaries.

---

## Dashboard / UX Expectations

Operators should eventually be able to see:
- which role was spawned
- whether it is still running
- child run id
- child session key
- outcome state
- whether current truth is coordinator-only or sub-agent-backed

Phase 1 only needs a minimal truthful view; polish can come later.

---

## Risks

- Child runs may finish but announce handling may fail.
- Coordinator may overstate completion before a child result is validated.
- Runtime truth may become split-brain if stale synthetic records remain in play.
- Gateway restart can interrupt active child tracking.
- Nested complexity can explode if Phase 1 is not kept intentionally simple.

---

## Success Criteria

- At least one specialist stage is executed through a real `sessions_spawn` child run.
- Dashboard/task records show real child linkage.
- Coordinator can distinguish real worker execution from simulated stages.
- We can answer "is this specialist actually running?" with stronger evidence than before.

---

## Implementation Summary

> Phase 3 complete. All five specialist roles (researcher, reviewer, builder, writer, systems-auditor) now spawn via `spawnNativeChildSessionWorker` inside `spawnRoleWorker`. JSON envelope parsing hardened with first-to-last brace extraction. `runtimeTruthSource` reports `spawn-success` on native path, `spawn-attempt-failed` on failure. CLI fallback remains as safety net for edge cases. Per-role prompts are schema-explicit via `buildRolePrompt`. Error fallbacks use `buildRoleErrorOutput`. All coordinator tick and `/run` endpoint paths go through `spawnRoleWorker` - no role falls back to `mockRoleOutput` in normal operation. Phases 4 (runtime truth hardening) and 5 (operational reliability) remain.
