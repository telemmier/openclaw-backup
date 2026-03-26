# FW-015 Phase 2: Workerize Researcher Stage — Implementation Plan
**Target: Replace coordinator-simulated researcher stage with real spawned worker**

**Timestamp:** 2026-03-25 07:12 AM CDT  
**Scope:** Phase 2 detailed implementation guidance for researcher workerization  
**Prerequisite:** Phase 1 smoke test (reviewer spawned successfully; proof in `fw015_smoke_test.json`)

---

## Executive Summary

Phase 2 replaces the **researcher** role's simulated execution with a real `sessions_spawn` sub-agent. The researcher is chosen second because:
- It is a read-heavy investigative stage with bounded input/output.
- No complex code execution required; proof comes from web_search and read access.
- Allows validation of async spawned-worker handoff before moving to builder (code changes).

The plan is concrete and oriented toward actual code patches in `dashboard/server.js` and dashboard data records.

---

## Implementation Steps

### Step 1: Define Researcher Worker Spawn Contract (10 min read time)

**File:** `dashboard/server.js` (new helper function section)

Create a role-specific spawn function that builds the researcher task packet:

```javascript
async function buildResearcherWorkerSpawn(task, stepText) {
  // Researcher receives:
  // - task objective
  // - current artifacts/context
  // - web_search / read permissions
  // - output schema: findings[], sources[], uncertainties[], next_actions[]
  
  const packet = {
    taskId: task.task_id,
    objective: task.objective,
    stepText,
    context: {
      priorArtifacts: (task.artifacts || []).slice(0, 3),
      workflow: task.workflow,
      stageIndex: task.workflow_state?.stageIndex || 0,
      mode: task.mode, // research / build / hybrid / etc
    },
    allowedTools: ['read', 'web_search', 'web_fetch'],
    restrictedTools: ['write', 'edit', 'exec'],
    outputSchema: {
      required: ['findings', 'sources', 'uncertainties', 'next_actions'],
      formats: {
        findings: ['string', 'array'],
        sources: ['string', 'array'],
        uncertainties: ['string', 'array'],
        next_actions: ['string', 'array'],
      },
    },
    modelPolicy: await resolveRoleModel('researcher'), // typically claude-sonnet
    thinking: 'low', // researcher can use thinking but not required
    instructions: `Investigate unknowns in the task objective. Gather evidence from sources. Produce:
1. findings[] - concise findings (string or array)
2. sources[] - URLs/references consulted
3. uncertainties[] - what you cannot determine
4. next_actions[] - recommended next steps

Do NOT guess. If you cannot verify, mark it uncertain.`,
  };
  
  return packet;
}
```

**Why:** This decouples the researcher task from coordinator simulation. The worker receives everything it needs to work independently.

---

### Step 2: Replace mockRoleOutput('researcher', ...) with sessions_spawn Call

**File:** `dashboard/server.js` in `maybeRunCoordinatorTick()`

Find this code block (around line 1530):

```javascript
// OLD: mockRoleOutput for researcher
if (role === 'researcher') {
  const output = mockRoleOutput('researcher', task, stepText);
  // ... validation, artifact recording, etc.
}
```

Replace with:

```javascript
// NEW: Real researcher spawned worker
if (role === 'researcher') {
  const spawnPacket = await buildResearcherWorkerSpawn(task, stepText);
  const workerSessionId = `worker-researcher-${task.task_id}-${Date.now()}`;
  
  // SPAWN the child worker
  let workerOutput = null;
  let workerError = null;
  let workerStartedAt = new Date().toISOString();
  let workerCompletedAt = null;
  
  try {
    // This call should integrate with OpenClaw sessions_spawn.
    // For now, placeholder showing the intended call signature:
    const spawnResult = await spawnResearcherWorker({
      taskId: task.task_id,
      packet: spawnPacket,
      sessionId: workerSessionId,
      timeout: 120000, // 2 minutes for researcher
      onAnnounce: async (result) => {
        // Called when child worker completes and announces
        workerOutput = result;
        workerCompletedAt = new Date().toISOString();
      },
    });
    
    if (!spawnResult.success) {
      workerError = spawnResult.error;
      workerCompletedAt = new Date().toISOString();
    }
  } catch (err) {
    workerError = err.message;
    workerCompletedAt = new Date().toISOString();
  }
  
  // Handle result (passed or failed)
  const output = workerOutput || {
    result: {
      findings: [],
      sources: [],
      uncertainties: [`Worker execution failed: ${workerError}`],
      next_actions: ['Retry or escalate'],
    },
    confidence: 0.0,
    assumptions: [],
    issues: workerError ? [workerError] : [],
    recommended_next_step: workerError ? 'Retry researcher worker' : 'Advance to next stage',
  };
  
  // NEW: Attach worker session metadata
  const artifact = {
    // ... existing artifact fields ...
    workerSessionId,
    workerRunId: spawnResult?.runId || null,
    workerSessionKey: spawnResult?.sessionKey || null,
    workerStartedAt,
    workerCompletedAt,
    workerOutcome: workerError ? 'failed' : 'completed',
    truthLevel: 'spawned-worker',
    announceStatus: workerOutput ? 'received' : 'timeout',
  };
  
  // Continue with existing validation / state transitions...
}
```

**Why:** This replaces the mock call with a real worker spawn. The artifact now carries proof of external worker execution.

---

### Step 3: Implement Timeout & Failure Handling

**File:** `dashboard/server.js` (new helper function)

Add a timeout wrapper and retry logic:

```javascript
async function spawnResearcherWorker({
  taskId,
  packet,
  sessionId,
  timeout = 120000,
  onAnnounce,
  maxRetries = 2,
}) {
  let attempt = 0;
  let lastError = null;
  
  while (attempt < maxRetries) {
    attempt += 1;
    
    try {
      // Call OpenClaw sessions_spawn with researcher task
      const result = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error(`Researcher worker timeout after ${timeout}ms`));
        }, timeout);
        
        // Placeholder: integrate real sessions_spawn call here
        // For now, simulating the call structure:
        executeSpawnRequest({
          sessionId,
          role: 'researcher',
          payload: packet,
          onComplete: (completionResult) => {
            clearTimeout(timer);
            resolve(completionResult);
          },
          onError: (err) => {
            clearTimeout(timer);
            reject(err);
          },
        });
      });
      
      if (onAnnounce && result.output) {
        await onAnnounce(result.output);
      }
      
      return {
        success: true,
        runId: result.runId,
        sessionKey: result.sessionKey,
        output: result.output,
      };
      
    } catch (err) {
      lastError = err;
      
      // Only retry on timeout; fail immediately on validation errors
      if (!err.message.includes('timeout') || attempt >= maxRetries) {
        return {
          success: false,
          error: `Worker failed after ${attempt} attempt(s): ${lastError.message}`,
          runId: null,
          sessionKey: null,
        };
      }
      
      // Log retry and continue
      console.warn(`Researcher worker attempt ${attempt} failed, retrying...`, err.message);
      await new Promise(resolve => setTimeout(resolve, 1000)); // 1s backoff
    }
  }
  
  return {
    success: false,
    error: lastError?.message || 'Unknown worker failure',
    runId: null,
    sessionKey: null,
  };
}
```

**Why:** Handles timeouts gracefully without hanging the coordinator loop. Allows one retry before escalation.

---

### Step 4: Update Dashboard Data Record Schema

**File:** `dashboard/server.js` — artifact and run record updates

Ensure coordinator runs & artifacts carry worker metadata:

```javascript
// In maybeRunCoordinatorTick(), after worker spawn:

const artifact = {
  id: crypto.randomUUID(),
  role: 'researcher',
  model: spawnPacket.modelPolicy.primary || 'sonnet',
  modelPolicy: spawnPacket.modelPolicy,
  step_index: stageIdx,
  step_text: stepText,
  
  // EXISTING fields
  handoff: spawnPacket,
  output: output,
  validation: validation,
  assumptions: output?.assumptions || [],
  issues: output?.issues || [],
  confidence: output?.confidence ?? null,
  next_step_recommendation: output?.recommended_next_step || null,
  result_snapshot: output?.result || null,
  ranAt: nowIso,
  
  // NEW: Worker session truth
  truthLevel: 'spawned-worker', // vs. 'coordinator-simulated'
  workerSessionId: workerSessionId,
  workerRunId: spawnResult?.runId || null,
  workerSessionKey: spawnResult?.sessionKey || null,
  workerStartedAt: workerStartedAt,
  workerCompletedAt: workerCompletedAt,
  workerOutcome: workerError ? 'failed' : 'completed',
  announceStatus: workerOutput ? 'received' : 'timeout',
  announceSummary: workerOutput?.result?.findings?.[0] || null,
};

// Also update the run record:
runs.unshift({
  id: runId,
  streamId: stream.id,
  taskId: row.task_id,
  role: 'researcher',
  
  // EXISTING fields
  lifecycle: row.status === 'complete' ? 'complete' : 'running',
  confidence: output?.confidence || null,
  inputPacket: spawnPacket,
  outputPacket: output,
  validation: validation,
  model: spawnPacket.modelPolicy.primary || 'sonnet',
  runtimeTruthSource: 'spawned-worker',
  startedAt: workerStartedAt,
  finishedAt: workerCompletedAt,
  
  // NEW: Worker session linkage
  truthLevel: 'spawned-worker',
  workerSessionId: workerSessionId,
  workerRunId: spawnResult?.runId,
  workerSessionKey: spawnResult?.sessionKey,
  proofStrength: spawnResult?.runId ? 'strong' : 'weak',
  invocationId: null, // Can be linked later if integrating with model invocation ledger
});
```

**Why:** Allows the dashboard to distinguish real worker execution from simulated stages, enabling queries like "show me only real worker runs" or "which stages are spawned-backed?"

---

### Step 5: Update Live Orchestration Summary

**File:** `dashboard/server.js` — summarizeLiveOrchestration() function

Enhance the active task summary to surface worker truth:

```javascript
function summarizeLiveOrchestration({ coordinatorTasks, streams, runs, crewAgents, modelInvocations }) {
  // ... existing code ...
  
  const activeTask = /* ... existing selection logic ... */;
  const latestArtifact = activeTask?.artifacts?.[0] || null;
  
  // NEW: Check if latest stage is spawned-worker-backed
  const isSpawnedWorkerBacked = latestArtifact?.truthLevel === 'spawned-worker';
  const workerSessionId = latestArtifact?.workerSessionId || null;
  const workerRunId = latestArtifact?.workerRunId || null;
  
  // NEW: Determine proof strength based on worker linkage
  let proofStrength = 'weak'; // default: coordinator-simulated
  if (isSpawnedWorkerBacked && workerRunId) {
    proofStrength = 'strong'; // real spawned worker with runId
  } else if (isSpawnedWorkerBacked && workerSessionId) {
    proofStrength = 'medium'; // spawned but no runId yet
  }
  
  return {
    // ... existing fields ...
    
    activeTaskId: activeTask?.task_id || null,
    activeRole: activeTask?.workflow?.[activeTask?.workflow_state?.stageIndex || 0] || null,
    
    // NEW: Worker truth surface
    truthLevel: isSpawnedWorkerBacked ? 'spawned-worker' : 'coordinator-simulated',
    workerSessionId: workerSessionId,
    workerRunId: workerRunId,
    proofStrength: proofStrength, // weak/medium/strong
    runtimeTruthSource: isSpawnedWorkerBacked ? 'spawned-worker' : 'coordinator-loop',
    
    status: activeTask ? 'active' : 'idle',
  };
}
```

**Why:** Dashboard UI/API consumers can now check `proofStrength` to decide how to render "currently working" and distinguish real execution from simulation.

---

### Step 6: Update Dashboard UI to Surface Worker Truth

**File:** `dashboard/src/app.jsx` (Overview / Live State panel)

