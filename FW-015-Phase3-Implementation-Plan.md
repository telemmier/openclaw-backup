# FW-015 Phase 3: Multi-Role Real Execution Expansion — Implementation Plan

**Date:** 2026-03-25 07:12 a.m. CDT  
**Status:** Planning/Pre-Implementation  
**Objective:** Extend Phase 1 smoke-test proof-of-concept to real multi-role execution (researcher, reviewer, writer, builder, systems-auditor) with coordinator dispatch, result validation, and dashboard integration.

---

## Executive Summary

FW-015 Phase 1 proved that `sessions_spawn` can execute a real child worker (reviewer smoke test) with verifiable session/run metadata. Phase 3 expands this to a complete multi-role orchestration model where the coordinator routes work to real sub-agents instead of simulating stage execution. This plan provides:

1. **Role execution order** (dependency-driven, not sequential)
2. **Per-role handoff/spawn contracts** (input/output schemas, tool restrictions)
3. **Coordinator orchestration changes** (dispatch mechanics, loopback handling)
4. **Truth model updates** (distinguishing real vs. simulated, evidence tracking)
5. **Major risks** (child failure, timeout, split-brain, nested complexity)

---

## 1. Role Execution Order & Dependency Graph

Current coordinator workflow families are:
- `research` → researcher → builder → reviewer → writer
- `build` → builder → reviewer → writer
- `hybrid` → researcher → builder → reviewer → writer
- `infrastructure` → researcher → builder → systems-auditor → reviewer → writer
- `fast-patch` → builder → reviewer → writer

### Phase 3 Execution Model

**Orchestration remains inside Idris (coordinator).** Idris decides role sequence based on workflow family, then dispatches each role as a real spawned sub-agent. No role directly calls another; all handoffs flow through Idris.

```
Coordinator (Idris)
  │
  ├─ Phase: Classify Objective
  │   └─ Determine workflow family
  │
  ├─ Role 1: Real Spawn
  │   └─ sessions_spawn(researcher, inputPacket) → ChildRun-A
  │   └─ Wait for announce
  │   └─ Validate outputPacket
  │   └─ Store runId, sessionKey in task state
  │
  ├─ Role 2: Real Spawn (depends on Role 1 success)
  │   └─ sessions_spawn(builder, inputPacket w/ prior context) → ChildRun-B
  │   └─ Retrieve prior artifacts from task memory
  │   └─ Validate outputPacket
  │
  ├─ Role N: Real Spawn or Loopback
  │   └─ If reviewer fails → loopback to role that created the issue
  │   └─ else continue forward
  │
  └─ Writer: Final synthesis from all prior artifacts
```

### Dependency Rules (Phase 3)

| Workflow | Role Sequence | Condition |
|----------|---------------|-----------|
| research | researcher → builder → reviewer → writer | Sequential; no parallelism |
| build | builder → reviewer → writer | Researcher optional; builder first real role |
| infrastructure | researcher → builder → systems-auditor → reviewer → writer | Systems-auditor replaces second reviewer slot; runs before final review |
| hybrid | researcher → builder → reviewer → writer | Default; all four roles active |
| fast-patch | builder → reviewer → writer | Researcher skipped; high strictness on review |

**Loopback behavior (Phase 3):**
- If reviewer rejects builder output → dispatch builder again with critique
- If reviewer rejects researcher findings → dispatch researcher again with clarifications
- Max loopback depth: `guardrails.maxReviewLoops` (default: 3)

---

## 2. Per-Role Handoff & Spawn Contracts

### Researcher (Lyra)

**Spawn Trigger:** Always first in research/infrastructure/hybrid workflows.

**Input Packet Schema:**
```json
{
  "task_id": "coord-XXXXX",
  "role": "researcher",
  "objective": "Find and summarize [X]",
  "mode": "research|build|hybrid|infrastructure|fast-patch",
  "step_text": "User-readable step description",
  "context": {
    "prior_artifacts": [],
    "latest_decisions": [],
    "open_questions": []
  },
  "constraints": [
    "maxResearchDepth=2",
    "minSourcesRequired=3",
    "allowWebFetch=true"
  ],
  "acceptance_criteria": ["Found [X] with [Y] sources", "Reported uncertainties"],
  "tool_contract": {
    "allowedTools": ["read", "web_search", "web_fetch"],
    "disallowedTools": ["write", "edit", "exec", "sessions_spawn"]
  }
}
```

