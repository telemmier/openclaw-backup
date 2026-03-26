Last Updated: 2026-03-23T15:07:57.400228Z
Created: 2026-03-23T15:07:57.400228Z
# Provider Billing API Usage Source of Truth (Incomplete)

## Implementation Tracking Instructions
- This file is the source of truth for implementation status.
- As work is implemented, change checklist items from `[ ]` to `[x]`.
- Add merge/commit metadata inline after each completed PR/phase header in the format: `Merged: YYYY-MM-DD, commit <hash>`.
- If a phase ships partially, mark completed items only and add a short `Remaining:` note under that phase.
- Do not remove unchecked items — keep them visible until delivered.
- When all checklist items are complete, rename the file to replace `(Incomplete)` with `(Complete)` in the filename.

---

## Overview

Replace estimated local token counters with provider-billing source of truth so OpenAI and Anthropic 5-hour/weekly usage displayed in the dashboard matches actual account usage.

The current usage toolbar estimates consumption from local OpenClaw session telemetry and can undercount weekly Anthropic usage (or any off-session usage). This causes incorrect limit confidence.

• Integrate OpenAI and Anthropic usage/billing endpoints for true account-level usage.

• Update usage backend logic to merge provider data into toolbar payload.

## Product Goal

> Replace estimated local token counters with provider-billing source of truth so OpenAI and Anthropic 5-hour/weekly usage displayed in the dashboard matches actual account usage.

---

## Problem Statement

> The current usage toolbar estimates consumption from local OpenClaw session telemetry and can undercount weekly Anthropic usage (or any off-session usage). This causes incorrect limit confidence.

---

## Scope

- Integrate OpenAI and Anthropic usage/billing endpoints for true account-level usage.
- Update usage backend logic to merge provider data into toolbar payload.
- Expose reset datetimes and source markers (`provider-api` vs `estimate`) in dashboard UI.

---

## Non-Goals (Initial Release)

- No historical cost analytics beyond current rolling windows.
- No invoice reconciliation workflow.

---

## Core Design Decisions

1. **Provider APIs are source of truth.** Local telemetry remains fallback-only.
2. **Fail soft.** If provider API fails, show stale/fallback indicator rather than blank data.

---

## Detailed Behaviour

1. Dashboard backend requests usage from provider APIs.
2. Usage payload returns five-hour and weekly values + reset timestamps from provider windows.
3. UI displays exact values and labels data source.
4. On API failure, backend returns fallback estimate plus warning flag.

---

## Data Model Changes

- Add provider-usage cache structure with fetch timestamp and staleness marker.
- Add config for provider usage API credentials/scopes.

---

## New / Modified Components

- `dashboard/server.js` — provider usage fetchers and fallback logic.
- `dashboard/src/app.jsx` — toolbar source-of-truth labels + warning state.
- `dashboard/data/usage_limits.json` — may be reduced to fallback guardrails only.

---

## Testing Requirements

- [ ] Unit test: provider response parsing for OpenAI and Anthropic.
- [ ] Integration test: usage toolbar shows provider values when available.
- [ ] End-to-end: simulated provider outage triggers fallback warning.

---

## Success Criteria

- Anthropic and OpenAI usage shown in dashboard matches provider dashboards.
- Reset timestamps and usage values remain accurate across refreshes.

---

## Open Questions

- Which exact Anthropic/OpenAI endpoints/scopes are available in this environment?

---

## Checklist

### Phase 1 — Provider data plumbing
- [ ] Add OpenAI usage fetch and parser.
- [ ] Add Anthropic usage fetch and parser.

### Phase 2 — UI and fallback
- [ ] Update usage toolbar with provider/fallback source labels.
- [ ] Add staleness/warning indicators for fallback mode.

---

## Implementation Summary

> Fill this in when the feature is complete. Summarise what was built, where to find it, and any deviations from the original plan.

*(Not yet implemented.)*
