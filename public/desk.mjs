import { mountOverview } from "./desk-overview.mjs";
import { mountPositions } from "./desk-positions.mjs";
import { mountValidation } from "./desk-validation.mjs";

const byId = (id) => document.getElementById(id);
const icons = {
  dashboard:
    '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  layers: '<path d="m3 7 9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4"/>',
  wave: '<path d="M2 13h4l3-8 5 14 3-9 2 3h3"/>',
  checklist:
    '<rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 5V3h6v2m-6 7 2 2 4-4"/>',
  code: '<path d="m7 7-5 5 5 5m10-10 5 5-5 5m-4-13-2 16"/>',
  external: '<path d="M7 17 18 6m-8 0h8v8"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19"/>',
  moon: '<path d="M19.5 15.5A8 8 0 0 1 8.5 4.5a8.5 8.5 0 1 0 11 11Z"/>',
  fold: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m7-11-3 3 3 3"/>',
  briefcase:
    '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V4h8v3M3 12c5 3 13 3 18 0m-9 0v3"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0v4c0 2-1 3-2 4h16c-1-1-2-2-2-4zm-8 11a2 2 0 0 0 4 0"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  bond: '<path d="M6 3h9l3 3v15H6zM9 9h6m-6 4h6m-6 4h3"/>',
};
function paintIcon(host, name) {
  if (!icons[name]) return;
  const template = document.createElement("template");
  template.innerHTML =
    '<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' +
    icons[name] +
    "</svg>";
  host.querySelector(":scope > svg")?.remove();
  host.prepend(template.content);
}
for (const el of document.querySelectorAll("[data-icon]"))
  paintIcon(el, el.dataset.icon);
const safeStore = {
  read(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  write(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {}
  },
};
const modules = {
  tableau: {
    title: "Tableau de bord",
    path: "Portefeuilles",
    icon: "dashboard",
  },
  positions: {
    title: "Inventaire des positions",
    path: "Positions",
    icon: "layers",
  },
  detail: { title: "Détail de la position", path: "Positions", icon: "bond" },
  simulation: {
    title: "Simulation de taux",
    path: "Risque de taux",
    icon: "wave",
  },
  validation: {
    title: "Validation de réallocation",
    path: "Allocations",
    icon: "checklist",
  },
};
const legacy = new Set(["analyse", "comparer", "assistant", "methode"]);
let model = null,
  dataStatus = "loading",
  engineLoaded = false,
  loadingEngine = false,
  lastView = null;
const cash = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 2,
});
const prettyDate = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const workspace = byId("workspace");
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const next = theme === "dark" ? "Thème clair" : "Thème sombre";
  byId("theme-label").textContent = next;
  byId("theme-toggle").setAttribute(
    "aria-label",
    "Activer le " + next.toLowerCase(),
  );
  byId("theme-toggle").title = next;
  paintIcon(byId("theme-icon"), theme === "dark" ? "sun" : "moon");
  document.querySelector('meta[name="theme-color"]').content =
    theme === "dark" ? "#10151d" : "#f0f3f6";
}
function switchTheme() {
  const theme =
    document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  setTheme(theme);
  safeStore.write("desk-theme", theme);
}
setTheme(document.documentElement.dataset.theme);
byId("theme-toggle").onclick = switchTheme;
byId("profile-theme").onclick = () => {
  switchTheme();
  closePopovers();
};
function setFolded(value) {
  workspace.classList.toggle("folded", value);
  const button = byId("fold");
  button.setAttribute("aria-expanded", String(!value));
  button.title = value
    ? "Déplier la barre latérale"
    : "Replier la barre latérale";
  button.setAttribute("aria-label", button.title);
}
setFolded(safeStore.read("desk-fold") === "yes");
byId("fold").onclick = () => {
  const value = !workspace.classList.contains("folded");
  setFolded(value);
  safeStore.write("desk-fold", value ? "yes" : "no");
};
function mobileNav(open) {
  workspace.classList.toggle("mobile-open", open);
  byId("shade").hidden = !open;
  byId("mobile-menu").setAttribute("aria-expanded", String(open));
  if (open) byId("mobile-close").focus();
}
byId("mobile-menu").onclick = () => mobileNav(true);
for (const id of ["mobile-close", "shade"])
  byId(id).onclick = () => {
    mobileNav(false);
    byId("mobile-menu").focus();
  };
