# FW-015 Phase 4: Runtime Truth Hardening — Dashboard Traceability Implementation Plan

**Created:** Wednesday, Mar 25, 2026 7:13 a.m. CDT  
**Status:** Planning (subagent deliverable)  
**Focus:** Link child session IDs, run IDs, transcript paths, and evidence levels into dashboard persistence & UI  
**Target Audience:** Dashboard maintainers, Idris orchestrator, verification/audit surfaces

---

## Executive Summary

Phase 4 hardens the runtime truth claim for spawned sub-agent execution by establishing concrete linkage paths:
- **Persistence:** Which data records hold proof of real worker execution?
- **Dashboard Surfaces:** Where does UI/API surface this proof to operators?
- **Truth Labels:** How do we label and classify evidence strength?
- **Verification Checks:** What must pass for proof to be valid?
- **Failure Modes:** What breaks, and how do we detect it?

This document covers **concrete schema updates, API endpoints, and UI surfaces** that complete Phase 4 traceability without requiring Phase 3 infrastructure (pooling, graceful recovery, etc.).

---

## Part 1: Persistence Fields

### 1.1 Coordinator Task Artifact Extension

**File:** `dashboard/data/coordinator_tasks.json` (per artifact object)

Current artifact schema (simplified):
```json
{
  "id": "artifact-uuid",
  "role": "researcher",
  "model": "sonnet-4",
  "output": { "findings": [...], "confidence": 0.78 },
  "ranAt": "2026-03-25T07:13:00Z"
}
```

**Extended for Phase 4 truth:**
```json
{
  "id": "artifact-uuid",
  "role": "researcher",
  "model": "sonnet-4",
  "output": { "findings": [...], "confidence": 0.78 },
  "ranAt": "2026-03-25T07:13:00Z",
  
  // PHASE 4 TRUTH FIELDS
  "truthLevel": "spawned-worker",           // "coordinator-simulated" | "spawned-worker"
  "runtimeTruthSource": "spawned-worker",   // Primary evidence source
  
  // Worker Session Linkage (proof of external execution)
  "workerSessionId": "agent:main:subagent:586f368a-5862-48e8-aae2-09a658279dd5",
  "workerRunId": "run-uuid-12345",
  "workerSessionKey": "full-session-key-string",  // For audit trail lookup
  
  // Timing (proof of bounded execution)
  "workerStartedAt": "2026-03-25T07:13:10Z",
  "workerCompletedAt": "2026-03-25T07:14:45Z",
  "workerTimeoutMs": 120000,
  
  // Outcome & Proof Strength
  "workerOutcome": "completed",  // "completed" | "failed" | "timeout" | "abandoned"
  "announceStatus": "received",  // "received" | "timeout" | "pending"
  "announceSummary": "Gathered 8 sources, 3 findings, 2 uncertainties",
  
  // Evidence Classification
  "proofStrength": "strong",     // "weak" (no runId) | "medium" (runId only) | "strong" (runId + announce)
  "evidenceLevel": "spawned-session-backed",  // Enum for verification UI
  
  // Transcript & Audit Trail
  "transcriptPath": "/dashboard/data/transcripts/worker-researcher-coord-xyz.json",
  "transcriptChecksumSha256": "abcd1234...",
  "childTranscriptKeys": [       // Session IDs of any nested spawns
    "agent:main:subagent:child-uuid-1",
    "agent:main:subagent:child-uuid-2"
  ],
  
  // Output Validation Proof
  "validationResult": {
    "ok": true,
    "schema": "researcher-output-v2",
    "passedChecks": ["findings-present", "sources-valid", "confidence-in-range"],
    "failedChecks": [],
    "validatedAt": "2026-03-25T07:14:50Z"
  },
  
  // Invocation Linkage (model usage proof)
  "invocationId": "invocation-uuid",
  "modelProvider": "anthropic",
  "modelUsed": "claude-3-5-sonnet",
  "tokensIn": 4850,
  "tokensOut": 1220
}
```

**Why:** This establishes an unbroken chain: artifact → worker session → run ID → transcript → model invocation.

---

### 1.2 Agent Runs Extension

**File:** `dashboard/data/agent_runs.json` (per run object)

Current run schema (simplified):
```json
{
  "id": "run-uuid",
  "streamId": "stream-uuid",
  "taskId": "coord-xyz",
  "role": "researcher",
  "model": "sonnet-4",
  "status": "complete"
}
```

**Extended for Phase 4 truth:**
```json
{
  "id": "run-uuid",
  "streamId": "stream-uuid",
  "taskId": "coord-xyz",
  "role": "researcher",
  "model": "sonnet-4",
  "status": "complete",
  
  // PHASE 4 TRUTH FIELDS
  "lifecycle": "complete",  // "queued" | "running" | "complete" | "failed"
  "truthLevel": "spawned-worker",
  "runtimeTruthSource": "spawned-worker",
  "proofStrength": "strong",  // Tristate for filter/query
  
  // Worker Session Linkage
  "workerSessionId": "agent:main:subagent:586f368a-...",
  "workerRunId": "run-uuid-12345",
  "workerSessionKey": "...",
  
  // Timing & Outcome
  "startedAt": "2026-03-25T07:13:10Z",
  "finishedAt": "2026-03-25T07:14:45Z",
  "durationMs": 95000,
  
  "workerOutcome": "completed",
  "announceStatus": "received",
  "announceReceivedAt": "2026-03-25T07:14:46Z",
  
  // Input/Output Proof
  "inputPacket": { /* full handoff to worker */ },
  "outputPacket": { /* full worker result */ },
  "outputValidation": {
    "ok": true,
    "errors": [],
    "warnings": ["finding-1-lacks-source"],
    "validatedAt": "2026-03-25T07:14:50Z"
  },
  
  // Invocation Linkage
  "invocationId": "invocation-uuid",
  "modelProvider": "anthropic",
  "modelUsed": "claude-3-5-sonnet",
  "tokensIn": 4850,
  "tokensOut": 1220,
  
  // Evidence Classification
  "evidenceLevel": "spawned-session-backed",
  "cascadedTruth": false,  // True if truth comes from another run's evidence
  
  // Transcript Access
  "transcriptPath": "/dashboard/data/transcripts/worker-researcher-coord-xyz.json",
  "transcriptAccessible": true,
  "transcriptSize": 145230,  // bytes
  
  // Nested Execution (for multi-level spawns in future phases)
  "childWorkerSessionIds": [],
  "parentWorkerSessionId": null,
  "nestedExecutionDepth": 0
}
```

