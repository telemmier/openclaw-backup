Last Updated: 2026-03-23T21:55:00Z
Created: 2026-03-23T16:58:45.104525Z
# OpenClaw Multi-Agent Framework: Phased Implementation Roadmap

## Overview

You are starting from a **single interactive agent** and want to evolve toward a **multi-agent system** that supports:

* Software development workflows (planner, coder, tester, documenter)
* Research workflows (investigation, synthesis, reporting)
* Hybrid workflows (research → prototype/app)

The key insight:

> The value of a multi-agent system is not the number of agents — it is the **quality of handoffs and memory management**.

This roadmap prioritizes:

* Simplicity first
* Structured communication
* Controlled memory
* Gradual complexity

---

## Core Design Principles

### 1. Single Source of Truth

* One **Coordinator (Orchestrator)** owns task state
* All other agents return structured outputs
* No free-form shared memory writes

### 2. Structured Handoffs

Every interaction between agents must include:

* Task definition
* Relevant context
* Acceptance criteria
* Structured output format

### 3. Layered Memory Model

#### Task Ledger (short-term)

* Per-task state
* Owned by coordinator

#### Artifact Store

* Research notes, code, reports

#### Durable Memory (long-term)

* Stable decisions
* Conventions
* Reusable knowledge

### 4. Minimal Agent Set

Start with only:

* Coordinator
* Researcher
* Builder
* Reviewer
* Writer

---

# Phase 0: Foundation (Single Agent Upgrade)

## Goal

Turn your existing single agent into a **proto-coordinator**.

## What You Build

* One agent that:

  * Classifies tasks
  * Creates structured plans
  * Tracks task state

## Task Ledger (v1)

Use a simple structure:

```json
{
  "task_id": "",
  "mode": "research | build | hybrid",
  "objective": "",
  "plan": [],
  "artifacts": [],
  "status": "",
  "next_step": ""
}
```

## To-Do Checklist

* [x] Add task classification (research vs build vs hybrid)
* [x] Add planning step before execution
* [x] Store task state explicitly in responses
* [x] Force outputs into structured sections
* [x] Define "done" criteria per task

## Waypoint

You can:

* Take any request
* Produce a plan
* Track progress step-by-step

---

# Phase 1: Introduce Structured Handoffs (Still Single Agent)

## Goal

Simulate multi-agent behavior using **role-based prompts**.

## What You Build

* One agent that switches roles internally:

  * "You are now the Researcher"
  * "You are now the Builder"

## Define Handoff Schemas

### Research Output

```json
{
  "findings": [],
  "sources": [],
  "uncertainties": [],
  "next_actions": []
}
```

### Build Output

```json
{
  "changes": [],
  "files_modified": [],
  "decisions": [],
  "test_status": ""
}
```

### Review Output

```json
{
  "status": "pass | fail",
  "issues": [],
  "severity": "low | medium | high",
  "recommended_fixes": []
}
```

## To-Do Checklist

* [x] Implement role-switching prompts
* [x] Enforce structured outputs
* [x] Pass only relevant context between steps
* [x] Add review step before final output
* [x] Limit to 1–2 iteration loops

## Waypoint

You have a **pseudo multi-agent system** with:

* Clear roles
* Clean handoffs
* No actual sub-agents yet

---

# Phase 2: Introduce Real Sub-Agents

## Goal

Move from simulated roles to **actual OpenClaw sub-agents**.

## What You Build

Agents:

* coordinator
* researcher
* builder
* reviewer
* writer

## Coordinator Responsibilities

* Own task ledger
* Delegate tasks
* Collect results
* Decide next step

## Handoff Packet Structure

### Input Packet

```json
{
  "task_id": "",
  "role": "",
  "objective": "",
  "context": {},
  "constraints": [],
  "acceptance_criteria": []
}
```

### Output Packet

```json
{
  "result": {},
  "confidence": "",
  "assumptions": [],
  "issues": [],
  "recommended_next_step": ""
}
```

## To-Do Checklist

* [x] Define each agent’s system prompt
* [x] Restrict tools per agent
* [x] Implement coordinator delegation logic
* [x] Pass structured packets only
* [x] Store outputs in task ledger

## Waypoint

You have a working **multi-agent system with real delegation**.

---

# Phase 3: Memory System

## Goal

Introduce **controlled memory without chaos**.

## What You Build

### Task Ledger (expanded)

* decisions
* open_questions
* review_history

### Artifact Store

* link outputs instead of embedding everything

### Durable Memory

Only store:

* validated findings
* architectural decisions
* reusable templates

## To-Do Checklist

* [x] Separate task state vs artifacts
* [x] Add promotion rules for long-term memory
* [x] Prevent automatic memory dumping
* [x] Add reference linking between artifacts

## Waypoint

Memory is:

* useful
* clean
* non-redundant

---

# Phase 4: Workflow Modes

## Goal

Support multiple workflows using the same agents.

## Modes

### Research

coordinator → researcher → writer → reviewer

### Build

coordinator → researcher → builder → reviewer → writer

### Research → Build

coordinator → researcher → writer → reviewer → builder → reviewer → writer

## To-Do Checklist

* [x] Add mode detection logic
* [x] Define workflow templates
* [x] Add transition rule (research → build)
* [x] Add stopping conditions per mode

## Waypoint

System can:

* research topics
* build apps
* convert research into prototypes

---

# Phase 5: Optimization & Intelligence

## Goal

Improve efficiency and intelligence without adding chaos.

## Enhancements

* Parallel research sub-agents (limited)
* Smarter review criteria
* Confidence scoring
* Retry logic only when justified

## To-Do Checklist

* [x] Add max iteration limits
* [x] Add confidence thresholds
* [x] Add selective parallelism (2–3 max)
* [x] Improve reviewer strictness

## Waypoint

System is:

* efficient
* reliable
* not over-engineered

---

# Anti-Patterns to Avoid

* ❌ Too many agents too early
* ❌ Unstructured natural-language handoffs
* ❌ Global shared memory writes
* ❌ Infinite agent loops
* ❌ Storing every intermediate thought

---

# Final Architecture Summary

## Core Components

* Coordinator (single source of truth)
* 4 Specialists (researcher, builder, reviewer, writer)
* Task Ledger (canonical state)
* Artifact Store (outputs)
* Durable Memory (curated knowledge)

## Key Insight

> Intelligence emerges from **structured coordination**, not agent count.

---

# Next Step Recommendation

Start immediately with **Phase 0 + Phase 1 combined**:

* Upgrade your current agent into a coordinator
* Add structured planning + role simulation
* Enforce strict output schemas

Only after that is stable:

→ Introduce real sub-agents

This ensures you build something **intelligent, debuggable, and scalable** from day one.


## Completion Notes

- [x] FW-004 fully implemented in dashboard backend + frontend.
- [x] Real role-contract-based orchestration with structured handoffs, bounded loops, guardrails, and telemetry visibility is live.
- [x] Overall status: **Complete**.
