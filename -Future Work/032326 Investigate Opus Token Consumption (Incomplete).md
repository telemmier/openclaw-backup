Last Updated: 2026-03-23T18:22:24.219421Z
Created: 2026-03-23T14:04:42.815245Z
# Investigate Opus Token Consumption (Incomplete)

## Implementation Tracking Instructions
- This file is the source of truth for implementation status.
- As work is implemented, change checklist items from `[ ]` to `[x]`.
- Add merge/commit metadata inline after each completed PR/phase header in the format: `Merged: YYYY-MM-DD, commit <hash>`.
- If a phase ships partially, mark completed items only and add a short `Remaining:` note under that phase.
- Do not remove unchecked items — keep them visible until delivered.
- When all checklist items are complete, rename the file to replace `(Incomplete)` with `(Complete)` in the filename.

---

## Overview

Understand why Opus usage burns token capacity quickly and implement controls so token spend remains predictable while preserving response quality.

Current Opus usage depletes token capacity too quickly, reducing available runtime and making long sessions unreliable. We need visibility into where tokens are consumed and operational controls to reduce waste.

• Measure token usage sources across main responses, dispatches, and background operations.

• Add dashboard visibility for token consumption trends by model and feature path.

## Product Goal

> Understand why Opus usage burns token capacity quickly and implement controls so token spend remains predictable while preserving response quality.

---

## Problem Statement

> Current Opus usage depletes token capacity too quickly, reducing available runtime and making long sessions unreliable. We need visibility into where tokens are consumed and operational controls to reduce waste.

---

## Scope

- Measure token usage sources across main responses, dispatches, and background operations.
- Add dashboard visibility for token consumption trends by model and feature path.
- Implement mitigation controls (routing rules, summary compaction, verbosity controls, and thresholds).

---

## Non-Goals (Initial Release)

- No full billing reconciliation against provider invoices.
- No model quality benchmarking framework beyond operational token/cost checks.

---

## Core Design Decisions

1. **Observe before optimize.** Add telemetry first to avoid blind tuning.
2. **Preserve quality on critical paths.** Token controls should downgrade non-critical tasks first.

---

## Detailed Behaviour

1. Collect per-request token metadata (in/out/cache) and tag by route/type.
2. Surface token usage in dashboard summary and timeline.
3. Apply policy controls (e.g., route simple prompts to cheaper models, clamp verbosity).
4. Alert when token burn rate exceeds threshold.

---

## Data Model Changes

- Extend dispatch/work telemetry to include token and burn-rate rollups.
- Add policy config fields for routing thresholds and verbosity clamps.

---

## New / Modified Components

- `dashboard/server.js` — token aggregation and policy metadata endpoints.
- `dashboard/src/app.jsx` — token consumption widgets and alerts.
- `docs/model-routing-architecture.md` — policy update notes.

---

## Testing Requirements

- [ ] Unit test: token rollups computed correctly by model and route.
- [ ] Integration test: burn-rate alerts trigger at threshold.
- [ ] End-to-end: policy changes reduce token usage on simple workloads.

---

## Success Criteria

- Token burn rate on non-critical requests decreases measurably.
- Dashboard clearly shows where tokens are spent and why.

---

## Open Questions

- What burn-rate threshold should trigger immediate fallback routing?

---

## Checklist

### Phase 1 — Instrumentation
- [ ] Add token telemetry aggregation by route/model.
- [ ] Display token trend widgets in dashboard.

### Phase 2 — Controls
- [ ] Add policy-based routing/verbosity controls.
- [ ] Add alerting for high burn-rate windows.

---

## Implementation Summary

> Fill this in when the feature is complete. Summarise what was built, where to find it, and any deviations from the original plan.

*(Not yet implemented.)*