**Why:** Run records become a queryable proof ledger. Operators can ask "show me only real worker-backed runs" or "verify this task's evidence chain."

---

### 1.3 Model Invocations Extension

**File:** `dashboard/data/model_invocations.json` (per invocation)

Current schema (simplified):
```json
{
  "invocationId": "uuid",
  "taskId": "coord-xyz",
  "role": "researcher",
  "model": "sonnet-4",
  "status": "complete"
}
```

**Extended for Phase 4 truth:**
```json
{
  "invocationId": "uuid",
  "taskId": "coord-xyz",
  "runId": "run-uuid",
  "role": "researcher",
  "model": "sonnet-4",
  "status": "complete",
  
  // PHASE 4 TRUTH FIELDS
  "truthLevel": "spawned-worker",
  "proofStrength": "strong",
  "runtimeSource": "spawned-worker-session",
  
  // Worker Session Proof
  "workerSessionId": "agent:main:subagent:586f368a-...",
  "workerRunId": "run-uuid-12345",
  
  // Timing
  "requestStartedAt": "2026-03-25T07:13:10Z",
  "firstResponseAt": "2026-03-25T07:13:15Z",
  "completedAt": "2026-03-25T07:14:45Z",
  
  // Tokens & Cost
  "tokensIn": 4850,
  "tokensOut": 1220,
  "costUsd": 0.0198,
  
  // Finish Reason (proof of completion)
  "finishReason": "end_turn",  // vs. "max_tokens", "error", etc.
  "error": null,
  
  // Tool Usage (proof of permitted capabilities)
  "toolCalls": [
    {
      "id": "tool-call-uuid",
      "toolName": "web_search",
      "toolStatus": "success",
      "usedAt": "2026-03-25T07:13:20Z"
    }
  ],
  
  // Artifact Linkage
  "artifactId": "artifact-uuid",
  "artifactValidation": {
    "ok": true,
    "schema": "researcher-output-v2"
  },
  
  // Provider & Model Details
  "provider": "anthropic",
  "modelFamily": "claude-3-5",
  "modelVariant": "sonnet",
  "modelPolicy": {
    "primary": "claude-3-5-sonnet",
    "fallbacks": [],
    "tier": "primary"
  },
  
  // Captive Truth Level (evidence origin)
  "captureLevel": "provider-boundary-real",  // vs. "-simulated"
  "capturedFrom": "spawned-worker-session",
  
  // Invocation ID Ledger (for audit)
  "ledgerEntryId": "ledger-uuid",
  "ledgerStatus": "recorded"
}
```

**Why:** Links model usage directly to worker session proof. Auditors can verify "this model call actually came from this spawned session."

---

### 1.4 Transcript Storage & Indexing

**New File Structure:** `dashboard/data/transcripts/`

Each spawned worker gets a JSON transcript:

**File:** `dashboard/data/transcripts/worker-researcher-coord-abc123.json`

```json
{
  "transcriptId": "transcript-uuid",
  "transcriptName": "worker-researcher-coord-abc123",
  "workerSessionId": "agent:main:subagent:586f368a-5862-48e8-aae2-09a658279dd5",
  "workerRunId": "run-uuid-12345",
  "parentTaskId": "coord-abc123",
  "parentRole": "researcher",
  
  "createdAt": "2026-03-25T07:13:10Z",
  "finishedAt": "2026-03-25T07:14:45Z",
  "durationMs": 95000,
  
  "executionContext": {
    "taskId": "coord-abc123",
    "objective": "Investigate competing TypeScript compilation strategies",
    "role": "researcher",
    "stageIndex": 0,
    "allowedTools": ["read", "web_search", "web_fetch"],
    "restrictedTools": ["write", "edit", "exec"],
    "modelPolicy": {
      "primary": "claude-3-5-sonnet",
      "fallbacks": []
    }
  },
  
  "sessionMetadata": {
    "parentSessionId": "agent:main:telegram:direct:8604803444",
    "parentLabel": "fw015-phase4-planner",
    "sessionDepth": 1,
    "childSessions": []
  },
  
  "executionLog": [
    {
      "timestamp": "2026-03-25T07:13:15Z",
      "type": "model-invocation",
      "invocationId": "invocation-uuid",
      "model": "claude-3-5-sonnet",
      "role": "user",
      "content": "Investigate competing TypeScript compilation strategies...",
      "tokensIn": 3200
    },
    {
      "timestamp": "2026-03-25T07:13:45Z",
      "type": "model-response",
      "invocationId": "invocation-uuid",
      "model": "claude-3-5-sonnet",
      "role": "assistant",
      "contentPreview": "I'll investigate TypeScript compilation strategies...",
      "tokensOut": 2100,
      "finishReason": "end_turn"
    },
    {
      "timestamp": "2026-03-25T07:14:05Z",
      "type": "tool-call",
      "toolName": "web_search",
      "toolCallId": "tool-call-uuid",
      "toolStatus": "success",
      "duration_ms": 2300
    },
    {
      "timestamp": "2026-03-25T07:14:40Z",
      "type": "worker-announce",
      "announceStatus": "success",
      "result": {
        "findings": [
          "SWC is 20x faster than tsc for large projects",
          "esbuild has best tree-shaking, lowest bundle size"
        ],
        "sources": ["swc.rs docs", "esbuild comparison blog"],
        "uncertainties": ["Real-world memory usage not documented"],
        "next_actions": ["Recommend builder validate with build perf tests"]
      }
    }
  ],
  
  // Checksum for integrity verification
  "checksumSha256": "abcd1234ef5678...",
  
  // Proof Summary
  "proofStrength": "strong",
  "evidenceItems": [
    "worker-session-id-valid",
    "invocation-recorded",
    "tool-calls-logged",
    "announce-received",
    "output-validated"
  ],
  
  // Access Control
  "accessLevel": "internal",
  "readableBy": ["idris", "crew"]
}
```