**Expected Output Packet:**
```json
{
  "status": "pass|fail|uncertain",
  "findings": "...",
  "sources": [{"url": "...", "date_accessed": "...", "relevance": 0.9}],
  "uncertainties": ["...", "..."],
  "recommended_next_step": "...",
  "confidence": 0.75,
  "result": {
    "status": "pass|fail",
    "artifacts_created": 1
  }
}
```

**Validation Rules:**
- `findings` must be non-empty and reasoned
- At least one source per recommendation
- `confidence` in [0, 1]
- If `status="fail"`, reason must be explicit (timeout, not found, unresolvable)

**Child Session Identity:**
- Model: `sonnet` (default) or per-contract override
- Timeout: 180s (research can take time for web operations)
- Max iterations internal to researcher: bounded by packet constraint

---

### Builder (Kael)

**Spawn Trigger:** Follows researcher (or first role in build/fast-patch workflows).

**Input Packet Schema:**
```json
{
  "task_id": "coord-XXXXX",
  "role": "builder",
  "objective": "Implement [X]",
  "mode": "build|hybrid|fast-patch|infrastructure",
  "step_text": "Implementation step",
  "context": {
    "researcher_findings": {...},
    "prior_artifacts": [],
    "latest_decisions": [],
    "file_paths_involved": ["path/to/file1.js", "path/to/file2.md"]
  },
  "constraints": [
    "maxIterations=5",
    "fileChangesMax=10",
    "testCoverageMin=0.8"
  ],
  "acceptance_criteria": [
    "Changes committed and tested",
    "No regressions in [Y] subsystem"
  ],
  "tool_contract": {
    "allowedTools": ["read", "write", "edit", "exec"],
    "disallowedTools": ["sessions_spawn", "web_search"]
  }
}
```

**Expected Output Packet:**
```json
{
  "status": "pass|fail|review-requested",
  "files_modified": ["path/file1.js"],
  "changes_summary": "Added feature X; tests passing",
  "test_results": {
    "passed": 42,
    "failed": 0,
    "skipped": 2
  },
  "confidence": 0.82,
  "issues": ["Minor linter warning in Y"],
  "recommended_next_step": "Ready for review",
  "result": {
    "status": "pass|fail",
    "artifacts_created": 2,
    "linter_clean": false
  }
}
```

**Validation Rules:**
- If `files_modified` non-empty, each must be a valid relative path
- `test_results` totals must be consistent
- `confidence` in [0, 1]
- If `status="fail"`, reason + recommendation required
- No direct write/edit operations to system files or dash config

---

### Reviewer (Mara)

**Spawn Trigger:** Follows builder.

**Input Packet Schema:**
```json
{
  "task_id": "coord-XXXXX",
  "role": "reviewer",
  "objective": "Review [builder/researcher] output for [criteria]",
  "mode": "build|research|hybrid|infrastructure|fast-patch",
  "step_text": "Quality gate review",
  "context": {
    "builder_output": {...},
    "researcher_output": {...},
    "prior_artifacts": [],
    "acceptance_criteria": [
      "Code is maintainable",
      "Assumptions are explicit",
      "Test coverage ≥0.8"
    ]
  },
  "constraints": [
    "reviewStrictness=standard|strict|permissive",
    "mustBlockOn=compilation_error|test_failure|logic_gap",
    "mayBlockOn=style_warning|coverage_gap"
  ],
  "tool_contract": {
    "allowedTools": ["read", "web_search"],
    "disallowedTools": ["write", "edit", "exec", "sessions_spawn"]
  }
}
```

**Expected Output Packet:**
```json
{
  "status": "pass|fail|conditional-pass",
  "issues": [
    {
      "severity": "critical|warning|info",
      "category": "logic|style|coverage|assumptions",
      "description": "...",
      "location": "file.js:42",
      "recommendation": "..."
    }
  ],
  "confidence": 0.9,
  "recommended_next_step": "return-to:builder|return-to:researcher|advance-to:writer",
  "result": {
    "status": "pass|fail",
    "blocker_severity": "critical|none"
  }
}
```

