# FW-015 Phase 2 Refinement Report — QA Findings & Minimal Path Closure

**Date:** Wednesday, Mar 25, 2026 8:28 a.m. CDT  
**Scope:** Refine researcher-stage workerization based on truthful metadata and operational honesty  
**Status:** Identified refinement targets, must-fix items, deferrable items, and patch order  
**Target:** Tighten current implementation so metadata honestly reflects spawned-worker reality vs. coordinator simulation

---

## Executive Summary

Phase 2 **code is mostly complete** (`spawnResearcherWorker()` exists and calls real `openclaw agent run`), but **metadata truthfulness has several gaps**:

1. **Session tracking inconsistency:** Worker spawn creates `workerSessionId` but actual OpenClaw agent session ID may differ.
2. **Announce token never used:** Code reserves `announceToken` but spawned worker never receives or uses it.
3. **Transcript capture missing:** Worker stdout is parsed to JSON, but no transcript/audit trail persists.
4. **Mixed truth labels:** Some fields say `spawned-worker`, others say `spawned-worker-failed` inconsistently.
5. **Timeout proof incomplete:** `workerCompletedAt` is set on spawn completion, but true worker session health is not verified.
6. **Output validation too lenient:** Malformed JSON gets fallback, marking it `proofStrength: 'strong'` despite being synthetic.
7. **Dashboard surfaces don't reflect truth:** UI still has placeholder logic for "spawned-worker" badge; not actually implemented.

**Core QA finding from Phase 1 smoke test:** Reviewer worker executed successfully with real session ID and run ID, proving the pattern works. But metadata labels and truth depth are inconsistent with "real" claims.

---

## Refinement Targets

### Target 1: Worker Session ID Honesty
**Problem:** Code assigns `workerSessionId = "agent:main:subagent:researcher:${UUID}"` synthetically, but actual session ID from `openclaw agent run` might differ.

**Current State:**
```javascript
const workerSessionId = `agent:main:subagent:researcher:${crypto.randomUUID()}`;
// ... later, execAsync(...) spawns worker but never captures actual session ID from output
```

**Why it matters:** If we claim `proofStrength: 'strong'`, the session ID must be verifiable by looking it up in real OpenClaw session logs.

**Minimal fix:**
- Parse `openclaw agent run --output-last-message` response to extract actual session metadata (if available).
- If unavailable, downgrade `proofStrength` to `'medium'` (spawned but unverified session).
- Update metadata: `_sessionIdVerified: boolean` field to mark whether ID is from actual OpenClaw response or synthesized.

---

### Target 2: Announce Token Placeholder
**Problem:** Code generates `announceToken = crypto.randomUUID()` but spawned worker never receives it or acknowledges it.

**Current State:**
```javascript
const announceToken = crypto.randomUUID();
// ... token is stored in artifact but never passed to worker or used for verification
```

**Why it matters:** Announce token is meant as a mechanism for the spawned worker to prove it's the legitimate source of the result. Currently unused; metadata claims announce-backed proof that isn't actually validated.

**Minimal fix:**
- **Option A (Simple):** Remove announce token entirely. Mark `announceStatus` as always `'received'` for spawned workers (they complete synchronously via execAsync, so announcement is implicit).
- **Option B (Future):** If Phase 3 introduces async child sessions, reintroduce announce token as part of that design.
- **Action:** Go with Option A now. Delete the unused token field from artifact schema.

---

### Target 3: Transcript Audit Trail Missing
**Problem:** Worker output is captured in memory, parsed to JSON, but never persisted to a transcript file for audit/replay.

**Current State:**
```javascript
const { stdout: workerStdout } = await execAsync(command, { cwd: WORKSPACE, timeout: 120 });
// workerStdout is parsed but never written to disk
```

**Why it matters:** If someone questions whether the worker really ran, there's no transcript to prove it. Phase 4 spec expects `transcriptPath` in artifact.

**Minimal fix:**
- Write raw worker stdout + parsed JSON to a transcript file: `/dashboard/data/transcripts/worker-researcher-${task.task_id}-${workerRunId}.json`
- Include metadata: timestamp, command, environment, parsed result.
- Store path in artifact: `transcriptPath: "..."`
- **Impact:** ~15 lines of code, requires `mkdir -p` for transcripts directory.

---

### Target 4: Truth Label Consistency
**Problem:** Different code paths use different truth labels inconsistently:
- Success path: `truthLevel: 'spawned-worker'`, `proofStrength: 'strong'`
- Error path: `truthLevel: 'spawned-worker-failed'`, `proofStrength: 'medium'`
- Simulated paths (other roles): `truthLevel: 'coordinator-simulated'`, `proofStrength: 'weak'`