**Why:** Transcripts become the ground truth. Any dispute about "did the worker really execute?" is resolved by examining the transcript.

---

## Part 2: Dashboard Surfaces

### 2.1 API Endpoints for Truth Queries

**New Endpoint 1:** `GET /api/orchestration/spawned-workers`

Purpose: List all real worker-backed executions.

**Request:**
```
GET /api/orchestration/spawned-workers?taskId=coord-xyz&truthLevel=strong&limit=50
```

**Response:**
```json
{
  "success": true,
  "totalCount": 47,
  "filters": {
    "taskId": "coord-xyz",
    "truthLevel": "strong",
    "limit": 50
  },
  "runs": [
    {
      "runId": "run-uuid-1",
      "taskId": "coord-xyz",
      "role": "researcher",
      "workerSessionId": "agent:main:subagent:586f...",
      "workerRunId": "worker-run-123",
      "proofStrength": "strong",
      "startedAt": "2026-03-25T07:13:10Z",
      "finishedAt": "2026-03-25T07:14:45Z",
      "durationMs": 95000,
      "announceStatus": "received",
      "transcriptPath": "/dashboard/data/transcripts/worker-researcher-coord-xyz.json",
      "tokensUsed": { "in": 4850, "out": 1220 },
      "outputValidation": { "ok": true }
    }
  ]
}
```

**Code (server.js):**
```javascript
app.get('/api/orchestration/spawned-workers', async (req, res) => {
  try {
    const { taskId, truthLevel = 'strong', limit = 50 } = req.query;
    const runs = await loadAgentRuns();
    
    let filtered = runs.filter(r => r.truthLevel === 'spawned-worker');
    if (taskId) {
      filtered = filtered.filter(r => r.taskId === taskId);
    }
    if (truthLevel) {
      filtered = filtered.filter(r => r.proofStrength === truthLevel);
    }
    
    const result = filtered.slice(0, Number(limit)).map(run => ({
      runId: run.id,
      taskId: run.taskId,
      role: run.role,
      workerSessionId: run.workerSessionId,
      workerRunId: run.workerRunId,
      proofStrength: run.proofStrength,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      durationMs: run.finishedAt && run.startedAt 
        ? new Date(run.finishedAt).getTime() - new Date(run.startedAt).getTime()
        : null,
      announceStatus: run.announceStatus,
      transcriptPath: run.transcriptPath,
      tokensUsed: { in: run.tokensIn, out: run.tokensOut },
      outputValidation: run.outputValidation
    }));
    
    res.json({
      success: true,
      totalCount: filtered.length,
      filters: { taskId, truthLevel, limit },
      runs: result
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});
```

---

**New Endpoint 2:** `GET /api/transcript/:transcriptId`

Purpose: Retrieve full worker execution transcript for audit/verification.

**Request:**
```
GET /api/transcript/worker-researcher-coord-abc123
```

**Response:**
```json
{
  "transcriptId": "transcript-uuid",
  "workerSessionId": "agent:main:subagent:586f...",
  "workerRunId": "run-uuid-12345",
  "proofStrength": "strong",
  "executionLog": [/* ... */],
  "checksumSha256": "abcd1234ef5678...",
  "verified": true,
  "verifiedAt": "2026-03-25T07:15:00Z"
}
```

**Code (server.js):**
```javascript
app.get('/api/transcript/:transcriptId', async (req, res) => {
  try {
    const { transcriptId } = req.params;
    const transcriptPath = path.join(DATA_DIR, 'transcripts', `${transcriptId}.json`);
    
    // Validate path to prevent directory traversal
    const normalizedPath = path.resolve(transcriptPath);
    const transcriptDir = path.resolve(path.join(DATA_DIR, 'transcripts'));
    if (!normalizedPath.startsWith(transcriptDir)) {
      return res.status(403).json({ error: 'Access denied' });
    }
    
    const content = await fs.readFile(transcriptPath, 'utf8');
    const transcript = JSON.parse(content);
    
    // Verify integrity if checksum present
    const { checksumSha256, ...transcriptData } = transcript;
    const { createHash } = require('crypto');
    const hash = createHash('sha256').update(JSON.stringify(transcriptData)).digest('hex');
    const verified = hash === checksumSha256;
    
    res.json({
      ...transcript,
      verified,
      verifiedAt: new Date().toISOString()
    });
  } catch (err) {
    res.status(404).json({ error: 'Transcript not found' });
  }
});
```

---

**New Endpoint 3:** `GET /api/orchestration/truth-verification`

Purpose: Audit endpoint that validates evidence chains for a given task.

**Request:**
```
GET /api/orchestration/truth-verification?taskId=coord-xyz
```

**Response:**
```json
{
  "taskId": "coord-xyz",
  "verificationStatus": "pass",
  "totalRuns": 3,
  "strongProofRuns": 3,
  "weakProofRuns": 0,
  "verificationDetails": [
    {
      "runId": "run-uuid-1",
      "role": "researcher",
      "checks": [
        { "name": "worker-session-id-present", "status": "pass" },
        { "name": "worker-run-id-present", "status": "pass" },
        { "name": "invocation-recorded", "status": "pass" },
        { "name": "transcript-exists", "status": "pass" },
        { "name": "transcript-checksum-valid", "status": "pass" },
        { "name": "output-validation-ok", "status": "pass" },
        { "name": "announce-received", "status": "pass" }
      ],
      "overallStatus": "pass",
      "proofStrength": "strong"
    }
  ],
  "recommendations": []
}
```

