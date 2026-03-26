# Model Routing Architecture

## Overview

Idris (Opus) acts as the ship's bridge — the always-on orchestrator that holds full conversational context. Instead of running every task on Opus, Idris classifies each inbound message and dispatches work to the cheapest model that can handle it well, then relays the result back to the crew.

## Model Tiers

| Tier | Model | Alias | Use Case | Relative Cost |
|------|-------|-------|----------|---------------|
| **Lite** | claude-haiku-4-5 | `haiku` | Quick Q&A, factual lookups, simple chat, reminders, weather | $ |
| **Mid** | claude-sonnet-4-6 | `sonnet` | Analysis, summarization, planning, document review, moderate reasoning | $$ |
| **Heavy** | claude-opus-4-6 | `opus` | Complex coding, architecture, multi-step reasoning, creative writing, ambiguous tasks | $$$ |

## Classification Rules

Idris classifies each message into a tier before responding:

### → Haiku (Lite)
- Greetings, small talk, acknowledgements
- Simple factual questions ("What time is it?", "What's the weather?")
- Status checks ("Is the dashboard running?")
- Single-command tool use (run a command, read a file)
- Reminders and calendar queries

### → Sonnet (Mid)
- Multi-paragraph analysis or summaries
- Document/code review (read-only, no generation)
- Planning and brainstorming
- Moderate reasoning chains
- Research and comparison tasks

### → Opus (Heavy)
- Writing or modifying code (any language)
- Architecture and design decisions
- Complex multi-step workflows
- Ambiguous or nuanced requests
- Tasks requiring full session context
- Anything that touches security, credentials, or destructive operations

### → Stay on Opus (No Dispatch)
- When the task requires the full conversation history
- When classification confidence is low
- When the user explicitly asks for depth

## Dispatch Flow

```
User message arrives
        │
        ▼
┌─────────────┐
│   Idris      │  (Opus — always-on orchestrator)
│   Classify   │
└──────┬──────┘
       │
       ├── Lite? ──→ spawn haiku sub-agent ──→ relay response
       │
       ├── Mid? ───→ spawn sonnet sub-agent ──→ relay response
       │
       └── Heavy? ─→ handle directly on Opus
```

## Sub-Agent Contract

Each dispatched sub-agent receives:
1. **System context**: Idris's identity, the user profile, and the current task
2. **Message**: The user's request (possibly with recent context summary)
3. **Constraints**: Response length, tone, format expectations

The sub-agent returns its response to Idris, who:
- Reviews it for quality (sanity check)
- Relays it to the user as if Idris answered directly
- Logs the dispatch (model used, tokens, latency) for the dashboard

## Dashboard Integration

The dashboard's `/api/dashboard` response will include a new `activeAgents` array:

```json
{
  "activeAgents": [
    {
      "id": "sub-abc123",
      "model": "haiku",
      "task": "Weather lookup for Austin",
      "status": "running",
      "startedAt": "2026-03-22T20:40:00Z",
      "tokens": { "in": 120, "out": 45 }
    }
  ],
  "dispatchLog": [
    {
      "timestamp": "2026-03-22T20:40:00Z",
      "classification": "lite",
      "model": "haiku",
      "taskSummary": "Weather lookup",
      "latencyMs": 340,
      "tokensIn": 120,
      "tokensOut": 45,
      "cost": 0.0001
    }
  ]
}
```

The React dashboard will show:
- **Active Agents panel**: Live list of running sub-agents with model, task, and status
- **Dispatch Log**: Recent history of routed tasks with model, tokens, latency, and cost
- **Model Usage chart**: Breakdown of which models handled what percentage of tasks

## Token & Cost Tracking

Each dispatch logs:
- Model used
- Input/output token counts
- Estimated cost (based on configured per-token rates)
- Latency (time from dispatch to response)
- Classification tier

These accumulate in `dashboard/data/dispatch_log.json` and are surfaced via `/api/dispatch-log`.

## Configuration

In `openclaw.json` (future):

```json
{
  "agents": {
    "defaults": {
      "routing": {
        "enabled": true,
        "tiers": {
          "lite": "anthropic/claude-haiku-4-5",
          "mid": "anthropic/claude-sonnet-4-6",
          "heavy": "anthropic/claude-opus-4-6"
        },
        "defaultTier": "heavy",
        "classifyOnOpus": true
      }
    }
  }
}
```

## Implementation Phases

### Phase 1: Manual routing (now)
- Idris classifies internally and spawns sub-agents when appropriate
- Dashboard shows dispatch log from file

### Phase 2: Dashboard integration
- Active agents panel with real-time status
- Dispatch log with token/cost tracking
- Model usage breakdown

### Phase 3: Automated classification
- Lightweight classifier prompt that runs before each response
- Configurable rules in openclaw.json
- Override commands ("use opus for this")

## Design Principles

1. **Idris is always the voice** — sub-agents are invisible to the crew
2. **Default to caution** — when unsure, stay on Opus
3. **Context is king** — don't dispatch if the task needs conversation history
4. **Cost is secondary to quality** — never downgrade if it risks a bad answer
5. **Transparency on the dashboard** — the crew can always see what's happening under the hood