**Why it matters:** Dashboard queries and operators expect consistent enum values. `'spawned-worker-failed'` is not a standard value.

**Minimal fix:**
- Standardize `truthLevel` to exactly: `'spawned-worker'` (always, even on failure).
- Use `workerOutcome` field to distinguish success/failure: `'completed' | 'failed' | 'timeout' | 'abandoned'`
- Use `proofStrength` for verification depth: `'weak' | 'medium' | 'strong'` (always consistent).
- Update: ~10 lines in `spawnResearcherWorker()` error handling.

---

### Target 5: Validation-on-Malformed-Output
**Problem:** When worker returns non-JSON, code falls back to a synthetic result and marks `proofStrength: 'strong'`. This is dishonest.

**Current State:**
```javascript
try {
  parsed = JSON.parse(rawText);
} catch (err) {
  parsed = {
    result: { findings: [rawText.slice(0, 500) || '...'], ... },
    confidence: 0.2,
    issues: ['non-json-worker-output'],
    recommended_next_step: 'Review malformed worker output.',
  };
}
return { ..., proofStrength: 'strong', ... }; // WRONG if fallback was used
```

**Why it matters:** Metadata claims `proofStrength: 'strong'` but actually means "worker did spawn, output was malformed and reconstructed."

**Minimal fix:**
- After fallback, check if reconstruction happened and downgrade `proofStrength` to `'medium'`.
- Mark artifact: `outputReconstruction: boolean` to flag fallback-generated results.
- Return: `proofStrength: reconstructed ? 'medium' : (jsonParsed ? 'strong' : 'weak')`
- **Impact:** ~5 lines, one new boolean field.

---

### Target 6: Timeout Proof Incomplete
**Problem:** `workerCompletedAt` is set when execAsync finishes, but if execAsync hangs or times out internally, `workerOutcome` doesn't distinguish between "completed on time" vs. "timed out and killed."

**Current State:**
```javascript
try {
  const { stdout: workerStdout } = await execAsync(command, { cwd: WORKSPACE, timeout: 120 });
  // If execAsync hits 120s timeout, it throws; we catch it as generic error
} catch (err) {
  return { ..., workerOutcome: 'failed', ... }; // indistinguishable from other errors
}
```

**Why it matters:** Dashboard needs to know if a worker was starved (timeout) vs. crashed (error). Affects retry logic and escalation decisions.

**Minimal fix:**
- Distinguish timeout errors: catch timeout exception separately.
- Set `workerOutcome: 'timeout'` explicitly for timeout case.
- Mark artifact: `workerTimeoutMs: 120000` and `timedOut: boolean`.
- **Impact:** ~8 lines, conditional error handling.

---

### Target 7: Dashboard UI Not Implemented
**Problem:** Phase 2 spec says add worker truth badge in Overview/Live State panel. Not actually implemented in `dashboard/src/app.jsx`.

**Current State:**
- Code in `server.js` correctly computes and returns `truthLevel`, `proofStrength`, `workerSessionId`, etc.
- Dashboard API `/api/orchestration/spawned-workers` query endpoint mentioned but not implemented.
- UI still uses placeholder logic or ignores worker metadata.

**Why it matters:** Operators can't visually distinguish real vs. simulated stages. Contradicts "truth surfaces to UI" goal.

**Minimal fix:**
- Add `/api/orchestration/spawned-workers` endpoint (10 lines in server.js).
- Add worker badge to Live State panel (20 lines of JSX).
- Display: "🔗 Real Worker (runId: abc123)" vs. "⚙️ Coordinator-Simulated"
- **Impact:** ~30 lines total (15 backend, 15 frontend).

---

## Must Fix Now (Phase 2 Closure)

These block honest metadata and should be fixed before marking Phase 2 complete:

| # | Target | Reason | Effort |
|---|--------|--------|--------|
| 1 | Truth Label Consistency (Target 4) | Code uses non-standard labels (`spawned-worker-failed`); breaks queries | 10 lines |
| 2 | Validation-on-Malformed-Output (Target 5) | Metadata lies about `proofStrength` for reconstructed results | 5 lines |
| 3 | Timeout Proof (Target 6) | Cannot distinguish timeout from crash; affects retry logic | 8 lines |
| 4 | Transcript Audit Trail (Target 3) | Phase 4 expects `transcriptPath`; no proof without it | 15 lines |
| 5 | Dashboard UI Badge (Target 7) | Researchers can't visually verify real vs. simulated | 30 lines |

