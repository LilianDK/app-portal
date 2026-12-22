// Prozess (z. B. ARC): eine Hauptlinie von links nach rechts durch die Phasen. Schritte sind Stationen
// auf der Linie, Decision Gates Sechsecke. Apps kreisen als Planeten darüber und zeigen auf ihren
// Schritt ("step"), Apps für mehrere Schritte ("uses") stehen weiter außen. "planned" an einem
// Schritt zeigt noch fehlende Apps als blasse Planeten.

import { el, fillIcon, linkTo, seeded, svg } from "./dom.js";

// Maße in Pixeln (Höhe) bzw. Prozent der Breite (LEFT, RIGHT) und Breiteneinheiten je Platz
const H = 600, LINE = 380, NEAR = 250, FAR = 105, LABEL = LINE + 24, SA = 548;
const STEP = 1.7, GATE = 1.3, PAD = 0.5, LEFT = 2, RIGHT = 97;
const MIN_W = 1180;   // darunter wird verkleinert bzw. gescrollt

// Planet für eine App, oder für eine geplante App (nur ihr Name als Text)
function planet(app, x, y, matches, term) {
  const planned = typeof app === "string";
  const name = planned ? app : app.name;
  const node = el(planned ? "div" : "a", "planet" + (planned ? " planned" : ""));
  node.style.left = x + "%";
  node.style.top = y + "px";
  // Jeder Mond läuft anders, aber für dieselbe App bei jedem Laden gleich: Werte aus dem Namen
  const pick = seeded(name);
  const spin = 8 + pick(17);                                       // 8 bis 24 s pro Umlauf
  node.style.setProperty("--spin", spin + "s");
  node.style.setProperty("--spin-at", -(pick(1000) / 1000) * spin + "s");   // Startwinkel
  node.style.setProperty("--spin-dir", pick(2) ? "normal" : "reverse");  // etwa die Hälfte andersherum
  node.style.setProperty("--moon", 5 + pick(4) + "px");
  node.style.setProperty("--ring", -(12 + pick(8)) + "px");
  const core = el("span", "core");
  fillIcon(core, name, planned ? null : app.icon);
  node.append(el("span", "orbit", el("i")), core, el("span", "pname", name),
    el("span", "ptag", planned ? "geplant" : app.category || ""));
  // "effect: radar": statt des Mondes laufen Signalringe nach außen, ein Zeiger kreist um den Rand
  if (!planned && app.effect === "radar") {
    node.classList.add("radar");
    node.prepend(el("span", "ping"), el("span", "ping"), el("span", "sweep"));
  }
  if (planned) {
    node.title = name + ": geplant, noch nicht freigeschaltet";
    node.classList.toggle("dim", Boolean(term) && !name.toLowerCase().includes(term));
  } else {
    linkTo(node, app);
    node.title = app.description || "";
    node.classList.toggle("dim", !matches.includes(app));
  }
  return node;
}

// Teilt die Breite auf: Schritte, Gates und Ränder je Phase. Leere Phasen bekommen so viel Platz,
// wie ihr längstes Wort braucht.
function slotsOf(phase) {
  const longest = (text) => Math.max(...String(text).split(/[\s/-]+/).map((w) => w.length));
  const gates = (phase.gates || []).map((g) => ({ kind: "gate", w: GATE, gate: g }));
  const steps = phase.steps || [];
  return steps.length
    ? [{ w: PAD / 2 }, ...steps.map((s) => ({ kind: "step", w: STEP, step: s })), ...gates, { w: PAD / 2 }]
    : [{ kind: "empty", w: Math.max(2, longest(phase.name) * 0.15) }, ...gates];
}

