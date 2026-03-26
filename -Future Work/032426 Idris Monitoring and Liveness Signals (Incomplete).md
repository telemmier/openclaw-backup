Last Updated: 2026-03-24 05:46 PM CDT
Created: 2026-03-24 05:37 PM CDT
# Idris Monitoring and Liveness Signals (Incomplete)

## Overview
Make Idris visibly monitor active coordinator tasks so Zak can tell whether work is progressing, waiting, stalled, or simply not refreshing.

## Product Goal
> Add trustworthy liveness signals for coordinator-driven work, including per-task last-progress timestamps, stalled detection, and a global last-status-refresh timestamp in Chicago time.

## Scope
- Idris remains visibly active while any coordinator task is alive.
- Each task shows state: running / waiting / stalled / blocked / complete.
- Each task shows last progress timestamp.
- Dashboard shows last status refresh timestamp.
- Footer / Overview / Coordinator agree on monitoring state.

## Checklist
### Phase 1 — Monitoring signals
Progress note (2026-03-24 05:45 PM CDT): Starting implementation now. Building task liveness derivation, last-progress timestamps, and global refresh visibility across coordinator/overview/footer.
- [x] Add per-task last progress timestamp.
- [x] Add per-task derived liveness state.
- [x] Add global last status refresh timestamp.
- [x] Show Idris monitoring state explicitly.

## Implementation Summary
Implemented monitoring/liveness signals across server + UI: per-task derived liveness state, last progress timestamps, global last status refresh timestamp, and explicit Idris monitoring visibility in coordinator cards, overview live panel, and footer.
