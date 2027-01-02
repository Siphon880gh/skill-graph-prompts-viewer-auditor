---
name: view-graph-prompts
description: Scans a codebase for graph prompts and builds an interactive single-page viewer at view-graph/index.html. Use when the user asks to view, visualize, map, browse, or navigate graph prompts, workflow graphs, agent state-machine prompts, or view-graph.
---

# View graph prompts

Build one HTML page that lets a person navigate every graph prompt in a repository. The page uses progressive disclosure and a clickable flow chart. It is not a Mermaid dump.

## Resolve `SKILL_DIR`

`SKILL_DIR` is the directory that contains this `SKILL.md`. Scripts live in `SKILL_DIR/scripts/`. Templates live in `SKILL_DIR/templates/`.

```bash
SKILL_DIR="<absolute path of the directory containing the SKILL.md you Read>"
test -f "$SKILL_DIR/scripts/scan_graphs.py"
test -f "$SKILL_DIR/scripts/build_viewer.py"
```

## What counts as a graph prompt

Treat a Markdown file as a graph prompt when any of these is true:

- the title starts with `Graph prompt`
- the filename contains `graph-prompt`
- it lives under a `graphs/` directory and has a Mermaid flowchart, node contracts, or is a moved-pointer stub

Skip `graph-history` copies in the default catalog, but keep them in the JSON so the page can reveal archived versions. Skip `private-data/`, NotebookLM export folders, and `view-graph/` unless the user asks to include private prompts.

## Workflow

1. Scan the repository:

```bash
python3 "$SKILL_DIR/scripts/scan_graphs.py" "<repo-root>" -o /tmp/graph-prompts.json
```

2. Read `/tmp/graph-prompts.json`. For every **active** graph, open the source Markdown and rewrite these four fields so a reader can grasp the prompt without opening the file:

- `starts` — what begins the run: entry node, required files, and the first question or load step
- `does` — the job of the prompt, in plain language
- `ends` — terminal nodes, stop conditions, and the artifact or handoff that closes the run
- `relevance` — how this prompt is used in **this** codebase: which skill, README, sibling graph, or state file starts it or depends on it

Keep each field to a short paragraph. Do not invent nodes, files, or callers. If a field cannot be grounded, say what is missing.

3. Write the edited JSON back to `/tmp/graph-prompts.json`.

4. Build the page:

```bash
python3 "$SKILL_DIR/scripts/build_viewer.py" "<repo-root>" --from-json /tmp/graph-prompts.json
```

This writes `<repo-root>/view-graph/index.html` as one self-contained page, plus `view-graph/graphs.json`.

5. Open the page and check it:

- overview lists every active prompt, with a small set of process links rather than every cross-reference
- clicking an overview card opens a menu: open that graph, or follow a related graph
- choosing a related graph highlights that link and grays the others
- each graph view shows Starts, Does, Ends, and In this codebase
- the flow chart is an SVG diagram with start, decision, end, and loop styling
- clicking a node opens a menu: open that node's details, or choose a branch
- choosing a branch highlights the taken path and grays the unchosen branches
- full prompt sections stay collapsed until opened
- archived versions stay behind the History disclosure

6. Tell the user the path `view-graph/index.html`.

## Viewer rules

Follow [reference.md](reference.md) when changing the scanner or the page.

- One HTML file. Inline CSS, JS, and the graph JSON.
- Progressive disclosure: catalog → graph brief → flow chart → node contract → full prompt.
- Draw the flow yourself in SVG. Do not rely on Mermaid as the viewed graph.
- Clicking a node or overview card opens a popover. The popover can open details or choose a branch.
- After a branch is chosen, unchosen branches and their exclusive paths are gray. A clear-choices control restores the full graph.
- Do not draw every graph-to-graph reference on the overview. Show the process handoffs, then reveal other relations from the card menu.
- Keep history, changelogs, and the full prompt behind disclosure.

## Do not

- Copy business names, competitor names, or private findings into the public page when they live only under `private-data/`.
- Treat a moved-pointer stub as an active prompt. Follow it to the real file.
- Leave Starts / Does / Ends / relevance as raw scanner sludge if a sentence from the prompt is clearer.