matchMedia("(min-width:761px)").addEventListener("change", (e) => {
  if (e.matches) mobileNav(false);
});
function closePopovers() {
  for (const id of ["profile", "notifications"]) {
    byId(id).hidden = true;
    byId(id + "-open").setAttribute("aria-expanded", "false");
  }
}
for (const id of ["profile", "notifications"]) {
  byId(id + "-open").onclick = () => {
    const open = byId(id).hidden;
    closePopovers();
    byId(id).hidden = !open;
    byId(id + "-open").setAttribute("aria-expanded", String(open));
    if (open && id === "notifications") byId("notice-dot").hidden = true;
  };
}
document.addEventListener("click", (ev) => {
  if (!ev.target.closest(".toolbar-wrap")) closePopovers();
});
function notices() {
  const box = byId("notice-items");
  box.replaceChildren();
  if (!model || dataStatus !== "ready") {
    byId("notice-dot").hidden = true;
    box.textContent =
      dataStatus === "error"
        ? "Source de données indisponible."
        : "Chargement du portefeuille…";
    return;
  }
  function link(title, description, route, urgent) {
    const a = document.createElement("a");
    a.href = "#" + route;
    a.className = "notice-item" + (urgent ? " urgent" : "");
    const heading = document.createElement("strong"),
      sub = document.createElement("span");
    heading.textContent = title;
    sub.textContent = description;
    a.append(heading, sub);
    box.append(a);
  }
  const loss = Math.max(0, -model.risk.delta),
    over = loss >= model.target,
    near = loss >= model.target * 0.8;
  link(
    over
      ? "Seuil de perte atteint"
      : near
        ? "Seuil de perte proche"
        : "Suivi du seuil de perte",
    cash.format(loss) +
      " de perte simulée pour un seuil de " +
      cash.format(model.target) +
      ".",
    "simulation",
    over,
  );
  const first = model.risk.rows.reduce(
    (best, row, i, list) =>
      best < 0 || Math.abs(row.delta) > Math.abs(list[best].delta) ? i : best,
    -1,
  );
  if (first >= 0)
    link(
      "Contribution principale",
      model.positions[first].name +
        " · " +
        cash.format(model.risk.rows[first].delta) +
        ".",
      "position/" + first,
      false,
    );
  byId("notice-dot").hidden = !near;
}
const search = byId("desk-search"),
  searchInput = byId("search-input");
const simplify = (value) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr");
function showResults() {
  const results = byId("search-results");
  results.replaceChildren();
  const terms = simplify(searchInput.value.trim()).split(/\s+/).filter(Boolean);
  const groups = [
    [
      "Modules",
      Object.entries(modules)
        .filter(([key]) => key !== "detail")
        .map(([key, item]) => ({
          label: item.title,
          route: key,
          icon: item.icon,
        }))
        .concat([
          { label: "Assistant de scénario", route: "assistant", icon: "wave" },
          { label: "Méthode et données BCE", route: "methode", icon: "bond" },
        ]),
    ],
    [
      "Positions",
      (model?.positions ?? []).map((row, i) => ({
        label: row.name,
        terms: row.years + " ans " + row.coupon + " %",
        route: "position/" + i,
        icon: "bond",
      })),
    ],
  ];
  for (const [name, entries] of groups) {
    const matches = entries.filter((item) =>
      terms.every((term) =>
        simplify(item.label + " " + (item.terms ?? "")).includes(term),
      ),
    );
    if (!matches.length) continue;
    const title = document.createElement("p");
    title.className = "search-group";
    title.textContent = name;
    results.append(title);
    for (const item of matches) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "search-hit";
      button.textContent = item.label;
      paintIcon(button, item.icon);
      button.onclick = () => {
        search.close();
        navigate(item.route, true);
      };
      results.append(button);
    }
  }
  if (!results.childElementCount) {
    const p = document.createElement("p");
    p.className = "search-group";
    p.textContent = "Aucun module ni aucune position ne correspond.";
    results.append(p);
  }
}
function openSearch() {
  closePopovers();
  if (!search.open) {
    searchInput.value = "";
    showResults();
    search.showModal();
    searchInput.focus();
  }
}
byId("search-open").onclick = openSearch;
byId("search-close").onclick = () => search.close();
byId("search-open").setAttribute("aria-label", "Recherche globale");
if (/Mac|iPhone|iPad/i.test(navigator.platform))
  byId("shortcut").textContent = "⌘ K";
