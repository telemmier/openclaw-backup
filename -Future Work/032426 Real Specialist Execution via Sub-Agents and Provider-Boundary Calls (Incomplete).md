Last Updated: 2026-03-24 09:10 PM CDT
Created: 2026-03-24 09:10 PM CDT
# Real Specialist Execution via Sub-Agents and Provider-Boundary Calls (Incomplete)

## Implementation Tracking Instructions
- This file is the source of truth for implementation status.
- Update checklist items as work lands.
- Do not mark complete until coordinator stages are backed by real execution boundaries, not simulated stage outputs.

---

## Overview
Replace coordinator-simulated specialist execution with real specialist execution semantics. Stages should either invoke actual sub-agents/sessions or make real provider-boundary model calls so lower-level evidence exists for every real stage.

---

## Product Goal

> Make researcher/builder/reviewer/writer/systems-auditor stages real execution units backed by actual sub-agent or provider/model invocation boundaries, so runtime truth and traceability are grounded in real work rather than mostly simulated coordinator-stage outputs.

---

## Problem Statement

> Today the coordinator can advance through stages and write artifacts/runs/events, but those stages are often simulated inside the coordinator loop itself. That means there is no true sub-agent/session or provider-boundary model execution to anchor lower-level truth. We need to replace stage simulation with real execution pathways.

---

## Scope

- Introduce real specialist execution mode for coordinator stages.
- Route specialist stages through actual sub-agent sessions or real provider/model calls.
- Capture true runtime/session/provider evidence for those stages.
- Preserve coordination by Idris while replacing fake stage execution.

---

## Non-Goals (Initial Release)

- Perfect distributed job scheduler.
- Full production multi-host worker farm.
- Replacing OpenClaw’s entire runtime.

---

## Architecture Decision

Every specialist stage must satisfy one of these:
1. **Sub-agent-backed** — a real sub-agent/session is spawned or reused and stage output comes from that worker.
2. **Provider-call-backed** — a direct provider/model invocation occurs for that stage and is logged at the API boundary.

If neither exists, the stage must not be presented as strong runtime truth.

---

## Phase Checklist

### Phase 1 — Execution Model Selection
- [ ] Decide which stages use sub-agents vs direct provider-boundary calls.
- [ ] Document execution-mode policy per role.
- [ ] Define fallback behavior when real execution path is unavailable.

### Phase 2 — Real Stage Invocation
- [ ] Replace simulated researcher execution with real execution path.
- [ ] Replace simulated builder execution with real execution path.
- [ ] Replace simulated reviewer execution with real execution path.
- [ ] Replace simulated writer execution with real execution path.

### Phase 3 — Runtime Truth Capture
- [ ] Capture real session IDs when stages run via sub-agent.
- [ ] Capture real provider/model invocation truth when stages run via direct model call.
- [ ] Ensure task/run/event records point to those real lower-level records.

### Phase 4 — Coordinator Integration
- [ ] Keep Idris as orchestrator ingress and reconciler.
- [ ] Ensure autonomous progression still works with real stage execution.
- [ ] Ensure loopbacks/retries/escalation work with real specialists.

### Phase 5 — UI and Verification
- [ ] Surface real execution proof in task cards and live state.
- [ ] Verify no stage claims strong proof unless the underlying execution was real.
- [ ] Verify “Mara is working” can be answered from actual worker/provider evidence.

---

## Verification Questions
- [ ] Are specialist stages still being simulated inside the coordinator loop?
- [ ] Can each active stage be traced to an actual worker session or provider call?
- [ ] Can the dashboard distinguish simulated, session-backed, and invocation-backed execution truth?
- [ ] Does Idris still coordinate while specialists truly execute?

---

## Success Criteria

- Researcher/builder/reviewer/writer stages are no longer merely coordinator-simulated.
- Every real stage has actual lower-level proof.
- The dashboard can answer “who is really working right now?” with stronger truth.

---

## Implementation Summary

> *(Not yet implemented.)*
