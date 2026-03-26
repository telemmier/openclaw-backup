Last Updated: 2026-03-24T05:00:00.000Z
Created: 2026-03-24T05:00:00.000Z
# Crew Nightly Journal Logs (Incomplete)

## Implementation Tracking Instructions
- This file is the source of truth for implementation status.
- As work is implemented, change checklist items from `[ ]` to `[x]`.
- Checklist markers may use either `- [ ]` / `- [x]` or `* [ ]` / `* [x]`.
- On first implementation work, set JSON status to `in-progress`, update `Last Updated`, and check at least one item.

---

## Overview

Each crew member writes a nightly journal entry reflecting on their day: work accomplished, thoughts on interactions with other crew members, personal reflections on family/home/life aboard the ship. These entries build personality depth and narrative continuity over time.

---

## Product Goal

> Give each crew member a persistent, evolving personal journal that captures daily reflections, building richer personality depth and making the crew feel like real people with inner lives beyond operational duties.

---

## Problem Statement

> Crew members currently have operational personality profiles and chat banter, but no private reflective voice. Without nightly journals, personality evolution is shallow and there is no narrative arc for individual crew members beyond task execution.

---

## Scope

- Add a nightly journal generation trigger (cron/scheduled or heartbeat-driven).
- Generate one journal entry per active crew member per night.
- Entries should reference: work done that day, interactions with other crew, personal thoughts, family/home reflections.
- Persist journal entries per agent in dedicated storage.
- Surface journals in dashboard (read-only crew journal viewer).
- Use local Ollama (or fallback templates) for generation.

---

## Non-Goals (Initial Release)

- No crew member editing their own journals manually.
- No cross-crew journal awareness (crew don't read each other's journals).
- No public sharing of journals outside dashboard.

---

## Core Design Decisions

1. **Privacy-first framing.** Journals are personal reflections, not operational logs. They should feel authentic and private.
2. **Context-aware generation.** Each entry should reference actual events from that day's work log, chat history, and crew interactions.
3. **Personality-consistent voice.** Each crew member's journal should sound like them, informed by their personality profile and evolving summary.

---

## Detailed Behaviour

1. Nightly trigger fires (e.g., 11 p.m. Chicago time).
2. For each active crew member, system gathers: day's work log entries, chat messages involving them, personality state.
3. System generates a journal entry in that crew member's voice.
4. Entry is persisted with date, crew ID, and content.
5. Dashboard journal viewer shows entries per crew member, newest first.

---

## Data Model Changes

- New data file: `dashboard/data/crew_journals.json`
- Per entry: id, agentId, date, content, generatedAt, model used.

---

## New / Modified Components

- `dashboard/server.js` — journal generation trigger + API endpoints.
- `dashboard/src/app.jsx` — journal viewer panel/page.
- `dashboard/data/crew_journals.json` — journal storage.

---

## Testing Requirements

- [ ] Unit test: journal generation produces one entry per active crew member.
- [ ] Integration test: entries reference actual day's events from work log/chat.
- [ ] End-to-end: nightly trigger fires and journals appear in dashboard viewer.

---

## Success Criteria

- Each crew member has a unique-sounding journal entry nightly.
- Entries reference real events from the day.
- Journal viewer is readable and browsable per crew member.

---

## Open Questions

- Should journals be visible to the user immediately or with a delay (next morning)?
- Should there be a "highlights" summary across all crew journals?

---

## Checklist

### Phase 1 — Storage + API
- [ ] Create journal data store and GET/POST API endpoints.
- [ ] Add journal viewer to dashboard.

### Phase 2 — Nightly generation
- [ ] Add scheduled trigger for nightly journal generation.
- [ ] Wire context gathering (work log, chat, personality) into generation prompt.
- [ ] Generate entries using Ollama (with template fallback).

### Phase 3 — Voice + continuity
- [ ] Ensure each crew member's entry sounds like them.
- [ ] Reference previous journal entries for narrative continuity.

---

## Implementation Summary

> *(Not yet implemented.)*
