# OpenClaw Infrastructure & Dashboard Documentation

Last Updated: 03/25/2026, 09:10 p.m. (America/Chicago)
Owner: Idris / Zak

## Purpose
This page is the canonical operational documentation for the full OpenClaw stack and the dashboard surface.

## Mandatory Update Rule
After every feature implementation or code/configuration change, update this document in the same change set.

## Environment
- Runtime host: Titan (WSL2)
- Workspace root: `/home/zakwhich/.openclaw/workspace`
- Dashboard app: `dashboard/`
- Dashboard port: `4040`
- Gateway binary: `/home/zakwhich/.npm-global/bin/openclaw`

## OpenClaw Core
- Gateway health/status via `openclaw gateway status --json`
- Global status via `openclaw status --json`
- Session orchestration supports main + sub-agent runs

## Dashboard Architecture
- Backend: Express (`dashboard/server.js`)
- Frontend: React bundled via esbuild (`dashboard/src/app.jsx` -> `dashboard/public/app.js`)
- Static shell/CSS: `dashboard/public/index.html`
- Data store: JSON files in `dashboard/data/`
- Hot reload loop: server watches `src/app.jsx` + `public/index.html`, auto-runs build, and clients poll `/api/build-meta` to auto-refresh on new build stamp.

## Key Dashboard Data Files
- `dashboard/data/future_work.json` — structured Future Work records
- `dashboard/data/work_log.json` — detailed dashboard work log feed
- `dashboard/data/dispatch_log.json` — model dispatch events
- `dashboard/data/dev_tasks.json` — dev-cycle task pipeline
- `dashboard/data/work_streams.json` / `agent_runs.json` / `agent_events.json` — orchestration telemetry

## Future Work System Contract
- UI table rows come from `future_work.json` entries.
- Each FW item should reference a markdown guide via notes line:
  - `Guide: <filename>.md`
- Linked guide markdown files live in `-Future Work/`.
- Future Work detail pane renders linked markdown verbatim.
- Guide markdown must include top timestamps:
  - `Created: <iso>`
  - `Last Updated: <iso>`
- Future Work Created/Updated columns are sourced from those markdown header fields.
- Status derivation reads markdown checklist markers from either format:
  - `- [ ] / - [x]`
  - `* [ ] / * [x]`

### Implementation Start Enforcement (FW items)
When implementation starts for an FW item, mandatory same-turn updates are:
1. Set status to `in-progress`.
2. Update guide `Last Updated` header.
3. Mark at least one checklist item complete.
4. Add one brief progress note in the guide.
5. Record both work logs.
## Sidebar / UI Notes
- Sidebar uses compact rail behavior when collapsed.
- Systems label is hidden in collapsed mode; status pill remains.
- Sidebar craft image uses `dashboard/public/images/wireframe-ship.svg`.
- Crew Chat now has a personality/memory sidebar toggle: the right-hand pane can collapse/expand and the layout reflows to the two-column channel/stream grid, while the button hides on narrow screens where the pane stays hidden by default.