**Validation Rules:**
- `issues[]` non-empty if `status="fail"`
- If `recommended_next_step` contains `return-to:`, target role must exist in current workflow
- `confidence` in [0, 1]
- Severity must be one of the four allowed values

**Special Behavior:** Reviewer is the only role that can route back to a prior role (loopback). If loopback triggered:
- Coordinator resets `workflow_state.stageIndex` to the target role
- Builder/researcher receives both original objective + reviewer critique
- Loopback count incremented; max enforced by `guardrails.maxReviewLoops`

---

### Writer (Soren)

**Spawn Trigger:** Final synthesis stage; follows reviewer (or after all prior stages pass/complete).

**Input Packet Schema:**
```json
{
  "task_id": "coord-XXXXX",
  "role": "writer",
  "objective": "Synthesize [findings/changes] into final narrative",
  "mode": "hybrid|build|research|infrastructure|fast-patch",
  "step_text": "Final synthesis and summary",
  "context": {
    "researcher_output": {...},
    "builder_output": {...},
    "reviewer_output": {...},
    "all_artifacts": [],
    "task_memory": {...}
  },
  "constraints": [
    "outputFormat=markdown|json|structured-text",
    "targetAudience=technical|executive|mixed",
    "maxLength=5000"
  ],
  "acceptance_criteria": [
    "Covers all prior roles' outputs",
    "Clear executive summary",
    "Actionable next steps"
  ],
  "tool_contract": {
    "allowedTools": ["read", "write"],
    "disallowedTools": ["exec", "edit", "sessions_spawn", "web_search"]
  }
}
```

**Expected Output Packet:**
```json
{
  "status": "pass|fail",
  "final_summary": "...",
  "narrative": "Full synthesis document...",
  "artifacts_created": ["path/to/summary.md"],
  "confidence": 0.85,
  "recommended_next_step": "deliver-to-captain|ready-for-handoff",
  "result": {
    "status": "pass|fail",
    "word_count": 1234
  }
}
```

**Validation Rules:**
- `final_summary` must be present and non-empty
- `narrative` must be present
- If `artifacts_created` non-empty, paths must be valid
- `confidence` in [0, 1]
- `word_count` must match actual narrative length ±5%

---

### Systems-Auditor (Viktor)

**Spawn Trigger:** Infrastructure workflows only; runs after builder, before final reviewer (if present).

**Input Packet Schema:**
```json
{
  "task_id": "coord-XXXXX",
  "role": "systems-auditor",
  "objective": "Audit [infrastructure/config/telemetry] changes for safety/compliance",
  "mode": "infrastructure|hybrid",
  "step_text": "Systems safety and operational audit",
  "context": {
    "builder_output": {...},
    "files_involved": ["dashboard/server.js", "package.json"],
    "prior_artifacts": [],
    "audit_scope": ["security", "performance", "operational-truth"]
  },
  "constraints": [
    "auditStrictness=strict",
    "blockOn=security_breach|data_loss_risk",
    "warnOn=performance_degrade|deprecation"
  ],
  "tool_contract": {
    "allowedTools": ["read", "exec", "web_search"],
    "disallowedTools": ["write", "edit", "sessions_spawn"]
  }
}
```

**Expected Output Packet:**
```json
{
  "status": "pass|fail|conditional-pass",
  "audit_findings": [
    {
      "category": "security|performance|operational|data",
      "severity": "critical|warning|info",
      "description": "...",
      "recommendation": "..."
    }
  ],
  "telemetry_impact": "confirmed-improved|unchanged|degraded",
  "confidence": 0.9,
  "recommended_next_step": "pass|block|request-revision",
  "result": {
    "status": "pass|fail",
    "security_cleared": true
  }
}
```

**Validation Rules:**
- If `status="fail"`, at least one critical finding required
- `telemetry_impact` must match audit findings tone
- `confidence` in [0, 1]

---

## 3. Coordinator Orchestration Changes

### Current State (Phase 1/2)

```javascript
// server.js POST /api/coordinator/tasks/:id/run (simplified)
const output = mockRoleOutput(role, row, stepText);  // ← SIMULATED
const validation = validateRoleOutputPacket(role, output);
// Store as coordinator-loop truth
runtimeTruthSource: 'coordinator-loop'
```

### Phase 3 Changes

#### 3.1 Dispatch Mechanics

**New Route:** `POST /api/coordinator/tasks/:id/spawn-role`

