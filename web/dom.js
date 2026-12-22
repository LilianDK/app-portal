// Kleine Helfer zum Bauen der Seite, gemeinsam für Kacheln, Skill Tree und Prozesslinie.

export const SVG_NS = "http://www.w3.org/2000/svg";

// HTML-Element mit Klasse und Kindern; leere Kinder (false, "", null) werden übersprungen
export function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children.filter(Boolean));
  return node;
}

export function svg(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

export function initials(name) {
  const parts = name.trim().split(/\s+/);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2)).toUpperCase();
}

// Logo der App in box; ohne Logo oder wenn es nicht lädt, die Initialen
export function fillIcon(box, name, icon) {
  if (!icon) {
    box.textContent = initials(name);
    return;
  }
  const img = document.createElement("img");
  img.src = icon;
  img.alt = "";
  img.onerror = () => { box.textContent = initials(name); };
  box.appendChild(img);
}

// Zufallszahlen, die für denselben Text bei jedem Laden gleich ausfallen: pick(n) liefert 0 bis n-1
export function seeded(text) {
  let seed = 0;
  for (const ch of text) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) >>> 0;
  return (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
}

// Öffnet Links in einem neuen Tab, außer die App sagt newTab: false
export function linkTo(node, app) {
  node.href = app.url;
  if (app.newTab === false) node.removeAttribute("target");
  else { node.target = "_blank"; node.rel = "noopener"; }
  if (app.color) node.style.setProperty("--c", app.color);
}