## Recent Platform Decisions
- Work Log and dashboard work_log feed are both required telemetry for meaningful changes.
- Future work IDs were normalized to sequential `FW-###` by creation order.
- Future detail content must match markdown source exactly (no synthetic reformatting).
- FW-004 completed: coordinator now runs real role-based workflow orchestration (researcher/builder/reviewer/writer) with structured handoff packets, role contracts/tool restrictions, bounded iterations, strictness/confidence guardrails, and stream/run/event telemetry persistence.
- Coordinator UI now exposes workflow state (role, loops, strictness, artifact/durable-memory counts), allows running next stage, and shows live orchestration event feed.
- Cross-session continuity now has two explicit workspace artifacts: `docs/SESSION_HANDOFF.md` for concise handoff context and `dashboard/STATE_OF_THE_SHIP.md` for terse operational truth.
- `AGENTS.md` and `CLAUDE.md` are required to remain semantically synchronized until/unless a single-source OpenClaw mechanism replaces the mirror pattern.
- Verified Ollama integration exists in dashboard runtime: Crew Chat sends direct local requests to host Ollama at `http://192.168.86.180:11434/api/chat`, using alias mapping plus subtype/role routing (`localdolphin`, `localmistral`, `localcode`, etc.) and a local/template fallback path on failure.
- `dashboard/data/model_routing_policy.json` currently declares global default fallbacks including `localoss` and `local70b`; this is confirmed as policy/config data, while full non-dashboard runtime enforcement still requires separate validation.
- Dashboard usage telemetry now uses the same `openclaw status --usage` pathway as the CLI instead of estimating from local session token totals, so the top usage counter reflects provider-reported OpenAI/Codex remaining percentages and reset windows.
- FW-015 Phase 2 landed for the coordinator researcher stage: `maybeRunCoordinatorTick()` now routes researcher through a real spawned worker path (`openclaw agent run`) instead of `mockRoleOutput()`, persists honest worker metadata (`truthLevel`, `runtimeTruthSource`, `workerSessionId`, `workerRunId`, `workerSessionKey`, `announceStatus`, `announceSummary`, started/completed/outcome timestamps) on artifacts/runs/invocations/dispatch records, and exposes `/api/coordinator/tasks/:id/worker-announce` as the announce-ingest integration point for future native OpenClaw announce wiring. Other specialist roles remain simulated and are still labeled that way.
- FW-015 Phase 2 stale-provisional-run bug fixed: When the server restarted mid-spawn, provisional runs (`lifecycle:'running', _provisional:true`) were orphaned in `agent_runs.json`, causing the coordinator's `hasActive` guard to permanently block re-processing of those tasks. Fix applied in two places: (1) `app.listen()` startup now scans for and removes stale provisionals before the coordinator tick loop starts; (2) manual cleanup was applied to unblock previously stuck tasks. Verification: two back-to-back fresh tasks confirmed researcher workers fire correctly and persist transcripts to `dashboard/data/transcripts/` with `truthLevel:'spawned-worker'`, `proofStrength:'strong'`, and valid `findings[]`. Worker spawn takes ~25s and produces clean JSON output (no outputReconstruction needed).
- Top toolbar usage buttons now use explicit theme-aware colors, including a dedicated light-theme override, so button labels stay readable in both dark and light themes.
- Removed the gateway status pill from the top usage toolbar; the left sidebar now uses a Wi‑Fi icon status indicator in place of the prior Systems online/offline text pill.
- Added Zak Whichard to the crew registry as Captain with portrait asset `dashboard/public/images/zak_captain.png`; Crew Chat manual messages now post as Zak by default instead of selectable crew identities.
- In collapsed sidebar mode, the Systems Wi‑Fi status icon is now centered rather than drifting toward the outer edge.
- Crew Chat guardrails were hardened after a verified local-model identity drift incident: conversational routing no longer sends Kael's operational chat through `deepseek-coder:33b`, prompts now inject explicit identity rules (never claim to be Zak, never claim to be an AI/OpenAI model, never speak as another crew member), and generated replies are sanitized before posting.
- On mobile, the sidebar can now hide completely behind a floating top-left button; tapping a navigation item auto-collapses the drawer.
- The dashboard usage parser was updated to be more tolerant of CLI formatting when reading `openclaw status --usage` so Codex/OpenAI remaining percentages do not fall back to `n/a` from spacing or bullet-character differences.
- Usage data now loads lazily: the dashboard only requests `openclaw status --usage` when the usage panel is expanded, and the result is cached for one minute so repeated refreshes (especially Claude usage) stop hitting the provider unnecessarily.
- Zak is now explicitly marked as `human: true` and `manualOnly: true` in the crew registry; synthetic chat generation and personality-memory updates filter him out, so the crew can address Zak but the system will not generate messages as Zak.
- Crew social chat has been retuned away from work-first drift: social prompts now explicitly allow off-duty/personal conversation to stay off the rails, unknown personal details may be invented subtly in-character, and fallback/opening lines no longer yank every exchange back toward ship operations.
- Social/off-duty drift was loosened further: personal-topic detection now forces social mode, reactive replies stay social when Zak steers into family/home/preferences/etc., and autopilot generates operational chatter far less often.
- Crew Chat autopilot intentionally quiets itself after a short burst: `maxTurnsPerBurst` (default 4) plus `cooldownSec` (120s), the hourly `socialMessagesPerHourLimit`, duplicate suppression, and the hard-coded `#bridge` target keep other rooms quiet until the next permitted burst. Tuning those limits or staying inside `#bridge` is currently the only way to keep the autopilot flowing without long pauses.
- 03/25/2026 09:50 p.m. CDT — Crew Chat now exposes an explicit room-purge control via `POST /api/crew-chat/rooms/:id/purge` plus a matching UI button. It requires confirmation, removes only the selected room's messages, preserves room metadata, and refreshes the feed after completion. Verified `npm run build` after the change.
- On mobile (<900px) the channel rail and personality pane stay hidden, so a new `room-selector-mobile` dropdown sits above the feed (sharing the same room list/membership badges) to keep channel switching reliable even when the rail stays collapsed.
- 03/25/2026 09:27 p.m. CDT — Crew Chat prompt-grounding was tightened for Zak-specific responsiveness: server-side prompt assembly now explicitly treats Zak as a real human captain the crew knows personally, adds per-speaker relationship guidance toward Zak, isolates and upweights Zak’s last few turns in context, and instructs direct-answer-first behavior when Zak is asking a real question. Also removed stray sexualized prompt contamination from crew system prompts to reduce generic/drifting/off-tone replies. Verified `npm run build` after the change.

