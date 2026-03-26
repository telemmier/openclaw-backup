# Tool Opportunities — Replace LLM Calls with Deterministic Tools

Last Updated: 2026-03-25 10:30 p.m. CDT

This file tracks cases where a sub-agent LLM call could be replaced by a hardcoded tool, script, or deterministic function to save cost and improve reliability.

## Active Opportunities

### 1. Output Schema Validation (Currently: reviewer sub-agent)
**What happens now:** The reviewer sub-agent is spawned to check if prior artifacts meet quality thresholds.
**What could replace it:** A deterministic JSON schema validator that checks:
- Required fields present
- Confidence above threshold
- No empty required arrays
- Issues array populated when confidence is low
**Estimated savings:** ~1 sub-agent call per workflow loop (reviewer stage)
**Complexity:** Low — pure JSON validation + threshold math
**Status:** Not started

### 2. Handoff Packet Construction (Currently: inline in coordinator)
**What happens now:** `buildHandoffPacket()` is already a function, but it includes redundant context.
**What we did:** Trimmed context packet to minimal non-empty fields only (2026-03-25).
**Status:** Done — context packets are now tight

### 3. Output Reconstruction / JSON Extraction (Currently: `buildWorkerOutput`)
**What happens now:** When a worker returns non-JSON, we use string processing to extract it.
**What could replace it:** A stricter prompt contract + a deterministic JSON extractor that tries multiple strategies (fence extraction, first-brace-to-last-brace, etc.)
**Status:** Partially done — `sanitizeWorkerText` handles this, but could be more robust

### 4. Stage Routing / Next-Stage Decision (Currently: `nextStageIndex`)
**What happens now:** Already deterministic. No LLM involved.
**Status:** Done — this is already a tool, not an LLM call

### 5. Liveness / Stall Detection (Currently: `deriveTaskLiveness` + `detectStalledCoordinatorTasks`)
**What happens now:** Already deterministic timer/state checks.
**Status:** Done — no LLM needed

### 6. Dispatch Log / Work Log Entries (Currently: `appendWorkLogEntry`)
**What happens now:** Already deterministic — just timestamp + metadata insertion.
**Status:** Done — no LLM needed

## Potential Future Tools

### 7. Researcher — Simple Web Lookups
**Observation:** If the researcher stage only needs to fetch a URL and extract key facts, a `web_fetch` + regex/selector pipeline could do it without an LLM.
**When to build:** When we have repeated research patterns (e.g., "check if dependency X has version Y")

### 8. Writer — Template-Based Summaries
**Observation:** The writer stage produces structured summaries. If the format is predictable enough, a template engine (Mustache/Handlebars) could fill in artifact data.
**When to build:** When we identify 3+ writer outputs that follow the same structure

### 9. Builder — Lint/Test Execution
**Observation:** The builder's `test_status` field could come from running `npm test` or `eslint` directly instead of asking an LLM to guess.
**When to build:** When coordinator tasks involve code changes that have test suites

## Principle
> Every time a sub-agent is spawned, ask: "Could a shell script or JSON function do this?" If yes, build the tool. LLMs are for reasoning, not templating.
