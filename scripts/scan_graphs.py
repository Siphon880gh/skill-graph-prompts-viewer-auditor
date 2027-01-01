#!/usr/bin/env python3
"""Scan a codebase for graph prompts and emit a structured JSON model."""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SKIP_DIRS = {
    ".git",
    ".hg",
    ".svn",
    "node_modules",
    "vendor",
    "dist",
    "build",
    ".next",
    ".cache",
    "__pycache__",
    ".venv",
    "venv",
    "view-graph",
    ".cursor",
    ".idea",
    "notebooklm-exports",
    "notebooklm-packs",
    "private-data",
}

TEXT_SUFFIXES = {
    ".md",
    ".markdown",
    ".txt",
    ".html",
    ".js",
    ".mjs",
    ".cjs",
    ".ts",
    ".tsx",
    ".jsx",
    ".json",
    ".yml",
    ".yaml",
    ".sh",
    ".py",
}

HEADING_RE = re.compile(r"^(#{1,6})\s+(.*\S)\s*$")
MERMAID_FENCE_RE = re.compile(r"```mermaid\s*\n(.*?)```", re.S | re.I)
GRAPH_PROMPT_TITLE_RE = re.compile(r"graph\s+prompt", re.I)
MOVED_RE = re.compile(r"\bmoved\b", re.I)
NODE_HEADING_RE = re.compile(
    r"^(?:\*\*)?([A-Z]{1,3}\d{1,3}(?:\s*[/,–-]\s*[A-Z]{0,3}\d{1,3})*)\s*[—–:\-]\s*(.+?)(?:\*\*)?$"
)
NODE_NOTE_RE = re.compile(r"^[-*]\s+\*\*([A-Z]{1,3}\d{1,3})\.\*\*\s*(.+)$")
META_LINE_RE = re.compile(r"^([A-Za-z][A-Za-z0-9 /_-]{0,40}):\s*(.+?)\s*$")
BACKTICK_PATH_RE = re.compile(r"`([^`\n]{2,180})`")
VERSION_RE = re.compile(r"^Version:\s*(.+)$", re.I | re.M)
UPDATED_RE = re.compile(r"^Last updated:\s*(.+)$", re.I | re.M)
PROCESS_RE = re.compile(r"^Process:\s*(.+)$", re.I | re.M)

# Mermaid node shapes, longest first.
NODE_TOKEN_RE = re.compile(
    r"""
    (?P<id>[A-Za-z][A-Za-z0-9_]*)
    (?:
        \(\(\s*(?P<circle>"[^"]*"|'[^']*'|[^)]*?)\s*\)\)
      | \{\s*(?P<diamond>"[^"]*"|'[^']*'|[^}]*?)\s*\}
      | \[\s*(?P<rect>"[^"]*"|'[^']*'|[^\]]*?)\s*\]
      | \(\s*(?P<round>"[^"]*"|'[^']*'|[^)]*?)\s*\)
      | >\s*(?P<flag>"[^"]*"|'[^']*'|[^\]]*?)\]
    )?
    """,
    re.X,
)

EDGE_RE = re.compile(
    r"""
    (?P<left>.+?)
    \s*
    (?:
        --\>\s*\|(?P<label_a>[^|]+)\|
      | --\s*(?P<label_b>[^-]+?)\s*--\>
      | -\.\->\s*\|(?P<label_c>[^|]+)\|
      | -\.\s*(?P<label_d>[^.]+?)\s*\.\->
      | ==\>\s*\|(?P<label_e>[^|]+)\|
      | --\>
      | -\.\->
      | ==\>
      | ---
    )
    \s*
    (?P<right>.+)
    """,
    re.X,
)


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def should_skip_dir(name: str) -> bool:
    return name in SKIP_DIRS or name.startswith(".")


def iter_files(root: Path) -> list[Path]:
    found: list[Path] = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if not should_skip_dir(d)]
        for name in filenames:
            path = Path(dirpath) / name
            if path.suffix.lower() in TEXT_SUFFIXES:
                found.append(path)
    return found


def rel(root: Path, path: Path) -> str:
    return path.resolve().relative_to(root.resolve()).as_posix()