## Operations Runbook
### Rebuild frontend
- `cd dashboard && npm run build`

### Start dashboard
- `cd dashboard && npm start`

### Check gateway
- `openclaw gateway status`

### Check OpenClaw status
- `openclaw status`

## Change Checklist (required each update)
- [x] Update this documentation page with what changed
- [x] Update `workLog.md`
- [x] Update `dashboard/data/work_log.json`
- [x] Verify dashboard still builds (`npm run build`)

## Crew Chat Guardrails (2026-03-24 8:55 a.m. America/Chicago)
- Verified via `dashboard/data/crew_chat_messages.json` + `dashboard/data/dispatch_log.json` that problematic Kael replies at 8:25 a.m. Chicago did come from the local Ollama path, specifically `localcode` / `deepseek-coder:33b`.
- Lesson learned: code-specialized local models are a poor fit for improvisational character chat, even when the plumbing is correct.
- Current guardrail strategy:
  - conversational/reactive crew chat should favor `Dolphin3:8b` / `mistral:latest`, not code-specialized models,
  - all crew prompts inject explicit identity rules,
  - Zak is treated as a real/manual participant and should not be impersonated by synthetic crew,
  - generated replies are sanitized for banned assistant-model phrases before persistence,
  - long replies that finish without a sentence terminator now trigger the completeness heuristic so generation re-runs before those fragments persist, preventing the Crew Chat feed from cutting off mid-sentence.
- Character/backstory growth should be promoted into durable canon deliberately, then fed into prompt context on future turns.

## FW-007 Delivered — Crew Chat + Personality Engine (2026-03-23 6:51 p.m. America/Chicago)
- Added backend crew-chat subsystem in `dashboard/server.js`:
  - `GET /api/crew-chat`
  - `POST /api/crew-chat/messages`
  - `PATCH /api/crew-chat/settings`
  - `POST /api/crew-chat/autopilot/tick`
- Added persistent chat/personality/settings stores:
  - `dashboard/data/crew_chat_messages.json`
  - `dashboard/data/crew_chat_personality.json`
  - `dashboard/data/crew_chat_settings.json`
- Implemented autonomous banter engine with:
  - periodic polling loop (`setInterval`),
  - random initiation probability,
  - bounded turn bursts,
  - cooldown + per-hour social message caps,
  - pause/stop/autopilot/intensity controls.
