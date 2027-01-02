# Graph prompt 1: research orchestrator

Version: 0.9.0
Last updated: 2026-12-30
Process: manual

## Copyable prompt

Archived sample prompt. The active file is `manual/graphs/01-RESEARCH-ORCHESTRATOR.md`.

## Nodes

### R0 — Load intake and queue

- Action: read the intake brief.
- Next: R1.

### R1 — Pick the next source

- Action: choose the first unfinished source.
- Next: R1 until the queue is empty.

## Graph

```mermaid
flowchart TD
  R0[R0 Load intake and queue] --> R1[R1 Pick the next source]
```
