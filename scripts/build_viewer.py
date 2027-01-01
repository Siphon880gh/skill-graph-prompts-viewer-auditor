#!/usr/bin/env python3
"""Build a single-page interactive graph-prompt viewer."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
SKILL_DIR = SCRIPT_DIR.parent
TEMPLATE_DIR = SKILL_DIR / "templates"

sys.path.insert(0, str(SCRIPT_DIR))
from scan_graphs import SKIP_DIRS, scan  # noqa: E402


def load_model(root: Path, json_path: Path | None, include_private: bool) -> dict:
    if include_private:
        SKIP_DIRS.difference_update({"private-data", "notebooklm-exports", "notebooklm-packs"})
    if json_path:
        return json.loads(json_path.read_text(encoding="utf-8"))
    return scan(root)


def embed_json(model: dict) -> str:
    payload = json.dumps(model, ensure_ascii=False)
    return payload.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")


def build(root: Path, output: Path, json_path: Path | None, include_private: bool) -> Path:
    html = (TEMPLATE_DIR / "viewer.html").read_text(encoding="utf-8")
    css = (TEMPLATE_DIR / "viewer.css").read_text(encoding="utf-8")
    js = (TEMPLATE_DIR / "viewer.js").read_text(encoding="utf-8")
    model = load_model(root, json_path, include_private)
    page = (
        html.replace("{{CSS}}", css)
        .replace("{{JS}}", js)
        .replace("{{DATA}}", embed_json(model))
        .replace("{{ROOT_NAME}}", model.get("rootName") or root.name)
        .replace("{{ACTIVE_COUNT}}", str((model.get("counts") or {}).get("active") or 0))
    )
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(page, encoding="utf-8")
    sidecar = output.parent / "graphs.json"
    sidecar.write_text(json.dumps(model, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return output


def main() -> int:
    parser = argparse.ArgumentParser(description="Build view-graph/index.html from graph prompts.")
    parser.add_argument("root", nargs="?", default=".", help="Repository root")
    parser.add_argument("-o", "--output", help="Output HTML path (default: <root>/view-graph/index.html)")
    parser.add_argument("--from-json", help="Use an existing scan JSON instead of rescanning")
    parser.add_argument("--include-private", action="store_true")
    args = parser.parse_args()
    root = Path(args.root).resolve()
    if not root.is_dir():
        print(f"Not a directory: {root}", file=sys.stderr)
        return 1
    output = Path(args.output).resolve() if args.output else root / "view-graph" / "index.html"
    json_path = Path(args.from_json).resolve() if args.from_json else None
    path = build(root, output, json_path, args.include_private)
    print(f"Wrote {path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