- Added moderation filtering for chatter before persistence.
- Added clear message typing (`operational` vs `social`) used by API and UI.
- Added Crew Chat page/panel in dashboard UI (`dashboard/src/app.jsx`, `dashboard/public/index.html`) with:
  - live stream, avatars, role tags, Chicago timestamps (`a.m./p.m.`),
  - manual posting controls,
  - personality evolution pane.
- Added explicit Crew Chat room-removal controls: dashboard UI exposes a delete button with confirmation, and `DELETE /api/crew-chat/rooms/:id` rejects attempts to drop default `#bridge` so custom spaces can be pruned safely without breaking autopilot.
- 03/25/2026 9:45 p.m. CDT — Crew Chat channels and the overall dashboard now bypass HTTP caches for `/api/crew-chat` and `/api/dashboard`, so delete/create/purge flows always reload the freshest JSON instead of reusing stale copies that make channels reappear. Verified `npm run build` after the change.
- Enforced coordinator-first ingress behavior for dispatch-related inbound routes:
  - Idris marks inbound acceptance before specialist stage execution.
  - Specialist agents are reset to `idle` unless actively executing a stage.

## Role-Based Model Routing + Local Crew Chat (2026-03-23 11:12 p.m. America/Chicago)
- Added `dashboard/data/model_routing_policy.json` as the dashboard-side routing source of truth for role → model policy.
- Builder/researcher/reviewer/writer coordinator stages now resolve a role-specific primary model + fallbacks instead of using hardcoded fake builder labels.
- Coordinator artifacts now persist selected model metadata (`model`, `modelPolicy`) for each executed stage.
- Dispatch telemetry now records coordinator role runs using the resolved model/tier from routing policy.
- Crew Chat autopilot now resolves a dedicated chat model policy and logs dispatch events against the configured local-fast chat model.
- Crew Chat generation path now calls the remote Ollama native API directly at `http://192.168.86.180:11434/api/chat` (local-only path, no hosted fallback), using alias-to-Ollama model mapping such as `localphi -> phi3:latest` and `localmistral -> mistral:latest`.
- Crew Chat UI `Local only` mode is now hard-locked on, so internal banter generation stays on local Ollama models.
- Internal crew chat now uses a local-only chat model router that classifies each turn into subtypes (`social`, `operational`, `technical`, `deep`) and selects the local Ollama model by subtype × speaker role:
  - social banter → `phi3:latest` (fast), `mistral:latest` (Idris/Viktor/Soren)
  - operational chat → `mistral:latest`, `deepseek-coder:33b` (builder), `mixtral:latest` (Idris)
  - technical discussion → `deepseek-coder:33b` (builder/Viktor), `mixtral:latest` (researcher/Idris)
  - deep strategy/design → `mixtral:latest`, `llama3:70b` (Idris/reviewer)
- Each crew agent now has a dedicated per-character system prompt for personality-consistent generation.
- Dispatch telemetry now records the resolved subtype and actual Ollama model used per turn.
- Added `Dolphin3:8b` as primary fast local chat model (`localdolphin` alias) — warm on host, sub-10s response.
- Crew chat now has **reactive replies**: when a manual message is posted, 1-3 other crew agents automatically generate Ollama-backed responses (source tagged `reactive`).
- Ollama call timeout increased to 60s with AbortController and `num_predict: 128` cap for short replies.
- Per-character system prompts hardened with explicit "Never say you are an AI" instructions.
- Current routing policy defaults:
  - crew chat / internal banter: `localphi` with fallbacks `localmistral`, `haiku`, `codexmini`
  - researcher: `sonnet`
  - builder: `codex54`
  - reviewer: `opus`
  - writer: `sonnet`
- Local Ollama provider is configured in OpenClaw config with curated aliases for local models (`localoss`, `localcode`, `localmix`, `local70b`, `localllama`, `localmistral`, `localphi`).


## FW-010 — Unified Crew Agent Contracts and Orchestration Completion (2026-03-24 03:01 PM CDT)

