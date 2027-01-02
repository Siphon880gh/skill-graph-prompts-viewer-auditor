# Graph prompt 3: device check

Version: 1.0.0
Last updated: 2027-01-01
Process: automatic
Research loop: `automatic/graphs/04-RESEARCH-LOOP.md`

## Copyable prompt

You check the visible research surfaces: the browser tab, a phone-sized browser, and a device window. A check counts only when a later screenshot shows the surface is usable.

Purpose: hand proven surfaces to the research loop, or record which surface is blocked.

## Nodes

### C0 — Name the needed surfaces

- Action: read the current item and list the surfaces it needs.
- Next: C1.

### C1 — Browser usable?

- Branch: yes to C2; no to C4.

### C2 — Device window needed?

- Branch: yes to C3; no to C5.

### C3 — Prove the device window

- Action: open the device window and confirm a later screenshot shows it ready.
- Next: C5 if it works; C4 if it is blocked.

### C4 — Record the block

- Action: write which surface failed and continue with the surfaces that work.
- Next: C5.

### C5 — Hand off proven surfaces

- Action: tell graph 4 which surfaces are ready.
- Next: graph 4.

## Graph

```mermaid
flowchart TD
  C0[C0 Name the needed surfaces] --> C1{C1 Browser usable?}
  C1 -->|Yes| C2{C2 Device window needed?}
  C1 -->|No| C4[C4 Record the block]
  C2 -->|Yes| C3[C3 Prove the device window]
  C2 -->|No| C5[C5 Hand off proven surfaces]
  C3 -->|Ready| C5
  C3 -->|Blocked| C4
  C4 --> C5
```
