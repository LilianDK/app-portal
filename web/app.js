// LDK-Portal-Experimentell – lädt die App-Liste zur Laufzeit aus config/apps.json.
// In Kubernetes wird diese Datei per ConfigMap gemountet, d. h. neue Apps
// brauchen nur einen Git-Commit in values-prod.yaml, kein neues Image.
//
// Sind "areas" konfiguriert, beginnt das Portal mit der Bereichsauswahl. Der gewählte
// Bereich steht in der Adresse (#ARC), damit Zurück-Taste und Lesezeichen funktionieren.

(async function () {
  const grid = document.getElementById("grid");
  const tree = document.getElementById("tree");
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
    filters.hidden = categories.length <= 2 || Boolean(area && area.tree);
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

  function render() {
    const term = q.value.trim().toLowerCase();
    const list = apps.filter((a) =>
      inArea(a) &&
      (active === "Alle" || a.category === active) &&
      (!term || [a.name, a.description, a.category, a.branch, ...(a.tags || [])].join(" ").toLowerCase().includes(term))
    );
    const asTree = Boolean(area && area.tree);
    tree.hidden = !asTree;
    grid.hidden = asTree;
    grid.replaceChildren(...(asTree ? [] : list.map(card)));
    if (asTree) renderTree(list);
    else tree.replaceChildren();
    empty.hidden = list.length > 0;
  }

  q.addEventListener("input", render);
  q.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const first = main.querySelector(".card:not(.dim)");
      if (first) first.click();
    }
    if (e.key === "Escape") { q.value = ""; render(); q.blur(); }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !search.hidden && document.activeElement !== q) { e.preventDefault(); q.focus(); }
  });

  window.addEventListener("hashchange", slide);
  route();
})();
