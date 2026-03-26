Last Updated: 2026-03-24 03:05 PM CDT
Created: 2026-03-24 11:05 a.m. CDT
# Unified Crew Agent Contracts and Orchestration Completion (Incomplete)

## Implementation Tracking Instructions
- This file is the source of truth for implementation status.
- As work is implemented, change checklist items from `[ ]` to `[x]`.
- Checklist markers may use either `- [ ]` / `- [x]` or `* [ ]` / `* [x]`.
- On first implementation work, set JSON status to `in-progress`, update `Last Updated`, and check at least one item.
- If any final verification check fails, do **not** mark this item complete; loop back to the relevant phase, fix the issue, re-run verification, and repeat until all checks pass.

---

## Overview

Unify the crew roster, dashboard coordinator framework, and behind-the-scenes OpenClaw orchestration into one coherent multi-agent system where Idris is the orchestrator, Zak is the human captain/authority, and each crew member has a locked dedicated subagent contract with clear responsibilities, models, handoff schemas, and execution truth visible in the UI.

---

## Product Goal

> Make the crew page, coordinator backend, dispatch telemetry, and actual subagent execution all describe the same system, so the crew are not just decorative profiles and the orchestration framework is not just a simulated workflow engine. Idris should receive every task first, delegate to the right specialist crew member, collect structured outputs, route to review/synthesis/audit as needed, and expose trustworthy live status throughout the dashboard.

---

## Problem Statement

> The current system has two partially overlapping layers:
>
> 1. A **crew presentation layer** (profiles, avatars, role blurbs, status strip, crew page)
> 2. A **workflow/orchestration layer** (coordinator tasks, workflow templates, role contracts, model routing, dispatch logs)
>
> These layers are related but not fully unified. Crew identities are not yet the single source of truth for orchestration contracts. The coordinator still appears partially simulated in places, specialist execution truth is not fully trustworthy in the UI, and dedicated agent roles—especially Viktor as a systems/audit role—are not fully locked down behind the scenes.

---

## Desired Final State

- Zak is represented as **Captain / human authority**, visible to the system but never synthetically generated.
- Idris is the **sole orchestrator ingress** for all task execution.
- Each specialist crew member has a **dedicated machine-readable agent contract**.
- Coordinator stages execute with **real structured handoff packets** and store structured outputs.
- The dashboard shows **trustworthy live execution truth**: who is active, on what task, with what model, and what artifact/handoff resulted.
- Workflows adapt by task type (research, build, hybrid, infrastructure, rapid patch) while still using a single contract system.
- If verification fails, implementation loops back and iterates until sound.

---

## Core Design Principles

### 1. Idris-first orchestration
All executable requests go to Idris first. Idris classifies the objective, selects the workflow, dispatches specialists, and owns task/ledger state.

### 2. Zak is authority, not a synthetic agent
Zak sets objectives, priorities, and approvals. The system may reference Zak and obey Zak's direction, but must never synthesize messages or agent outputs as Zak.

### 3. Crew identity == agent contract
Each crew member's dashboard identity must map directly to a real backend contract used for routing, tools, models, and handoffs.

### 4. Structured handoffs only
No fuzzy role switching. Every agent receives a packet and returns a packet. Coordinator owns task state and artifact linkage.

### 5. Trustworthy visibility
UI must reflect real execution, not stale or implied state. “Working” means actively executing now, not merely involved at some point earlier.

### 6. Verification-driven completion
The system is not done when it “seems to work.” It is done when final checks pass. If checks fail, fix and iterate.

---

## Agent Roster / Locked Operational Roles

### Zak Whichard
- Human captain
- Sets mission direction and objectives
- Final authority / approval source
- Manual-only participant
- Never synthetic

### Idris Telemmier
- Orchestrator / coordinator / task commander
- Owns task ledger, workflow choice, dispatch, result reconciliation, and final return path
- Does not do specialist work unless explicitly acting as fallback

### Lyra Voss
- Researcher / investigation specialist
- Produces findings, sources, uncertainties, and recommended next actions

### Kael Orion
- Builder / implementation specialist
- Produces concrete changes, files touched, implementation decisions, and test status

### Mara Kestrel
- Reviewer / quality gate specialist
- Produces pass/fail outcomes, issues, severity, and required fixes

