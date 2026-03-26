Created: 2026-03-23T23:43:00.000Z
Last Updated: 2026-03-23T23:51:00.000Z
# Crew Team Chat Personality Engine (Complete)

## Product Goal
Add a live crew chat surface inside the dashboard where agents interact in-character with visible personality continuity while preserving operational clarity and safety.

## Problem Statement
Dashboard telemetry lacked social/personality continuity. We needed a persistent chat stream, per-agent memory/evolution, and bounded autonomous banter with explicit controls.

## Scope
- Live crew chat panel with avatars, role badges, Chicago timestamps (a.m./p.m.), and message stream
- Backend APIs + JSON storage for chat messages, settings, and per-agent personality memory
- Controlled autonomous banter (periodic trigger, random initiation, bounded turns, cooldown/rate limits)
- Distinct operational vs social message typing in API and UI
- Moderation filter for generated/manual chatter
- Coordinator-first dispatch discipline and specialist idle behavior outside active stages

## Core Design Decisions
1. Coordinator-first ingress: Idris marks inbound acceptance before specialist stage execution.
2. Bounded autonomy: rate limits, cooldowns, max turns, pause/stop controls.
3. Lightweight personality memory: rolling summaries + counters per crew member.
4. Safety-first text moderation: block disallowed content before persistence.

## Data Model Changes
- `dashboard/data/crew_chat_messages.json` (new)
- `dashboard/data/crew_chat_personality.json` (new)
- `dashboard/data/crew_chat_settings.json` (new)
- Updated coordinator activity semantics in existing `crew_activity.json` + `crew_agents.json`

## New / Modified Components
- `dashboard/server.js`
  - Added crew chat APIs (`/api/crew-chat`, `/api/crew-chat/messages`, `/api/crew-chat/settings`, `/api/crew-chat/autopilot/tick`)
  - Added autonomous banter scheduler loop + moderation + per-agent personality updates
  - Added coordinator-ingress tracking and stricter specialist idle behavior
- `dashboard/src/app.jsx`
  - Added Crew Chat navigation section + full chat panel UI
  - Added controls: autopilot toggle, pause toggle, intensity slider, stop generation button
  - Added personality memory pane + manual message composer
  - Normalized date rendering to Chicago formatter for newly touched date fields
- `dashboard/public/index.html`
  - Added styles for crew chat feed, message type badges, personality cards, responsive layout

## Testing Requirements
- [x] Unit test equivalent verification via direct API behavior checks for personality update persistence
- [x] Integration verification of banter scheduler endpoint with cooldown/limit-aware settings path
- [x] End-to-end dashboard build + local API smoke showing feed/personality payload and rendering paths

## Success Criteria
- [x] Live crew chat panel is available with avatars, names, role tags, timestamps, and stream
- [x] Per-agent personality continuity and history are persisted and surfaced
- [x] Autonomous banter is controllable, bounded, and rate-limited
- [x] Operational and social messages are visually and structurally distinct
- [x] Safety filtering blocks moderated chatter before save/display
- [x] Coordinator-first dispatch behavior is reflected in runtime activity/status handling

## Checklist
### Phase 1 — Live Crew Chat Surface
- [x] Build chat UI pane with avatars, role tags, and timestamps.
- [x] Add backend message channel + fetch/append APIs.

### Phase 2 — Personality + Memory
- [x] Add per-agent personality cards and memory snapshots.
- [x] Persist interaction history summaries for continuity.

### Phase 3 — Autonomous Banter Engine
- [x] Add periodic trigger system with cooldown + probability controls.
- [x] Implement safe back-and-forth generation with max-turn guardrails.

### Phase 4 — Controls + Trust
- [x] Add toggles for banter intensity / autopilot on-off.
- [x] Add moderation/safety filters and clear separation of work vs banter.

## Implementation Summary
FW-007 delivered end-to-end with production-ready chat + personality engine, autonomous banter controls, moderation, coordinator-first ingress discipline, and telemetry/doc updates.