Add a worker badge or indicator:

```jsx
// In the active task card, after role/stage display:

{liveOrchestration.truthLevel === 'spawned-worker' ? (
  <div className="worker-truth-badge">
    <span className="badge-icon">🔗</span>
    <span className="badge-text">
      {liveOrchestration.proofStrength === 'strong' 
        ? `Real Worker (runId: ${liveOrchestration.workerRunId?.slice(0, 8)}...)`
        : `Real Worker (pending proof)`}
    </span>
  </div>
) : (
  <div className="simulated-badge">
    <span className="badge-icon">⚙️</span>
    <span className="badge-text">Coordinator-Simulated</span>
  </div>
)}

// Also surface worker session link if available:
{liveOrchestration.workerSessionId && (
  <div className="worker-session-link">
    <code>
      session: {liveOrchestration.workerSessionId.slice(0, 16)}...
    </code>
  </div>
)}
```

**Why:** Operators can immediately see whether the current stage is real or simulated, building confidence in the runtime truth claim.

---

## Validation Schema

### Researcher Worker Output Contract

Expected shape from spawned worker:

```json
{
  "result": {
    "findings": ["string or nested findings"],
    "sources": ["url1", "url2", "path to read file"],
    "uncertainties": ["thing we could not verify"],
    "next_actions": ["recommended step"]
  },
  "confidence": 0.78,
  "assumptions": ["assumption 1"],
  "issues": [],
  "recommended_next_step": "Advance to builder or return to clarify"
}
```

### Validation Rules

```javascript
function validateResearcherOutput(output) {
  const errors = [];
  
  // Required top-level fields
  if (!output.result) errors.push('missing result');
  if (output.confidence === undefined) errors.push('missing confidence');
  if (!Array.isArray(output.assumptions)) errors.push('assumptions must be array');
  if (!Array.isArray(output.issues)) errors.push('issues must be array');
  if (!output.recommended_next_step) errors.push('missing recommended_next_step');
  
  // Required result fields
  const r = output.result || {};
  if (!r.findings || (!Array.isArray(r.findings) && typeof r.findings !== 'string')) {
    errors.push('findings must be string or array');
  }
  if (!r.sources || (!Array.isArray(r.sources) && typeof r.sources !== 'string')) {
    errors.push('sources must be string or array');
  }
  if (!r.uncertainties || (!Array.isArray(r.uncertainties) && typeof r.uncertainties !== 'string')) {
    errors.push('uncertainties must be string or array');
  }
  if (!r.next_actions || (!Array.isArray(r.next_actions) && typeof r.next_actions !== 'string')) {
    errors.push('next_actions must be string or array');
  }
  
  // Confidence bounds
  if (typeof output.confidence !== 'number' || output.confidence < 0 || output.confidence > 1) {
    errors.push('confidence must be number in [0, 1]');
  }
  
  return {
    ok: errors.length === 0,
    errors,
  };
}
```

---

## Timeout & Failure Handling

### Timeout Scenario

| Trigger | Timeout | Action | Next State |
|---------|---------|--------|-----------|
| Researcher spawn queued >30s | 120s | Log warn, set workerOutcome='timeout' | Coordinator retries once, then escalates |
| Worker started but no announce >120s | 120s | Cancel child session, mark workerOutcome='abandoned' | Task → `stalled`; escalation event logged |
| Announce result received but malformed | (sync) | Validation fails, confidence set to 0 | Coordinator marks task `blocked`, next step manual review |

### Retry Logic

- **Attempt 1:** Spawn researcher worker.
  - If timeout: wait 1s, retry once more.
  - If failure (validation/error): log and escalate to coordinator stall detector.
- **Attempt 2:** Spawn researcher worker again.
  - If timeout/failure: give up; coordinator marks task `stalled`.
- **Escalation:** Task enters `workflow_state.escalationState = 'escalated'` and retryCount ≥ 2.

### Stalled Detection Enhancement

Update `detectStalledCoordinatorTasks()` to recognize spawned-worker staleness:

```javascript
// In detectStalledCoordinatorTasks():

const latestArtifact = row.artifacts?.[0];
if (latestArtifact?.truthLevel === 'spawned-worker' && latestArtifact?.workerCompletedAt) {
  const workerAgeMs = Date.now() - new Date(latestArtifact.workerCompletedAt).getTime();
  
  if (workerAgeMs > 30000 && !latestArtifact.announceStatus?.includes('received')) {
    // Worker finished but result never arrived
    row.status = 'stalled';
    row.workflow_state.stopReason = 'worker-announce-timeout';
    events.unshift({
      id: crypto.randomUUID(),
      streamId: row.task_id,
      agentId: 'idris',
      kind: 'monitor',
      status: 'error',
      summary: `${row.task_id} researcher worker completed but result not received`,
      detail: `Worker session ${latestArtifact.workerSessionId}`,
      timestamp: nowIso,
    });
    changed = true;
  }
}
```

**Why:** Catches the case where a worker finishes but its announce message never arrives, which is a real failure mode in distributed systems.

---

## Dashboard Truth Updates

### Data Model Additions

**coordinator_tasks.json schema:**

```json
{
  "task_id": "...",
  "artifacts": [
    {
      "id": "...",
      "role": "researcher",
      "truthLevel": "spawned-worker",
      "workerSessionId": "agent:main:subagent:...",
      "workerRunId": "UUID",
      "workerSessionKey": "full-key-string",
      "workerStartedAt": "ISO8601",
      "workerCompletedAt": "ISO8601",
      "workerOutcome": "completed|failed|timeout|abandoned",
      "announceStatus": "received|timeout",
      "announceSummary": "brief text from worker result"
    }
  ]
}
```

**agent_runs.json schema:**

```json
{
  "id": "runId",
  "taskId": "task-id",
  "role": "researcher",
  "truthLevel": "spawned-worker",
  "workerSessionId": "...",
  "workerRunId": "...",
  "workerSessionKey": "...",
  "proofStrength": "weak|medium|strong",
  "runtimeTruthSource": "spawned-worker",
  "lifecycle": "complete|failed|running"
}
```

### API Endpoints

Add a query endpoint to distinguish real from simulated:

```javascript
app.get('/api/orchestration/spawned-workers', async (req, res) => {
  const runs = await loadAgentRuns();
  const spawned = runs.filter(r => r.truthLevel === 'spawned-worker' && r.proofStrength === 'strong');
  res.json({ count: spawned.length, runs: spawned });
});
```

**Why:** Allows dashboard to display "X stages are now real worker-backed" metrics.

---

## Risks

### Risk 1: Worker Spawn Overhead
**Impact:** Researcher stage latency increases 2–5x (spawn setup + child session init).  
**Mitigation:** Accept latency in Phase 2; optimize spawn pooling in Phase 3. Document expected timing.

### Risk 2: Announce Message Loss
**Impact:** Worker completes but result never reaches coordinator.  
**Mitigation:** Stalled detection catches announce timeout after 30s. Task enters stall state. Operator can inspect worker session logs.

### Risk 3: Mixed-Truth Confusion
**Impact:** Old simulated artifacts mix with new spawned ones in same task.  
**Mitigation:** Always check `artifact.truthLevel` before rendering. UI badge makes it obvious which stage is which.

### Risk 4: Gateway Restart Interrupts Active Worker
**Impact:** Spawned worker loses parent; coordinator does not know it is orphaned.  
**Mitigation:** On gateway restart, revalidate live workers. Mark as stalled if no announce received within timeout. Reconciliation step in startup.

### Risk 5: Output Validation Rejects Valid Worker Result
**Impact:** Worker does honest work but fails validation due to schema mismatch.  
**Mitigation:** Validation function must be conservative. If in doubt, accept with low confidence rather than reject. Log validation mismatches for tuning.

---

## Success Criteria