export function renderFlow(flow, { phases = [], levels = [] }, apps, matches, term) {
  const layout = phases.map(slotsOf);
  const total = layout.flat().reduce((sum, s) => sum + s.w, 0) || 1;
  const unit = (RIGHT - LEFT) / total;
  const gap = STEP * unit;      // Abstand zweier Stationen in Prozent

  const lines = svg("svg", { class: "flow-lines", "aria-hidden": "true" });
  const nodes = [];
  const at = (node, style) => Object.assign(node, { style });
  const beam = (x1, y1, x2, y2, cls, color) => {
    const line = svg("line", { class: "beam " + (cls || ""), x1: x1 + "%", y1, x2: x2 + "%", y2 });
    if (color) line.style.setProperty("--c", color);
    lines.append(line);
  };

  // Stationen, Gates und gesperrte Phasen von links nach rechts verteilen
  const stations = new Map();   // Schlüssel ("01" oder Name) -> Station
  const segments = [];
  let cursor = LEFT;
  phases.forEach((p, i) => {
    const seg = { phase: p, from: cursor, stations: [] };
    for (const slot of layout[i]) {
      const x = cursor + (slot.w * unit) / 2;
      if (slot.kind === "step") {
        const st = { x, step: slot.step, phase: p, index: seg.stations.length };
        seg.stations.push(st);
        for (const key of [slot.step.id, slot.step.name]) if (key != null) stations.set(String(key), st);
      } else if (slot.kind === "gate") {
        nodes.push(at(el("div", "gate", el("strong", "", slot.gate.name), slot.gate.label && el("small", "", slot.gate.label)),
          `left:${x}%;top:${LINE}px`));
      } else if (slot.kind === "empty") {
        nodes.push(at(el("div", "locked", "Noch nicht freigeschaltet"), `left:${x}%;top:${LABEL + 6}px;width:${slot.w * unit - 1}%`));
      }
      cursor += slot.w * unit;
    }
    seg.to = cursor;
    segments.push(seg);
  });

  // Phasen: Name oben, gestrichelte Grenze dazwischen
  segments.forEach((seg, i) => {
    const head = el("h3", "phase-name", el("b", "", String(i + 1).padStart(2, "0")), el("span", "", seg.phase.name.replace(/\//g, "/\u200b")));
    head.style.left = (seg.from + seg.to) / 2 + "%";
    head.style.width = seg.to - seg.from - 1 + "%";
    if (!seg.stations.length) head.classList.add("quiet");
    nodes.push(head);
    if (i > 0) lines.append(svg("line", { class: "border", x1: seg.from + "%", x2: seg.from + "%", y1: 0, y2: H }));
  });

  // Hauptlinie: durchgezogen, soweit es Schritte gibt, danach gestrichelt
  const used = segments.filter((s) => s.stations.length);
  const end = used.length ? used[used.length - 1].to : LEFT;
  lines.append(
    svg("line", { class: "main", x1: LEFT + "%", x2: end + "%", y1: LINE, y2: LINE }),
    svg("line", { class: "main pulse", x1: LEFT + "%", x2: end + "%", y1: LINE, y2: LINE }),
    svg("line", { class: "main open", x1: end + "%", x2: RIGHT + "%", y1: LINE, y2: LINE }));
  nodes.push(at(el("div", "head"), `left:${RIGHT}%;top:${LINE}px`));

  // Apps an ihrem Schritt, Stationen mit Beschriftung, Gabelungen und SA-Klammern
  const placed = new Set();
  for (const seg of segments) {
    for (const st of seg.stations) {
      const s = st.step;
      const here = apps.filter((a) => a.phase === seg.phase.name && [String(s.id), s.name].includes(String(a.step)));
      here.forEach((a) => placed.add(a));
      const taken = new Set(here.map((a) => a.name.toLowerCase()));
      const orbit = [...here, ...(s.planned || []).map(String).filter((n) => !taken.has(n.toLowerCase()))];
      orbit.forEach((a, k) => {
        const x = st.x + (k - (orbit.length - 1) / 2) * gap * 0.62;
        beam(x, NEAR, st.x, LINE, typeof a === "string" ? "open" : "", a.color);
        nodes.push(planet(a, x, NEAR, matches, term));
      });
      // Station und Beschriftung, abwechselnd versetzt, damit lange Namen Platz haben
      lines.append(svg("circle", { class: "station" + (orbit.length ? "" : " open"), cx: st.x + "%", cy: LINE, r: 6 }));
      const label = el("div", "step-label", s.id != null && el("b", "", String(s.id)), el("span", "", s.name));
      label.style.left = st.x + "%";
      label.style.top = LABEL + (st.index % 2) * 54 + "px";
      label.style.width = `calc(${gap * 1.9}% - 8px)`;
      nodes.push(label);
      if (s.split) {
        const next = seg.stations[st.index + 1];
        const x = next ? (st.x + next.x) / 2 : st.x + gap / 2;
        const [first, ...rest] = s.split.map(String);
        nodes.push(at(el("div", "fork", el("span", "", first), el("i"), el("span", "", rest.join(" / "))), `left:${x}%;top:${LINE}px`));
      }
    }
    saBands(seg.stations, levels, gap, lines, nodes);
  }

  outerPlanets(apps.filter((a) => !placed.has(a)), segments, stations, gap, matches, term, beam, nodes);

  flow.style.height = H + "px";
  flow.replaceChildren(lines, ...nodes);
  fitFlow(flow);
}

// Ebenen der Situation Awareness als Klammer unter aufeinanderfolgenden Schritten mit gleichem "sa"
function saBands(stations, levels, gap, lines, nodes) {
  let band = null;
  const close = () => {
    if (!band) return;
    const a = band.first.x - gap * 0.45, b = band.last.x + gap * 0.45;
    lines.append(svg("line", { class: "sa", x1: a + "%", x2: b + "%", y1: SA, y2: SA }),
      svg("line", { class: "sa", x1: a + "%", x2: a + "%", y1: SA, y2: SA - 10 }), svg("line", { class: "sa", x1: b + "%", x2: b + "%", y1: SA, y2: SA - 10 }));
    const lvl = levels[band.sa - 1];
    const tag = el("div", "sa-label", el("b", "", "SA" + band.sa), lvl && el("span", "", lvl.name || lvl));
    tag.style.left = (a + b) / 2 + "%";
    tag.style.top = SA + "px";
    nodes.push(tag);
    band = null;
  };
  for (const st of stations) {
    const sa = st.step.sa;
    if (band && band.sa === sa) band.last = st;
    else { close(); if (sa) band = { sa, first: st, last: st }; }
  }
  close();
}

// Apps für mehrere Schritte oder eine ganze Phase: weiter außen, Strahlen zu jedem Ziel.
// "free: true" schwebt ohne Strahl am rechten Rand seiner Phase ("phase", sonst die erste).
function outerPlanets(outer, segments, stations, gap, matches, term, beam, nodes) {
  const groups = new Map();
  for (const a of outer) {
    const targets = a.free ? [] : (a.uses || []).map((k) => stations.get(String(k))).filter(Boolean);
    const seg = segments.find((s) => s.phase.name === a.phase) || segments[0];
    const fallback = !seg ? { x: 50 } : { x: a.free ? seg.to - gap : (seg.from + seg.to) / 2 };
    const list = targets.length ? targets : [fallback];
    const key = (a.free ? "free|" : "") + list.map((t) => t.x).join("|");
    if (!groups.has(key)) groups.set(key, { list, free: Boolean(a.free), apps: [] });
    groups.get(key).apps.push(a);
  }
  const far = [];
  for (const { list, free, apps: group } of groups.values()) {
    const cx = list.reduce((sum, t) => sum + t.x, 0) / list.length;
    // Freie Planeten reihen sich vom Rand der Phase nach links auf
    group.forEach((a, k) => far.push({ a, free, list, x: free ? cx - k * gap * 1.25 : cx + (k - (group.length - 1) / 2) * gap * 1.25 }));
  }
  // Planeten in dieser Reihe dürfen sich nicht überdecken: zu nahe rücken nach rechts
  far.sort((p, q) => p.x - q.x);
  far.forEach((p, i) => { if (i) p.x = Math.max(p.x, far[i - 1].x + gap * 1.25); });
  for (const { a, free, list, x } of far) {
    if (!free) for (const t of list) beam(x, FAR, t.x, LINE, "far");
    const node = planet(a, x, FAR, matches, term);
    if (free) node.classList.add("free");
    nodes.push(node);
  }
}

// Die Prozesslinie füllt das Fenster: alles wächst gleichmäßig mit (Planeten, Gates, Schrift),
// begrenzt durch die freie Höhe unter der Überschrift und durch die Breite. Auf schmalen oder
// hochkant gestellten Bildschirmen wird verkleinert, unter 85 % scrollt die Seite.
export function fitFlow(flow) {
  const box = flow.parentElement;
  if (box.hidden) return;
  flow.style.zoom = 1;
  flow.style.width = "";
  const width = box.clientWidth - 16;
  const foot = document.querySelector(".foot");
  const height = innerHeight - box.getBoundingClientRect().top - scrollY - (foot ? foot.offsetHeight : 0) - 48;
  const scale = Math.max(0.85, Math.min(height / H, width / MIN_W, 2.5));
  flow.style.zoom = scale;
  flow.style.width = Math.max(MIN_W, width / scale) + "px";
  box.style.overflowX = width / scale < MIN_W ? "auto" : "hidden";   // Rollbalken nur, wenn wirklich zu schmal
}
