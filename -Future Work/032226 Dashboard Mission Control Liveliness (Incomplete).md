Last Updated: 2026-03-23T18:22:24.219824Z
Created: 2026-03-23T18:22:24.219814Z
# Dashboard Mission Control Liveliness (Incomplete)

## Implementation Tracking Instructions
- This file is the source of truth for implementation status.
- As work is implemented, change checklist items from `[ ]` to `[x]`.
- Add merge/commit metadata inline after each completed PR/phase header in the format: `Merged: YYYY-MM-DD, commit <hash>`.
- If a phase ships partially, mark completed items only and add a short `Remaining:` note under that phase.
- Do not remove unchecked items — keep them visible until delivered.
- When all checklist items are complete, rename the file to replace `(Incomplete)` with `(Complete)` in the filename.

---

## Overview

Give the dashboard a true “mission control” feel so Zak can glance at it and immediately understand what agents are active, what is idle, what projects are moving, and where intervention is needed.

The current dashboard shows useful data, but it still feels mostly static. It lacks high-signal live operational views (agent presence, real-time activity feed, project momentum), making it harder to perceive system state at a glance.

• Add a top Mission Control status bar with live counts for active/idle/blocked agents, queue depth, and in-progress projects.

• Add a live agent constellation panel (card grid) with status, model, current task, and elapsed time.

## Product Goal

> Give the dashboard a true “mission control” feel so Zak can glance at it and immediately understand what agents are active, what is idle, what projects are moving, and where intervention is needed.

---

## Problem Statement

> The current dashboard shows useful data, but it still feels mostly static. It lacks high-signal live operational views (agent presence, real-time activity feed, project momentum), making it harder to perceive system state at a glance.

---

## Scope

- Add a top Mission Control status bar with live counts for active/idle/blocked agents, queue depth, and in-progress projects.
- Add a live agent constellation panel (card grid) with status, model, current task, and elapsed time.
- Add an activity timeline feed showing recent events (dispatches, transitions, failures, completions).
- Add project momentum widgets for completed today, avg cycle time, stalled work, and return/kickback rate.

---

## Non-Goals (Initial Release)

- No advanced forecasting or predictive planning.
- No full RBAC/permissions layer for dashboard widgets.

---

## Core Design Decisions

1. **Operations-first layout.** Prioritize high-signal, low-latency components (status bar + timeline + agent states) over decorative analytics.
2. **Event-driven data model.** Use append-only events (dispatch/activity) to derive live counters and history views consistently.
3. **Graceful degradation.** If one stream fails (e.g., dispatch telemetry), the dashboard still renders with partial data and visible warnings.

---

## Detailed Behaviour

1. Dashboard loads and immediately fetches mission-control payload (`/api/dashboard` + live feeds).
2. Top status bar renders live counts with color-coded health states.
3. Agent cards render in a grid and animate subtly on status changes (working/idle/blocked).
4. Timeline panel streams newest events first and supports quick filtering (agent/model/project).
5. Project momentum cards summarize throughput and highlight stalled work needing action.
6. Clicking an agent card opens detail context (task, owner, model, last event, token/cost snapshot).

---

## Data Model Changes

- Extend telemetry payload with per-agent runtime status and last heartbeat metadata.
- Add/expand event records for timeline rendering (`type`, `actor`, `project`, `status`, `timestamp`, `meta`).
- Add derived counters for mission bar (`activeAgents`, `idleAgents`, `blockedAgents`, `projectsInProgress`, `queueDepth`).

---

## New / Modified Components

- `dashboard/src/app.jsx` — mission control header, agent constellation, timeline, momentum widgets.
- `dashboard/server.js` — endpoints/aggregation logic for live status and event feed.
- `dashboard/data/dispatch_log.json` — primary event source for model dispatch activity.
- `dashboard/data/work_log.json` — source for completion/change summaries surfaced in timeline.

---

## Testing Requirements

- [ ] Unit test: mission bar counters derive correctly from mocked telemetry.
- [ ] Integration test: agent card state transitions render and update correctly.
- [ ] End-to-end: timeline receives new event and appears live without full reload.

---

## Success Criteria

- Zak can identify active vs idle vs blocked agents within 3 seconds of opening the dashboard.
- Timeline reflects new events in near real-time and helps diagnose progress/stalls.
- Project momentum cards clearly show throughput and bottlenecks.

---

## Open Questions

- Should timeline updates use polling or server-sent events/websocket first?
- Which exact statuses should count as “blocked” in initial release?
- Do we include estimated cost in mission bar or only in model panel?

---

## Checklist

### Phase 1 — Mission header + telemetry plumbing
- [ ] Add mission control status bar with live counters.
- [ ] Extend backend payload with agent/project status aggregates.

### Phase 2 — Agent constellation + timeline
- [ ] Build live agent card grid with state indicators.
- [ ] Build timeline feed with event filtering and newest-first ordering.

### Phase 3 — Momentum widgets
- [ ] Add throughput and stall widgets.
- [ ] Highlight risk conditions (stale projects, repeated returns).

---

## Implementation Summary

> Fill this in when the feature is complete. Summarise what was built, where to find it, and any deviations from the original plan.

*(Not yet implemented.)*