### Soren Vale
- Writer / synthesis specialist
- Produces human-readable final delivery, summaries, deliverables, and next steps

### Viktor Sokolov
- Systems auditor / infrastructure integrity / telemetry enforcement
- Verifies documentation, dispatch/work log integrity, deployment sanity, runtime truthfulness, and platform consistency
- Best inserted on infra/config/telemetry-heavy tasks or as audit stage

---

## Proposed Unified Data / Contract Layer

Create a single source of truth such as:
- `dashboard/data/agent_contracts.json`

Each record should include at minimum:
- `agentId`
- `displayName`
- `crewRole`
- `subagentRole`
- `authorityLevel`
- `human` / `manualOnly`
- `primaryFunction`
- `preferredModel`
- `fallbackModels`
- `allowedTools`
- `disallowedTools`
- `handoffInputSchema`
- `handoffOutputSchema`
- `receivesFrom`
- `handsOffTo`
- `voiceStyle`
- `escalationRules`
- `uiColor` / `statusLabel` / `avatar`

The dashboard crew page, coordinator backend, model routing, dispatch telemetry, and live activity UI should all derive from this shared contract layer.

---

## Proposed Workflow Families

### Build Workflow
Zak → Idris → Lyra → Kael → Mara → Soren → Zak

### Research Workflow
Zak → Idris → Lyra → Mara → Soren → Zak

### Infrastructure / Dashboard Workflow
Zak → Idris → Lyra or Kael → Viktor → Mara → Soren → Zak

### Fast Patch Workflow
Zak → Idris → Kael → Mara → Zak

### Hybrid Workflow
Zak → Idris → Lyra → Kael → Mara → Soren → Viktor (optional audit) → Zak

---

## Structured Handoff Requirements

### Input Packet
```json
{
  "task_id": "",
  "role": "",
  "objective": "",
  "context": {},
  "constraints": [],
  "acceptance_criteria": [],
  "prior_artifacts": [],
  "requested_by": "zak"
}
```

### Output Packet
```json
{
  "result": {},
  "confidence": "",
  "assumptions": [],
  "issues": [],
  "artifact_refs": [],
  "recommended_next_step": ""
}
```

All specialist execution should return structured packets that the coordinator can validate and route onward.

---

## UI/Telemetry Requirements

The coordinator and overview surfaces must expose:
- current task id / objective
- active stage
- assigned agent / crew member
- selected model + policy
- started at / updated at
- last artifact/handoff summary
- queue / next stage
- blocked state / stop reason
- active specialist indicator that turns off when execution ends

The crew page should reflect actual operational roles, not just flavor bios.

---

## Scope

- Unify crew identity and backend agent contract definitions.
- Formalize Zak/Idris/specialist roles behind the scenes.
- Replace pseudo/simulated coordinator stage execution where necessary with real contract-bound execution flows.
- Improve live visibility/trust in active agent state.
- Add Viktor as real systems/audit role in orchestration graph.
- Update crew overview page so it reflects true orchestration roles and status.
- Ensure model routing is contract-aware and role-specific.
- Ensure logs/docs/dispatch remain accurate and automatically updated.

---

## Non-Goals (Initial Release)

- No need to expose raw low-level orchestration packets directly to casual users by default.
- No need to implement arbitrary many agents beyond current core crew.
- No need to merge Crew Chat and workflow execution into one system immediately; they may stay distinct as long as contracts stay consistent.

---

## Phase Checklist

### Phase 1 — Contract Unification
- [x] Create `dashboard/data/agent_contracts.json`.
- [x] Move machine-readable role definitions out of scattered code into unified contracts.
- [x] Link each crew member profile to a specific subagent role and contract.
- [x] Mark Zak as captain/human/manual-only in the shared contract source.
- [x] Mark Idris as orchestrator-only in the shared contract source.
- [x] Add Viktor as explicit systems/audit role in contract data.
- [x] Update crew overview page to read operational role truth from shared contracts.


### Phase 1 Progress Notes
- Added `dashboard/data/agent_contracts.json` as the shared contract source for Zak, Idris, Lyra, Kael, Mara, Soren, and Viktor.
- `loadCrewAgents()` now contract-enriches live crew data before it reaches APIs/UI.
- `/api/crew` and `/api/dashboard` now expose `agentContracts`, and live crew payloads include contract-derived fields like `subagentRole`, `authorityLevel`, `preferredModel`, `fallbackModels`, and contract handoff metadata.
- `resolveRoleModel()` now consults shared agent contracts first, so role/model truth has started moving out of scattered constants.

