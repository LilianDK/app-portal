// Skill Tree: je Ast ein Wurzelknoten, darunter die Ebenen. Leere Ebenen zeigen einen freien Slot.
// Treffer der Suche bleiben hell, der Rest des Baums tritt zurück.

import { el, svg } from "./dom.js";

export function renderTree(tree, { branches = [], levels = [] }, apps, matches, card) {
  const place = (a) => {
    const node = card(a);
    node.classList.toggle("dim", !matches.includes(a));
    return node;
  };
  const placed = new Set();
  const columns = branches.map((branch) => {
    const rows = levels.map((level, i) => {
      const here = apps.filter((a) => a.branch === branch && Number(a.level) === i + 1);
      here.forEach((a) => placed.add(a));
      const label = el("h3", "level", el("b", "", String(i + 1)), el("span", "", level.name), level.description && el("small", "", level.description));
      const nodes = here.length ? here.map(place) : [el("div", "slot", "Noch nicht freigeschaltet")];
      return el("section", "step", label, el("div", "nodes", ...nodes));
    });
    const column = el("section", "branch", el("h2", "root", branch), ...rows);
    column.style.setProperty("--rows", levels.length + 1);
    return column;
  });
  const rest = apps.filter((a) => !placed.has(a));
  tree.replaceChildren(svg("svg", { class: "lines", "aria-hidden": "true" }), ...columns,
    ...(rest.length ? [el("section", "rest", el("h3", "level", el("span", "", "Noch nicht eingeordnet")), el("div", "nodes", ...rest.map(place)))] : []));
  drawLines(tree);
}

// Verbindet Wurzel, Ebenen und Knoten. Zu freien Slots führt eine gestrichelte Linie.
export function drawLines(tree) {
  const lines = tree.querySelector(".lines");
  if (!lines || tree.hidden) return;
  const origin = tree.getBoundingClientRect();
  const box = (node) => {
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2 - origin.left, top: r.top - origin.top, bottom: r.bottom - origin.top };
  };
  const paths = [];
  const connect = (from, to, open) => {
    const a = box(from), b = box(to), mid = (a.bottom + b.top) / 2;
    const path = svg("path", { d: `M${a.x} ${a.bottom}V${mid}H${b.x}V${b.top}` });
    if (open) path.setAttribute("class", "open");
    paths.push(path);
  };
  for (const branch of tree.querySelectorAll(".branch")) {
    let above = [branch.querySelector(".root")];
    for (const step of branch.querySelectorAll(".step")) {
      const label = step.querySelector(".level");
      const nodes = [...step.querySelectorAll(".card, .slot")];
      const open = nodes[0].classList.contains("slot");
      above.forEach((n) => connect(n, label, open));
      nodes.forEach((n) => connect(label, n, open));
      above = nodes;
    }
  }
  lines.replaceChildren(...paths);
}