**Code (server.js):**
```javascript
app.get('/api/orchestration/truth-verification', async (req, res) => {
  try {
    const { taskId } = req.query;
    if (!taskId) return res.status(400).json({ error: 'taskId required' });
    
    const tasks = await loadCoordinatorTasks();
    const task = tasks.find(t => t.task_id === taskId);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    
    const runs = (await loadAgentRuns()).filter(r => r.taskId === taskId);
    const invocations = (await loadModelInvocations()).filter(i => i.taskId === taskId);
    
    const verificationDetails = [];
    let strongProofCount = 0;
    
    for (const run of runs) {
      const checks = [];
      const artifact = task.artifacts?.find(a => a.id === run.artifactId || a.ranAt === run.startedAt);
      
      // Check 1: Worker session ID
      checks.push({
        name: 'worker-session-id-present',
        status: run.workerSessionId ? 'pass' : 'fail'
      });
      
      // Check 2: Worker run ID
      checks.push({
        name: 'worker-run-id-present',
        status: run.workerRunId ? 'pass' : 'fail'
      });
      
      // Check 3: Invocation recorded
      const inv = invocations.find(i => i.runId === run.id);
      checks.push({
        name: 'invocation-recorded',
        status: inv ? 'pass' : 'fail'
      });
      
      // Check 4: Transcript exists
      const transcriptExists = run.transcriptPath 
        ? await fsSync.existsSync(path.join(WORKSPACE, run.transcriptPath))
        : false;
      checks.push({
        name: 'transcript-exists',
        status: transcriptExists ? 'pass' : 'fail'
      });
      
      // Check 5: Transcript checksum valid (if file exists)
      let transcriptChecksumValid = false;
      if (transcriptExists) {
        const transcriptContent = await fs.readFile(path.join(WORKSPACE, run.transcriptPath), 'utf8');
        const transcript = JSON.parse(transcriptContent);
        const { checksumSha256, ...data } = transcript;
        const { createHash } = require('crypto');
        const hash = createHash('sha256').update(JSON.stringify(data)).digest('hex');
        transcriptChecksumValid = hash === checksumSha256;
      }
      checks.push({
        name: 'transcript-checksum-valid',
        status: transcriptChecksumValid ? 'pass' : 'fail'
      });
      
      // Check 6: Output validation
      checks.push({
        name: 'output-validation-ok',
        status: run.outputValidation?.ok ? 'pass' : 'fail'
      });
      
      // Check 7: Announce received
      checks.push({
        name: 'announce-received',
        status: run.announceStatus === 'received' ? 'pass' : 'fail'
      });
      
      const allPassed = checks.every(c => c.status === 'pass');
      if (allPassed) strongProofCount++;
      
      verificationDetails.push({
        runId: run.id,
        role: run.role,
        checks,
        overallStatus: allPassed ? 'pass' : 'fail',
        proofStrength: allPassed ? 'strong' : 'weak'
      });
    }
    
    res.json({
      taskId,
      verificationStatus: strongProofCount === runs.length ? 'pass' : 'fail',
      totalRuns: runs.length,
      strongProofRuns: strongProofCount,
      weakProofRuns: runs.length - strongProofCount,
      verificationDetails,
      recommendations: strongProofCount < runs.length 
        ? ['Review weak-proof runs; check transcript access and invocation recording.']
        : []
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
```

---

### 2.2 Dashboard UI: Truth Badge & Verification Panel

**File:** `dashboard/src/app.jsx` (Overview / Active Task Panel)

**Worker Truth Badge (existing task card):**

```jsx
// In active task rendering, after role/stage display:

const WorkerTruthBadge = ({ artifact, run }) => {
  const isSpawned = artifact?.truthLevel === 'spawned-worker';
  const proofStrength = run?.proofStrength || artifact?.proofStrength || 'weak';
  
  if (!isSpawned) {
    return (
      <div className="truth-badge simulated">
        <span className="badge-icon">⚙️</span>
        <span className="badge-label">Coordinator-Simulated</span>
      </div>
    );
  }
  
  const badgeColor = {
    'strong': '#4CAF50',   // Green
    'medium': '#FF9800',   // Orange
    'weak': '#F44336'      // Red
  }[proofStrength] || '#9E9E9E';
  
  const badgeLabel = {
    'strong': `Real Worker (${run?.workerRunId?.slice(0, 8) || 'confirmed'})`,
    'medium': 'Real Worker (pending proof)',
    'weak': 'Real Worker (unverified)'
  }[proofStrength] || 'Real Worker';
  
  return (
    <div className="truth-badge spawned" style={{ borderColor: badgeColor }}>
      <span className="badge-icon">🔗</span>
      <span className="badge-label">{badgeLabel}</span>
      <span className="badge-detail">{proofStrength}</span>
    </div>
  );
};

// Render in task card:
<WorkerTruthBadge artifact={latestArtifact} run={activeRun} />

// Worker session link (if available):
{activeRun?.workerSessionId && (
  <div className="worker-session-link">
    <code>session: {activeRun.workerSessionId.split(':').slice(-1)[0].slice(0, 12)}...</code>
  </div>
)}
```

---

**Truth Verification Panel (new dashboard section):**

**File:** `dashboard/src/components/TruthVerificationPanel.jsx`