```javascript
app.post('/api/coordinator/tasks/:id/spawn-role', async (req, res) => {
  const { id } = req.params;
  const { role, forceWaitMs = 30000 } = req.body;
  
  const rows = await loadCoordinatorTasks();
  const row = rows.find(r => r.id === id || r.task_id === id);
  if (!row) return res.status(404).json({ error: 'Task not found' });
  
  // Validate role is next in workflow
  const stageIdx = row.workflow_state.stageIndex;
  if (row.workflow[stageIdx] !== role) {
    return res.status(409).json({
      error: 'Role mismatch',
      expected: row.workflow[stageIdx],
      requested: role
    });
  }
  
  // Build spawn packet (per role contract)
  const spawnPacket = buildSpawnPacket(row, role);
  
  // Call sessions_spawn
  const { runId, childSessionKey } = await spawnWorker(role, spawnPacket);
  
  // Record pending child
  row.pendingChild = {
    role,
    runId,
    childSessionKey,
    spawnedAt: nowIso,
    waitUntil: new Date(Date.now() + forceWaitMs).toISOString(),
    status: 'spawned'
  };
  
  // Persist immediately
  await saveCoordinatorTasks(rows);
  
  // Wait for announce (non-blocking in production; blocking for testing)
  const resultPromise = waitForAnnounce(childSessionKey, forceWaitMs);
  
  return res.json({
    status: 'spawned',
    runId,
    childSessionKey,
    role,
    spawnedAt: nowIso,
    resultPromise // for testing/sync flows
  });
});
```

#### 3.2 Announce Handler (New)

When a spawned child sub-agent finishes and calls `sessions_yield` or broadcasts completion:

```javascript
// Backend listens for announce events
const ANNOUNCE_TOPIC = 'fw015:role-complete';

app.post('/api/worker/announce-result', async (req, res) => {
  const { childSessionKey, runId, role, outputPacket, runtime } = req.body;
  
  // Find pending child in any coordinator task
  const rows = await loadCoordinatorTasks();
  let row = null;
  for (const r of rows) {
    if (r.pendingChild?.childSessionKey === childSessionKey) {
      row = r;
      break;
    }
  }
  
  if (!row) {
    console.warn(`Announce: orphaned child ${childSessionKey}`);
    return res.status(404).json({ error: 'Pending child not found' });
  }
  
  // Validate output packet
  const validation = validateRoleOutputPacket(role, outputPacket);
  if (!validation.ok) {
    row.pendingChild.status = 'validation-failed';
    row.pendingChild.validationError = validation.errors;
    await saveCoordinatorTasks(rows);
    return res.status(422).json({ error: 'Output validation failed', validation });
  }
  
  // Integrate result into task state
  const nowIso = new Date().toISOString();
  const artifact = {
    id: crypto.randomUUID(),
    role,
    workerRunId: runId,
    workerSessionKey: childSessionKey,
    truthLevel: 'spawned-worker',
    spawnedAt: row.pendingChild.spawnedAt,
    completedAt: nowIso,
    runtime,
    handoff: row.pendingChild.spawnPacket,
    output: outputPacket,
    validation,
    confidence: outputPacket.confidence,
    issues: outputPacket.issues,
    ranAt: nowIso
  };
  
  row.artifacts = (row.artifacts || []);
  row.artifacts.unshift(artifact);
  recordTaskMemory(row, artifact);
  
  // Advance workflow based on result
  const stepEval = nextStageIndex(row, outputPacket.result?.status);
  row.workflow_state.loops++;
  row.workflow_state.stageIndex = stepEval.nextIndex;
  // ... rest of state updates
  
  row.pendingChild = null; // Clear pending
  
  await saveCoordinatorTasks(rows);
  // Emit success event
  pubsub.publish(ANNOUNCE_TOPIC, { taskId: row.task_id, role, status: 'acknowledged' });
  
  return res.json({ ok: true, artifact });
});
```

#### 3.3 Loopback Handler (Modified)

When reviewer requests return-to-X:

```javascript
// In nextStageIndex logic
if (outputPacket.recommended_next_step?.startsWith('return-to:')) {
  const targetRole = outputPacket.recommended_next_step.split(':')[1];
  
  // Validate target exists in workflow history
  const targetStageIdx = row.workflow.indexOf(targetRole);
  if (targetStageIdx === -1) {
    return { complete: false, nextIndex: 0, loopedBack: false, error: 'Invalid target role' };
  }
  
  // Increment loopback counter
  row.reviewLoops = (row.reviewLoops || 0) + 1;
  if (row.reviewLoops > (row.guardrails.maxReviewLoops || 3)) {
    return { complete: false, nextIndex: 0, blocked: true, reason: 'Max review loops exceeded' };
  }
  
  // Return to target stage
  return {
    complete: false,
    nextIndex: targetStageIdx,
    loopedBack: true,
    returnRole: targetRole,
    reviewerCritique: outputPacket.issues
  };
}
```

#### 3.4 Timeout & Cleanup (New)

```javascript
async function detectStalledSpawnedWorkers() {
  const rows = await loadCoordinatorTasks();
  const now = new Date();
  
  for (const row of rows) {
    if (!row.pendingChild) continue;
    
    const waitUntil = new Date(row.pendingChild.waitUntil);
    if (now > waitUntil) {
      // Timeout: treat as child failure
      row.pendingChild.status = 'timeout';
      row.pendingChild.failureReason = 'Announce not received within timeout';
      
      // Optionally escalate or mark task blocked
      row.status = 'waiting-for-worker';
      row.next_step = `Worker ${row.pendingChild.role} timed out; manual review required`;
    }
  }
  
  await saveCoordinatorTasks(rows);
}

setInterval(detectStalledSpawnedWorkers, 10000);
```

---

## 4. Truth Model Updates

### 4.1 Artifact Truth Levels

Every artifact now carries explicit truth-level metadata:

```typescript
type TruthLevel = 
  | 'spawned-worker'      // Real child session completed and announced result
  | 'coordinator-loop'    // Simulated inside coordinator (legacy)
  | 'coordinator-pending' // Awaiting child announce
  | 'validation-failed'   // Child returned invalid packet
  | 'timeout'            // Child did not announce in time
  | 'orphaned';          // Child session lost/not found
```

### 4.2 Artifact Schema Extension

```json
{
  "id": "artifact-uuid",
  "role": "builder",
  
  "truthLevel": "spawned-worker",
  
  "workerRunId": "run-uuid-from-child",
  "workerSessionKey": "agent:main:subagent:xxx",
  "workerSessionId": "session-id-from-child",
  "spawnedAt": "2026-03-25T12:00:00.000Z",
  "completedAt": "2026-03-25T12:05:32.123Z",
  "runtime": {
    "elapsedMs": 332123,
    "iterationsInternal": 2,
    "tokensEstimate": 5420
  },
  
  "handoff": {...},
  "output": {...},
  "validation": {...},
  
  "confidence": 0.85,
  "issues": [],
  "ranAt": "2026-03-25T12:00:00.000Z"
}
```

### 4.3 Dashboard Truth Visibility

**New UI Section:** "Stage Execution Source"

For each stage card:
```
┌─ Reviewer (Mara) ──────────────────────┐
│ Status: ✅ Passed                       │
│ Confidence: 0.9                         │
│ Truth Level: ⊙ Spawned Worker          │
│                                        │
│ Child Run: run-uuid-from-child         │
│ Child Session: agent:main:subagent:xxx │
│ Duration: 5m 32s                       │
│ Runtime: 2 internal iterations         │
│                                        │
│ Issues: [None]                         │
│ Next: Ready for final synthesis        │
└────────────────────────────────────────┘
```

Simulated stage (legacy):
```
┌─ Builder (Kael) [Legacy] ──────────────┐
│ Status: ✅ Passed                       │
│ Confidence: 0.72                        │
│ Truth Level: ⊙ Coordinator Simulated   │
│                                        │
│ ⚠️  This stage was not executed by a   │
│    real sub-agent; it is simulated     │
│    coordinator state.                  │
└────────────────────────────────────────┘
```

### 4.4 Live State Contract

`summarizeLiveOrchestration()` now includes:

