Last Updated: 2026-03-25 09:35 AM CDT
Created: 2026-03-25 09:35 AM CDT
# Idris Operator Intent Library (Incomplete)

## Implementation Tracking Instructions
- This file is the source of truth for implementation status.
- Update checklist items as work lands.
- Do not mark complete until Idris can reliably interpret operator-style requests and route them into the right orchestration/future-work/dashboard actions without requiring dashboard-first manual control.

---

## Overview
Define a durable operator-intent library for Idris so Zak can issue natural-language operational requests like “Idris, implement X,” “Idris, verify Y,” or “continue FW-015,” and the system can reliably translate them into coordinator tasks, verification tasks, future-work capture, or direct execution pathways.

---

## Product Goal

> Make natural-language operator requests the primary control surface for Idris, with the dashboard acting as observability/control-plane output rather than the place Zak has to manually initiate work.

---

## Problem Statement

> Right now many actions still require dashboard-side initiation or ad hoc interpretation. Zak should be able to speak to Idris naturally and have those requests correctly mapped into coordinator workflows, future-work capture, verification tasks, or status/continuation actions. Without an explicit intent library, the system risks ambiguity, inconsistency, and too much manual dashboard interaction.

---

## Scope

- Define operator intent categories for Idris.
- Specify natural-language trigger patterns and ambiguity rules.
- Map each intent category to a concrete backend/control-plane action.
- Support task creation, continuation, verification, FW capture, and role-targeted requests.
- Document defaults so Idris can act without unnecessary clarification.

---

## Non-Goals (Initial Release)

- Full free-form autonomous command interpretation without guardrails.
- Voice/audio execution layer.
- Complex multi-user/operator permission systems.
- Replacing all dashboard controls immediately.

---

## Core Design Decisions

1. **Natural language is the primary operator interface.** Dashboard is secondary/control-plane visibility.
2. **Intent must map to action classes.** Requests are not just text; they route to task creation, verification, continuation, FW capture, etc.
3. **Defaults reduce friction.** Idris should not ask needless clarification when intent is sufficiently clear.
4. **Ambiguity must be explicit.** If multiple action classes fit, the library should define disambiguation or fallback questioning.
5. **Operator phrases should be durable.** The same requests should continue to mean the same thing over time.

---

## Intent Categories

### 1. Create/Implement Work
Examples:
- “Idris, implement X”
- “Idris, build Y”
- “Idris, work on FW-015”
Action:
- Create or attach to coordinator task
- Select workflow family / preferred role bias
- Start orchestration and reflect in dashboard

### 2. Research / Investigate
Examples:
- “Idris, research X”
- “Idris, investigate Y”
Action:
- Researcher-first task
- Evidence-gathering / analysis workflow

### 3. Verify / QA / Review
Examples:
- “Idris, verify this”
- “Idris, QA FW-015”
- “Idris, review the latest work”
Action:
- Reviewer/verification task
- Validation, gap finding, proof check

### 4. Continue / Resume Existing Work
Examples:
- “continue FW-015”
- “keep going on that”
- “resume the current stream”
Action:
- Reattach to latest relevant active coordinator task or Future Work item

### 5. Future Work Capture
Examples:
- “later we should…”
- “in the future add…”
- “I want a feature where…”
Action:
- Create Future Work guide + ledger entry instead of immediate execution

### 6. Role-Directed Requests
Examples:
- “Idris, have Mara review this”
- “Idris, ask Lyra to research it”
Action:
- Task with preferred starting role / execution bias

---

## Phase Checklist

### Phase 1 — Intent Taxonomy
- [ ] Define supported operator intent classes.
- [ ] Define trigger phrases and canonical examples.
- [ ] Define ambiguity and fallback rules.

### Phase 2 — Action Mapping
- [ ] Map each intent class to concrete coordinator/FW/dashboard actions.
- [ ] Define defaults for workflow family, role bias, and task creation behavior.
- [ ] Define continuation/attachment rules for existing work streams.

### Phase 3 — Runtime Integration
- [ ] Implement parsing/routing path in main-agent behavior.
- [ ] Ensure requests like “Idris, implement X” create real coordinator tasks automatically.
- [ ] Ensure verification and FW-capture intents route correctly without dashboard clicks.

### Phase 4 — Observability and UX
- [ ] Surface operator-intent classification in dashboard/work log/dispatch where useful.
- [ ] Make it clear what Idris decided a request meant.
- [ ] Add safe correction path when Idris classifies intent incorrectly.

### Phase 5 — Hardening
- [ ] Add tests/examples for edge cases and ambiguous phrasing.
- [ ] Verify durable behavior across common operator requests.
- [ ] Document the stable operator command vocabulary.

---

## Key Questions
- When does “implement” create a new task vs attach to existing work?
- How should “continue” resolve when multiple active items exist?
- How much natural variation should map to the same intent?
- When should Idris ask a follow-up instead of choosing a default?
- How do we expose inferred intent so Zak can trust or correct it?

---

## Success Criteria

- Zak can trigger coordinator work, verification work, and FW capture through natural language.
- Idris consistently maps common operator phrases into correct action classes.
- Dashboard becomes a reflection/control-plane surface, not the required initiation surface.
- Ambiguous requests are handled predictably and transparently.

---

## Implementation Summary

> *(Not yet implemented.)*
