# Session Handoff

Last Updated: 03/25/2026, 09:10 p.m. (America/Chicago)
Owner: Idris / Zak

## Purpose
This is the fast handoff file for any new session, sub-agent, or alternate dashboard agent. Keep it short and current.

## Update Rule
After any meaningful implementation, config change, or user decision, update this file in the same turn.

## Current Priorities
- Stabilize trustworthy coordinator live-status visibility in dashboard.
- Continue Crew Chat polish after Zak-as-captain identity changes.
- Verify/localize local-model routing and fallback behavior across OpenClaw and Crew Chat.
- Revisit remote Control UI access later; current best-known stable pattern is loopback + Tailscale Serve.

## Recently Finished
- Added a Crew Chat personality/memory pane toggle so the sidebar column can collapse/expand on desktop while remaining hidden on mobile width for a focused chat stream.
- Crew Chat mobile layout simplified so mobile prioritizes the chat stream over side panes.
- Future Work item FW-008 created for nightly per-crew-member journal logs.
- Verified local Ollama routing is in fact wired in dashboard/server code and policy files.
- Crew Chat uses direct local-only Ollama chat calls to `http://192.168.86.180:11434/api/chat` with per-subtype/per-role routing and a template fallback if local generation fails.
- Dashboard top usage counter now queries `openclaw status --usage` directly instead of estimating from local session telemetry, shows remaining percentages, uses explicit light/dark theme-aware toolbar button colors, and no longer carries the gateway status pill in the top bar.
- Zak Whichard is now represented in `dashboard/data/crew_agents.json` as Captain, Crew Chat manual posts are pinned to Zak as the sender, and the collapsed-sidebar Wi‑Fi status icon is centered.
- Verified Kael's identity-drift replies were local-model outputs (`localcode`/`deepseek-coder:33b`); Crew Chat guardrails were hardened and conversational Kael routing was moved off the code model.
- Mobile sidebar now fully hides behind a floating top-left button and auto-collapses after nav selection.
- Dashboard usage parsing was hardened after the remaining-percentage switch caused Codex/OpenAI to show `n/a`, and the usage fetch path now caches results for one minute and only runs when the panel is open.
- Zak is now a manual-only human participant in crew systems; synthetic responder pools and personality memory exclude him.
- Crew social mode was loosened again: personal/family/home/etc. topics now force social handling instead of snapping back to operational mode.
- Crew Chat prompt grounding now treats Zak as a specifically known human captain instead of a generic audience: recent Zak turns are broken out separately and upweighted, Zak-directed questions explicitly ask for answer-first behavior, and per-speaker relationship hints toward Zak were added. Also removed stray sexualized prompt text that was contaminating tone.

## Known Truths
- User wants America/Chicago timestamps with a.m./p.m. in user-facing surfaces.
- Future Work markdown guides are the source of truth for detail, timestamps, and checklist-derived status.
- Coordinator-first model: Idris receives requests first, then dispatches specialists.
- Best-known stable OpenClaw remote pattern: `gateway.bind=loopback` and Tailscale Serve proxies `https://titan-1.camel-diatonic.ts.net` to `http://127.0.0.1:18789`.
- Global model routing policy includes local backups in defaults: `localoss` and `local70b` sit behind OpenAI/Anthropic aliases in `dashboard/data/model_routing_policy.json`.
- Crew Chat local routing aliases are wired in `dashboard/server.js`: `localphi -> phi3:latest`, `localmistral -> mistral:latest`, `localcode -> deepseek-coder:33b`, `localmix -> mixtral:latest`, `local70b -> llama3:70b`, `localdolphin -> Dolphin3:8b`.

## Open Questions / Pending Verification
- Whether Crew Chat already has Zak/captain profile support in code or still needs implementation.
- Whether CLAUDE/dashboard-side direct edits have been fully reflected in workspace docs.
- Whether non-Crew-Chat runtime agents actually consume `dashboard/data/model_routing_policy.json` as an executable fallback source vs dashboard-only telemetry/policy metadata.

## Files To Check First
- `docs/OPENCLAW_INFRASTRUCTURE.md`
- `workLog.md`
- `dashboard/data/work_log.json`
- `memory/2026-03-24.md`
- `dashboard/server.js`
- `dashboard/src/app.jsx`

- 2026-03-24 1:14 p.m. CDT: Tightened timestamp-writing policy so human-facing file content (docs, logs, markdown headers, Future Work guides) must use America/Chicago with 12-hour a.m./p.m.; no more UTC/Zulu in visible headers.