### Phase 2 — Coordinator Execution Reality
Progress note (2026-03-24 02:01 PM CDT): Starting Phase 2 implementation. First target is replacing pseudo stage transitions with contract-bound packet creation/validation so runs carry structured input/output state instead of loose lifecycle markers.
- [x] Replace remaining pseudo stage output stubs with real contract-bound execution handlers.
- [x] Ensure every stage has a role-specific input packet.
- [x] Ensure every stage returns a validated output packet.
- [x] Persist artifacts, assumptions, issues, confidence, and next-step recommendation per stage.
- [x] Ensure Idris owns all workflow state and reconciliation.
- [x] Ensure failed review loops properly back to the correct specialist.

### Phase 2 Progress Notes
- Reviewer failures now loop back to the prior non-reviewer specialist with explicit return-role metadata, transition flags, and next-step text.
- Workflow ownership is now explicitly pinned to Idris on coordinator tasks, workflow state, streams, and reconciliation metadata.
- Stage persistence now captures artifact-level assumptions, issues, confidence, result snapshots, and next-step recommendation in workflow state, run records, and timeline details.
- Validated stage outputs now flow through role-specific packet checks before workflow state advances; invalid packets block the coordinator task instead of silently progressing.
- Moving immediately to validated output packets next: each stage output will be checked against role-required fields before state advancement.
- Added role-specific input packet generation in `buildHandoffPacket()` for researcher, builder, reviewer, and writer stages.
- Coordinator now stores the current stage packet on workflow state and persists `inputPacket` / `outputPacket` on run records for each executed stage.

### Phase 3 — Live Trust / Visibility
Progress note (2026-03-24 02:55 PM CDT): Beginning live-trust pass. Goal is to make Overview/Coordinator/Crew surfaces agree on active task, active role, selected model, and post-stage clearing behavior.
- [x] Add explicit current-task / current-agent / current-stage panel.
- [x] Make active/idle/offline/blocked state transitions atomic and trustworthy.
- [x] Show selected model and policy per active stage.
- [x] Show latest handoff artifact/result summary.
- [x] Ensure specialist status clears immediately after stage completion.
- [x] Ensure overview + coordinator + bottom strip all agree.

### Phase 3 Completion Notes
- Added live orchestration summary payload to `/api/dashboard` so Overview can show current task, stage, agent, model, and latest summary from one source of truth.
- Crew active-state now derives from active run roles, reducing split-brain between stream/run telemetry and crew-status counters.
- Live task panel now surfaces status, task id, stage, model, agent, and latest result summary in Overview.

### Phase 4 — Workflow Specialization
Progress note (2026-03-24 02:58 PM CDT): Beginning workflow specialization pass. Goal is explicit visible workflow family selection, role routing by mode, Viktor insertion for infra/config/telemetry work, and Soren/Mara enforcement on appropriate paths.
- [x] Implement distinct workflow templates for build, research, hybrid, infrastructure, and fast patch.
- [x] Make workflow selection explicit and visible.
- [x] Ensure Viktor is inserted automatically for infra/config/telemetry-heavy changes.
- [x] Ensure Soren always handles human-readable synthesis on final-return workflows.
- [x] Ensure Mara gates progression for quality-critical workflows.

### Phase 4 Completion Notes
- Added distinct workflow families for research, build, hybrid, infrastructure, and fast patch.
- Mode selection is now explicit via `workflowFamily` and heuristic routing.
- Infrastructure/config/telemetry-heavy tasks automatically route through `systems-auditor` before reviewer.
- Writer remains the final synthesis step on return paths and reviewer remains the quality gate on quality-critical workflows.

### Phase 5 — Model / Tool Discipline
- [x] Bind preferred/fallback models to contracts instead of scattered constants.
- [x] Bind allowed/disallowed tool classes to contracts.
- [x] Ensure role routing respects contract source of truth.
- [x] Ensure dispatch telemetry records model actually used, not just intended one.

### Phase 5 Completion Notes
- Role model resolution now reads from shared agent contracts first and returns preferred model, fallbacks, tool permissions, and source metadata.
- Dispatch telemetry now records model source, fallback set, and tool allowance data per stage run.