**Total must-fix effort:** ~68 lines across `server.js` (38 lines), `app.jsx` (20 lines), and directory setup (5 lines).

---

## Can Defer (Phase 3+)

These improve proof depth but don't block closure if Phase 3 handles them:

| # | Target | Reason | Deferral Rationale |
|---|--------|--------|-------------------|
| 1 | Worker Session ID Honesty (Target 1) | Requires OpenClaw API introspection | Phase 3 can add session metadata capture when multi-worker pooling is designed |
| 2 | Announce Token Design (Target 2) | Placeholder for async/distributed workers | Retire for now; Phase 3 reintroduces if async workers added |

**Note:** Deferring these is **acceptable now** because Phase 2 is single-worker, synchronous (execAsync blocks until done). Proof is implicit: if code returns a result, the worker ran.

---

## Recommended Patch Order

**Patch 1: Truth Label Standardization**
- File: `dashboard/server.js` lines 843–940 (spawnResearcherWorker function)
- Change: Replace `truthLevel: 'spawned-worker-failed'` with `truthLevel: 'spawned-worker'` + `workerOutcome: 'failed'`
- Reason: Unblocks dashboard schema queries and validation logic
- Test: Verify artifact JSON has only standard truthLevel values

**Patch 2: Timeout Distinction**
- File: `dashboard/server.js` lines 893–920 (catch block)
- Change: Add `err.code === 'ETIMEDOUT'` check; set `workerOutcome: 'timeout'` conditionally
- Reason: Enables correct retry/escalation decisions
- Test: Manual test with `timeout: 1000ms` spawn; verify `workerOutcome` is `'timeout'`

**Patch 3: Malformed Output Honesty**
- File: `dashboard/server.js` lines 908–925 (JSON parse fallback)
- Change: Track `outputReconstruction` boolean; downgrade `proofStrength` to `'medium'` if reconstructed
- Reason: Prevents metadata dishonesty about proof depth
- Test: Inject non-JSON stdout; verify `proofStrength: 'medium'` and `outputReconstruction: true`

**Patch 4: Transcript Persistence**
- File: `dashboard/server.js` lines 920–930 (after parse, before return)
- Change: Write transcript JSON; store path in artifact
- Reason: Provides audit trail for Phase 4 verification
- Test: Verify transcript file exists at expected path after spawn

**Patch 5: Dashboard UI Badge**
- File: `dashboard/src/app.jsx` (Live State panel) + `dashboard/server.js` (new endpoint)
- Change: Add `/api/orchestration/spawned-workers` endpoint; add JSX badge component
- Reason: Closes gap between backend truth metadata and visible UI
- Test: Navigate to Overview, verify badge shows for researcher stage

**Patch 6 (Optional, low priority):** Remove announce token
- File: `dashboard/server.js` lines 851, 916–917, artifact schema
- Change: Delete `announceToken`, `announceStatus`, `announceSummary` fields
- Reason: Unused placeholder; simplifies schema
- Test: No announceToken fields in saved artifacts

---

## Validation Checklist (Before Phase 2 Closure)

- [ ] All artifacts have `truthLevel` = `'spawned-worker'` or `'coordinator-simulated'` (no non-standard values)
- [ ] All spawned-worker artifacts have `workerOutcome` field = `'completed' | 'failed' | 'timeout' | 'abandoned'`
- [ ] `proofStrength` is downgraded to `'medium'` if output reconstruction occurred
- [ ] `proofStrength` is downgraded to `'weak'` if spawn failed but coordinator fallback ran
- [ ] Researcher worker spawn creates a transcript file in `dashboard/data/transcripts/`
- [ ] Transcript file path is stored in artifact as `transcriptPath`
- [ ] Dashboard `/api/orchestration/spawned-workers` endpoint returns list of real-worker runs
- [ ] Dashboard UI displays worker truth badge (🔗 Real Worker or ⚙️ Coordinator-Simulated)
- [ ] Manual spawn test: healthy output → `proofStrength: 'strong'`, healthy transcript, real session ID
- [ ] Manual spawn test: malformed output → `proofStrength: 'medium'`, reconstruction flag set
- [ ] Manual spawn test: timeout → `workerOutcome: 'timeout'` and `proofStrength: 'medium'`
- [ ] Manual spawn test: network error → `workerOutcome: 'failed'` and no false `proofStrength: 'strong'`

---

## Code Delta Summary

