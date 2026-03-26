# FW-015 Phase 5: Operational Reliability Implementation Plan
**For Real Specialist Sub-Agent Execution**

Created: 2026-03-25 07:14 AM CDT  
Status: Planning Document

---

## Executive Summary

Phase 5 hardens the operational reliability of spawned-worker execution introduced in Phases 1–4. After real specialists are executing through `sessions_spawn`, we need robust timeout/retry/escalation handling, honest tracking of abandoned children after gateway interruptions, and operator visibility into success/failure/stall states.

This plan assumes:
- Phase 1–4 have established real child session execution.
- Coordinator can spawn workers and persist run/session metadata.
- Dashboard shows basic worker linkage and traceability.
- We now need fault tolerance and honest progress reporting.

---

## 1. Timeout Strategy

### Goal
Detect when spawned workers hang, timeout cleanly, and surface the timeout event so operator knows work stalled.

### Implementation

#### Per-role timeout windows
Define timeout limits in coordinator config for each role:
```json
{
  "role_timeouts": {
    "researcher_lyra": 300,    // 5 min for research/analysis
    "reviewer_mara": 120,      // 2 min for review/feedback
    "builder_kai": 600,        // 10 min for code/build
    "writer_kael": 180,        // 3 min for synthesis
    "auditor_viktor": 240      // 4 min for systems audit
  }
}
```

#### Timeout detection in coordinator loop
1. **Launch timestamp**: Record `workerLaunchAt` when `sessions_spawn` is called.
2. **Heartbeat poll**: Every 10–15 seconds, check if child session is still alive via `sessions_list` or explicit session status.
3. **Elapsed check**: If `now - workerLaunchAt > role_timeout`, declare timeout.
4. **Timeout action**: 
   - Mark task as `timed_out` in coordinator records.
   - Log timeout event with role, elapsed time, last known child session key.
   - Do **not** mark stage as complete; escalate (see Section 3).

#### Dashboard signal
- Add `timeoutDetectedAt` and `timeoutElapsedSeconds` fields to task run records.
- Show "⏱️ Timeout detected" in task card with elapsed time.
- Include the timeout event in task history timeline.

---

## 2. Retry Policy

### Goal
Automatically retry failed/timed-out stages with exponential backoff; surface retries so operators see exhaustion.

### Implementation

#### Retry budget per task
```json
{
  "retry_config": {
    "max_retries": 3,
    "backoff_seconds": [5, 15, 45],  // exponential: 5s, then 15s, then 45s before 4th attempt
    "retry_on": ["timeout", "child_error", "announce_failure"]
  }
}
```

#### Coordinator retry loop
1. **Attempt counter**: Track `attemptNumber` (1-indexed) and `retryCount` (0-indexed) per stage.
2. **On failure**: Check if `retryCount < max_retries`.
3. **If retrying**:
   - Wait `backoff_seconds[retryCount]`.
   - Increment `retryCount`.
   - Re-spawn worker with same task packet.
   - Record retry event in task history: `{ type: "retry", attemptNumber, reason, waitedSeconds }`.
4. **If exhausted** (all retries failed): Escalate to next phase (Section 3).

#### Retry visibility
- Task run record includes `attemptNumber`, `retryCount`, `nextRetryAt` (if waiting).
- Task history shows each retry with elapsed time and failure reason.
- Dashboard shows "⚠️ Retry 2 of 3: waiting 15s before next attempt" in task card.

---

## 3. Escalation Rules

### Goal
When retries exhaust or critical errors occur, escalate to human/supervisor without silent failure.

### Implementation

#### Escalation conditions
Escalate when:
1. **Retries exhausted**: `retryCount >= max_retries` after latest failure.
2. **Critical error in child**: Child returns `error.severity: "fatal"`.
3. **Gateway interrupt**: Child was active but become unreachable (Section 4).
4. **Stuck in loop**: Same stage attempted >5 times in <30 minutes (cascade loop detection).

#### Escalation action
1. **Mark task as blocked**: Set `status: "blocked"` and `blockedReason: "escalation_required"`.
2. **Log escalation event**: Record in coordinator records and dashboard.
   - `escalatedAt`: timestamp
   - `escalationReason`: clear string (e.g., "retry exhaustion after 3 attempts")
   - `escalatedToRole`: if available (e.g., escalate researcher -> supervisor/Idris)
   - `escalationHint`: brief actionable suggestion (e.g., "retry with stricter prompting" or "needs manual input")
3. **Operator notification**:
   - Task card shows "🔴 Blocked: Escalation required" with reason and suggestion.
   - Add to dashboard escalation queue / alerts panel.
   - Coordinator status shows blocked task with escalation link.
4. **Wait for operator**: Human can manually resume, adjust config, or abandon the task.

