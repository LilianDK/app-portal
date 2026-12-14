// App Portal – lädt die App-Liste zur Laufzeit aus config/apps.json.
// In Kubernetes wird diese Datei per ConfigMap gemountet, d. h. neue Apps
// brauchen nur einen Git-Commit im deploy/-Ordner, kein neues Image.

(async function () {
  const grid = document.getElementById("grid");
  const empty = document.getElementById("empty");
  const filters = document.getElementById("filters");
  const q = document.getElementById("q");
  const tpl = document.getElementById("card-tpl");

  let config;
  try {
    const res = await fetch("config/apps.json", { cache: "no-store" });
    if (!res.ok) throw new Error(res.status + " " + res.statusText);
    config = await res.json();
  } catch (err) {
    empty.hidden = false;
    empty.textContent = "Konfiguration konnte nicht geladen werden (" + err.message + ").";
    return;
  }

  if (config.title) {
    document.title = config.title;
    document.getElementById("portal-title").textContent = config.title;
  }
  if (config.heading) document.getElementById("portal-heading").textContent = config.heading;
  if (config.subtitle) document.getElementById("portal-subtitle").textContent = config.subtitle;
  if (config.version) document.getElementById("version").textContent = config.version;

  const apps = (config.apps || []).filter((a) => a && a.name && a.url);
  const categories = ["Alle", ...new Set(apps.map((a) => a.category).filter(Boolean))];
  let active = "Alle";

  for (const cat of categories) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = cat;
    b.setAttribute("aria-pressed", String(cat === active));
    b.addEventListener("click", () => {
      active = cat;
      for (const x of filters.children) x.setAttribute("aria-pressed", String(x === b));
      render();
    });
    filters.appendChild(b);
  }
  if (categories.length <= 2) filters.hidden = true;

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

  function render() {
    const term = q.value.trim().toLowerCase();
    const list = apps.filter((a) =>
      (active === "Alle" || a.category === active) &&
      (!term || [a.name, a.description, a.category, ...(a.tags || [])].join(" ").toLowerCase().includes(term))
    );
    grid.replaceChildren(...list.map(card));
    empty.hidden = list.length > 0;
  }

  q.addEventListener("input", render);
  q.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const first = grid.querySelector(".card");
      if (first) first.click();
    }
    if (e.key === "Escape") { q.value = ""; render(); q.blur(); }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== q) { e.preventDefault(); q.focus(); }
  });

  render();
})();
