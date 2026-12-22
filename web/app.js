// LDK-Portal-Experimentell – lädt die App-Liste zur Laufzeit aus config/apps.json.
// In Kubernetes wird diese Datei per ConfigMap gemountet, d. h. neue Apps
// brauchen nur einen Git-Commit in values-prod.yaml, kein neues Image.
//
// Sind "areas" konfiguriert, beginnt das Portal mit der Bereichsauswahl. Der gewählte
// Bereich steht in der Adresse (#ARC), damit Zurück-Taste und Lesezeichen funktionieren.
// Ein Bereich mit "tree" erscheint als Skill Tree (tree.js), mit "flow" als Prozesslinie (flow.js),
// sonst als Kachelraster.

import { el, fillIcon, linkTo } from "./dom.js";
import { fitFlow, renderFlow } from "./flow.js";
import { drawLines, renderTree } from "./tree.js";

const $ = (id) => document.getElementById(id);
const grid = $("grid"), tree = $("tree"), flow = $("flow"), empty = $("empty"), filters = $("filters");
const q = $("q"), tpl = $("card-tpl"), start = $("start"), main = $("main"), search = $("search");
const ALL = "Alle";

async function loadConfig() {
  try {
    const res = await fetch("config/apps.json", { cache: "no-store" });
    if (res.status === 401) { location.replace("/login"); return null; }
    if (!res.ok) throw new Error(res.status + " " + res.statusText);
    return await res.json();
  } catch (err) {
    main.hidden = false;
    empty.hidden = false;
    empty.textContent = "Konfiguration konnte nicht geladen werden (" + err.message + ").";
    return null;
  }
}

function showAccount() {
  fetch("api/me", { cache: "no-store" }).then((r) => r.json()).then((me) => {
    $("account-name").textContent = me.name;
    $("account").hidden = false;
  }).catch(() => { /* Anzeige des Namens ist optional */ });
}

function showTexts(config) {
  if (config.title) {
    document.title = config.title;
    $("portal-title").textContent = config.title;
  }
  if (config.heading) $("portal-heading").textContent = config.heading;
  if (config.subtitle) $("portal-subtitle").textContent = config.subtitle;
  if (config.version) $("version").textContent = config.version;
}

// Startseite: eine Hälfte je Bereich
function showAreas(areas) {
  for (const a of areas) {
    const link = el("a", "half", el("strong", "", a.name), a.description && el("span", "", a.description));
    link.href = "#" + encodeURIComponent(a.name);
    start.appendChild(link);
  }
}

// Schwarzes Loch unter dem Mond (portal.blackhole: name, status, url). Ohne url nicht anklickbar.
function showBlackHole(hole) {
  let box = $("blackhole");
  if (hole.url) {
    const link = el("a", box.className);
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

function card(app) {
  const node = tpl.content.firstElementChild.cloneNode(true);
  linkTo(node, app);
  fillIcon(node.querySelector(".icon"), app.name, app.icon);
  node.querySelector("h2").textContent = app.name;
  node.querySelector("p").textContent = app.description || new URL(app.url, location.href).host;
  node.querySelector(".tag").textContent = app.category || "";
  return node;
}

const config = await loadConfig();
if (config) {
  showAccount();
  showTexts(config);

  const apps = (config.apps || []).filter((a) => a && a.name && a.url);
  const areas = (config.areas || []).filter((a) => a && a.name);
  let area = null;       // gewählter Bereich, null = keiner
  let active = ALL;      // gewählte Kategorie

  showAreas(areas);
  const hole = config.blackhole || {};
  if (hole.name && areas.length) showBlackHole(hole);

  // Apps ohne Bereich erscheinen nicht, sobald Bereiche konfiguriert sind
  const inArea = (a) => !area || a.area === area.name;

  function renderFilters() {
    const categories = [ALL, ...new Set(apps.filter(inArea).map((a) => a.category).filter(Boolean))];
    active = ALL;
    filters.replaceChildren(...categories.map((cat) => {
      const b = el("button", "", cat);
      b.type = "button";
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
    $("area").hidden = !area;
    $("area-name").textContent = area ? area.name : "";
    document.title = [area && area.name, config.title || "LDK-Portal-Experimentell"].filter(Boolean).join(" · ");
    q.value = "";
    renderFilters();
    render();
    window.scrollTo(0, 0);
  }

  function render() {
    const term = q.value.trim().toLowerCase();
    const mine = apps.filter(inArea);
    const list = mine.filter((a) =>
      (active === ALL || a.category === active) &&
      (!term || [a.name, a.description, a.category, a.branch, a.phase, ...(a.tags || [])].join(" ").toLowerCase().includes(term))
    );
    const asTree = Boolean(area && area.tree);
    const asFlow = Boolean(area && area.flow && !asTree);
    tree.hidden = !asTree;
    flow.parentElement.hidden = !asFlow;
    grid.hidden = asTree || asFlow;
    grid.replaceChildren(...(asTree || asFlow ? [] : list.map(card)));
    if (asTree) renderTree(tree, area.tree, mine, list, card);
    else tree.replaceChildren();
    if (asFlow) renderFlow(flow, area.flow, mine, list, term);
    else flow.replaceChildren();
    empty.hidden = list.length > 0;
  }

  new ResizeObserver(() => drawLines(tree)).observe(tree);
  addEventListener("resize", () => fitFlow(flow));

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

  window.addEventListener("hashchange", slide);
  route();
}
