# Graph prompt 2: source deep dive

Version: 1.0.0
Last updated: 2027-01-01
Process: manual
Parent graph: `manual/graphs/01-RESEARCH-ORCHESTRATOR.md`

## Copyable prompt

You walk one source from first look to a saved note. Ask one question at a time. Keep observations separate from guesses.

Purpose: save a short note for the current source, then return to the orchestrator.

## Nodes

### D0 — Open the source

- Action: open the current source named by the orchestrator.
- Next: D1.

### D1 — What kind of source?

- Branch: a page goes to D2; a file goes to D3; a blocked source goes to D4.

### D2 — Read the page

- Action: record what the page shows, with the URL and date.
- Next: D5.

### D3 — Read the file

- Action: record the useful sections and any missing fields.
- Next: D5.

### D4 — Record the block

- Action: write why the source could not be opened.
- Next: D5.

### D5 — Save the note

- Action: write the note and return to graph 1.
- Next: graph 1.

## Graph

```mermaid
flowchart TD
  D0[D0 Open the source] --> D1{D1 What kind of source?}
  D1 -->|Page| D2[D2 Read the page]
  D1 -->|File| D3[D3 Read the file]
  D1 -->|Blocked| D4[D4 Record the block]
  D2 --> D5[D5 Save the note]
  D3 --> D5
  D4 --> D5
```