```jsx
import React, { useState, useEffect } from 'react';

export function TruthVerificationPanel({ taskId, refreshInterval = 30000 }) {
  const [verification, setVerification] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  
  const fetchVerification = async () => {
    if (!taskId) return;
    setLoading(true);
    try {
      const resp = await fetch(`/api/orchestration/truth-verification?taskId=${taskId}`);
      if (!resp.ok) throw new Error('Verification request failed');
      const data = await resp.json();
      setVerification(data);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };
  
  useEffect(() => {
    fetchVerification();
    const interval = setInterval(fetchVerification, refreshInterval);
    return () => clearInterval(interval);
  }, [taskId, refreshInterval]);
  
  if (!verification) return <div>Loading verification...</div>;
  if (error) return <div className="error">Error: {error}</div>;
  
  return (
    <div className="truth-verification-panel">
      <h3>Runtime Truth Verification</h3>
      
      {/* Summary */}
      <div className="verification-summary">
        <div className={`status ${verification.verificationStatus}`}>
          {verification.verificationStatus === 'pass' ? '✅' : '⚠️'} {verification.verificationStatus.toUpperCase()}
        </div>
        <div className="stats">
          <span className="stat-strong">
            Strong: {verification.strongProofRuns} / {verification.totalRuns}
          </span>
          {verification.weakProofRuns > 0 && (
            <span className="stat-weak">
              Weak: {verification.weakProofRuns}
            </span>
          )}
        </div>
      </div>
      
      {/* Per-Run Details */}
      <div className="verification-details">
        {verification.verificationDetails.map((detail, idx) => (
          <div key={idx} className={`run-verification ${detail.overallStatus}`}>
            <div className="run-header">
              <span className="role">{detail.role}</span>
              <span className={`status ${detail.overallStatus}`}>
                {detail.overallStatus === 'pass' ? '✓' : '✗'}
              </span>
              <span className="proof-strength">{detail.proofStrength}</span>
            </div>
            
            {/* Check Results */}
            <div className="checks">
              {detail.checks.map((check, checkIdx) => (
                <div key={checkIdx} className={`check ${check.status}`}>
                  <span className="check-icon">
                    {check.status === 'pass' ? '✓' : '✗'}
                  </span>
                  <span className="check-name">{check.name}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      
      {/* Recommendations */}
      {verification.recommendations.length > 0 && (
        <div className="recommendations">
          <h4>Recommendations</h4>
          <ul>
            {verification.recommendations.map((rec, idx) => (
              <li key={idx}>{rec}</li>
            ))}
          </ul>
        </div>
      )}
      
      <button onClick={fetchVerification} disabled={loading}>
        {loading ? 'Verifying...' : 'Refresh'}
      </button>
    </div>
  );
}
```

---

**CSS Styling (dashboard/src/styles/truth.css):**

```css
.truth-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  border-radius: 4px;
  border: 2px solid;
  font-size: 13px;
  font-weight: 600;
  margin: 8px 0;
}

.truth-badge.simulated {
  background: #f5f5f5;
  border-color: #ccc;
  color: #666;
}

.truth-badge.spawned {
  background: #f0f8ff;
  color: #333;
}

.badge-icon {
  font-size: 14px;
}

.badge-detail {
  font-size: 11px;
  opacity: 0.7;
  text-transform: uppercase;
  margin-left: 4px;
}

.worker-session-link {
  margin: 8px 0;
  padding: 6px 8px;
  background: #f9f9f9;
  border-left: 3px solid #2196F3;
  font-family: monospace;
  font-size: 11px;
  overflow-x: auto;
}

/* Verification Panel */
.truth-verification-panel {
  padding: 16px;
  border: 1px solid #ddd;
  border-radius: 6px;
  margin-top: 16px;
  background: #fafafa;
}

.verification-summary {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
  padding: 12px;
  background: white;
  border-radius: 4px;
  border: 1px solid #e0e0e0;
}

.status.pass {
  color: #4CAF50;
  font-weight: bold;
}

.status.fail {
  color: #F44336;
  font-weight: bold;
}

.stats {
  display: flex;
  gap: 16px;
  font-size: 13px;
}

.stat-strong { color: #4CAF50; }
.stat-weak { color: #F44336; }

/* Run Verification */
.run-verification {
  margin: 12px 0;
  padding: 12px;
  border-left: 4px solid;
  background: white;
  border-radius: 2px;
}

.run-verification.pass {
  border-color: #4CAF50;
}

.run-verification.fail {
  border-color: #F44336;
}

.run-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 8px;
  font-weight: 600;
  font-size: 13px;
}

.role {
  background: #e3f2fd;
  padding: 2px 6px;
  border-radius: 3px;
  font-family: monospace;
}

.proof-strength {
  font-size: 11px;
  text-transform: uppercase;
  opacity: 0.7;
  margin-left: auto;
}

.checks {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.check {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}

.check.pass { color: #4CAF50; }
.check.fail { color: #F44336; }

.check-icon { font-weight: bold; }
.check-name { font-family: monospace; }

.recommendations {
  margin-top: 16px;
  padding: 12px;
  background: #fff3cd;
  border-left: 4px solid #ffc107;
  border-radius: 2px;
}

.recommendations h4 {
  margin: 0 0 8px 0;
  color: #856404;
}

.recommendations ul {
  margin: 0;
  padding-left: 20px;
}

.recommendations li {
  color: #856404;
  margin: 4px 0;
}
```

---

## Part 3: Truth Labels & Evidence Classification

### 3.1 Truth Level Enum

Used consistently across persistence, API, and UI:

