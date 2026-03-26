Last Updated: 2026-03-25 11:12 p.m. CDT
Created: 2026-03-25 11:12 p.m. CDT
# Streamlined Agent LLM Call Tool (Incomplete)

## Implementation Tracking Instructions
- This file is the source of truth for implementation status.
- As work is implemented, change checklist items from `[ ]` to `[x]`.
- Checklist markers may use either `- [ ]` / `- [x]` or `* [ ]` / `* [x]`.
- On first implementation work, set JSON status to `in-progress`, update `Last Updated` in America/Chicago with a 12-hour a.m./p.m. timestamp, and check at least one item.
- Add merge/commit metadata inline after each completed PR/phase header in the format: `Merged: YYYY-MM-DD, commit <hash>`.
- If a phase ships partially, mark completed items only and add a short `Remaining:` note under that phase.
- Do not remove unchecked items — keep them visible until delivered.
- When all checklist items are complete, rename the file to replace `(Incomplete)` with `(Complete)` in the filename.

---

## Product Goal

> Provide a lightweight, targeted tool that encapsulates common LLM call patterns, reducing the overhead of repeated prompt construction, handling token limits, and enabling fine-grained cost tracking. This tool will allow agents to invoke LLMs with minimal boilerplate, improve reliability, and provide a single point for caching or throttling.

---

## Problem Statement

> Current agent LLM calls are scattered across many places, often with duplicated prompt logic and inconsistent handling of token limits, temperature, and cost metrics. This leads to:
> * Slow performance due to repeated prompt assembly.
> * Inconsistent error handling and retry logic.
> * Difficulty in monitoring usage and costs per agent.
>
> A dedicated tool would centralize these concerns, making agent code simpler and more maintainable.

---

## Scope

- Create a new `llm_tool` that accepts structured arguments (model, prompt, temperature, max_tokens, etc.).
- Implement a caching layer for identical prompts.
- Add usage metrics collection per call.
- Provide an interface for agents to call the tool via the existing tool system.
- Update documentation and tests.

---

## Non-Goals (Initial Release)

- Implement full conversational memory or context windows beyond a simple prompt.
- Provide a GUI for configuring LLM parameters.
- Replace all existing agent LLM calls (legacy code will remain).

---

## Core Design Decisions

1. **Centralized Tool API** – Use the existing tool registry so agents invoke it as a normal tool, keeping code changes minimal.
2. **Cache Key Strategy** – Cache based on model + prompt + parameters; use a simple LRU eviction to keep memory bounded.
3. **Cost Tracking** – Hook into the LLM client to accumulate token counts and compute cost per call.
4. **Retry Policy** – Exponential backoff with a maximum of 3 retries to handle transient failures.

---

## Detailed Behaviour

1. Agent constructs a JSON payload: `{"model":...,"prompt":...,"temperature":...,"max_tokens":...}`.
2. Tool receives payload, normalizes defaults.
3. Checks cache; if hit, returns cached response.
4. If miss, forwards request to LLM provider.
5. Records tokens used and cost, updates metrics.
6. Stores response in cache and returns it to the agent.

---

## Data Model Changes

No database changes required; metrics stored in in-memory structures or simple log files.

---

## New / Modified Components

- `tools/llm_tool.js` – New tool implementation.
- `tools/llm_tool.test.js` – Unit tests for caching and metrics.
- `docs/agent-lm-tool.md` – Usage guide.

---

## Testing Requirements

- [ ] Unit test: prompt normalization and cache hit/miss.
- [ ] Integration test: full round‑trip through the tool registry.
- [ ] End‑to‑end: agent uses tool in a mock scenario.

---

## Success Criteria

- Agent can call the tool with minimal arguments.
- Repeated identical calls hit cache and avoid external API round‑trips.
- Metrics (tokens, cost) are logged correctly.
- No regressions in existing LLM call paths.

---

## Open Questions

- Should we support streaming responses? (current scope: synchronous only.)
- What eviction policy is best for the cache? (LRU vs time‑based.)

---

## Checklist

### Phase 1 — Tool Skeleton
- [ ] Create tool registry entry.
- [ ] Implement basic prompt forwarding.

### Phase 2 — Caching Layer
- [ ] Add LRU cache.
- [ ] Validate cache hits.

### Phase 3 — Metrics & Retry
- [ ] Record token usage.
- [ ] Implement retry logic.

---

## Implementation Summary

*(Not yet implemented.)*
