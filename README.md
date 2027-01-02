# Graph Prompts Viewer

By Weng (Weng Fei Fung)

![Last Commit](https://img.shields.io/github/last-commit/Siphon880gh/skill-graph-prompts-viewer-auditor/main)
<a target="_blank" href="https://github.com/Siphon880gh" rel="nofollow"><img src="https://img.shields.io/badge/GitHub--blue?style=social&logo=GitHub" alt="Github" data-canonical-src="https://img.shields.io/badge/GitHub--blue?style=social&logo=GitHub" style="max-width:8.5ch;"></a>
<a target="_blank" href="https://www.linkedin.com/in/weng-fung/" rel="nofollow"><img src="https://img.shields.io/badge/LinkedIn-blue?style=flat&logo=linkedin&labelColor=blue" alt="Linked-In" data-canonical-src="https://img.shields.io/badge/LinkedIn-blue?style=flat&amp;logo=linkedin&amp;labelColor=blue" style="max-width:10ch;"></a>
<a target="_blank" href="https://www.youtube.com/@WengTeachesCode/" rel="nofollow"><img src="https://img.shields.io/badge/Youtube-red?style=flat&logo=youtube&labelColor=red" alt="Youtube" data-canonical-src="https://img.shields.io/badge/Youtube-red?style=flat&amp;logo=youtube&amp;labelColor=red" style="max-width:10ch;"></a>

This AI skill scans a codebase for graph prompts and builds one interactive page at `view-graph/index.html`. The page is a clickable atlas of those prompts: what starts each graph, what it does, what ends it, and how it sits in the repo. The flow chart is drawn in SVG. It is not a Mermaid dump.

## What it finds

A Markdown file counts as a graph prompt when any of these is true:

- the title starts with `Graph prompt`
- the filename contains `graph-prompt`
- it lives under a `graphs/` directory and has a Mermaid flowchart, node contracts, or a moved-pointer stub

Archived copies under `graph-history/` stay behind a History disclosure. `private-data/`, NotebookLM export folders, and `view-graph/` are skipped unless you ask to include private prompts.

## Use

Ask the agent to view, map, or browse the graph prompts in a repository. The AI skill:

1. Scans the repo with `scripts/scan_graphs.py`
2. Rewrites Starts, Does, Ends, and relevance for each active prompt
3. Builds `view-graph/index.html` with `scripts/build_viewer.py`

```bash
SKILL_DIR="$HOME/.agents/skills/view-graph-prompts"
python3 "$SKILL_DIR/scripts/scan_graphs.py" "<repo-root>" -o /tmp/graph-prompts.json
python3 "$SKILL_DIR/scripts/build_viewer.py" "<repo-root>" --from-json /tmp/graph-prompts.json
```

Open `view-graph/index.html`. Click a card or a node for a menu: open details, or choose a branch. Unchosen branches turn gray.

## Sample

`view-graph-sample/` is a populated sample repo. Open `view-graph-sample/view-graph/index.html` to see the viewer without scanning another codebase.

![Overview map of the five sample graph prompts](docs/screenshots/overview.png)
The overview lists every active prompt and draws the main handoffs.

![Card menu for opening a graph or following a related prompt](docs/screenshots/card-menu.png)
Click a card to open that graph or follow a related prompt. Intake can go to the manual orchestrator or the automatic research loop.

![Manual path chosen, with the automatic path grayed out](docs/screenshots/overview-branch.png)
Choosing the manual path keeps that handoff dark and grays the automatic alternate path.

![Intake decision with Saved list and None branches](docs/screenshots/intake-branches.png)
The intake graph shows both alternate paths from `I2`: review a saved list, or draft a new one.

![None branch chosen, with the Saved list path grayed out](docs/screenshots/intake-branch-choice.png)
Choosing `None` keeps the draft-list path dark and grays the saved-list alternate path.

![Source deep dive flow with Starts, Does, Ends, and relevance](docs/screenshots/graph-flow.png)
The deep-dive graph shows three alternate paths from `D1`: Page, File, and Blocked.

![Node menu for opening details or choosing a branch](docs/screenshots/node-menu.png)
Click a node to open its details or choose one of those branches.

![Chosen File branch with the unused Page and Blocked paths grayed out](docs/screenshots/branch-choice.png)
After `File` is chosen, the unused Page and Blocked paths turn gray.

## Layout

- `SKILL.md` — when to use the AI skill and the scan/build workflow
- `reference.md` — scan model, page structure, and layout rules
- `scripts/` — scanner and viewer builder
- `templates/` — the single-page viewer
- `view-graph-sample/` — populated sample repo and generated viewer
- `docs/screenshots/` — README screenshots from that sample