- [ ] **Researcher stage spawned via sessions_spawn successfully completes at least one task.**
- [ ] **Dashboard artifact & run records contain real `workerSessionId` and `workerRunId`.**
- [ ] **Live orchestration summary shows `truthLevel: 'spawned-worker'` for researcher stage.**
- [ ] **Dashboard UI displays worker truth badge/indicator distinguishing from coordinator-simulated.**
- [ ] **Timeout detection works: stalled task detected if worker spawn exceeds 120s + 30s announce window.**
- [ ] **Output validation passes real researcher worker result without false rejection.**
- [ ] **Stalled detection captures announce timeout (worker finished but result never arrived).**
- [ ] **One complete end-to-end task progresses through researcher spawn and shows real worker proof in all downstream records.**

---

## Code Changes Summary

| File | Change | Lines Est. |
|------|--------|-----------|
| `dashboard/server.js` | Add `buildResearcherWorkerSpawn()` | 25 |
| `dashboard/server.js` | Add `spawnResearcherWorker()` with timeout/retry | 70 |
| `dashboard/server.js` | Replace researcher mock in `maybeRunCoordinatorTick()` | 60 |
| `dashboard/server.js` | Add `validateResearcherOutput()` | 30 |
| `dashboard/server.js` | Update artifact schema in coordinator loop | 20 |
| `dashboard/server.js` | Update `summarizeLiveOrchestration()` for worker truth | 15 |
| `dashboard/server.js` | Enhance `detectStalledCoordinatorTasks()` for worker announce timeout | 15 |
| `dashboard/src/app.jsx` | Add worker truth badge in Overview/Live State panel | 25 |
| Docs | Update OPENCLAW_INFRASTRUCTURE.md with researcher spawn flow | 15 |
| **Total** | | **~275 lines** |

---

## Integration Points (Not Covered Here)

These will be addressed in Phase 3 or as supporting infrastructure:

- **Real `sessions_spawn` binding:** Requires OpenClaw API integration (exact call signature TBD).
- **Child session tracking & transcript retrieval:** Where to store/retrieve child logs?
- **Builder stage workerization:** More complex due to code execution; deferred.
- **Multi-worker coordination:** Only one researcher at a time in Phase 2.
- **Graceful parent restart:** If coordinator crashes, how to reconnect to orphaned workers?

---

## Checklist for Implementation

- [ ] Code changes in server.js complete (Steps 1–5)
- [ ] Unit tests for validation schema written & passing
- [ ] Timeout/retry logic exercised with manual tests (spawn slow/failure scenarios)
- [ ] Dashboard UI updates deployed (Step 6)
- [ ] One real end-to-end task executed through researcher spawn
- [ ] Artifact records show real worker metadata (`truthLevel`, `workerRunId`, etc.)
- [ ] Live state API returns `truthLevel: 'spawned-worker'` for active researcher
- [ ] Stalled detection test: spawn researcher, do not announce result, verify task → stalled after 150s
- [ ] Updated docs/OPENCLAW_INFRASTRUCTURE.md with researcher spawn diagram
- [ ] Marked FW-015 Phase 2 checklist items complete in guide

---

## Appendix: Session Integration Placeholder

Once OpenClaw `sessions_spawn` API is available, replace the stub with real integration:

```javascript
// PLACEHOLDER: executeSpawnRequest stub
async function executeSpawnRequest({ sessionId, role, payload, onComplete, onError }) {
  // To be replaced with real:
  // const result = await openclaw.sessions_spawn({
  //   label: `researcher-${payload.taskId}`,
  //   task: payload,
  //   onAnnounce: onComplete,
  //   timeout: 120000,
  // });
  
  // For now, call the existing sessions_yield with coordinator output
  try {
    // Mock: simulate a successful spawn
    const mockResult = mockRoleOutput('researcher', payload, payload.stepText);
    setTimeout(() => onComplete({
      runId: `mock-runid-${Date.now()}`,
      sessionKey: `mock-session-${Date.now()}`,
      output: mockResult,
    }), 100);
  } catch (err) {
    onError(err);
  }
}
```

When real `sessions_spawn` is available, integrate the actual call and remove the mock.