```javascript
// Canonical truth levels (from most to least trustworthy)
const TRUTH_LEVELS = {
  'spawned-worker': {
    label: 'Real Spawned Worker',
    description: 'Output produced by real spawned sub-agent session',
    requiresFields: ['workerSessionId', 'workerRunId', 'transcriptPath'],
    confidenceMin: 0.75,
  },
  'coordinator-simulated': {
    label: 'Coordinator-Simulated',
    description: 'Output mocked by coordinator loop',
    requiresFields: [],
    confidenceMin: 0.50,
  },
};

// Proof strength tiers (queryable classification)
const PROOF_STRENGTH = {
  'strong': {
    label: 'Strong Proof',
    criteria: [
      'workerSessionId && workerRunId',
      'transcriptPath && transcriptExists',
      'invocationId recorded',
      'announceStatus === "received"',
      'outputValidation.ok === true'
    ],
    minimumFields: 5,
  },
  'medium': {
    label: 'Medium Proof',
    criteria: [
      'workerSessionId && workerRunId',
      'invocationId recorded',
      'outputValidation.ok === true'
    ],
    minimumFields: 3,
  },
  'weak': {
    label: 'Weak Proof',
    criteria: [
      'workerSessionId present (but not all other fields)',
    ],
    minimumFields: 1,
  },
};

// Evidence level classification (for UI labeling)
const EVIDENCE_LEVELS = {
  'spawned-session-backed': 'Spawned worker with session + transcript',
  'spawned-invocation-backed': 'Spawned worker with invocation only',
  'spawned-unverified': 'Spawned worker but proof incomplete',
  'coordinator-simulated': 'Mock output from coordinator loop',
};
```

**Validation Function (server.js):**

```javascript
function classifyProofStrength(artifact, run) {
  if (!artifact || !run) return 'weak';
  
  const checks = [
    !!artifact.workerSessionId && !!artifact.workerRunId,
    !!artifact.transcriptPath && fsSync.existsSync(path.join(WORKSPACE, artifact.transcriptPath)),
    !!artifact.invocationId,
    artifact.announceStatus === 'received',
    artifact.outputValidation?.ok === true,
  ];
  
  const passCount = checks.filter(Boolean).length;
  
  if (passCount >= 5) return 'strong';
  if (passCount >= 3) return 'medium';
  if (passCount >= 1) return 'weak';
  return 'weak';
}

function classifyEvidenceLevel(artifact, run) {
  if (!artifact?.truthLevel?.includes('spawned')) {
    return 'coordinator-simulated';
  }
  
  const hasSession = !!artifact.workerSessionId;
  const hasTranscript = !!artifact.transcriptPath;
  const hasInvocation = !!artifact.invocationId;
  const verified = artifact.outputValidation?.ok;
  
  if (hasSession && hasTranscript && hasInvocation && verified) {
    return 'spawned-session-backed';
  }
  if (hasSession && hasInvocation && verified) {
    return 'spawned-invocation-backed';
  }
  if (hasSession) {
    return 'spawned-unverified';
  }
  
  return 'coordinator-simulated';
}
```

---

## Part 4: Verification Checks

### 4.1 Pre-Handoff Validation

**Before spawning a worker, verify the task is ready:**

```javascript
function validateTaskReadyForWorkerSpawn(task) {
  const errors = [];
  
  // Check 1: Task has valid objective
  if (!task.objective || typeof task.objective !== 'string') {
    errors.push('Task missing objective');
  }
  
  // Check 2: Workflow exists
  if (!Array.isArray(task.workflow) || task.workflow.length === 0) {
    errors.push('Task missing workflow');
  }
  
  // Check 3: Role is valid
  const stageIdx = task.workflow_state?.stageIndex || 0;
  const role = task.workflow[stageIdx];
  if (!ROLE_CONTRACTS[role]) {
    errors.push(`Unknown role: ${role}`);
  }
  
  // Check 4: No active workers already
  const hasActive = activeRuns?.some(
    r => r.taskId === task.task_id && ['running', 'queued'].includes(r.lifecycle)
  );
  if (hasActive) {
    errors.push('Task already has active worker');
  }
  
  return {
    ok: errors.length === 0,
    errors,
  };
}
```

---

### 4.2 Output Validation Post-Announce

**After worker announces result, validate it:**

```javascript
function validateWorkerAnnounce(workerOutput, role) {
  const errors = [];
  const warnings = [];
  
  // Contract validation
  const contract = ROLE_CONTRACTS[role];
  if (!contract) {
    errors.push(`Unknown role: ${role}`);
    return { ok: false, errors, warnings };
  }
  
  // Check required output schema fields
  for (const field of contract.outputSchema) {
    const fieldName = field.replace(/\[\]$/, '');
    const isArray = field.endsWith('[]');
    
    if (isArray && !Array.isArray(workerOutput.result?.[fieldName])) {
      errors.push(`${fieldName} must be array`);
    } else if (!isArray && !(fieldName in (workerOutput.result || {}))) {
      errors.push(`Missing required field: ${fieldName}`);
    }
  }
  
  // Confidence bounds
  if (typeof workerOutput.confidence !== 'number' || workerOutput.confidence < 0 || workerOutput.confidence > 1) {
    errors.push('confidence must be in [0, 1]');
  }
  
  // Soft checks (warnings, not errors)
  if (workerOutput.confidence < 0.5) {
    warnings.push('confidence below 0.5; consider requesting retry');
  }
  
  if (role === 'researcher' && (!workerOutput.result?.sources || workerOutput.result.sources.length === 0)) {
    warnings.push('researcher output lacks sources');
  }
  
  return {
    ok: errors.length === 0,
    errors,
    warnings,
    passedChecks: generateCheckList(workerOutput, role),
  };
}

function generateCheckList(workerOutput, role) {
  const checks = [];
  const contract = ROLE_CONTRACTS[role] || {};
  
  for (const field of contract.outputSchema || []) {
    const fieldName = field.replace(/\[\]$/, '');
    if (fieldName in (workerOutput.result || {})) {
      checks.push(`${fieldName}-present`);
    }
  }
  
  if (typeof workerOutput.confidence === 'number' && workerOutput.confidence >= 0 && workerOutput.confidence <= 1) {
    checks.push('confidence-valid');
  }
  
  return checks;
}
```

---

### 4.3 Transcript Integrity Verification