```json
{
  "liveOrchestration": {
    "activeTask": {
      "taskId": "coord-123",
      "status": "running",
      "currentStage": "reviewer",
      "currentStageRole": "reviewer",
      "pendingChild": {
        "runId": "run-uuid",
        "sessionKey": "agent:main:subagent:xxx",
        "role": "reviewer",
        "spawnedAt": "2026-03-25T12:00:00.000Z",
        "status": "spawned"
      },
      "latestArtifact": {
        "truthLevel": "spawned-worker",
        "workerRunId": "run-uuid",
        "confidence": 0.9
      }
    }
  }
}
```

---

## 5. Major Risks & Mitigation

| Risk | Impact | Mitigation | Owner |
|------|--------|-----------|-------|
| **Child process crash/exit** | Task hangs indefinitely; no result | Implement timeout (30s default); mark as `timeout` truth level; route to manual review UI | Coordinator |
| **Announce handler never called** | Orphaned child; stalled task | `detectStalledSpawnedWorkers()` cron + cleanup; auto-escalate after N timeouts | Coordinator |
| **Duplicate announces** | Result processed twice; state corruption | Use `childSessionKey` as idempotency key; reject if already processed | Announce handler |
| **Output packet validation failure** | Child claims to pass but packet invalid | Store validation errors separately; mark as `validation-failed` truth level; do NOT advance workflow | Coordinator |
| **Nested loopback loops** | Task loops forever (reviewer→builder→reviewer→...) | Enforce `maxReviewLoops` limit (3 by default); escalate beyond limit | Guardrails |
| **Mixed truth claims** | Dashboard reports false worker activity | Require explicit `truthLevel` on all artifacts; audit tooling to detect `coordinator-loop` mixed with `spawned-worker` | Dashboard/Audit |
| **Session loss after gateway restart** | Pending children become orphans; unclear state | Persist `pendingChild` state; on startup, scan for stale children; attempt re-announce or mark timeout | Persistence |
| **Coordinator packet complexity explosion** | Handoff packets grow unbounded with context | Limit prior artifacts to last 5; summarize old decisions; archive task memory older than 48h | Packet builder |
| **Role contract drift** | Child returns unexpected schema; validation silent-fails | Strict schema validation with explicit error reasons; reject invalid outputs; log/alert | Validation |
| **Too-early real role migration** | Discover Phase 2 integration gaps; production chaos | Keep Phase 1 smoke test isolated; only migrate one role at a time after verified success | Phasing |

---

## 6. Implementation Roadmap (Post Phase 3 Plan)

### Phase 2 Completion (Before Phase 3 Start)
- [ ] Verify Phase 1 smoke test is production-stable
- [ ] Confirm `sessions_spawn` works reliably with 10+ spawns
- [ ] Add announce handler with idempotency
- [ ] Add timeout/cleanup detection

### Phase 3A: Researcher Real Execution
- [x] Implement researcher native child-session helper in workspace code (`spawnResearcherWorkerViaSessionsSpawn`)
- [x] Spawn researcher workers in research/hybrid/infrastructure workflows (workspace code path now attempts native helper first)
- [x] Integrate researcher worker result into task memory/artifacts with distinct native-child truth fields when loaded
- [ ] Test with 5+ real research tasks
- [ ] Dashboard shows researcher worker truth

Progress note (2026-03-25 09:20 p.m. CDT): Added the previously-missing `spawnResearcherWorkerViaSessionsSpawn()` implementation in `dashboard/server.js` and normalized `AbortController` import to `globalThis` so the file can boot under the available Node runtime. Fresh verification task `fw015-p3a-native-1774491535365` completed, but the persisted artifact/transcript still came from the older CLI-style path (`announceStatus:'received'`, `runtimeTruthSource:'spawned-worker'`, transcript command `rw-c453cf73`) rather than the new helper (`child-session-recorded` / `native-child-session`). That means the live dashboard service handling :4040 had not yet loaded the workspace patch during this verification. Phase 3A is therefore code-started but not honestly runtime-verified complete.

### Phase 3B: Builder Real Execution
- [ ] Implement `buildSpawnPacket()` for builder
- [ ] Spawn builder workers (build/hybrid/infrastructure/fast-patch)
- [ ] Test file I/O, exec safety, retry behavior
- [ ] Ensure builder output validation catches linter/test failures
- [ ] Dashboard shows builder worker truth

### Phase 3C: Reviewer Real Execution
- [ ] Implement `buildSpawnPacket()` for reviewer
- [ ] Implement loopback logic (reviewer→builder, reviewer→researcher)
- [ ] Test max-review-loops enforcement
- [ ] Verify reviewer can read builder artifacts and construct critique
- [ ] Dashboard shows reviewer worker truth + loopback history

