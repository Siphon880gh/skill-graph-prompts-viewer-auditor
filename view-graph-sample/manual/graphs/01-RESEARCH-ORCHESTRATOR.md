# Graph prompt 1: research orchestrator

Version: 1.0.0
Last updated: 2027-01-01
Process: manual
Next graph: `manual/graphs/02-SOURCE-DEEP-DIVE.md`
Intake: `onboarding/graphs/00-INTAKE.md`

## Copyable prompt

You run the manual research process one source at a time. Load the intake brief, queue unfinished sources, and send each one through the deep-dive graph.

Purpose: finish the queued sources and write the next unfinished item in `state/PROGRESS.md`.

## Nodes

### R0 — Load intake and queue

- Action: read the intake brief and the current queue.
- Next: R1.

### R1 — Intake confirmed?

- Branch: yes to R2; no to graph 0.

### R2 — Pick the next source

- Action: choose the first unfinished source.
- Next: R3.

### R3 — Run the deep dive

- Action: follow `manual/graphs/02-SOURCE-DEEP-DIVE.md` for that source.
- Next: R4.

### R4 — More sources left?

- Branch: yes to R2; no to R5.

### R5 — Write the wrap-up

- Action: record that the queue is empty.
- Next: stop.

## Graph

```mermaid
flowchart TD
  R0[R0 Load intake and queue] --> R1{R1 Intake confirmed?}
  R1 -->|No| R0
  R1 -->|Yes| R2[R2 Pick the next source]
  R2 --> R3[R3 Run the deep dive]
  R3 --> R4{R4 More sources left?}
  R4 -->|Yes| R2
  R4 -->|No| R5[R5 Write the wrap-up]
```
