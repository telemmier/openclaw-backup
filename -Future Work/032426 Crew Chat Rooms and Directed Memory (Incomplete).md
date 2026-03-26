Last Updated: 2026-03-24 09:23 PM CDT
Created: 2026-03-24T14:42:00.000Z
# Crew Chat Rooms and Directed Memory (Incomplete)

## Implementation Tracking Instructions
- This file is the source of truth for implementation status.
- As work is implemented, change checklist items from `[ ]` to `[x]`.
- Checklist markers may use either `- [ ]` / `- [x]` or `* [ ]` / `* [x]`.
- On first implementation work, set JSON status to `in-progress`, update `Last Updated`, and check at least one item.

---

## Overview

Allow Zak to create separate crew chat rooms, choose which crew members are invited to each room, and persist per-crewmember directed commitments/reminders so orders like “Kael, remember this later” remain active across subsequent messages.

---

## Product Goal

> Turn Crew Chat from a single shared scrolling room into a lightweight ship comms system with multiple crew rooms, selective membership, and persistent directed memory/commitment tracking.

---

## Problem Statement

> Crew Chat currently behaves like one shared room with shallow short-context memory. Directed reminders to specific crew members fall out of context after a few messages, and there is no way to create separate conversation spaces with different invited participants.

---

## Scope

- Add multiple Crew Chat rooms/channels.
- Allow user to create a room and select invited crew members.
- Persist room membership and room message history.
- Add per-crewmember directed commitment/reminder extraction.
- Feed unresolved commitments back into future prompts for the assigned crew member.
- Surface active commitments in dashboard UI.

---

## Non-Goals (Initial Release)

- No fine-grained permissions beyond invited/not invited.
- No external messaging integration for crew rooms.
- No automatic commitment due-date inference beyond simple phrasing unless later added.

---

## Core Design Decisions

1. **Rooms are first-class context boundaries.** Prompt context and invited crew should be room-specific.
2. **Zak directives become commitments.** When Zak directs a reminder/order to a specific crew member, it should persist until resolved.
3. **Synthetic crew remain synthetic only.** Zak is visible and authoritative in rooms, but never generated synthetically.

---

## Detailed Behaviour

1. User creates a room (e.g. `#bridge`, `#science`, `#engineering`) and selects invited crew.
2. Messages only appear in that room’s history.
3. If Zak says “Kael, remember to rerun the scan later,” system stores an open commitment assigned to Kael within relevant room/global context.
4. Future prompts for Kael include unresolved commitments relevant to the current room.
5. When Kael reports completion or Zak marks resolved, commitment is cleared/closed.

---

## Data Model Changes

- New room store: `dashboard/data/crew_chat_rooms.json`
- New commitments store: `dashboard/data/crew_chat_commitments.json`
- Existing message store updated to include `roomId`

---

## New / Modified Components

- `dashboard/server.js` — room CRUD, membership, commitment extraction/storage, room-aware APIs
- `dashboard/src/app.jsx` — room selector/creator, invited crew picker, commitment views
- `dashboard/data/crew_chat_messages.json` — add room scoping
- `dashboard/data/crew_chat_rooms.json`
- `dashboard/data/crew_chat_commitments.json`

---

## Testing Requirements

- [ ] Room creation and membership persistence works.
- [ ] Messages are isolated per room.
- [ ] Directed reminders from Zak create commitments for the intended crew member.
- [ ] Commitments are injected into future prompts and influence follow-up responses.
- [ ] Zak never appears as synthetic speaker in any room.

---

## Success Criteria

- Zak can create separate rooms and choose invited crew.
- Directed reminders persist across later messages.
- Crew responses reflect unresolved commitments naturally.
- Room histories and memberships remain stable across reloads.

---

## Checklist

### Phase 1 — Rooms
Progress note (2026-03-24 09:22 PM CDT): Starting room support implementation for Crew Chat with room-aware storage, room creation, invited-crew membership, and room switching.
- [x] Add room data store and room-aware message schema.
- [x] Add room creation UI and invited-crew selection.
- [x] Add room switching in Crew Chat UI.

### Phase 1 Completion Notes
- Added `crew_chat_rooms.json` room store with default `#bridge` room.
- Crew chat messages are now room-aware via `roomId`.
- Added room creation API and basic room switching UI in Crew Chat.

### Phase 2 — Directed memory
- [ ] Add commitment extraction from Zak/manual messages.
- [ ] Persist per-crewmember open commitments.
- [ ] Inject unresolved commitments into future prompt context.

### Phase 3 — UX and cleanup
- [ ] Add active commitments UI.
- [ ] Add completion/resolution flow.
- [ ] Backfill old single-room history into default room.

---

## Implementation Summary

> *(Not yet implemented.)*
