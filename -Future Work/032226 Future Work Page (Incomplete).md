Last Updated: 2026-03-23T18:22:24.219911Z
Created: 2026-03-23T18:22:24.219908Z
# Future Work Page (Incomplete)

## Implementation Tracking Instructions
- This file is the source of truth for implementation status.
- As work is implemented, change checklist items from `[ ]` to `[x]`.
- Add merge/commit metadata inline after each completed PR/phase header in the format: `Merged: YYYY-MM-DD, commit <hash>`.
- If a phase ships partially, mark completed items only and add a short `Remaining:` note under that phase.
- Do not remove unchecked items — keep them visible until delivered.
- When all checklist items are complete, rename the file to replace `(Incomplete)` with `(Complete)` in the filename.

---

## Overview

Provide a centralized Future Work page where the crew can see upcoming ideas, planned features, and placeholders for tasks, mirroring the Work Log layout but focusing on what still needs to be built.

There is no current surface for tracking planned enhancements, and the Work Log only captures completed work. Without a dedicated Future Work page, it is hard to coordinate upcoming efforts or keep a shared backlog visible inside the dashboard.

• Add storage and API endpoints for future work entries in the dashboard backend.

• Create a Future Work page in the React UI with a form to add new planned items and a list view similar to the Work Log.

## Product Goal

> Provide a centralized Future Work page where the crew can see upcoming ideas, planned features, and placeholders for tasks, mirroring the Work Log layout but focusing on what still needs to be built.

---

## Problem Statement

> There is no current surface for tracking planned enhancements, and the Work Log only captures completed work. Without a dedicated Future Work page, it is hard to coordinate upcoming efforts or keep a shared backlog visible inside the dashboard.

---

## Scope

> Bullet list of exactly what will be built or changed as part of this feature.

- Add storage and API endpoints for future work entries in the dashboard backend.
- Create a Future Work page in the React UI with a form to add new planned items and a list view similar to the Work Log.
- Document the new feature in the dashboard README and overall documentation.

---

## Non-Goals (Initial Release)

> Explicitly call out what is intentionally NOT included in this implementation to prevent scope creep.

- We will not implement editing of future entries beyond creation and list viewing.
- We will not add role-based permissions on who can submit future work items in this round.

---

## Core Design Decisions

1. **Reuse Work Log pattern.** The Future Work page will mirror the Work Log page so the crew experiences a familiar interface, reducing development effort.
2. **Persist JSON file.** Store entries in `dashboard/data/future_work.json` so they survive restarts without needing a database.

---

## Detailed Behaviour

1. Crew visits the Future Work tab in the sidebar.
2. They see a short form (title + description + owner/notes) at the top and a chronologically ordered list of pending entries.
3. Submitting the form POSTs to `/api/future-work`; the server prepends the entry to `future_work.json` with timestamps.
4. The list updates immediately via the dashboard’s fetch refresh.

---

## Data Model Changes

> No data model changes required beyond the new JSON collection `future_work.json`.

---

## New / Modified Components

- `dashboard/data/future_work.json`: stores the pending future work entries.
- `/api/future-work` GET/POST routes in `server.js`: surfaces the new list and accepts new submissions.
- Sidebar page entry within `src/app.jsx`: renders the form and list plus new section in the `SECTIONS` array.

---

## Testing Requirements

- [ ] Unit test: verify POST /api/future-work persists entries.
- [ ] Integration test: ensure the Future Work page fetches `/api/future-work` and renders entries.
- [ ] End-to-end: submit a future request and confirm it appears in the UI.

---

## Success Criteria

- Crew can create future work entries from the dashboard.
- Entries appear immediately on the new Future Work tab.
- Data is persisted between dashboard restarts.

---

## Open Questions

- Should future entries support a status (e.g., idea, planned, blocked)?
- Do we need notifications when new future items are added?

---

## Checklist

### Phase 1 — Backend & data storage
- [ ] Add JSON store and API routes for future work entries.
- [ ] Implement POST handler to append entries with timestamps.

### Phase 2 — UI and documentation
- [ ] Add Future Work tab with form and list view.
- [ ] Document the new page and update README/documentation.

---

## Implementation Summary

> *(Not yet implemented.)*
