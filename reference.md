# Graph prompt viewer reference

## Scan model

`scan_graphs.py` walks the repository, skips bulky or private folders, and emits:

- `graphs[]` with `status` of `active`, `pointer`, or `history`
- `nodes[]` with Mermaid labels merged onto node contracts
- `edges[]` with optional branch labels
- `links[]` between prompts
- draft `starts`, `does`, `ends`, and `relevance`

The agent must still read each active prompt and correct those four fields.

Node contracts come from headings such as `### O0 — Load context`, ranges such as `F0–F11`, slash pairs such as `O4/O5`, and notes such as `- **C0.**`. Journey tables become `steps` on the node.

## Page information architecture

1. **Overview.** A process map of active prompts. Draw only the main handoffs, and keep those lines attached to the cards. Clicking a card opens a menu to open that graph or follow a related prompt. Unchosen links turn gray.
2. **Graph brief.** Four notes: Starts, Does, Ends, In this codebase.
3. **Flow chart.** Ranked SVG layout. Diamonds are decisions. Start and end nodes have distinct edges. Back edges are dashed loops. Phase bands group node-ID prefixes.
4. **Node menu and inspector.** Clicking a node opens a popover: open details, or choose an outgoing branch. A chosen branch stays dark; sibling branches and nodes reachable only through them turn gray. The inspector shows summary, question, action, evidence, branch, next, neighbors, and any step table.
5. **Full prompt.** Copyable prompt, remaining sections, and changelog stay collapsed.

History is hidden until the reader opens that disclosure. Pointers jump to the active file.

## Layout

Ignore back edges when ranking. Place ranks top to bottom. Order nodes in a rank by barycenter sweeps. Route forward edges as vertical curves and loops through a right-hand gutter. Pan with drag, zoom with wheel or the toolbar.

## Enrichment checklist

For each active graph, confirm:

- the start node ID matches the Mermaid source
- the end node is a real terminal or the documented stop
- relevance names real files that mention the prompt
- pointer stubs are not described as runnable prompts