**Verify transcript after storing:**

```javascript
async function verifyTranscriptIntegrity(transcriptPath) {
  try {
    const content = await fs.readFile(transcriptPath, 'utf8');
    const transcript = JSON.parse(content);
    const { checksumSha256, ...data } = transcript;
    
    const { createHash } = require('crypto');
    const computedHash = createHash('sha256')
      .update(JSON.stringify(data))
      .digest('hex');
    
    const isValid = computedHash === checksumSha256;
    
    return {
      ok: isValid,
      checksumProvided: checksumSha256,
      checksumComputed: computedHash,
      message: isValid ? 'Transcript integrity verified' : 'Checksum mismatch'
    };
  } catch (err) {
    return {
      ok: false,
      error: err.message,
      message: 'Failed to verify transcript integrity'
    };
  }
}
```

---

## Part 5: Failure Modes & Detection

### 5.1 Failure Modes

| Mode | Symptom | Detection | Recovery |
|------|---------|-----------|----------|
| **Worker Spawn Timeout** | Worker session created but no announce within 120s | `announceStatus = 'timeout'` in artifact | Retry spawn (max 2 attempts); escalate after 2 retries |
| **Announce Lost** | Worker completes but parent never receives result | After 30s post-`workerCompletedAt`, no announce received | Stalled detection marks task `stalled`; operator must inspect worker logs |
| **Output Validation Fails** | Worker announces but result doesn't match schema | `validation.ok = false` in artifact | Log to escalation event; mark task `blocked`; escalate to operator review |
| **Transcript Write Fails** | Worker completes, result validated, but transcript not saved | Transcript file not found at `transcriptPath` | Mark `proofStrength = 'weak'`; log error; task proceeds with degraded proof |
| **Invocation Ledger Missing** | Worker runs but model invocation never recorded | `invocationId` absent in artifact/run | Task proceeds; invocation recorded retroactively if audit trail available |
| **Child Session Orphaned** | Gateway restart kills active worker mid-execution | Worker session no longer exists; no shutdown event recorded | On gateway startup, query active workers; mark orphaned as `failed`; reconcile task state |
| **Checksum Mismatch** | Transcript file modified after creation | `verifyTranscriptIntegrity()` returns false | Log integrity violation; mark run as `disputed`; flag for manual audit |

---

### 5.2 Stalled Detection Enhancement

**File:** `dashboard/server.js` (in maybeRunCoordinatorTick or separate monitor loop)

```javascript
async function detectStalledWorkerSpawns() {
  const tasks = await loadCoordinatorTasks();
  const now = new Date();
  const nowIso = now.toISOString();
  const events = await loadAgentEvents();
  let changed = false;
  
  for (const task of tasks) {
    if (!['in-progress', 'waiting'].includes(task.status)) continue;
    
    const latestArtifact = task.artifacts?.[0];
    if (!latestArtifact?.truthLevel?.includes('spawned')) continue;
    
    // Check 1: Worker started but no completion after timeout
    if (latestArtifact.workerStartedAt && !latestArtifact.workerCompletedAt) {
      const workerAgeMs = now.getTime() - new Date(latestArtifact.workerStartedAt).getTime();
      if (workerAgeMs > 120000) {  // 120s timeout
        task.status = 'stalled';
        task.workflow_state.stopReason = 'worker-spawn-timeout';
        task.updatedAt = nowIso;
        changed = true;
        
        events.unshift({
          id: crypto.randomUUID(),
          streamId: task.task_id,
          agentId: 'idris',
          kind: 'monitor',
          status: 'error',
          summary: `${task.task_id} worker spawn timeout (120s)`,
          detail: `Worker session ${latestArtifact.workerSessionId}`,
          timestamp: nowIso
        });
      }
    }
    
    // Check 2: Worker completed but announce never arrived
    if (latestArtifact.workerCompletedAt && latestArtifact.announceStatus !== 'received') {
      const sinceCompletionMs = now.getTime() - new Date(latestArtifact.workerCompletedAt).getTime();
      if (sinceCompletionMs > 30000) {  // 30s announce window
        task.status = 'stalled';
        task.workflow_state.stopReason = 'worker-announce-timeout';
        task.updatedAt = nowIso;
        changed = true;
        
        events.unshift({
          id: crypto.randomUUID(),
          streamId: task.task_id,
          agentId: 'idris',
          kind: 'monitor',
          status: 'error',
          summary: `${task.task_id} worker announce timeout (30s)`,
          detail: `Worker session ${latestArtifact.workerSessionId} finished at ${latestArtifact.workerCompletedAt}`,
          timestamp: nowIso
        });
      }
    }
    
    // Check 3: Output validation failed
    if (latestArtifact.validationResult?.ok === false && task.status !== 'blocked') {
      task.status = 'blocked';
      task.workflow_state.stopReason = 'validation-failed';
      task.updatedAt = nowIso;
      changed = true;
      
      events.unshift({
        id: crypto.randomUUID(),
        streamId: task.task_id,
        agentId: 'idris',
        kind: 'monitor',
        status: 'warn',
        summary: `${task.task_id} output validation failed`,
        detail: JSON.stringify(latestArtifact.validationResult.failedChecks),
        timestamp: nowIso
      });
    }
  }
  
  if (changed) {
    await saveCoordinatorTasks(tasks);
    await saveAgentEvents(events);
  }
}
```

---

### 5.3 Watchdog Interval

**Periodic Check Loop (existing coordinator heartbeat):**

```javascript
// Add to setInterval that runs maybeRunCoordinatorTick
setInterval(async () => {
  try {
    await maybeRunCoordinatorTick();
    await detectStalledWorkerSpawns();  // NEW: Stall detection
  } catch (err) {
    console.error('Coordinator tick error:', err.message);
  }
}, 5000);  // Every 5 seconds
```

---