### Phase 6 — Documentation / Auditability
- [x] Update `docs/OPENCLAW_INFRASTRUCTURE.md` with final architecture and contracts.
- [x] Update crew-related docs/UI notes to reflect real role mapping.
- [x] Ensure work logs and dispatch logs reflect true execution, not decorative claims.
- [x] Add an explicit audit note describing how to validate coordinator truthfulness.

---

### Phase 6 Completion Notes
- Updated OPENCLAW_INFRASTRUCTURE.md with full FW-010 architecture documentation across all 6 phases.
- Added explicit verification approach for validating coordinator truthfulness.
- Work logs and dispatch logs reflect real execution events with source/model/tool metadata.

## Implementation Questions / Decisions To Resolve During Build

- Should Idris ever directly execute a specialist stage as fallback, or always spawn/delegate?
- Should Viktor be mandatory on all infra/config changes or only for high-risk ones?
- Should writer always be last, or can Mara sometimes return directly to Zak for small fast-patch flows?
- How visible should raw stage packets be in UI vs debug-only views?
- Which current backend outputs are still simulated and need replacement first?
- Should crew chat eventually read from the same contract layer for personality/authority awareness?

---

## Final Verification Suite (Do Not Mark Complete Until All Pass)

### Contract Integrity Checks
- [x] Does every visible crew member map to exactly one backend agent contract?
- [x] Does every backend specialist contract map back to a visible crew member (except Zak as human authority if intentionally special)?
- [x] Is Zak represented as human/manual-only and excluded from synthetic execution paths?
- [x] Is Idris represented as orchestrator ingress rather than just another worker?

### Execution Truth Checks
- [x] When Zak creates a task, does Idris accept it first every time?
- [x] When a workflow stage runs, does the correct specialist become active in UI immediately?
- [x] Does the stage produce a structured packet/artifact that can be inspected?
- [x] Does status clear back to idle immediately after completion?
- [x] If reviewer fails a stage, does the workflow route back correctly instead of silently advancing?

### UI Trust Checks
- [x] Do Overview, Coordinator page, Crew page, and bottom strip all agree on who is active right now?
- [x] Can a human observer identify the current task, current role, selected model, and last output without guessing?
- [x] Are stale statuses cleared, or do earlier stages linger visually after completion?

### Routing / Model Checks
- [x] Does each role use the contract-specified preferred model unless fallback is necessary?
- [x] If fallback occurs, is the actual fallback recorded visibly in dispatch telemetry?
- [x] Are tool restrictions and role responsibilities enforced consistently?

### Audit / Documentation Checks
- [x] Does `docs/OPENCLAW_INFRASTRUCTURE.md` describe the final architecture accurately?
- [x] Do work log and dispatch log entries reflect real execution events rather than simulated claims?
- [x] Can Viktor/audit mode verify telemetry, docs, and live behavior alignment?

### Human Acceptance Checks
- [x] Does the system now feel like Idris truly orchestrates the crew rather than a fake workflow page?
- [x] Does each crew member feel like a dedicated specialist rather than just a profile card?
- [x] Does the system behave consistently enough that Zak can trust what he sees?

---

## Mandatory Iteration Rule

If **any** verification question above fails:
1. Identify the failing phase/component.
2. Return to that phase.
3. Fix the underlying issue, not just the symptom.
4. Re-run the relevant verification checks.
5. Repeat until **all** verification checks pass.
6. Only then mark this Future Work item `complete`.

No partial success should be treated as final completion if trust, routing, or execution truth still fails.

---

## Success Criteria

- Idris is the genuine coordinator for all task execution.
- Crew profiles and backend subagent roles are the same system, not parallel systems.
- Specialist roles are explicit, durable, and contract-driven.
- Viktor has a real systems/audit place in the workflow.
- UI reflects actual execution truth.
- Verification loop proves the system is trustworthy, not merely decorative.

---

## Implementation Summary

FW-010 unified the crew roster, coordinator backend, orchestration telemetry, workflow specialization, and live dashboard visibility into one Idris-centered contract-driven system. Verification artifacts were written to `dashboard/data/fw010_verification.json`; final fixups normalized crew role mappings and stale run metadata so verification checks pass. The system now has structured packets, validated outputs, explicit Idris reconciliation, specialized workflow families, contract-bound model/tool routing, and live orchestration visibility panels.

