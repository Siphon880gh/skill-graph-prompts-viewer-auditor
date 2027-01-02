# Graph prompt 0: project intake

Version: 1.0.0
Last updated: 2027-01-01
Process: onboarding
State file: `state/PROGRESS.md`

## Copyable prompt

You collect the starting brief for a sample research run. Confirm the goal, the source list, and whether a saved brief already exists.

Purpose: leave a confirmed intake brief that the research graphs can load.

### Done when

The brief is confirmed and `state/PROGRESS.md` names the next graph.

## Nodes

### I0 — Load the brief

- Action: read `state/PROGRESS.md` and any saved intake brief.
- Next: I1.

### I1 — Confirm the goal

- Question: what should this run decide?
- Next: I2.

### I2 — Source list present?

- Branch: a saved list goes to I3; no list goes to I4.

### I3 — Review the saved list

- Action: show the saved sources and ask the user to confirm or edit them.
- Next: I5 after confirmation.

### I4 — Draft a source list

- Action: write a short starter list from the confirmed goal.
- Next: I5.

### I5 — Write the intake handoff

- Action: save the brief and set the next action to research or device check.
- Next: hand off to graph 1 or graph 4.

## Graph

```mermaid
flowchart TD
  I0[I0 Load the brief] --> I1[I1 Confirm the goal]
  I1 --> I2{I2 Source list present?}
  I2 -->|Saved list| I3[I3 Review the saved list]
  I2 -->|None| I4[I4 Draft a source list]
  I3 --> I5[I5 Write the intake handoff]
  I4 --> I5
```