searchInput.oninput = showResults;
search.addEventListener("click", (e) => {
  if (e.target === search) search.close();
});
search.addEventListener("keydown", (e) => {
  const rows = [...search.querySelectorAll(".search-hit")];
  if (e.key === "Enter" && e.target === searchInput && rows.length) {
    e.preventDefault();
    rows[0].click();
  }
  if (!["ArrowDown", "ArrowUp"].includes(e.key) || !rows.length) return;
  e.preventDefault();
  const index =
    rows.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : -1);
  (index < 0 ? searchInput : rows[Math.min(rows.length - 1, index)]).focus();
});
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    openSearch();
  }
  if (e.key === "Escape") {
    if (workspace.classList.contains("mobile-open")) {
      mobileNav(false);
      byId("mobile-menu").focus();
    }
    const active = document.querySelector(
      '.toolbar-wrap button[aria-expanded="true"]',
    );
    closePopovers();
    active?.focus();
  }
});

const actions = {
  navigate,
  detail: (index) => navigate("position/" + index, true),
  validate: () => navigate("validation", true),
  retry: retryLoad,
};
const overview = mountOverview(byId("view-tableau"), actions);
const tableHome = byId("desk-table-slot");
const tablePanel = document.createElement("div");
tablePanel.id = "desk-position-panel";
tableHome.append(tablePanel);
const positions = mountPositions(tablePanel, byId("view-detail"), actions);
const validation = mountValidation(byId("view-validation"), actions);

