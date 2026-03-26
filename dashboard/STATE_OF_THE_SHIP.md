# State of the Ship

Last Updated: 03/25/2026, 09:10 p.m. (America/Chicago)

## Active Work
- Crew Chat readability/polish
- Future work capture / mission-control backlog shaping
- Coordinator status clarity improvements

## Recently Finished
- Tightened Crew Chat prompt grounding for Zak-specific responsiveness: recent Zak turns now get explicit recency weight, Zak-directed questions ask for answer-first replies, per-speaker relationship context toward Zak is injected, and stray sexualized prompt contamination was removed.
- Crew Chat personality/memory column can now be collapsed/expanded via a toggle button so the chat stream keeps priority on desktop, while the pane stays hidden on phones.
- Mobile Crew Chat simplified to focus on the chat stream.
- FW-008 added for crew nightly journals.
- Verified Ollama/local-model wiring in dashboard code and routing policy.
- Replaced dashboard usage estimate logic with live `openclaw status --usage` parsing and remaining-percentage display; usage toolbar buttons now use explicit theme overrides so light mode stays readable, and gateway status moved out of the top bar into the sidebar Wi‑Fi indicator.
- Added Zak Whichard as Captain and pinned Crew Chat manual posts to Zak as sender.
- Centered the collapsed-sidebar Wi‑Fi status icon.
- Mobile sidebar now hides behind a floating top-left button and auto-collapses after navigation.
- Dashboard usage parser hardened so Codex/OpenAI remaining percentages don't drop to `n/a` because of CLI formatting variance.
- Zak is now filtered out of synthetic crew-chat generation and personality evolution.
- Social-mode routing now more aggressively stays social when Zak takes conversation into personal/off-duty territory.

## Known Broken / Untrusted
- Coordinator live-status trust remains shaky from user perspective.
- Remote Control UI access over Tailscale is not considered resolved.
- Current session has not yet verified global local-model backup behavior.

## Important Config Truths
- OpenClaw gateway is healthiest on loopback.
- Tailscale Serve should proxy tailnet HTTPS to local loopback dashboard.
- User prefers local-first / tailnet-only exposure, not opening LAN holes.
- `dashboard/server.js` calls host Ollama directly at `http://192.168.86.180:11434/api/chat` with a 60s timeout and 128-token cap.
- Crew Chat routing is local-first by subtype/role; dispatch logs show active use of `localdolphin`, `localmistral`, and `localcode`.
- `dashboard/data/model_routing_policy.json` declares global default fallbacks including `localoss` and `local70b`, though broader OpenClaw runtime fallback consumption still needs confirmation.

## Next Best Actions
1. Audit actual model routing config for local fallbacks/backups.
2. Improve coordinator status clarity with explicit current-task/current-agent panel.
3. Add richer captain-facing Crew Chat UX if desired (reactions, typing indicator, pinned system notices).

- 2026-03-24 1:14 p.m. CDT — Timestamp discipline tightened: visible file/log/doc/header timestamps must be Chicago time, not UTC/Zulu.