#### Multi-level escalation (future)
- First escalation: Try with a different specialist role (e.g., researcher failure → supervisor escalation).
- Second escalation: Surface to coordinator (Idris) for decision.
- Final escalation: Surface to human (Zak) with full context and recommendation.

---

## 4. Stale Record Reconciliation

### Goal
After gateway restart or unexpected interruption, detect and reconcile abandoned children so the system knows which workers are truly dead vs. just unreachable.

### Implementation

#### Stale detection on gateway restart
1. **Gateway comes back online**: Orchestration layer polls `sessions_list`.
2. **Iterate active task records**: For each task with `status: "running"` and `workerSessionKey` set:
   - Query: `sessions_list | grep workerSessionKey`
   - If found: Worker is alive (even if silent).
   - If not found: Worker is dead or orphaned.
3. **Record reconciliation result**:
   - `reconciliation_pass_at`: timestamp
   - `staleRecords`: array of orphaned task runs with proof that child session is gone.

#### Handling stale records
For each stale record:
1. **Mark as stale**: Set `status: "stale"`, `staleDetectedAt`, `likelyAbandonedAt` (inferred from last heartbeat).
2. **Check completion status**:
   - If child returned announce result before disappearance: Treat as complete (check persisted result).
   - If no result: Treat as incomplete/lost.
3. **Route**:
   - **Incomplete + can retry**: Move to retry queue (Section 2).
   - **Incomplete + retries exhausted**: Escalate (Section 3).
   - **Complete**: Mark task complete if result is valid; log reconciliation.
4. **Record recovery**:
   - Write to `dashboard/data/fw015_stale_reconciliation.json`:
     ```json
     {
       "reconciliation_pass": "2026-03-25T07:30:00Z",
       "gateway_downtime_seconds": 120,
       "total_active_tasks": 5,
       "stale_records": [
         {
           "taskId": "task_xyzabc",
           "childSessionKey": "worker_sess_123",
           "lastKnownStatusAt": "2026-03-25T07:28:00Z",
           "outcome": "incomplete_retrying",
           "nextRetryAt": "2026-03-25T07:31:00Z"
         }
       ],
       "recovery_actions_taken": 3
     }
     ```

#### Operator visibility
- Dashboard shows reconciliation pass results: "✅ Reconciliation complete: 5 tasks checked, 1 stale detected, 1 recovered."
- Stale tasks appear in task history with "⚠️ Stale reconciliation: worker unreachable, likely abandoned at <time>."

---

## 5. Operator Visibility

### Goal
Dashboard surfaces reliable, honest reporting of worker state so Zak can see what's actually happening without guessing.

### Implementation

#### Per-task runtime state display
Each task card shows:
```
Task: Research Crew Documentation
Status: ⏳ Running (Attempt 2 of 3)
Specialist: Lyra (Researcher)
Worker Session: worker_sess_abc123 [Active]
Launched: 07:14 AM CDT (2m 30s elapsed)
Timeout window: 5m 00s remaining

Last progress: 07:14 AM CDT (Analyzing crew roles)
```

#### Task history / timeline
Chronological log in task card:
```
07:14 AM — 🚀 Launched (Attempt 1)
07:18 AM — ⏱️ Timeout detected (exceeded 5m window)
07:18 AM — ⟳ Retry 1 of 3 (waiting 5s)
07:18 AM — 🚀 Launched (Attempt 2)
07:20 AM — ✅ Complete (received result)
```

#### Coordinator status / monitoring panel
Top-level orchestration view shows:
```
Coordinator: Idris (Active monitoring)
Last refresh: 07:14 AM CDT

Active tasks:
├─ task_abc (Research) — Running, 2m 30s, Attempt 2/3, Worker active
├─ task_def (Review) — Blocked, Escalation required, Retries exhausted
└─ task_ghi (Build) — Waiting (next retry in 15s)

Escalations:
├─ task_def — Retry exhaustion (Research failed 3x)
└─ (no other blockers)
```

#### Dashboard alerts panel
New alerts section shows:
- **🔴 Escalations**: Tasks requiring intervention (reason + suggestion).
- **⏱️ Timeouts**: Recently detected timeouts.
- **⚠️ Stale recoveries**: Results of reconciliation passes.

#### Operational truth declaration
Near each task/worker, explicitly state the evidence level:
- ✅ **Active evidence**: Child session is alive (confirmed by `sessions_list`).
- ⚠️ **Stale evidence**: Child was active, now unreachable (reconciliation).
- ❓ **Inferred**: Task marked running but no live confirmation.

#### Coordinator debug view (for Zak or ops)
Optionally expose low-level details:
- Raw task run record (JSON).
- Child session key and session info.
- Full retry history and backoff state.
- Gateway status and last sync timestamp.