### Phase 3D: Writer & Systems-Auditor
- [ ] Implement writer spawn + final synthesis
- [ ] Implement systems-auditor spawn for infrastructure workflows
- [ ] Orchestrate correct sequencing per workflow family
- [ ] Full end-to-end task execution with all roles real

### Phase 3E: Operational Hardening
- [ ] Timeout/retry/escalation policies per role
- [ ] Orphaned child cleanup + recovery
- [ ] Dashboard alerts for stalled workers
- [ ] Audit report: "X% of tasks used spawned workers vs. simulated"

---

## 7. Coordinator/Dashboard Integration Checklist

### Coordinator Changes
- [ ] New `POST /api/coordinator/tasks/:id/spawn-role` endpoint
- [ ] New `POST /api/worker/announce-result` endpoint
- [ ] `buildSpawnPacket(task, role)` → packet tailored per role
- [ ] `waitForAnnounce(childSessionKey, timeoutMs)` → promise
- [ ] `detectStalledSpawnedWorkers()` cron job
- [ ] Loopback validation & state management
- [ ] Artifact `truthLevel` tracking
- [ ] Idempotency key management (childSessionKey)

### Dashboard/UI Changes
- [ ] Update stage card: show `truthLevel` badge
- [ ] Update stage card: show `workerRunId`, `workerSessionKey` if spawned
- [ ] Update stage card: show `spawnedAt`, `completedAt`, `runtime` metadata
- [ ] Add "Execution Source" section (spawned vs. simulated)
- [ ] Add worker status indicator (running, timeout, validation-failed, orphaned)
- [ ] Add audit log showing which tasks used real workers
- [ ] Add health check: "Are pending children stale?"

### Data/Persistence Changes
- [ ] Update `agent_runs.json` schema to include `workerRunId`, `workerSessionKey`
- [ ] Update `coordinator_tasks.json` schema to include `pendingChild` state
- [ ] Add `artifact.truthLevel` to all records
- [ ] Ensure backward compatibility (old simulated artifacts still render)

### Logging & Observability
- [ ] Log every spawn event (role, packet size, timestamp)
- [ ] Log every announce event (childSessionKey, result status)
- [ ] Log timeout events (stale children)
- [ ] Dashboard work log records real worker spawns as distinct event type
- [ ] Dispatch log updated to link to `workerRunId` if applicable

---

## 8. Success Criteria (Phase 3 Complete)

1. **Researcher can be spawned** and returns real findings via announce handler.
2. **Builder can be spawned** and real code changes persist with truth metadata.
3. **Reviewer can be spawned** and loopback to builder/researcher works correctly.
4. **Writer can be spawned** and final synthesis reflects all prior roles' real outputs.
5. **Systems-auditor can be spawned** in infrastructure workflows.
6. **Dashboard truthfully reports** which stages used spawned workers vs. simulated.
7. **At least 90% of spawned tasks complete** without timeout/orphaning (operational SLA).
8. **No mixed-truth artifacts** exist (i.e., coordinator-loop and spawned-worker do not appear in same task history without explicit distinction).
9. **All role contracts validated** on output; no silent failures.
10. **Loopback loops bounded** by `maxReviewLoops`; no infinite reviewer cycles.

---

## Appendix: Role Contract Reference

### Quick Lookup

| Role | Allowed Tools | Forbidden | Input Reqs | Output Reqs |
|------|---------------|-----------|-----------|-------------|
| researcher | read, web_* | write, exec | objective, constraints | findings, sources, confidence |
| builder | read, write, edit, exec | sessions_spawn | objective, file_paths | files_modified, test_results, confidence |
| reviewer | read, web_search | exec, write | prior_outputs, criteria | issues[], recommended_next_step, confidence |
| writer | read, write | exec | all_outputs | narrative, final_summary, confidence |
| systems-auditor | read, exec, web_search | write, sessions_spawn | files, scope | audit_findings, confidence, security_cleared |

---

**Plan Owner:** Idris (Coordinator)  
**Last Updated:** 2026-03-25 07:12 a.m. CDT  
**Status:** Ready for Phase 2→Phase 3 Transition Planning