### `dashboard/server.js` Changes

| Section | Change | Lines |
|---------|--------|-------|
| `spawnResearcherWorker()` error handling | Standardize truthLevel and add timeout distinction | +8 |
| JSON parse fallback | Track reconstruction; downgrade proofStrength | +5 |
| Transcript capture | Write worker output to file; store path in artifact | +15 |
| New API endpoint | Add `/api/orchestration/spawned-workers` query | +10 |
| Artifact schema | Remove unused announceToken; add outputReconstruction | +2 |
| **Subtotal** | | **+40** |

### `dashboard/src/app.jsx` Changes

| Section | Change | Lines |
|---------|--------|-------|
| Live State panel | Add worker truth badge component | +20 |
| **Subtotal** | | **+20** |

### Infrastructure

| Action | Impact |
|--------|--------|
| Ensure `dashboard/data/transcripts/` directory exists | Create on startup if missing |
| Update documentation | Mention transcript files in OPENCLAW_INFRASTRUCTURE.md |

**Total effort:** ~60 lines of code + directory setup + docs update.

---

## Risk Mitigation

### Risk: Transcript directory doesn't exist
**Mitigation:** Check and create directory on server startup.
```javascript
import fs from 'fs';
const transcriptDir = path.join(DASHBOARD_DATA_DIR, 'transcripts');
if (!fs.existsSync(transcriptDir)) {
  fs.mkdirSync(transcriptDir, { recursive: true });
}
```

### Risk: Malformed transcript JSON breaks dashboard query
**Mitigation:** Validate transcript on write; catch and log write errors without blocking spawn result.
```javascript
try {
  fs.writeFileSync(transcriptPath, JSON.stringify(transcript, null, 2));
} catch (err) {
  console.error(`Failed to write transcript: ${err.message}`);
  // Continue; transcript absence is flagged in artifact
}
```

### Risk: UI badge missing on old artifacts (before patch)
**Mitigation:** Provide fallback in UI: if `truthLevel` is absent, default to `'coordinator-simulated'`.
```javascript
const truthLevel = artifact?.truthLevel || 'coordinator-simulated';
```

---

## Documentation Updates Required

### Update: `docs/OPENCLAW_INFRASTRUCTURE.md`

Add section under "Coordinator & Specialist Execution":

```markdown
### Researcher Worker Spawn & Transcript Capture

The researcher stage spawns a real child agent via `openclaw agent run --label ... --output-last-message`.
Worker output is captured synchronously and persisted:

- **Stdout:** Raw worker output (typically JSON)
- **Metadata:** Spawn timestamp, session ID, timeout, outcome
- **Transcript:** Full input/output record stored in `dashboard/data/transcripts/worker-researcher-${taskId}-${runId}.json`

**Truth Metadata:**
- `truthLevel`: Always `'spawned-worker'` for researcher
- `proofStrength`: `'strong'` (healthy output), `'medium'` (reconstructed), or `'weak'` (spawn failed)
- `workerOutcome`: `'completed'`, `'failed'`, `'timeout'`, or `'abandoned'`
- `transcriptPath`: Path to audit trail file

**Validation:**
- Output must pass JSON parse and have required fields (findings, sources, uncertainties, next_actions)
- If parse fails, output is reconstructed from stdout; proofStrength downgraded
- If timeout occurs, `workerOutcome: 'timeout'` is set explicitly
```

---

## Next Steps

1. **Apply must-fix patches in order** (Patches 1–5, total ~60 lines)
2. **Run validation checklist** (automated tests + manual spawn verification)
3. **Update docs** (add transcript section to OPENCLAW_INFRASTRUCTURE.md)
4. **Mark FW-015 Phase 2 complete** with note: "Researcher stage fully workerized with honest metadata"
5. **Defer Target 1 & 2** to Phase 3 (session ID introspection and async announce design)

---

## Summary: Honest Path to Phase 2 Closure

**Current State:** Phase 2 code works; researcher spawns and produces results. Metadata is mostly correct but has 7 refinement gaps.

**Minimal Path:** Fix 5 must-fix targets (60 lines). No architectural changes. No async rewrites. Just tighten labels, add transcript, surface truth to UI.

**Outcome:** Researchers can confidently point at dashboard and say "this stage is backed by a real spawned worker," with proof: real session ID, actual worker output, transcript file, and honest confidence labels.

**Deferrable:** Deep session ID verification (Target 1) and async announce protocol (Target 2) are phase-3+ concerns; phase 2 doesn't need them because spawns are synchronous.