### Architecture Summary
FW-010 unified the crew roster, coordinator backend, and orchestration telemetry into one Idris-centered multi-agent system.

### Phase 1 — Contract Unification
- `dashboard/data/agent_contracts.json` is the shared source of truth for all crew member contracts.
- Each crew member maps to a machine-readable agent contract with `subagentRole`, `preferredModel`, `fallbackModels`, `allowedTools`, `disallowedTools`, and handoff schemas.
- Zak is marked `human: true`, `manualOnly: true` — excluded from synthetic execution.
- Idris is marked as orchestrator ingress.
- Viktor is the explicit systems-auditor role.
- `loadCrewAgents()` enriches live crew data from contracts before serving APIs/UI.

### Phase 2 — Coordinator Execution Reality
- `buildHandoffPacket()` generates role-specific input packets per stage (researcher, builder, reviewer, writer, systems-auditor).
- `validateRoleOutputPacket()` enforces role-required output fields before workflow advancement; invalid packets block the task.
- Artifacts persist assumptions, issues, confidence, result snapshots, and next-step recommendations.
- Workflow state stores per-stage output summaries in `stageOutputs[]`.
- Run records carry `inputPacket`, `outputPacket`, and `validation`.
- Idris explicitly owns all workflow state and reconciliation metadata (`ownerAgentId`, `reconciledBy`, `lastReconciledAt`).
- Failed reviewer stages route back to the correct prior non-reviewer specialist with explicit loopback metadata.

### Phase 3 — Live Trust / Visibility
- `summarizeLiveOrchestration()` aggregates active task/stage/agent/model/latest summary from coordinator tasks, streams, and runs.
- `/api/dashboard` returns `liveOrchestration` payload consumed by the Overview Live Task panel.
- Crew working status is derived from active orchestration runs, reducing split-brain between presentation and execution layers.

### Phase 4 — Workflow Specialization
- Workflow families: `research`, `build`, `hybrid`, `infrastructure`, `fast-patch`.
- `classifyCoordinatorMode()` auto-selects workflow family from objective text heuristics.
- Infrastructure/config/telemetry-heavy tasks automatically include `systems-auditor` (Viktor) before reviewer.
- Writer remains final synthesis; reviewer remains quality gate.

### Phase 5 — Model / Tool Discipline
- `resolveRoleModel()` reads from shared agent contracts first, returning preferred model, fallbacks, tool permissions, and source metadata.
- Dispatch telemetry records `modelSource`, `fallbacks`, `allowedTools`, `disallowedTools` per stage run.

### Phase 6 — Documentation / Auditability
- This documentation section.
- Work logs and dispatch logs reflect real execution events.
- Coordinator truthfulness can be validated by comparing `workflow_state.stageOutputs`, `agent_runs`, and `agent_events` for consistency.

### Verification Approach
To validate coordinator truthfulness:
1. Compare `workflow_state.stageOutputs[]` entries with corresponding `agent_runs.json` records — artifact IDs, roles, and timestamps should match.
2. Compare `agent_events.json` timeline with `work_streams.json` status transitions.
3. Confirm all crew members in `crew_agents.json` map to exactly one contract in `agent_contracts.json`.
4. Confirm Zak is excluded from synthetic execution paths.
5. Confirm Idris is the owner/reconciler on all active tasks and streams.

## Next Documentation Targets
- Add endpoint-by-endpoint API reference for dashboard backend routes
- Add deployment/restore playbook (backup + rollback)
- Add agent role contract docs for FW-004 rollout


## 2026-03-24 1:14 p.m. CDT — Timestamp policy tightening
- Human-facing timestamps in markdown/docs/guides/logs/headers must now always be written in America/Chicago with a 12-hour a.m./p.m. format.
- UTC/Zulu (`Z`) timestamps are no longer acceptable in human-facing file headers like `Created:` / `Last Updated:`.
- Future Work template guidance was updated, and visible FW header timestamps were normalized away from Zulu format where touched.