## Part 6: Concrete Data Record Updates

### 6.1 Coordinator Task Schema (JSON)

**Before Phase 4 (coordinator-simulated only):**
```json
{
  "task_id": "coord-abc123",
  "status": "in-progress",
  "artifacts": [
    {
      "id": "artifact-uuid",
      "role": "researcher",
      "output": { "findings": [...] }
    }
  ]
}
```

**After Phase 4 (spawned-worker-backed):**
```json
{
  "task_id": "coord-abc123",
  "status": "in-progress",
  "artifacts": [
    {
      "id": "artifact-uuid",
      "role": "researcher",
      "output": { "findings": [...] },
      "truthLevel": "spawned-worker",
      "workerSessionId": "agent:main:subagent:586f368a-...",
      "workerRunId": "run-uuid-12345",
      "workerStartedAt": "2026-03-25T07:13:10Z",
      "workerCompletedAt": "2026-03-25T07:14:45Z",
      "workerOutcome": "completed",
      "announceStatus": "received",
      "proofStrength": "strong",
      "transcriptPath": "/dashboard/data/transcripts/worker-researcher-coord-abc123.json",
      "validationResult": { "ok": true, "passedChecks": [...] },
      "invocationId": "invocation-uuid"
    }
  ]
}
```

---

### 6.2 Agent Runs Schema (JSON)

**Before Phase 4:**
```json
{
  "id": "run-uuid",
  "taskId": "coord-abc123",
  "role": "researcher",
  "status": "complete"
}
```

**After Phase 4:**
```json
{
  "id": "run-uuid",
  "taskId": "coord-abc123",
  "role": "researcher",
  "status": "complete",
  "truthLevel": "spawned-worker",
  "workerSessionId": "agent:main:subagent:586f368a-...",
  "workerRunId": "run-uuid-12345",
  "startedAt": "2026-03-25T07:13:10Z",
  "finishedAt": "2026-03-25T07:14:45Z",
  "proofStrength": "strong",
  "announceStatus": "received",
  "outputValidation": { "ok": true },
  "invocationId": "invocation-uuid",
  "tokensIn": 4850,
  "tokensOut": 1220,
  "transcriptPath": "/dashboard/data/transcripts/worker-researcher-coord-abc123.json",
  "evidenceLevel": "spawned-session-backed"
}
```

---

## Summary: Implementation Checklist

### Persistence (Data Model)
- [ ] Add `truthLevel`, `workerSessionId`, `workerRunId` to artifact schema
- [ ] Add `workerStartedAt`, `workerCompletedAt`, `workerOutcome` to artifact
- [ ] Add `announceStatus`, `proofStrength`, `evidenceLevel` to artifact
- [ ] Add `transcriptPath`, `invocationId` to artifact
- [ ] Add `validationResult` object to artifact (schema + checks)
- [ ] Extend `agent_runs.json` with matching truth fields
- [ ] Extend `model_invocations.json` with `truthLevel`, `proofStrength`
- [ ] Create `dashboard/data/transcripts/` directory structure
- [ ] Define transcript JSON schema (executionLog, metadata, checksum)

### API & Endpoints
- [ ] `/api/orchestration/spawned-workers` — list real worker runs
- [ ] `/api/transcript/:transcriptId` — retrieve full transcript
- [ ] `/api/orchestration/truth-verification` — audit endpoint

### Dashboard UI
- [ ] `WorkerTruthBadge` component (simulated vs. spawned, strength label)
- [ ] `TruthVerificationPanel` component (check list, overall status)
- [ ] Worker session link display in active task card
- [ ] CSS styling for truth indicators

### Validation & Verification
- [ ] `validateTaskReadyForWorkerSpawn()` pre-check
- [ ] `validateWorkerAnnounce()` post-result validation
- [ ] `classifyProofStrength()` function
- [ ] `classifyEvidenceLevel()` function
- [ ] `verifyTranscriptIntegrity()` checksum validation

### Monitoring & Failure Handling
- [ ] `detectStalledWorkerSpawns()` loop (timeout, announce loss detection)
- [ ] Event logging for spawn/announce/validation failures
- [ ] Retry logic (max 2 attempts per spawn)
- [ ] Escalation state machine (`retrying` → `escalated`)

### Integration with Phase 2 (Researcher Spawn)
- [ ] Update `maybeRunCoordinatorTick()` to populate truth fields
- [ ] Call `classifyProofStrength()` after announce received
- [ ] Write transcript to `transcripts/` directory
- [ ] Record `invocationId` in artifact & run
- [ ] Run stalled detection on heartbeat

---

## Key Design Principles

1. **Chain of Evidence:** Artifact → Run → Invocation → Transcript → Checksum. All linked, all queryable.

2. **Three-Tier Proof Strength:**
   - **Weak:** Session ID only (minimal proof)
   - **Medium:** Session ID + Run ID + Invocation (medium proof)
   - **Strong:** All above + Transcript + Announce + Validation (maximal proof)

3. **Evidence Labels:** `spawned-session-backed` (full), `spawned-invocation-backed` (partial), `coordinator-simulated` (mock). Used consistently in UI and queries.

4. **Fault Detection:** Timeouts (120s spawn, 30s announce) and validation failures are detected in separate watchdog loop, not blocking coordinator tick.

5. **Operator Transparency:** Dashboard surfaces worker truth at a glance (badge) but allows deep-dive verification (panel with check list, transcript access).

---

## Implementation Timeline

- **Phase 4a (Week 1):** Persistence schema + API endpoints (≈6 hours)
- **Phase 4b (Week 2):** Dashboard UI components (≈4 hours)
- **Phase 4c (Week 2-3):** Validation + stalled detection (≈4 hours)
- **Phase 4d (Week 3):** Integration testing + docs (≈3 hours)

**Total Phase 4:** ≈17 hours of implementation, enabling complete audit trail for spawned worker execution.

