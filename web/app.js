// LDK-Portal-Experimentell – lädt die App-Liste zur Laufzeit aus config/apps.json.
// In Kubernetes wird diese Datei per ConfigMap gemountet, d. h. neue Apps
// brauchen nur einen Git-Commit in values-prod.yaml, kein neues Image.
//
// Sind "areas" konfiguriert, beginnt das Portal mit der Bereichsauswahl. Der gewählte
// Bereich steht in der Adresse (#ARC), damit Zurück-Taste und Lesezeichen funktionieren.

(async function () {
  const grid = document.getElementById("grid");
  const tree = document.getElementById("tree");
  const flow = document.getElementById("flow");
  const empty = document.getElementById("empty");
  const filters = document.getElementById("filters");
  const q = document.getElementById("q");
  const tpl = document.getElementById("card-tpl");
  const start = document.getElementById("start");
  const main = document.getElementById("main");
  const search = document.getElementById("search");

  let config;
  try {
    const res = await fetch("config/apps.json", { cache: "no-store" });
    if (res.status === 401) return location.replace("/login");
    if (!res.ok) throw new Error(res.status + " " + res.statusText);
    config = await res.json();
  } catch (err) {
    main.hidden = false;
    empty.hidden = false;
    empty.textContent = "Konfiguration konnte nicht geladen werden (" + err.message + ").";
    return;
  }

  fetch("api/me", { cache: "no-store" }).then((r) => r.json()).then((me) => {
    document.getElementById("account-name").textContent = me.name;
    document.getElementById("account").hidden = false;
  }).catch(() => { /* Anzeige des Namens ist optional */ });

  if (config.title) {
    document.title = config.title;
    document.getElementById("portal-title").textContent = config.title;
  }
  if (config.heading) document.getElementById("portal-heading").textContent = config.heading;
  if (config.subtitle) document.getElementById("portal-subtitle").textContent = config.subtitle;
  if (config.version) document.getElementById("version").textContent = config.version;

  const apps = (config.apps || []).filter((a) => a && a.name && a.url);
  const areas = (config.areas || []).filter((a) => a && a.name);
  let area = null;       // gewählter Bereich, null = keiner
  let active = "Alle";

  for (const a of areas) {
    const link = document.createElement("a");
    link.className = "half";
    link.href = "#" + encodeURIComponent(a.name);
    const name = document.createElement("strong");
    name.textContent = a.name;
    link.appendChild(name);
    if (a.description) {
      const text = document.createElement("span");
      text.textContent = a.description;
      link.appendChild(text);
    }
    start.appendChild(link);
  }

  // Schwarzes Loch unter dem Mond (portal.blackhole: name, status, url). Ohne url nicht anklickbar.
  const hole = config.blackhole || {};
  if (hole.name && areas.length) {
    let box = document.getElementById("blackhole");
    if (hole.url) {
      const link = document.createElement("a");
      link.className = box.className;
      link.id = box.id;
      link.href = hole.url;
      link.append(...box.childNodes);
      box.replaceWith(link);
      box = link;
    }
    box.querySelector("strong").textContent = hole.name;
    box.querySelector("small").textContent = hole.status || "";
    box.hidden = false;
    import("./blackhole.js").then((m) => m.startBlackHole(box.querySelector("canvas"))).catch(() => {});
  }

  // Apps ohne Bereich erscheinen nicht, sobald Bereiche konfiguriert sind
  const inArea = (a) => !area || a.area === area.name;

  function renderFilters() {
    const categories = ["Alle", ...new Set(apps.filter(inArea).map((a) => a.category).filter(Boolean))];
    active = "Alle";
    filters.replaceChildren(...categories.map((cat) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = cat;
      b.setAttribute("aria-pressed", String(cat === active));
      b.addEventListener("click", () => {
        active = cat;
        for (const x of filters.children) x.setAttribute("aria-pressed", String(x === b));
        render();
      });
      return b;
    }));
    filters.hidden = categories.length <= 2 || Boolean(area && (area.tree || area.flow));
  }

  // Lage der Ansichten nebeneinander: erster Bereich links (-1), Startseite in der Mitte (0), Rest rechts (1)
  const position = () => (area ? (area === areas[0] ? -1 : 1) : 0);

  // Wechselt die Ansicht, als würde der Blick am Mond vorbei nach links oder rechts gleiten
  function slide() {
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return route();
    const before = position();
    const transition = document.startViewTransition(() => {
      route();
      document.documentElement.dataset.slide = position() < before ? "left" : "right";
    });
    transition.ready.catch(() => { /* bei schnellem Wechsel abgebrochen, die Ansicht stimmt trotzdem */ });
  }

  function route() {
    let wanted = "";
    try { wanted = decodeURIComponent(location.hash.slice(1)); } catch { /* ungültige Adresse -> Startseite */ }
    area = areas.find((a) => a.name.toLowerCase() === wanted.toLowerCase()) || null;
    const choosing = areas.length > 0 && !area;
    start.hidden = !choosing;
    main.hidden = choosing;
    search.hidden = choosing;
    document.body.dataset.side = areas.length && area ? (position() < 0 ? "left" : "right") : "";
    document.getElementById("area").hidden = !area;
    document.getElementById("area-name").textContent = area ? area.name : "";
    document.title = [area && area.name, config.title || "LDK-Portal-Experimentell"].filter(Boolean).join(" · ");
    q.value = "";
    renderFilters();
    render();
    window.scrollTo(0, 0);
  }

  function initials(name) {
    const parts = name.trim().split(/\s+/);
    return (parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2)).toUpperCase();
  }

  function card(app) {
    const node = tpl.content.firstElementChild.cloneNode(true);
    node.href = app.url;
    if (app.newTab === false) node.removeAttribute("target");
    if (app.color) node.style.setProperty("--c", app.color);

    const icon = node.querySelector(".icon");
    if (app.icon) {
      const img = document.createElement("img");
      img.src = app.icon;
      img.alt = "";
      img.onerror = () => { icon.textContent = initials(app.name); };
      icon.appendChild(img);
    } else {
      icon.textContent = initials(app.name);
    }

    node.querySelector("h2").textContent = app.name;
    node.querySelector("p").textContent = app.description || new URL(app.url, location.href).host;
    node.querySelector(".tag").textContent = app.category || "";
    return node;
  }

  function el(tag, className, ...children) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...children.filter(Boolean));
    return node;
  }

  // Skill Tree: je Ast ein Wurzelknoten, darunter die Ebenen. Leere Ebenen zeigen einen freien Slot.
  // Treffer der Suche bleiben hell, der Rest des Baums tritt zurück.
  function renderTree(matches) {
    const { branches = [], levels = [] } = area.tree;
    const mine = apps.filter(inArea);
    const place = (a) => {
      const node = card(a);
      node.classList.toggle("dim", !matches.includes(a));
      return node;
    };
    const placed = new Set();
    const columns = branches.map((branch) => {
      const rows = levels.map((level, i) => {
        const here = mine.filter((a) => a.branch === branch && Number(a.level) === i + 1);
        here.forEach((a) => placed.add(a));
        const label = el("h3", "level", el("b", "", String(i + 1)), el("span", "", level.name), level.description && el("small", "", level.description));
        const nodes = here.length ? here.map(place) : [el("div", "slot", "Noch nicht freigeschaltet")];
        return el("section", "step", label, el("div", "nodes", ...nodes));
      });
      const column = el("section", "branch", el("h2", "root", branch), ...rows);
      column.style.setProperty("--rows", levels.length + 1);
      return column;
    });
    const rest = mine.filter((a) => !placed.has(a));
    const lines = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    lines.setAttribute("class", "lines");
    lines.setAttribute("aria-hidden", "true");
    tree.replaceChildren(lines, ...columns,
      ...(rest.length ? [el("section", "rest", el("h3", "level", el("span", "", "Noch nicht eingeordnet")), el("div", "nodes", ...rest.map(place)))] : []));
    drawLines();
  }

  // Verbindet Wurzel, Ebenen und Knoten. Zu freien Slots führt eine gestrichelte Linie.
  function drawLines() {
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
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", `M${a.x} ${a.bottom}V${mid}H${b.x}V${b.top}`);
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
  new ResizeObserver(drawLines).observe(tree);

  // Prozess (z. B. ARC): eine Hauptlinie von links nach rechts durch die Phasen. Schritte sind Stationen
  // auf der Linie, Decision Gates Sechsecke. Apps kreisen als Planeten darüber und zeigen auf ihren
  // Schritt ("step"), Apps für mehrere Schritte ("uses") stehen weiter außen. "planned" an einem
  // Schritt zeigt noch fehlende Apps als blasse Planeten.
  const svgNS = "http://www.w3.org/2000/svg";
  function svg(tag, attrs) {
    const node = document.createElementNS(svgNS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  }

  function planet(app, x, y, matches) {
    const planned = typeof app === "string";
    const name = planned ? app : app.name;
    const node = document.createElement(planned ? "div" : "a");
    node.className = "planet" + (planned ? " planned" : "");
    node.style.left = x + "%";
    node.style.top = y + "px";
    // Jeder Mond läuft anders, aber für dieselbe App bei jedem Laden gleich: Werte aus dem Namen
    let seed = 0;
    for (const ch of name) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) >>> 0;
    const pick = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
    const spin = 8 + pick(17);                                       // 8 bis 24 s pro Umlauf
    node.style.setProperty("--spin", spin + "s");
    node.style.setProperty("--spin-at", -(pick(1000) / 1000) * spin + "s");   // Startwinkel
    node.style.setProperty("--spin-dir", pick(2) ? "normal" : "reverse");  // etwa die Hälfte andersherum
    node.style.setProperty("--moon", 5 + pick(4) + "px");
    node.style.setProperty("--ring", -(12 + pick(8)) + "px");
    const core = el("span", "core");
    if (!planned && app.icon) {
      const img = document.createElement("img");
      img.src = app.icon;
      img.alt = "";
      img.onerror = () => { core.textContent = initials(name); };
      core.appendChild(img);
    } else {
      core.textContent = initials(name);
    }
    node.append(el("span", "orbit", el("i")), core, el("span", "pname", name),
      el("span", "ptag", planned ? "geplant" : app.category || ""));
    // "effect: radar": statt des Mondes laufen Signalringe nach außen, ein Zeiger kreist um den Rand
    if (!planned && app.effect === "radar") {
      node.classList.add("radar");
      node.prepend(el("span", "ping"), el("span", "ping"), el("span", "sweep"));
    }
    if (planned) {
      node.title = name + ": geplant, noch nicht freigeschaltet";
      const term = q.value.trim().toLowerCase();
      node.classList.toggle("dim", Boolean(term) && !name.toLowerCase().includes(term));
    } else {
      node.href = app.url;
      if (app.newTab !== false) { node.target = "_blank"; node.rel = "noopener"; }
      if (app.color) node.style.setProperty("--c", app.color);
      node.title = app.description || "";
      node.classList.toggle("dim", !matches.includes(app));
    }
    return node;
  }

  function renderFlow(matches) {
    const { phases = [], levels = [] } = area.flow;
    const mine = apps.filter(inArea);
    const H = 600, LINE = 380, NEAR = 250, FAR = 105, LABEL = LINE + 24, SA = 548;
    const STEP = 1.7, GATE = 1.3, PAD = 0.5, LEFT = 2, RIGHT = 97;
    // Leere Phasen bekommen so viel Platz, wie ihr längstes Wort braucht
    const longest = (text) => Math.max(...String(text).split(/[\s/-]+/).map((w) => w.length));
    const slotsOf = (p) => {
      const gates = (p.gates || []).map((g) => ({ kind: "gate", w: GATE, gate: g }));
      const steps = p.steps || [];
      return steps.length
        ? [{ w: PAD / 2 }, ...steps.map((s) => ({ kind: "step", w: STEP, step: s })), ...gates, { w: PAD / 2 }]
        : [{ kind: "empty", w: Math.max(2, longest(p.name) * 0.15) }, ...gates];
    };
    const layout = phases.map(slotsOf);
    const total = layout.flat().reduce((sum, s) => sum + s.w, 0) || 1;
    const unit = (RIGHT - LEFT) / total;

    const lines = svg("svg", { class: "flow-lines", "aria-hidden": "true" });
    const nodes = [];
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
          nodes.push(Object.assign(el("div", "gate", el("strong", "", slot.gate.name), slot.gate.label && el("small", "", slot.gate.label)),
            { style: `left:${x}%;top:${LINE}px` }));
        } else if (slot.kind === "empty") {
          nodes.push(Object.assign(el("div", "locked", "Noch nicht freigeschaltet"), { style: `left:${x}%;top:${LABEL + 6}px;width:${slot.w * unit - 1}%` }));
        }
        cursor += slot.w * unit;
      }
      seg.to = cursor;
      segments.push(seg);
    });
    const gap = STEP * unit;      // Abstand zweier Stationen in Prozent

    // Phasen: Name oben, gestrichelte Grenze dazwischen
    segments.forEach((seg, i) => {
      const head = el("h3", "phase-name", el("b", "", String(i + 1).padStart(2, "0")), el("span", "", Lang.t(seg.phase.name).replace(/\//g, "/\u200b")));
      head.style.left = (seg.from + seg.to) / 2 + "%";
      head.style.width = seg.to - seg.from - 1 + "%";
      if (!seg.stations.length) head.classList.add("quiet");
      nodes.push(head);
      if (i > 0) lines.append(svg("line", { class: "border", x1: seg.from + "%", x2: seg.from + "%", y1: 0, y2: H }));
    });

    // Hauptlinie: durchgezogen, soweit es Schritte gibt, danach gestrichelt
    const active = segments.filter((s) => s.stations.length);
    const end = active.length ? active[active.length - 1].to : LEFT;
    lines.append(
      svg("line", { class: "main", x1: LEFT + "%", x2: end + "%", y1: LINE, y2: LINE }),
      svg("line", { class: "main pulse", x1: LEFT + "%", x2: end + "%", y1: LINE, y2: LINE }),
      svg("line", { class: "main open", x1: end + "%", x2: RIGHT + "%", y1: LINE, y2: LINE }));
    nodes.push(Object.assign(el("div", "head"), { style: `left:${RIGHT}%;top:${LINE}px` }));

    const beam = (x1, y1, x2, y2, cls, color) => {
      const line = svg("line", { class: "beam " + (cls || ""), x1: x1 + "%", y1, x2: x2 + "%", y2 });
      if (color) line.style.setProperty("--c", color);
      lines.append(line);
    };
    const placed = new Set();
    const byStation = new Map();
    for (const seg of segments) {
      for (const st of seg.stations) {
        const s = st.step;
        const here = mine.filter((a) => a.phase === seg.phase.name && [String(s.id), s.name].includes(String(a.step)));
        here.forEach((a) => placed.add(a));
        const taken = new Set(here.map((a) => a.name.toLowerCase()));
        const orbit = [...here, ...(s.planned || []).map(String).filter((n) => !taken.has(n.toLowerCase()))];
        byStation.set(st, orbit.length);
        orbit.forEach((a, k) => {
          const x = st.x + (k - (orbit.length - 1) / 2) * gap * 0.62;
          beam(x, NEAR, st.x, LINE, typeof a === "string" ? "open" : "", a.color);
          nodes.push(planet(a, x, NEAR, matches));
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
          nodes.push(Object.assign(el("div", "fork", el("span", "", first), el("i"), el("span", "", rest.join(" / "))), { style: `left:${x}%;top:${LINE}px` }));
        }
      }
      // Ebenen der Situation Awareness als Klammer unter den Schritten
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
      for (const st of seg.stations) {
        const sa = st.step.sa;
        if (band && band.sa === sa) band.last = st;
        else { close(); if (sa) band = { sa, first: st, last: st }; }
      }
      close();
    }

    // Apps für mehrere Schritte oder eine ganze Phase: weiter außen, Strahlen zu jedem Ziel.
    // "free: true" schwebt ohne Strahl am rechten Rand seiner Phase ("phase", sonst die erste).
    const outer = mine.filter((a) => !placed.has(a));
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
      if (!free) for (const t of list) beam(x, FAR, t.x, LINE, "far", a.color);
      const node = planet(a, x, FAR, matches);
      if (free) node.classList.add("free");
      nodes.push(node);
    }

    flow.style.height = H + "px";
    flow.replaceChildren(lines, ...nodes);
    fitFlow();
  }

  // Die Prozesslinie füllt das Fenster: alles wächst gleichmäßig mit (Planeten, Gates, Schrift),
  // begrenzt durch die freie Höhe unter der Überschrift und durch die Breite. Auf schmalen oder
  // hochkant gestellten Bildschirmen wird verkleinert, unter 85 % scrollt die Seite.
  const FLOW_H = 600, FLOW_MIN_W = 1180;
  function fitFlow() {
    const box = flow.parentElement;
    if (box.hidden) return;
    flow.style.zoom = 1;
    flow.style.width = "";
    const width = box.clientWidth - 16;
    const foot = document.querySelector(".foot");
    const height = innerHeight - box.getBoundingClientRect().top - scrollY - (foot ? foot.offsetHeight : 0) - 48;
    const scale = Math.max(0.85, Math.min(height / FLOW_H, width / FLOW_MIN_W, 2.5));
    flow.style.zoom = scale;
    flow.style.width = Math.max(FLOW_MIN_W, width / scale) + "px";
    box.style.overflowX = width / scale < FLOW_MIN_W ? "auto" : "hidden";   // Rollbalken nur, wenn wirklich zu schmal
  }
  addEventListener("resize", fitFlow);

  function render() {
    const term = q.value.trim().toLowerCase();
    const list = apps.filter((a) =>
      inArea(a) &&
      (active === "Alle" || a.category === active) &&
      (!term || [a.name, a.description, Lang.t(a.description || ""), a.category, Lang.t(a.category || ""), a.branch, a.phase, Lang.t(a.phase || ""), ...(a.tags || [])].join(" ").toLowerCase().includes(term))
    );
    const asTree = Boolean(area && area.tree);
    const asFlow = Boolean(area && area.flow && !asTree);
    tree.hidden = !asTree;
    flow.parentElement.hidden = !asFlow;
    grid.hidden = asTree || asFlow;
    grid.replaceChildren(...(asTree || asFlow ? [] : list.map(card)));
    if (asTree) renderTree(list);
    else tree.replaceChildren();
    if (asFlow) renderFlow(list);
    else flow.replaceChildren();
    empty.hidden = list.length > 0;
  }

  q.addEventListener("input", render);
  q.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const first = main.querySelector(".card:not(.dim), a.planet:not(.dim)");
      if (first) first.click();
    }
    if (e.key === "Escape") { q.value = ""; render(); q.blur(); }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !search.hidden && document.activeElement !== q) { e.preventDefault(); q.focus(); }
  });

  document.addEventListener("lang:change", render);
  window.addEventListener("hashchange", slide);
  route();
})();
