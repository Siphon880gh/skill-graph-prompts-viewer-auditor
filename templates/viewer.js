(() => {
  const data = JSON.parse(document.getElementById("graph-data").textContent);
  const graphs = data.graphs || [];
  const byId = Object.fromEntries(graphs.map((g) => [g.id, g]));
  const state = {
    view: "overview",
    graphId: null,
    nodeId: null,
    query: "",
    showHistory: false,
    panX: 0,
    panY: 0,
    scale: 1,
    choices: {},
    overviewFocus: null,
    overviewChoice: null,
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const rail = $("#rail");
  const stage = $("#stage");
  const inspect = $("#inspect");
  const search = $("#search");
  const popover = $("#popover");

  function graphOrder(g) {
    const match = String(g.filename || "").match(/^(\d+)/);
    return match ? Number(match[1]) : 99;
  }
  function activeGraphs() {
    return graphs.filter((g) => g.status === "active").sort((a, b) => graphOrder(a) - graphOrder(b) || a.path.localeCompare(b.path));
  }
  function visibleCatalog() {
    const q = state.query.trim().toLowerCase();
    return graphs.filter((g) => {
      if (g.status === "history" && !state.showHistory) return false;
      if (!q) return true;
      return [g.title, g.path, g.does, g.starts, g.process].join(" ").toLowerCase().includes(q);
    });
  }
  function shortTitle(g) {
    return (g.title || g.filename).replace(/^Graph prompt \d+:\s*/i, "");
  }
  function nodeLabel(node) {
    const raw = node.title || node.label || node.id;
    return String(raw).replace(new RegExp("^" + node.id + "\\s*"), "");
  }
  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function plain(value) {
    return String(value ?? "")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  }
  function briefCard(kind, title, text) {
    const body = plain(text || "Not stated.");
    return `<article data-kind="${kind}"><h2>${title}</h2><p class="clamp">${escapeHtml(body)}</p>${
      body.length > 180 ? `<details><summary>More</summary><p>${escapeHtml(body)}</p></details>` : ""
    }</article>`;
  }
  function md(text) {
    if (!text) return "";
    let html = escapeHtml(text);
    html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
    html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
    html = html.replace(/\n\n+/g, "</p><p>");
    html = html.replace(/\n/g, "<br>");
    return "<p>" + html + "</p>";
  }
  function hidePopover() {
    popover.hidden = true;
    popover.innerHTML = "";
  }
  function placePopover(x, y) {
    popover.hidden = false;
    const pad = 12;
    const rect = popover.getBoundingClientRect();
    const left = Math.min(Math.max(pad, x), window.innerWidth - rect.width - pad);
    const top = Math.min(Math.max(pad, y), Math.max(pad, window.innerHeight - rect.height - pad));
    popover.style.left = left + "px";
    popover.style.top = top + "px";
    popover.style.maxHeight = window.innerHeight - pad * 2 + "px";
    popover.style.overflow = "auto";
  }
  function relatedGraphs(id) {
    const ids = new Set();
    (data.links || []).forEach((link) => {
      if (link.from === id && byId[link.to] && byId[link.to].status === "active") ids.add(link.to);
      if (link.to === id && byId[link.from] && byId[link.from].status === "active") ids.add(link.from);
    });
    return [...ids].map((gid) => byId[gid]).filter(Boolean);
  }
  function outgoing(graph, nodeId) {
    return (graph.edges || []).filter((e) => e.from === nodeId);
  }
  function walkActive(graph) {
    const nodes = new Set();
    const edges = new Set();
    const starts = (graph.nodes || []).filter((n) => (n.roles || []).includes("start")).map((n) => n.id);
    const seeds = starts.length ? starts : (graph.nodes || []).slice(0, 1).map((n) => n.id);
    function walk(id) {
      if (nodes.has(id)) return;
      nodes.add(id);
      const outs = outgoing(graph, id);
      const chosen = state.choices[id];
      const follow = chosen ? outs.filter((e) => e.to === chosen) : outs;
      follow.forEach((edge) => {
        edges.add(edge.from + "->" + edge.to);
        walk(edge.to);
      });
    }
    seeds.forEach(walk);
    return { nodes, edges, filtering: Object.keys(state.choices).length > 0 };
  }
  function selectNode(nodeId, openInspect) {
    state.nodeId = nodeId;
    if (openInspect) document.querySelector(".app").classList.add("show-inspect");
    paintFlowState();
    renderInspect();
  }
  function paintFlowState() {
    const graph = byId[state.graphId];
    if (!graph) return;
    const walk = walkActive(graph);
    document.querySelectorAll(".node").forEach((el) => {
      const id = el.dataset.node;
      el.classList.toggle("selected", id === state.nodeId);
      el.classList.toggle("chosen", Boolean(state.choices[id]));
      el.classList.toggle("dim", walk.filtering && !walk.nodes.has(id));
    });
    document.querySelectorAll("[data-edge]").forEach((el) => {
      const key = el.dataset.edge;
      const hot = walk.filtering && walk.edges.has(key);
      const dim = walk.filtering && !walk.edges.has(key);
      el.classList.toggle("hot", hot || (!walk.filtering && state.nodeId && (key.startsWith(state.nodeId + "->") || key.endsWith("->" + state.nodeId))));
      el.classList.toggle("dim", dim);
    });
  }
  function showNodeMenu(nodeId, clientX, clientY) {
    const graph = byId[state.graphId];
    const node = (graph.nodes || []).find((n) => n.id === nodeId);
    if (!node) return;
    const outs = outgoing(graph, nodeId);
    state.nodeId = nodeId;
    paintFlowState();
    popover.innerHTML =
      `<p class="kicker">${escapeHtml(node.id)} · ${escapeHtml(nodeLabel(node))}</p>` +
      `<button type="button" data-open-detail="${escapeHtml(nodeId)}">Open details</button>` +
      (outs.length
        ? `<p class="muted">${outs.length > 1 ? "Choose a branch" : "Continue"}</p>` +
          outs
            .map(
              (edge) =>
                `<button type="button" class="branch" data-choose-branch="${escapeHtml(edge.from)}" data-to="${escapeHtml(edge.to)}">${escapeHtml(
                  (edge.label ? edge.label + " → " : "Go to ") + edge.to
                )}</button>`
            )
            .join("")
        : `<p class="muted">This path ends here.</p>`) +
      (state.choices[nodeId] ? `<button type="button" data-clear-choice="${escapeHtml(nodeId)}">Clear this branch choice</button>` : "");
    placePopover(clientX + 8, clientY + 8);
  }
  function showGraphMenu(graphId, clientX, clientY) {
    const graph = byId[graphId];
    if (!graph) return;
    state.overviewFocus = graphId;
    const related = relatedGraphs(graphId);
    popover.innerHTML =
      `<p class="kicker">${escapeHtml(shortTitle(graph))}</p>` +
      `<button type="button" data-graph="${escapeHtml(graphId)}">Open flow</button>` +
      (related.length
        ? `<p class="muted">Related graphs</p>` +
          related
            .map(
              (g) =>
                `<button type="button" class="branch" data-overview-branch="${escapeHtml(graphId)}" data-to="${escapeHtml(g.id)}">${escapeHtml(
                  shortTitle(g)
                )}</button>`
            )
            .join("")
        : `<p class="muted">No related active graph.</p>`);
    placePopover(clientX + 8, clientY + 8);
    paintOverview();
  }

  function setGraph(id, nodeId) {
    const graph = byId[id];
    if (!graph) return;
    if (graph.status === "pointer" && graph.pointerTarget && byId[graph.pointerTarget]) {
      id = graph.pointerTarget;
    }
    hidePopover();
    state.view = "graph";
    state.graphId = id;
    state.nodeId = nodeId || null;
    state.choices = {};
    state.panX = 24;
    state.panY = 24;
    state.scale = 1;
    render();
  }

  function renderRail() {
    const groups = [
      ["Active prompts", visibleCatalog().filter((g) => g.status === "active")],
      ["Pointers", visibleCatalog().filter((g) => g.status === "pointer")],
    ];
    if (state.showHistory) groups.push(["History", visibleCatalog().filter((g) => g.status === "history")]);
    rail.innerHTML =
      `<button class="nav-btn" data-overview>All graphs</button>` +
      groups
        .map(([label, items]) => {
          if (!items.length) return "";
          const ordered = label === "Active prompts" ? items.slice().sort((a, b) => graphOrder(a) - graphOrder(b) || a.path.localeCompare(b.path)) : items;
          return (
            `<h2>${label}</h2>` +
            ordered
              .map((g) => {
                const current = state.graphId === g.id ? ' aria-current="true"' : "";
                return `<button class="graph-link" data-graph="${escapeHtml(g.id)}"${current}>
                  <strong>${escapeHtml(shortTitle(g))}</strong>
                  <small>${escapeHtml(g.path)}${g.version ? " · v" + escapeHtml(g.version) : ""}</small>
                </button>`;
              })
              .join("")
          );
        })
        .join("") +
      `<details class="fold"${state.showHistory ? " open" : ""}>
        <summary>History</summary>
        <button class="nav-btn" data-toggle-history>${state.showHistory ? "Hide archived versions" : "Show archived versions"}</button>
      </details>`;
  }

  function renderOverview() {
    const items = activeGraphs();
    stage.innerHTML = `<div class="overview">
      <p class="kicker">${escapeHtml(data.rootName || "Repository")}</p>
      <h1>Graph prompts</h1>
      <p class="lede">Open a prompt to see what starts it, what it does, what ends it, and how it sits in this codebase. Click a card to open it or follow a related graph. Other links stay gray until you choose one.</p>
      <div class="map" id="map"></div>
      <div class="brief">${items
        .map(
          (g) => `<article data-kind="does">
            <h2>${escapeHtml(shortTitle(g))}</h2>
            <p>${escapeHtml(plain(g.does || "").slice(0, 220))}</p>
            <p style="margin-top:8px"><button class="chip" data-graph="${escapeHtml(g.id)}">Open flow</button></p>
          </article>`
        )
        .join("")}</div>
    </div>`;
    drawMap($("#map"), items);
  }

  function overviewLayout(items, width, heights) {
    const groups = {
      onboarding: items.filter((g) => /onboarding/i.test(g.path) || graphOrder(g) === 0),
      manual: items.filter((g) => /^manual\//.test(g.path)),
      automatic: items.filter((g) => /^automatic\//.test(g.path)),
    };
    const placedIds = new Set([...groups.onboarding, ...groups.manual, ...groups.automatic].map((g) => g.id));
    const other = items.filter((g) => !placedIds.has(g.id));
    const cardW = Math.min(220, Math.max(180, width - 56));
    const fallbackH = 168;
    const cardH = (id) => Math.max(fallbackH, (heights && heights[id]) || fallbackH);
    const positions = {};
    const cols = width >= 640 ? 2 : 1;
    let y = 24;
    groups.onboarding.forEach((g, i) => {
      const h = cardH(g.id);
      positions[g.id] = { x: Math.max(24, (width - cardW) / 2) + i * 16, y, w: cardW, h };
      y += h;
    });
    if (groups.onboarding.length) y += 56;
    const leftX = 28;
    const rightX = cols === 2 ? Math.max(leftX + cardW + 48, width - cardW - 28) : leftX;
    const manualCol = columnOrder(groups.manual, [1, 2]);
    const automaticCol = columnOrder(groups.automatic, [4, 3]);
    if (cols === 2) {
      const rows = Math.max(manualCol.length, automaticCol.length);
      for (let i = 0; i < rows; i++) {
        const left = manualCol[i];
        const right = automaticCol[i];
        const rowH = Math.max(left ? cardH(left.id) : 0, right ? cardH(right.id) : 0);
        if (left) positions[left.id] = { x: leftX, y, w: cardW, h: cardH(left.id) };
        if (right) positions[right.id] = { x: rightX, y, w: cardW, h: cardH(right.id) };
        y += rowH + 36;
      }
    } else {
      [...manualCol, ...automaticCol].forEach((g) => {
        const h = cardH(g.id);
        positions[g.id] = { x: leftX, y, w: cardW, h };
        y += h + 36;
      });
    }
    other.forEach((g, i) => {
      const h = cardH(g.id);
      positions[g.id] = { x: 28 + (i % 2) * (cardW + 36), y: y + Math.floor(i / 2) * (h + 36), w: cardW, h };
    });
    const height = Math.max(y + (other.length ? Math.ceil(other.length / 2) * (fallbackH + 36) : 24), 280);
    return { positions, height, cardW, cardH: fallbackH };
  }

  function columnOrder(list, preferred) {
    const byOrder = Object.fromEntries(list.map((g) => [graphOrder(g), g]));
    const used = new Set();
    const ordered = [];
    preferred.forEach((n) => {
      if (byOrder[n]) {
        ordered.push(byOrder[n]);
        used.add(byOrder[n].id);
      }
    });
    list.forEach((g) => {
      if (!used.has(g.id)) ordered.push(g);
    });
    return ordered;
  }

  function primaryOverviewLinks(items) {
    const ids = new Set(items.map((g) => g.id));
    const byOrder = Object.fromEntries(items.map((g) => [graphOrder(g), g.id]));
    const links = [];
    const add = (from, to, label) => {
      if (from && to && ids.has(from) && ids.has(to) && from !== to) links.push({ from, to, label });
    };
    add(byOrder[0], byOrder[1], "then manual");
    add(byOrder[0], byOrder[4], "then automatic");
    add(byOrder[1], byOrder[2], "deep dive");
    add(byOrder[4], byOrder[3], "prove surfaces");
    if (!links.length) {
      (data.links || []).forEach((link) => {
        if (ids.has(link.from) && ids.has(link.to) && link.label === "parent") add(link.from, link.to, "parent");
      });
    }
    return links;
  }

  function overviewLinksToDraw(items) {
    const links = primaryOverviewLinks(items);
    const choice = state.overviewChoice;
    if (!choice) return links;
    const drawn = links.some(
      (link) =>
        (link.from === choice.from && link.to === choice.to) || (link.from === choice.to && link.to === choice.from)
    );
    if (!drawn) links.push({ from: choice.from, to: choice.to, label: "related" });
    return links;
  }

  function overviewPath(a, b, width) {
    const x1 = a.x + a.w / 2;
    const y1 = a.y + a.h;
    const x2 = b.x + b.w / 2;
    const y2 = b.y;
    if (Math.abs(a.x - b.x) < 8) return `M${x1} ${y1} L ${x2} ${y2}`;
    if (b.y > a.y + a.h + 80) {
      const side = b.x + b.w / 2 > a.x + a.w / 2 ? Math.min(width - 10, b.x + b.w + 14) : Math.max(10, b.x - 14);
      const yOut = y1 + 16;
      const yIn = y2 - 12;
      return `M${x1} ${y1} L ${x1} ${yOut} L ${side} ${yOut} L ${side} ${yIn} L ${x2} ${yIn} L ${x2} ${y2}`;
    }
    const mid = (y1 + y2) / 2;
    return `M${x1} ${y1} L ${x1} ${mid} L ${x2} ${mid} L ${x2} ${y2}`;
  }

  function drawMap(host, items, heights) {
    if (!host) return;
    const w = host.clientWidth || 800;
    const layoutData = overviewLayout(items, w, heights);
    host.style.minHeight = layoutData.height + "px";
    host.dataset.layout = "ready";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", `0 0 ${w} ${layoutData.height}`);
    svg.setAttribute("aria-hidden", "true");
    const links = overviewLinksToDraw(items);
    links.forEach((link) => {
      const a = layoutData.positions[link.from];
      const b = layoutData.positions[link.to];
      if (!a || !b) return;
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", overviewPath(a, b, w));
      path.setAttribute("class", "map-link");
      path.dataset.from = link.from;
      path.dataset.to = link.to;
      svg.appendChild(path);
    });
    host.innerHTML = "";
    host.appendChild(svg);
    items.forEach((g) => {
      const pos = layoutData.positions[g.id];
      if (!pos) return;
      const btn = document.createElement("button");
      btn.className = "map-card";
      btn.style.left = pos.x + "px";
      btn.style.top = pos.y + "px";
      btn.style.width = pos.w + "px";
      btn.dataset.mapCard = g.id;
      btn.innerHTML = `<div class="id">${escapeHtml(plain(g.process) || g.path)}</div>
        <h3>${escapeHtml(shortTitle(g))}</h3>
        <p>${escapeHtml(plain(g.starts || "").slice(0, 110))}</p>`;
      host.appendChild(btn);
    });
    host._links = links;
    paintOverview();
    if (!heights) {
      const measured = {};
      host.querySelectorAll(".map-card").forEach((btn) => {
        measured[btn.dataset.mapCard] = btn.offsetHeight;
      });
      const changed = items.some((g) => measured[g.id] && Math.abs(measured[g.id] - (layoutData.positions[g.id]?.h || 0)) > 2);
      if (changed) drawMap(host, items, measured);
    }
  }

  function paintOverview() {
    const focus = state.overviewFocus;
    const choice = state.overviewChoice;
    document.querySelectorAll(".map-card").forEach((el) => {
      const id = el.dataset.mapCard;
      const related = focus ? relatedGraphs(focus).some((g) => g.id === id) || id === focus : true;
      el.classList.toggle("selected", id === focus || (choice && (id === choice.from || id === choice.to)));
      el.classList.toggle("dim", Boolean(focus) && !related && !(choice && (id === choice.from || id === choice.to)));
    });
    document.querySelectorAll(".map-link").forEach((el) => {
      const matchChoice = choice && el.dataset.from === choice.from && el.dataset.to === choice.to;
      const matchFocus = focus && (el.dataset.from === focus || el.dataset.to === focus);
      el.classList.toggle("hot", Boolean(matchChoice || (!choice && matchFocus)));
      el.classList.toggle("dim", Boolean(focus || choice) && !matchChoice && !( !choice && matchFocus));
    });
  }

  function layout(graph) {
    const nodes = graph.nodes || [];
    const edges = graph.edges || [];
    const ids = nodes.map((n) => n.id);
    const outgoingMap = Object.fromEntries(ids.map((id) => [id, []]));
    const incoming = Object.fromEntries(ids.map((id) => [id, []]));
    edges.forEach((e) => {
      if (outgoingMap[e.from] && incoming[e.to]) {
        outgoingMap[e.from].push(e);
        incoming[e.to].push(e);
      }
    });
    const back = new Set();
    const seen = new Set();
    const stack = new Set();
    function dfs(id) {
      seen.add(id);
      stack.add(id);
      (outgoingMap[id] || []).forEach((e) => {
        if (stack.has(e.to)) back.add(e.from + "->" + e.to);
        else if (!seen.has(e.to)) dfs(e.to);
      });
      stack.delete(id);
    }
    const starts = nodes.filter((n) => (n.roles || []).includes("start")).map((n) => n.id);
    (starts.length ? starts : ids.slice(0, 1)).forEach((id) => {
      if (!seen.has(id)) dfs(id);
    });
    ids.forEach((id) => {
      if (!seen.has(id)) dfs(id);
    });

    const rank = Object.fromEntries(ids.map((id) => [id, 0]));
    for (let i = 0; i < ids.length; i++) {
      edges.forEach((e) => {
        if (back.has(e.from + "->" + e.to)) return;
        if (rank[e.to] < rank[e.from] + 1) rank[e.to] = rank[e.from] + 1;
      });
    }
    const layers = [];
    ids.forEach((id) => {
      const r = rank[id];
      layers[r] = layers[r] || [];
      layers[r].push(id);
    });
    function bary(id, r, down) {
      const rel = down ? incoming[id] : outgoingMap[id];
      const neigh = (rel || [])
        .map((e) => (down ? e.from : e.to))
        .filter((nid) => rank[nid] !== r);
      if (!neigh.length) return layers[r].indexOf(id);
      const pool = down ? layers[r - 1] || [] : layers[r + 1] || [];
      const avg = neigh.reduce((sum, nid) => sum + Math.max(0, pool.indexOf(nid)), 0) / neigh.length;
      return avg;
    }
    for (let sweep = 0; sweep < 4; sweep++) {
      layers.forEach((layer, r) => {
        if (!layer) return;
        layer.sort((a, b) => bary(a, r, sweep % 2 === 0) - bary(b, r, sweep % 2 === 0));
      });
    }

    const nodeW = 228;
    const nodeH = 70;
    const gapX = 36;
    const gapY = 78;
    const placed = {};
    let maxW = 0;
    layers.forEach((layer) => {
      if (!layer) return;
      const width = layer.length * nodeW + (layer.length - 1) * gapX;
      maxW = Math.max(maxW, width);
    });
    layers.forEach((layer, r) => {
      if (!layer) return;
      const width = layer.length * nodeW + (layer.length - 1) * gapX;
      layer.forEach((id, i) => {
        const node = nodes.find((n) => n.id === id);
        placed[id] = {
          ...node,
          x: i * (nodeW + gapX) + (maxW - width) / 2,
          y: r * (nodeH + gapY),
          w: nodeW,
          h: node.kind === "decision" ? 86 : nodeH,
          rank: r,
        };
      });
    });
    const height = (layers.length || 1) * (nodeH + gapY);
    return { placed, back, width: Math.max(maxW, 480) + 80, height: height + 40, nodeW, nodeH };
  }

  function renderGraph() {
    const graph = byId[state.graphId];
    if (!graph) {
      renderOverview();
      return;
    }
    const layoutData = layout(graph);
    const choiceCount = Object.keys(state.choices).length;
    stage.innerHTML = `<div class="graph-view">
      <p class="kicker">${escapeHtml(graph.path)}${graph.version ? " · v" + escapeHtml(graph.version) : ""}${graph.process ? " · " + escapeHtml(plain(graph.process)) : ""}${graph.status !== "active" ? " · " + escapeHtml(graph.status) : ""}</p>
      <div class="graph-head"><h1>${escapeHtml(shortTitle(graph))}</h1></div>
      <div class="brief">
        ${briefCard("starts", "Starts", graph.starts)}
        ${briefCard("does", "Does", graph.does)}
        ${briefCard("ends", "Ends", graph.ends)}
        ${briefCard("relevance", "In this codebase", graph.relevance)}
      </div>
      <div class="toolbar">
        <button data-zoom="in">Zoom in</button>
        <button data-zoom="out">Zoom out</button>
        <button data-zoom="reset">Reset view</button>
        <button data-clear-choices ${choiceCount ? "" : "disabled"}>Clear branch choices</button>
        <div class="legend">
          <span><i class="swatch start"></i>Start</span>
          <span><i class="swatch decide"></i>Decision</span>
          <span><i class="swatch end"></i>End</span>
          <span><i class="swatch loop"></i>Loop</span>
        </div>
      </div>
      <div class="canvas-wrap" id="canvas"></div>
      <div class="prompt" id="prompt"></div>
    </div>`;
    drawFlow($("#canvas"), graph, layoutData);
    renderPrompt(graph);
  }

  function wrapText(text, max) {
    const words = String(text || "").split(/\s+/);
    const lines = [];
    let line = "";
    words.forEach((word) => {
      const next = line ? line + " " + word : word;
      if (next.length > max) {
        if (line) lines.push(line);
        line = word;
      } else line = next;
    });
    if (line) lines.push(line);
    return lines.slice(0, 2);
  }

  function edgePath(a, b, isBack, slot, slots) {
    if (isBack) {
      const gx = Math.max(a.x + a.w, b.x + b.w) + 28 + slot * 10;
      return `M${a.x + a.w} ${a.y + a.h / 2} C ${gx} ${a.y + a.h / 2}, ${gx} ${b.y + b.h / 2}, ${b.x + b.w} ${b.y + b.h / 2}`;
    }
    const spread = slots > 1 ? (slot - (slots - 1) / 2) * 16 : 0;
    const x1 = a.x + a.w / 2 + spread;
    const y1 = a.y + a.h;
    const x2 = b.x + b.w / 2;
    const y2 = b.y;
    const mid = (y1 + y2) / 2 + slot * 6;
    if (Math.abs(x1 - x2) < 6 && slots <= 1) return `M${x1} ${y1} L ${x2} ${y2}`;
    return `M${x1} ${y1} L ${x1} ${mid} L ${x2} ${mid} L ${x2} ${y2}`;
  }

  function drawFlow(host, graph, layoutData) {
    const { placed, back } = layoutData;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", graph.title + " flowchart");
    const root = document.createElementNS("http://www.w3.org/2000/svg", "g");
    root.setAttribute("id", "viewport");
    svg.appendChild(root);

    const phases = {};
    Object.values(placed).forEach((n) => {
      phases[n.phase] = phases[n.phase] || { minY: n.y, maxY: n.y + n.h };
      phases[n.phase].minY = Math.min(phases[n.phase].minY, n.y);
      phases[n.phase].maxY = Math.max(phases[n.phase].maxY, n.y + n.h);
    });
    Object.entries(phases).forEach(([phase, box]) => {
      const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("class", "phase-band");
      rect.setAttribute("x", "8");
      rect.setAttribute("y", String(box.minY - 18));
      rect.setAttribute("width", String(layoutData.width - 16));
      rect.setAttribute("height", String(box.maxY - box.minY + 28));
      root.appendChild(rect);
      const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
      label.setAttribute("class", "phase-label");
      label.setAttribute("x", "16");
      label.setAttribute("y", String(box.minY - 4));
      label.textContent = phase + " nodes";
      root.appendChild(label);
    });

    const outSlots = {};
    (graph.edges || []).forEach((edge) => {
      outSlots[edge.from] = outSlots[edge.from] || [];
      outSlots[edge.from].push(edge);
    });
    (graph.edges || []).forEach((edge) => {
      const a = placed[edge.from];
      const b = placed[edge.to];
      if (!a || !b) return;
      const siblings = outSlots[edge.from] || [edge];
      const slot = Math.max(0, siblings.indexOf(edge));
      const isBack = back.has(edge.from + "->" + edge.to) || b.rank <= a.rank;
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", edgePath(a, b, isBack, slot, siblings.length));
      path.setAttribute("class", "edge" + (isBack ? " back" : ""));
      path.setAttribute("marker-end", "url(#arrow)");
      path.dataset.edge = edge.from + "->" + edge.to;
      root.appendChild(path);
      if (edge.label) {
        const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
        t.setAttribute("class", "edge-label");
        t.dataset.edge = edge.from + "->" + edge.to;
        t.setAttribute("x", String((a.x + a.w / 2 + b.x + b.w / 2) / 2 + 6));
        t.setAttribute("y", String((a.y + a.h + b.y) / 2));
        t.textContent = edge.label;
        root.appendChild(t);
      }
    });

    Object.values(placed).forEach((node) => {
      const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
      const roles = node.roles || [];
      g.setAttribute(
        "class",
        "node" +
          (node.kind === "decision" ? " decision" : "") +
          (roles.includes("start") ? " start" : "") +
          (roles.includes("end") ? " end" : "")
      );
      g.setAttribute("transform", `translate(${node.x} ${node.y})`);
      g.dataset.node = node.id;
      g.setAttribute("tabindex", "0");
      if (node.kind === "decision") {
        const poly = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
        const w = node.w;
        const h = node.h;
        poly.setAttribute("points", `${w / 2},0 ${w},${h / 2} ${w / 2},${h} 0,${h / 2}`);
        g.appendChild(poly);
      } else {
        const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        rect.setAttribute("width", String(node.w));
        rect.setAttribute("height", String(node.h));
        rect.setAttribute("rx", "3");
        g.appendChild(rect);
      }
      const idText = document.createElementNS("http://www.w3.org/2000/svg", "text");
      idText.setAttribute("class", "nid");
      idText.setAttribute("x", "12");
      idText.setAttribute("y", node.kind === "decision" ? "34" : "22");
      idText.textContent = node.id;
      g.appendChild(idText);
      wrapText(nodeLabel(node), 28).forEach((line, i) => {
        const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
        t.setAttribute("class", "nl");
        t.setAttribute("x", "12");
        t.setAttribute("y", String((node.kind === "decision" ? 50 : 40) + i * 14));
        t.textContent = line;
        g.appendChild(t);
      });
      root.appendChild(g);
    });

    const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
    defs.innerHTML = `<marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="oklch(0.42 0.02 55)"></path></marker>`;
    svg.appendChild(defs);
    host.innerHTML = "";
    host.appendChild(svg);
    applyTransform();
    paintFlowState();

    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    svg.addEventListener("pointerdown", (ev) => {
      if (ev.target.closest(".node")) return;
      dragging = true;
      lastX = ev.clientX;
      lastY = ev.clientY;
      svg.setPointerCapture(ev.pointerId);
    });
    svg.addEventListener("pointermove", (ev) => {
      if (!dragging) return;
      state.panX += ev.clientX - lastX;
      state.panY += ev.clientY - lastY;
      lastX = ev.clientX;
      lastY = ev.clientY;
      applyTransform();
    });
    svg.addEventListener("pointerup", () => {
      dragging = false;
    });
    svg.addEventListener(
      "wheel",
      (ev) => {
        ev.preventDefault();
        const next = Math.min(2.2, Math.max(0.45, state.scale + (ev.deltaY > 0 ? -0.08 : 0.08)));
        state.scale = next;
        applyTransform();
      },
      { passive: false }
    );
    svg.addEventListener("click", (ev) => {
      const node = ev.target.closest(".node");
      if (!node) {
        hidePopover();
        return;
      }
      ev.stopPropagation();
      showNodeMenu(node.dataset.node, ev.clientX, ev.clientY);
    });
    svg.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter" && ev.key !== " ") return;
      const node = ev.target.closest(".node");
      if (!node) return;
      ev.preventDefault();
      const box = node.getBoundingClientRect();
      showNodeMenu(node.dataset.node, box.right, box.top);
    });

    function applyTransform() {
      const vp = svg.querySelector("#viewport");
      if (vp) vp.setAttribute("transform", `translate(${state.panX} ${state.panY}) scale(${state.scale})`);
    }
    host._apply = applyTransform;
  }

  function renderPrompt(graph) {
    const host = $("#prompt");
    if (!host) return;
    const sections = graph.sections || [];
    if (!sections.length && !graph.copyablePrompt) {
      host.innerHTML = "";
      return;
    }
    host.innerHTML =
      `<h2 class="kicker" style="margin-top:22px">Full prompt</h2>` +
      (graph.copyablePrompt
        ? `<details><summary>Copyable prompt</summary><pre>${escapeHtml(graph.copyablePrompt)}</pre></details>`
        : "") +
      sections
        .filter((s) => !/copyable prompt/i.test(s.title))
        .map(
          (s) => `<details><summary>${escapeHtml(s.title)}</summary><pre>${escapeHtml(s.body || "")}</pre></details>`
        )
        .join("") +
      (graph.changelog
        ? `<details><summary>Changelog</summary><pre>${escapeHtml(graph.changelog)}</pre></details>`
        : "");
  }

  function renderInspect() {
    const graph = state.graphId ? byId[state.graphId] : null;
    if (!graph) {
      inspect.innerHTML = `<h2>How to read this</h2>
        <p>Start with the map of prompts. Click a card to open that graph or follow a related prompt. Unused links stay gray.</p>
        <p>On a flow chart, click a node. The menu can open that node's details or choose a branch. Unchosen branches turn gray.</p>`;
      return;
    }
    const node = (graph.nodes || []).find((n) => n.id === state.nodeId);
    if (!node) {
      inspect.innerHTML = `<p class="kicker">${escapeHtml(plain(graph.process) || "Graph")}</p>
        <h1>${escapeHtml(shortTitle(graph))}</h1>
        <p class="meta">${escapeHtml(graph.path)}</p>
        <div class="field"><b>Read by</b>${(graph.referencedBy || []).filter((p) => !p.includes("graph-history")).slice(0, 10).map((p) => `<span class="pill">${escapeHtml(p)}</span>`).join("") || "<span class='empty'>No other file names this prompt.</span>"}</div>
        <div class="field"><b>Touches</b>${(graph.relatedFiles || []).slice(0, 12).map((p) => `<span class="pill">${escapeHtml(p)}</span>`).join("")}</div>
        <p class="empty">Click a node for a menu: open details, or choose a branch.</p>`;
      return;
    }
    const outs = outgoing(graph, node.id);
    const ins = (graph.edges || []).filter((e) => e.to === node.id);
    inspect.innerHTML = `<p class="kicker">${escapeHtml(node.id)} · ${escapeHtml((node.roles || []).join(" · ") || node.kind)}</p>
      <h1>${escapeHtml(nodeLabel(node))}</h1>
      <p class="meta">${escapeHtml(graph.path)}</p>
      ${node.summary ? `<div class="field"><b>What this step does</b>${md(node.summary)}</div>` : ""}
      ${node.question ? `<div class="field"><b>Question</b>${md(node.question)}</div>` : ""}
      ${node.action ? `<div class="field"><b>Action</b>${md(node.action)}</div>` : ""}
      ${node.evidence ? `<div class="field"><b>Evidence</b>${md(node.evidence)}</div>` : ""}
      ${node.branch ? `<div class="field"><b>Branch</b>${md(node.branch)}</div>` : ""}
      ${node.next ? `<div class="field"><b>Next</b>${md(node.next)}</div>` : ""}
      <div class="field"><b>Comes from</b>${ins.map((e) => `<button class="chip" data-node="${escapeHtml(e.from)}">${escapeHtml(e.from)}${e.label ? " · " + escapeHtml(e.label) : ""}</button>`).join(" ") || "<span class='empty'>Start of the graph</span>"}</div>
      <div class="field"><b>Goes to</b>${outs.map((e) => `<button class="chip" data-choose-branch="${escapeHtml(e.from)}" data-to="${escapeHtml(e.to)}">${escapeHtml(e.to)}${e.label ? " · " + escapeHtml(e.label) : ""}</button>`).join(" ") || "<span class='empty'>End of this path</span>"}</div>
      ${
        node.steps && node.steps.length
          ? `<details open><summary>Step table</summary><table class="steps"><thead><tr>${Object.keys(node.steps[0])
              .map((h) => `<th>${escapeHtml(h)}</th>`)
              .join("")}</tr></thead><tbody>${node.steps
              .map((row) => `<tr>${Object.values(row).map((v) => `<td>${escapeHtml(v)}</td>`).join("")}</tr>`)
              .join("")}</tbody></table></details>`
          : ""
      }
      ${
        node.body
          ? `<details><summary>Full node notes</summary>${md(node.body)}</details>`
          : ""
      }`;
  }

  function refreshGraphCanvas() {
    const canvas = $("#canvas");
    const graph = byId[state.graphId];
    if (canvas && graph) drawFlow(canvas, graph, layout(graph));
    const btn = document.querySelector("[data-clear-choices]");
    if (btn) btn.disabled = !Object.keys(state.choices).length;
    renderInspect();
  }

  function render() {
    hidePopover();
    renderRail();
    if (state.view === "graph") renderGraph();
    else renderOverview();
    renderInspect();
  }

  document.body.addEventListener("click", (ev) => {
    const overview = ev.target.closest("[data-overview]");
    if (overview) {
      state.view = "overview";
      state.graphId = null;
      state.nodeId = null;
      state.choices = {};
      state.overviewFocus = null;
      state.overviewChoice = null;
      render();
      return;
    }
    const mapCard = ev.target.closest("[data-map-card]");
    if (mapCard) {
      ev.stopPropagation();
      showGraphMenu(mapCard.dataset.mapCard, ev.clientX, ev.clientY);
      return;
    }
    const overviewBranch = ev.target.closest("[data-overview-branch]");
    if (overviewBranch) {
      state.overviewFocus = overviewBranch.dataset.overviewBranch;
      state.overviewChoice = { from: overviewBranch.dataset.overviewBranch, to: overviewBranch.dataset.to };
      hidePopover();
      const map = $("#map");
      if (map) drawMap(map, activeGraphs());
      else paintOverview();
      return;
    }
    const graphBtn = ev.target.closest("[data-graph]");
    if (graphBtn) {
      setGraph(graphBtn.dataset.graph);
      return;
    }
    const openDetail = ev.target.closest("[data-open-detail]");
    if (openDetail) {
      hidePopover();
      selectNode(openDetail.dataset.openDetail, true);
      return;
    }
    const choose = ev.target.closest("[data-choose-branch]");
    if (choose) {
      state.choices[choose.dataset.chooseBranch] = choose.dataset.to;
      hidePopover();
      selectNode(choose.dataset.to, true);
      refreshGraphCanvas();
      return;
    }
    const clearChoice = ev.target.closest("[data-clear-choice]");
    if (clearChoice) {
      delete state.choices[clearChoice.dataset.clearChoice];
      hidePopover();
      refreshGraphCanvas();
      return;
    }
    if (ev.target.closest("[data-clear-choices]")) {
      state.choices = {};
      refreshGraphCanvas();
      return;
    }
    const nodeBtn = ev.target.closest("[data-node]");
    if (nodeBtn) {
      selectNode(nodeBtn.dataset.node, true);
      return;
    }
    const zoom = ev.target.closest("[data-zoom]");
    if (zoom) {
      if (zoom.dataset.zoom === "in") state.scale = Math.min(2.2, state.scale + 0.12);
      if (zoom.dataset.zoom === "out") state.scale = Math.max(0.45, state.scale - 0.12);
      if (zoom.dataset.zoom === "reset") {
        state.scale = 1;
        state.panX = 24;
        state.panY = 24;
      }
      const canvas = $("#canvas");
      if (canvas && canvas._apply) canvas._apply();
      return;
    }
    if (ev.target.closest("[data-toggle-history]")) {
      state.showHistory = !state.showHistory;
      renderRail();
      return;
    }
    if (!ev.target.closest("#popover")) hidePopover();
  });

  search.addEventListener("input", () => {
    state.query = search.value;
    renderRail();
  });

  window.addEventListener("resize", () => {
    if (state.view === "overview") renderOverview();
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      if (!popover.hidden) {
        hidePopover();
        return;
      }
      state.nodeId = null;
      document.querySelector(".app").classList.remove("show-inspect");
      paintFlowState();
      if (state.view === "graph") renderInspect();
    }
    if (ev.key === "/" && document.activeElement !== search) {
      ev.preventDefault();
      search.focus();
    }
  });

  render();
})();