function routeFrom(hash) {
  if (legacy.has(hash))
    return { view: "simulation", anchor: hash === "analyse" ? null : hash };
  if (/^position\/\d+$/.test(hash))
    return { view: "detail", index: Number(hash.split("/")[1]) };
  return {
    view: Object.hasOwn(modules, hash) && hash !== "detail" ? hash : "tableau",
  };
}
function navigate(hash, focus = false) {
  if (location.hash !== "#" + hash) history.pushState(null, "", "#" + hash);
  renderRoute(focus);
}
function renderRoute(focus = false) {
  const { view, index, anchor } = routeFrom(location.hash.slice(1));
  for (const key of Object.keys(modules))
    byId("view-" + key).hidden = key !== view;
  const item = modules[view],
    title =
      view === "detail" && model?.positions[index]
        ? model.positions[index].name
        : item.title;
  byId("page-title").textContent = title;
  byId("path-module").textContent = item.path;
  document.title = title + " · Bond Stress Lab";
  for (const link of document.querySelectorAll(".rail-nav a")) {
    if (link.dataset.module === (view === "detail" ? "positions" : view))
      link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  const target = view === "positions" ? byId("view-positions") : tableHome;
  if (tablePanel.parentElement !== target) target.append(tablePanel);
  if (view === "detail" && model) positions.showDetail(index);
  byId("head-action").hidden = !["positions", "tableau", "detail"].includes(
    view,
  );
  mobileNav(false);
  closePopovers();
  if (anchor) {
    if (anchor === "methode" && byId("details")) byId("details").open = true;
    requestAnimationFrame(() =>
      byId(anchor)?.scrollIntoView({ block: "start" }),
    );
  } else if (focus || view !== lastView) {
    window.scrollTo(0, 0);
  }
  if (focus && !anchor) byId("desk-main").focus({ preventScroll: true });
  lastView = view;
}
document.addEventListener("click", (ev) => {
  if (
    ev.defaultPrevented ||
    ev.ctrlKey ||
    ev.metaKey ||
    ev.shiftKey ||
    ev.altKey ||
    ev.button !== 0
  )
    return;
  const a = ev.target.closest('a[href^="#"]');
  if (!a || a.target === "_blank") return;
  const hash = a.getAttribute("href").slice(1);
  if (
    !Object.hasOwn(modules, hash) &&
    !legacy.has(hash) &&
    !/^position\/\d+$/.test(hash)
  )
    return;
  ev.preventDefault();
  navigate(hash, true);
});
window.addEventListener("hashchange", () => renderRoute(true));
function choosePortfolio(id, destination) {
  if (id === "imported") return;
  const url = new URL(location.href);
  if (id === "interview") url.searchParams.set("cas", "entretien");
  else url.searchParams.delete("cas");
  if (destination) url.hash = destination;
  else if (routeFrom(location.hash.slice(1)).view === "detail")
    url.hash = "positions";
  history.replaceState(null, "", url);
  document.dispatchEvent(new CustomEvent("desk:portfolio", { detail: id }));
  renderRoute();
}
byId("portfolio-select").onchange = (e) => choosePortfolio(e.target.value);
byId("view-simulation").addEventListener("click", (e) => {
  if (
    !e.target.closest(".case-link") ||
    e.ctrlKey ||
    e.metaKey ||
    e.shiftKey ||
    e.altKey
  )
    return;
  e.preventDefault();
  choosePortfolio("interview", "comparer");
});
function setStatus(kind) {
  dataStatus = kind;
  positions.status(kind);
  overview.status(kind);
  byId("shell-error").hidden = kind !== "error";
  byId("portfolio-select").disabled = kind !== "ready";
  byId("view-validation").inert = kind !== "ready";
  byId("view-simulation").inert = kind !== "ready";
  if (kind !== "ready") notices();
}
document.addEventListener("desk:status", (ev) => setStatus(ev.detail));
document.addEventListener("desk:model", (ev) => {
  model = ev.detail;
  const id = model.portfolioId ?? "core";
  byId("portfolio-select").querySelector('[value="imported"]').hidden =
    id !== "imported";
  byId("portfolio-select").value = id;
  byId("desk-date").dateTime = model.base.date;
  byId("desk-date").textContent = prettyDate.format(
    new Date(model.base.date + "T12:00:00Z"),
  );
  setStatus("ready");
  overview.update(model);
  positions.update(model);
  validation.update(model);
  notices();
  if (search.open) showResults();
  const route = routeFrom(location.hash.slice(1));
  if (route.view === "detail") {
    positions.showDetail(route.index);
    byId("page-title").textContent =
      model.positions[route.index]?.name ?? modules.detail.title;
    document.title = byId("page-title").textContent + " · Bond Stress Lab";
  }
});
async function loadEngine() {
  if (loadingEngine) return;
  loadingEngine = true;
  setStatus("loading");
  try {
    const res = await fetch("./simulation.html");
    if (!res.ok) throw Error("Simulation indisponible");
    byId("view-simulation").innerHTML = await res.text();
    renderRoute();
    await import("./app.mjs");
    engineLoaded = true;
  } catch {
    setStatus("error");
  } finally {
    loadingEngine = false;
  }
}
function retryLoad() {
  if (!engineLoaded) {
    loadEngine();
    return;
  }
  document.dispatchEvent(new CustomEvent("desk:retry"));
}
byId("retry-load").onclick = retryLoad;
renderRoute();
loadEngine();