def read_text(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        return path.read_text(encoding="utf-8", errors="replace")


def unquote(value: str | None) -> str:
    if not value:
        return ""
    value = value.strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in {'"', "'"}:
        return value[1:-1].strip()
    return value


def first_heading(text: str) -> str:
    for line in text.splitlines():
        match = HEADING_RE.match(line)
        if match:
            return match.group(2).strip()
    return ""


def is_pointer(text: str, title: str) -> bool:
    if MOVED_RE.search(title) and "graph prompt" in title.lower():
        return True
    body = text.strip()
    if len(body) < 400 and "moved" in body.lower() and "graphs/" in body:
        return True
    return False


def looks_like_graph_prompt(path: Path, text: str) -> bool:
    title = first_heading(text)
    posix = path.as_posix().lower()
    name = path.name.lower()
    has_mermaid = bool(MERMAID_FENCE_RE.search(text))
    has_nodes = bool(re.search(r"^#{2,4}\s+[A-Z]{1,3}\d{1,3}\b", text, re.M))
    in_graphs_dir = "/graphs/" in f"/{posix}" or posix.startswith("graphs/")
    titled = bool(re.match(r"graph\s+prompt\b", title, re.I))
    named = "graph-prompt" in name or name.endswith("graph-prompt.md")
    if titled or named:
        return True
    if in_graphs_dir and (has_mermaid or has_nodes or "node contract" in text.lower() or is_pointer(text, title)):
        return True
    if has_mermaid and has_nodes and titled:
        return True
    return False


def classify_status(path: Path, text: str, title: str) -> str:
    posix = path.as_posix().lower()
    if is_pointer(text, title):
        return "pointer"
    if "graph-history" in posix or re.search(r"-v\d+\.\d+", path.name):
        return "history"
    return "active"


def parse_meta(text: str) -> dict[str, str]:
    meta: dict[str, str] = {}
    version = VERSION_RE.search(text)
    updated = UPDATED_RE.search(text)
    process = PROCESS_RE.search(text)
    if version:
        meta["version"] = version.group(1).strip()
    if updated:
        meta["updated"] = updated.group(1).strip()
    if process:
        meta["process"] = process.group(1).split("Config:")[0].strip().rstrip(".")
    # Header block: consecutive "Key: value" lines after the title.
    lines = text.splitlines()
    started = False
    for line in lines:
        if not started:
            if HEADING_RE.match(line):
                started = True
            continue
        if not line.strip():
            if meta:
                break
            continue
        if line.startswith("#"):
            break
        match = META_LINE_RE.match(line.rstrip())
        if not match:
            if meta:
                break
            continue
        key = match.group(1).strip()
        value = match.group(2).strip()
        if key.lower() == "process":
            value = value.split("Config:")[0].strip().rstrip(".")
        meta[key] = value
    return meta


def extract_paths(text: str) -> list[str]:
    paths: list[str] = []
    seen: set[str] = set()
    for match in BACKTICK_PATH_RE.finditer(text):
        value = match.group(1).strip()
        if "/" not in value and not value.endswith((".md", ".yaml", ".yml", ".json", ".html")):
            continue
        if value.startswith("http"):
            continue
        if value not in seen:
            seen.add(value)
            paths.append(value)
    return paths


def split_sections(text: str) -> list[dict[str, Any]]:
    sections: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None
    buf: list[str] = []

    def flush() -> None:
        nonlocal current, buf
        if current is None:
            return
        current["body"] = "\n".join(buf).strip()
        sections.append(current)
        current = None
        buf = []

    for line in text.splitlines():
        match = HEADING_RE.match(line)
        if match and len(match.group(1)) <= 3:
            flush()
            current = {
                "level": len(match.group(1)),
                "title": match.group(2).strip(),
                "body": "",
            }
            continue
        if current is None:
            current = {"level": 1, "title": first_heading(text) or "Prompt", "body": ""}
        buf.append(line)
    flush()
    return sections


def parse_node_contracts(text: str) -> dict[str, dict[str, Any]]:
    contracts: dict[str, dict[str, Any]] = {}
    lines = text.splitlines()
    i = 0
    while i < len(lines):
        line = lines[i]
        heading = HEADING_RE.match(line)
        node_match = None
        title = ""
        ids: list[str] = []
        if heading:
            node_match = NODE_HEADING_RE.match(heading.group(2).strip())
        if node_match:
            ids = expand_node_ids(node_match.group(1))
            title = node_match.group(2).strip()
            body_lines: list[str] = []
            i += 1
            while i < len(lines):
                nxt = HEADING_RE.match(lines[i])
                if nxt and len(nxt.group(1)) <= (len(heading.group(1)) if heading else 3):
                    break
                body_lines.append(lines[i])
                i += 1
            body = "\n".join(body_lines).strip()
            parsed = parse_contract_body(body)
            for node_id in ids:
                contracts[node_id] = {
                    "id": node_id,
                    "title": title,
                    "body": body,
                    **parsed,
                }
            continue
        note = NODE_NOTE_RE.match(line.strip())
        if note:
            node_id = note.group(1)
            existing = contracts.get(node_id, {"id": node_id, "title": "", "body": ""})
            note_text = note.group(2).strip()
            existing["body"] = (existing.get("body") + "\n" + note_text).strip()
            if not existing.get("summary"):
                existing["summary"] = note_text
            contracts[node_id] = existing
        i += 1
    return contracts


def expand_node_ids(token: str) -> list[str]:
    token = token.strip()
    range_match = re.fullmatch(
        r"([A-Z]{1,3})(\d{1,3})\s*[–-]\s*(?:[A-Z]{1,3})?(\d{1,3})",
        token,
    )
    if range_match:
        prefix = range_match.group(1)
        start = int(range_match.group(2))
        end = int(range_match.group(3))
        if 0 <= end - start <= 30:
            return [f"{prefix}{n}" for n in range(start, end + 1)]
    parts = re.split(r"\s*/\s*", token)
    ids = []
    for part in parts:
        part = part.strip()
        if re.fullmatch(r"[A-Z]{1,3}\d{1,3}", part):
            ids.append(part)
    return ids or [token]


def parse_contract_body(body: str) -> dict[str, Any]:
    fields = {
        "question": "",
        "action": "",
        "evidence": "",
        "branch": "",
        "next": "",
        "summary": "",
    }
    bullets: list[str] = []
    for raw in body.splitlines():
        line = raw.strip()
        if not line:
            continue
        item = re.sub(r"^[-*]\s+", "", line)
        bullets.append(item)
        lower = item.lower()
        if lower.startswith("question"):
            fields["question"] = re.sub(r"^question[^:]*:\s*", "", item, flags=re.I)
        elif lower.startswith("action"):
            fields["action"] = re.sub(r"^action:\s*", "", item, flags=re.I)
        elif lower.startswith("evidence"):
            fields["evidence"] = re.sub(r"^evidence:\s*", "", item, flags=re.I)
        elif lower.startswith("branch"):
            fields["branch"] = re.sub(r"^branch:\s*", "", item, flags=re.I)
        elif lower.startswith("next"):
            fields["next"] = re.sub(r"^next:\s*", "", item, flags=re.I)
    goal = ""
    for raw in body.splitlines():
        if raw.lower().startswith("goal:"):
            goal = raw.split(":", 1)[1].strip()
            break
    if goal:
        fields["summary"] = goal
    elif bullets and not fields["summary"]:
        fields["summary"] = bullets[0]
    fields["bullets"] = bullets
    fields["steps"] = parse_markdown_table(body)
    return fields


def parse_markdown_table(body: str) -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []
    lines = [line.strip() for line in body.splitlines() if line.strip().startswith("|")]
    if len(lines) < 2:
        return rows
    headers = [cell.strip() for cell in lines[0].strip("|").split("|")]
    for line in lines[1:]:
        cells = [cell.strip() for cell in line.strip("|").split("|")]
        if cells and all(re.fullmatch(r":?-{3,}:?", cell.replace(" ", "")) for cell in cells):
            continue
        row = {}
        for i, header in enumerate(headers):
            row[header or f"col{i}"] = cells[i] if i < len(cells) else ""
        if any(row.values()):
            rows.append(row)
    return rows


def parse_mermaid_node(token: str) -> tuple[str, str, str] | None:
    token = token.strip().rstrip(";")
    match = NODE_TOKEN_RE.fullmatch(token)
    if not match:
        # Bare ID
        bare = re.fullmatch(r"[A-Za-z][A-Za-z0-9_]*", token)
        if bare:
            return token, token, "process"
        return None
    node_id = match.group("id")
    if match.group("diamond") is not None:
        return node_id, unquote(match.group("diamond")) or node_id, "decision"
    if match.group("circle") is not None:
        return node_id, unquote(match.group("circle")) or node_id, "terminal"
    if match.group("round") is not None:
        return node_id, unquote(match.group("round")) or node_id, "process"
    if match.group("rect") is not None:
        return node_id, unquote(match.group("rect")) or node_id, "process"
    if match.group("flag") is not None:
        return node_id, unquote(match.group("flag")) or node_id, "process"
    return node_id, node_id, "process"


def parse_mermaid(source: str) -> dict[str, Any]:
    nodes: dict[str, dict[str, Any]] = {}
    edges: list[dict[str, str]] = []
    direction = "TD"
    for raw in source.splitlines():
        line = raw.strip()
        if not line or line.startswith("%%"):
            continue
        header = re.match(r"^(?:flowchart|graph)\s+(TD|TB|LR|RL|BT)\b", line, re.I)
        if header:
            direction = header.group(1).upper()
            continue
        if line.lower().startswith(("subgraph", "end", "classDef", "class ", "style ", "linkStyle", "click ")):
            continue
        edge = EDGE_RE.match(line)
        if edge:
            left = parse_mermaid_node(edge.group("left"))
            right = parse_mermaid_node(edge.group("right"))
            if not left or not right:
                continue
            for node_id, label, kind in (left, right):
                current = nodes.get(node_id)
                if current is None or (current["label"] == node_id and label != node_id):
                    nodes[node_id] = {"id": node_id, "label": label, "kind": kind}
                elif kind == "decision":
                    current["kind"] = "decision"
            label = (
                edge.group("label_a")
                or edge.group("label_b")
                or edge.group("label_c")
                or edge.group("label_d")
                or edge.group("label_e")
                or ""
            )
            edges.append(
                {
                    "from": left[0],
                    "to": right[0],
                    "label": label.strip(),
                }
            )
            continue
        node = parse_mermaid_node(line)
        if node:
            node_id, label, kind = node
            nodes[node_id] = {"id": node_id, "label": label, "kind": kind}
    return {"direction": direction, "nodes": list(nodes.values()), "edges": edges, "source": source.strip()}


def infer_roles(nodes: list[dict[str, Any]], edges: list[dict[str, str]]) -> None:
    incoming: dict[str, int] = {n["id"]: 0 for n in nodes}
    outgoing: dict[str, int] = {n["id"]: 0 for n in nodes}
    for edge in edges:
        if edge["to"] in incoming:
            incoming[edge["to"]] += 1
        if edge["from"] in outgoing:
            outgoing[edge["from"]] += 1
    ids = [n["id"] for n in nodes]
    start_guess = ids[0] if ids else ""
    for node in nodes:
        node_id = node["id"]
        roles = []
        if incoming.get(node_id, 0) == 0 or node_id == start_guess:
            roles.append("start")
        if outgoing.get(node_id, 0) == 0:
            roles.append("end")
        if node.get("kind") == "decision":
            roles.append("decision")
        # Loop target: has an incoming edge from a later-looking node is handled in the viewer.
        node["roles"] = roles
        node["inDegree"] = incoming.get(node_id, 0)
        node["outDegree"] = outgoing.get(node_id, 0)


def phase_for(node_id: str) -> str:
    match = re.match(r"^([A-Z]+)", node_id)
    return match.group(1) if match else "N"


def first_paragraphs(text: str, limit: int = 2) -> str:
    chunks: list[str] = []
    buf: list[str] = []
    for line in text.splitlines():
        if line.startswith("#"):
            if buf:
                break
            continue
        if not line.strip():
            if buf:
                chunks.append(" ".join(buf).strip())
                buf = []
                if len(chunks) >= limit:
                    break
            continue
        if line.strip().startswith(("```", "|", "-", "*")):
            if buf:
                chunks.append(" ".join(buf).strip())
                buf = []
                if len(chunks) >= limit:
                    break
            continue
        buf.append(line.strip())
    if buf and len(chunks) < limit:
        chunks.append(" ".join(buf).strip())
    return " ".join(chunks).strip()


def section_by_title(sections: list[dict[str, Any]], *needles: str) -> str:
    lowered = [n.lower() for n in needles]
    for section in sections:
        title = section["title"].lower()
        if any(n in title for n in lowered):
            return section.get("body") or ""
    return ""


def clip(text: str, limit: int = 280) -> str:
    text = re.sub(r"\s+", " ", text or "").strip()
    if len(text) <= limit:
        return text
    cut = text[: limit - 1].rsplit(" ", 1)[0]
    return cut + "…"


def draft_starts(graph: dict[str, Any]) -> str:
    nodes = graph.get("nodes") or []
    starts = [n for n in nodes if "start" in n.get("roles", [])]
    bits = []
    if starts:
        labels = "; ".join(f"{n['id']} {short_label(n)}" for n in starts[:3])
        bits.append(f"Starts at {labels}.")
        detail = starts[0].get("summary") or starts[0].get("action") or starts[0].get("question") or ""
        if detail:
            bits.append(detail)
    if graph.get("copyablePrompt"):
        bits.append(first_paragraphs(graph.get("copyablePrompt") or "", 1))
    return clip(" ".join(b for b in bits if b).strip(), 320)


def draft_does(graph: dict[str, Any]) -> str:
    prompt = graph.get("copyablePrompt") or ""
    purpose = ""
    for line in prompt.splitlines():
        if line.lower().startswith("purpose:"):
            purpose = line.split(":", 1)[1].strip()
            break
    if purpose:
        return clip(purpose, 280)
    return clip(first_paragraphs(prompt, 2) or graph.get("title") or "", 280)


def draft_ends(graph: dict[str, Any]) -> str:
    nodes = graph.get("nodes") or []
    ends = [n for n in nodes if "end" in n.get("roles", [])]
    bits = []
    if ends:
        labels = "; ".join(f"{n['id']} {short_label(n)}" for n in ends[:4])
        bits.append(f"Ends at {labels}.")
        detail = ends[0].get("summary") or ends[0].get("next") or ""
        if detail:
            bits.append(detail)
    stop = section_by_title(graph.get("sections") or [], "stop", "completion", "closure", "after the loop")
    if stop:
        bits.append(first_paragraphs(stop, 1))
    return clip(" ".join(b for b in bits if b).strip(), 280)


def short_label(node: dict[str, Any]) -> str:
    label = node.get("label") or node["id"]
    label = re.sub(rf"^{re.escape(node['id'])}\s*", "", label).strip()
    return label or node["id"]


def draft_relevance(graph: dict[str, Any], referenced_by: list[str]) -> str:
    bits = []
    process = graph.get("process") or (graph.get("meta") or {}).get("Process") or ""
    if process:
        bits.append(f"Used by the {process} process.")
    parent = None
    for key, value in (graph.get("meta") or {}).items():
        if "parent" in key.lower():
            parent = value
            break
    if parent:
        bits.append(f"Child of {parent}.")
    callers = [p for p in referenced_by if not p.startswith("workflow/graph-history/")]
    if callers:
        bits.append("Read by " + ", ".join(callers[:5]) + ("…" if len(callers) > 5 else "") + ".")
    bits.append(f"Defined in {graph['path']}.")
    return clip(" ".join(bits), 320)


def find_references(root: Path, files: list[Path], graph_path: str, graph_name: str) -> list[str]:
    hits: list[str] = []
    needles = {graph_path, graph_name}
    for path in files:
        relative = rel(root, path)
        if relative == graph_path:
            continue
        if relative.startswith("view-graph/"):
            continue
        try:
            text = read_text(path)
        except OSError:
            continue
        if any(needle in text for needle in needles):
            hits.append(relative)
    return hits


def extract_copyable_prompt(sections: list[dict[str, Any]], text: str) -> str:
    body = section_by_title(sections, "copyable prompt")
    if body:
        return body
    # Fallback: text after changelog until the mermaid graph.
    match = re.search(r"## Copyable prompt\s*(.*?)(?:\n## |\n```mermaid)", text, re.S | re.I)
    if match:
        return match.group(1).strip()
    return first_paragraphs(text, 3)


def build_graph(root: Path, path: Path, text: str, files: list[Path]) -> dict[str, Any]:
    title = first_heading(text) or path.stem
    status = classify_status(path, text, title)
    sections = split_sections(text)
    meta = parse_meta(text)
    mermaid_blocks = [parse_mermaid(block) for block in MERMAID_FENCE_RE.findall(text)]
    primary = mermaid_blocks[0] if mermaid_blocks else {"direction": "TD", "nodes": [], "edges": [], "source": ""}
    contracts = parse_node_contracts(text)
    nodes = []
    seen = set()
    for node in primary.get("nodes") or []:
        contract = contracts.get(node["id"], {})
        merged = {
            **node,
            "title": contract.get("title") or short_label(node),
            "phase": phase_for(node["id"]),
            "question": contract.get("question") or "",
            "action": contract.get("action") or "",
            "evidence": contract.get("evidence") or "",
            "branch": contract.get("branch") or "",
            "next": contract.get("next") or "",
            "summary": contract.get("summary") or "",
            "body": contract.get("body") or "",
            "bullets": contract.get("bullets") or [],
            "steps": contract.get("steps") or [],
        }
        nodes.append(merged)
        seen.add(node["id"])
    for node_id, contract in contracts.items():
        if node_id in seen or "/" in node_id:
            continue
        nodes.append(
            {
                "id": node_id,
                "label": f"{node_id} {contract.get('title') or ''}".strip(),
                "kind": "process",
                "title": contract.get("title") or node_id,
                "phase": phase_for(node_id),
                "question": contract.get("question") or "",
                "action": contract.get("action") or "",
                "evidence": contract.get("evidence") or "",
                "branch": contract.get("branch") or "",
                "next": contract.get("next") or "",
                "summary": contract.get("summary") or "",
                "body": contract.get("body") or "",
                "bullets": contract.get("bullets") or [],
                "steps": contract.get("steps") or [],
            }
        )
    infer_roles(nodes, primary.get("edges") or [])
    related = extract_paths(text)
    graph_path = rel(root, path)
    referenced_by = find_references(root, files, graph_path, path.name)
    graph = {
        "id": graph_path,
        "path": graph_path,
        "filename": path.name,
        "title": title,
        "status": status,
        "meta": meta,
        "version": meta.get("version") or meta.get("Version") or "",
        "updated": meta.get("updated") or meta.get("Last updated") or "",
        "process": meta.get("process") or meta.get("Process") or "",
        "sections": [
            {"level": s["level"], "title": s["title"], "body": s["body"]}
            for s in sections
            if s["title"].lower() not in {"changelog"}
        ],
        "changelog": section_by_title(sections, "changelog"),
        "copyablePrompt": extract_copyable_prompt(sections, text),
        "relatedFiles": related,
        "referencedBy": referenced_by,
        "mermaid": primary.get("source") or "",
        "direction": primary.get("direction") or "TD",
        "nodes": nodes,
        "edges": primary.get("edges") or [],
        "starts": "",
        "does": "",
        "ends": "",
        "relevance": "",
        "pointerTarget": "",
    }
    if status == "pointer":
        target = ""
        for candidate in related:
            if candidate.endswith(".md") and "graphs/" in candidate:
                target = candidate
                break
        if not target:
            match = re.search(r"`([^`]+graphs/[^`]+\.md)`", text)
            if match:
                target = match.group(1)
        graph["pointerTarget"] = target
        graph["starts"] = "This file is a pointer, not an active prompt."
        graph["does"] = first_paragraphs(text, 2)
        graph["ends"] = f"Readers should open `{target}`." if target else "Open the active graph prompt it names."
        graph["relevance"] = f"Keeps `{graph_path}` as a stable alias after the prompt moved."
    else:
        graph["starts"] = draft_starts(graph)
        graph["does"] = draft_does(graph)
        graph["ends"] = draft_ends(graph)
        graph["relevance"] = draft_relevance(graph, referenced_by)
    return slim_graph(graph)


def slim_node(node: dict[str, Any], history: bool) -> dict[str, Any]:
    keep = {
        "id": node.get("id"),
        "label": node.get("label"),
        "kind": node.get("kind"),
        "title": node.get("title"),
        "phase": node.get("phase"),
        "roles": node.get("roles") or [],
        "inDegree": node.get("inDegree", 0),
        "outDegree": node.get("outDegree", 0),
        "summary": node.get("summary") or "",
        "question": node.get("question") or "",
        "action": node.get("action") or "",
        "evidence": node.get("evidence") or "",
        "branch": node.get("branch") or "",
        "next": node.get("next") or "",
    }
    if not history:
        keep["body"] = node.get("body") or ""
        keep["bullets"] = node.get("bullets") or []
        keep["steps"] = node.get("steps") or []
    return keep


def slim_graph(graph: dict[str, Any]) -> dict[str, Any]:
    history = graph.get("status") == "history"
    pointer = graph.get("status") == "pointer"
    slim = {
        "id": graph["id"],
        "path": graph["path"],
        "filename": graph["filename"],
        "title": graph["title"],
        "status": graph["status"],
        "meta": graph.get("meta") or {},
        "version": graph.get("version") or "",
        "updated": graph.get("updated") or "",
        "process": graph.get("process") or "",
        "relatedFiles": (graph.get("relatedFiles") or [])[:24],
        "referencedBy": (graph.get("referencedBy") or [])[:24],
        "mermaid": graph.get("mermaid") or "",
        "direction": graph.get("direction") or "TD",
        "nodes": [slim_node(n, history=history or pointer) for n in graph.get("nodes") or []],
        "edges": graph.get("edges") or [],
        "starts": graph.get("starts") or "",
        "does": graph.get("does") or "",
        "ends": graph.get("ends") or "",
        "relevance": graph.get("relevance") or "",
        "pointerTarget": graph.get("pointerTarget") or "",
    }
    if not history and not pointer:
        slim["copyablePrompt"] = graph.get("copyablePrompt") or ""
        slim["sections"] = [
            {"level": s["level"], "title": s["title"], "body": s["body"]}
            for s in graph.get("sections") or []
            if s.get("title", "").lower() != "changelog"
        ]
        slim["changelog"] = graph.get("changelog") or ""
    return slim


def scan(root: Path) -> dict[str, Any]:
    files = iter_files(root)
    graphs: list[dict[str, Any]] = []
    for path in files:
        if path.suffix.lower() not in {".md", ".markdown"}:
            continue
        text = read_text(path)
        if not looks_like_graph_prompt(path, text):
            continue
        graphs.append(build_graph(root, path, text, files))

    graphs.sort(key=lambda g: ({"active": 0, "pointer": 1, "history": 2}.get(g["status"], 9), g["path"]))

    # Cross-graph links from meta and related files.
    by_path = {g["path"]: g for g in graphs}
    by_name = {g["filename"]: g for g in graphs if g["status"] != "history"}
    links: list[dict[str, str]] = []
    for graph in graphs:
        if graph["status"] == "history":
            continue
        for related in graph["relatedFiles"]:
            target = by_path.get(related) or by_name.get(Path(related).name)
            if target and target["id"] != graph["id"] and target["status"] != "history":
                links.append({"from": graph["id"], "to": target["id"], "label": "references"})
        parent = ""
        for key, value in (graph.get("meta") or {}).items():
            if "parent" in key.lower():
                parent = value
        if parent:
            match = re.search(r"`([^`]+)`", parent)
            parent_path = match.group(1) if match else parent
            target = by_path.get(parent_path) or by_name.get(Path(parent_path).name)
            if target:
                links.append({"from": target["id"], "to": graph["id"], "label": "parent"})

    # Deduplicate links.
    uniq = []
    seen = set()
    for link in links:
        key = (link["from"], link["to"], link["label"])
        if key not in seen:
            seen.add(key)
            uniq.append(link)

    active = [g for g in graphs if g["status"] == "active"]
    return {
        "generatedAt": utc_now(),
        "root": str(root.resolve()),
        "rootName": root.resolve().name,
        "counts": {
            "active": len(active),
            "pointer": sum(1 for g in graphs if g["status"] == "pointer"),
            "history": sum(1 for g in graphs if g["status"] == "history"),
            "total": len(graphs),
        },
        "graphs": graphs,
        "links": uniq,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Scan a codebase for graph prompts.")
    parser.add_argument("root", nargs="?", default=".", help="Repository root")
    parser.add_argument("-o", "--output", help="Write JSON to this path")
    parser.add_argument(
        "--include-private",
        action="store_true",
        help="Also scan private-data/ and NotebookLM export folders",
    )
    args = parser.parse_args()
    if args.include_private:
        SKIP_DIRS.difference_update({"private-data", "notebooklm-exports", "notebooklm-packs"})
    root = Path(args.root).resolve()
    if not root.is_dir():
        print(f"Not a directory: {root}", file=sys.stderr)
        return 1
    model = scan(root)
    payload = json.dumps(model, indent=2, ensure_ascii=False)
    if args.output:
        out = Path(args.output)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(payload + "\n", encoding="utf-8")
        print(f"Wrote {out} ({model['counts']['total']} graph files, {model['counts']['active']} active)")
    else:
        sys.stdout.write(payload + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
