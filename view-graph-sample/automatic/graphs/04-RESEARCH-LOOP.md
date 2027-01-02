# Graph prompt 4: research loop

Version: 1.0.0
Last updated: 2027-01-01
Process: automatic
Device check: `automatic/graphs/03-DEVICE-CHECK.md`
Intake: `onboarding/graphs/00-INTAKE.md`

## Copyable prompt

You research the next unfinished item, prove the needed surfaces with graph 3, save the finding, and start the next item until the user stops.

Purpose: keep the sample research loop moving and leave the next action in `state/PROGRESS.md`.

## Nodes

### M0 — Load the queue

- Action: read `state/PROGRESS.md` and the intake brief.
- Next: M1.

### M1 — Intake ready?

- Branch: yes to M2; no to graph 0.

### M2 — Prove surfaces

- Action: follow graph 3 for the current item.
- Next: M3.

### M3 — Record the finding

- Action: save what each ready surface showed.
- Next: M4.

### M4 — More items left?

- Branch: yes to M2; no to M5.

### M5 — Stop for now

- Action: write the wrap-up and wait for the user.
- Next: stop.

## Graph

```mermaid
flowchart TD
  M0[M0 Load the queue] --> M1{M1 Intake ready?}
  M1 -->|No| M0
  M1 -->|Yes| M2[M2 Prove surfaces]
  M2 --> M3[M3 Record the finding]
  M3 --> M4{M4 More items left?}
  M4 -->|Yes| M2
  M4 -->|No| M5[M5 Stop for now]
```