#### Work log entries
Every state change is recorded in dashboard work log:
- "Timeout detected: task_abc (Attempt 1) after 5m 02s"
- "Retry scheduled: task_abc → Attempt 2 (wait 5s, backoff 0)"
- "Escalation required: task_def (retries exhausted after 3 attempts)"
- "Stale reconciliation pass: 5 tasks checked, 1 recovered"

---

## Integration Points

### Data model additions (coordinator_tasks.json / agent_runs.json)
```json
{
  "taskId": "task_abc",
  "workerSessionKey": "worker_sess_123",
  "workerLaunchAt": "2026-03-25T07:14:00Z",
  "timeoutWindowSeconds": 300,
  "timeoutDetectedAt": null,
  
  "attemptNumber": 1,
  "retryCount": 0,
  "retryBackoffSeconds": [5, 15, 45],
  "nextRetryAt": null,
  
  "escalationReason": null,
  "escalatedAt": null,
  "escalationHint": null,
  
  "staleDetectedAt": null,
  "likelyAbandonedAt": null,
  
  "timeline": [
    { "type": "launch", "at": "...", "role": "researcher", "sessionKey": "..." },
    { "type": "timeout", "at": "...", "elapsedSeconds": 302 },
    { "type": "retry", "at": "...", "attemptNumber": 2, "waitSeconds": 5 }
  ]
}
```

### Server-side coordinator changes
1. **Timeout detection loop**: Add 10–15s heartbeat polling.
2. **Retry scheduler**: Implement exponential backoff and re-spawn logic.
3. **Escalation handler**: Route blocked tasks appropriately.
4. **Reconciliation pass**: Run on gateway restart or manual trigger.
5. **Event recording**: Append timeline events to task records.

### Dashboard UI changes
1. **Task card redesign**: Show status + timeline + escalation hints.
2. **Alerts panel**: New section for active escalations and timeouts.
3. **Coordinator status**: Update live monitoring display.
4. **Work log**: Ensure every state change is logged.

### Verification checklist
- [ ] Timeouts are detected within 1 retry window (~15s).
- [ ] Retries obey backoff delays and do not hammer failed stages.
- [ ] Escalations block further retry and surface to operator.
- [ ] Stale reconciliation detects orphaned children after gateway restart.
- [ ] Dashboard honestly reports active vs. stale evidence.
- [ ] No silent failures: every timeout/escalation is visible and actionable.
- [ ] Work log captures all state transitions.

---

## Success Criteria

1. **Timeout robustness**: Operators can set role-specific timeouts; timeouts are reliably detected; timeout events are visible in task history.
2. **Retry resilience**: Exponential backoff prevents cascade failures; retries are bounded; exhaustion triggers escalation.
3. **Escalation clarity**: Blocked tasks show reason and suggestion; escalations are categorized and actionable.
4. **Stale reconciliation**: After gateway restart, the system finds and recovers orphaned children; recovery results are logged.
5. **Honest visibility**: Dashboard never claims a worker is active without live evidence; all state transitions are logged.
6. **Operational trust**: Zak looks at the dashboard and knows exactly which workers are running, which are retrying, and which need attention.

---

## Estimated Implementation Effort

- **Timeout + retry logic**: 6–8h (coordinator loop + backoff scheduler)
- **Escalation handling**: 4–6h (route logic + blocking state)
- **Stale reconciliation**: 4–6h (gateway restart hook + orphan detection)
- **Dashboard UI + visibility**: 8–10h (card redesign, alerts, timeline, work log integration)
- **Verification + testing**: 4–6h (spot-check retries, simulate timeouts, gateway restart scenario)

**Total: ~30–42 hours** (assuming Phase 1–4 are complete).

---

## Open Questions & Risks

1. **Announce timeout**: What if a worker completes but announce fails? (See stale reconciliation as fallback.)
2. **Nested escalation**: Do we escalate to Viktor, then to Idris, then to Zak? (Start with Idris only; iterate.)
3. **Gateway restart frequency**: How often should reconciliation pass run? (On restart + optionally on a 1h cron heartbeat.)
4. **Retry limits**: Should different roles have different max retries? (Yes; make it config.)
5. **Multi-region**: This plan assumes single-host; distributed scenarios require session tracking across nodes. (Out of scope for Phase 5.)

---

## Next Steps

1. **Finalize timeout windows** with Zak based on expected role execution times.
2. **Implement coordinator timeout detection** loop and escalation routing.
3. **Add retry + backoff scheduler** to coordinator.
4. **Implement stale reconciliation** on gateway restart.
5. **Redesign task card UI** to show timeline + escalation hints.
6. **Add alerts panel** and work log integration.
7. **Run verification checklist** against live coordinator + dashboard.
8. **Document in OPENCLAW_INFRASTRUCTURE.md** once stable.
