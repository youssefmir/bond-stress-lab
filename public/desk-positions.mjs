import { calculateRisk } from "./risk.mjs";

const fixed = new Intl.NumberFormat("fr-FR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const whole = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const locale = new Intl.Collator("fr", { numeric: true, sensitivity: "base" });
const calendar = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "long",
  timeZone: "UTC",
});
const money = (n) => fixed.format(n) + " €";
const percent = (n) => fixed.format(n) + " %";
const signed = (n) =>
  (n < -0.005 ? "−" : n >= 0.005 ? "+" : "") + money(Math.abs(n));
const tone = (n) => (n < -0.005 ? "dp-down" : n >= 0.005 ? "dp-up" : "");
const tenor = (n) => n + (n > 1 ? " ans" : " an");
const clean = (s) =>
  s.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const bucket = (n) => (n <= 3 ? 0 : n <= 7 ? 1 : 2);
const bucketNames = [
  "Court terme · 1 à 3 ans",
  "Moyen terme · 4 à 7 ans",
  "Long terme · 8 ans et plus",
];
const fields = [
  ["name", "Instrument"],
  ["years", "Échéance"],
  ["coupon", "Coupon"],
  ["nominal", "Nominal"],
  ["base", "Valeur actuelle"],
  ["weight", "Poids"],
  ["delta", "Impact"],
];
const icons = {
  search:
    '<circle cx="7" cy="7" r="4"></circle><path d="m10 10 3.5 3.5"></path>',
  list: '<path d="M2 3h12M2 8h12M2 13h12M5 3v10"></path>',
  dots: '<circle cx="3" cy="8" r=".8"></circle><circle cx="8" cy="8" r=".8"></circle><circle cx="13" cy="8" r=".8"></circle>',
  back: '<path d="m9.5 3-5 5 5 5"></path>',
};
function icon(name) {
  return (
    '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    icons[name] +
    "</svg>"
  );
}
function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
function td(tr, text, className = "") {
  const el = node("td", className, text);
  tr.append(el);
  return el;
}
function countLabel(count) {
  return count + (count === 1 ? " position" : " positions");
}
function totals(rows) {
  return rows.reduce(
    (acc, row) => {
      for (const key of Object.keys(acc)) acc[key] += row[key];
      return acc;
    },
    { nominal: 0, base: 0, weight: 0, delta: 0 },
  );
}
function addTotal(section, label, rows, group) {
  const tr = section.insertRow();
  tr.className = group ? "dp-group" : "dp-total";
  const title = node("th", "", label);
  title.scope = "row";
  title.colSpan = 3;
  tr.append(title);
  const total = totals(rows);
  td(tr, money(total.nominal));
  td(tr, money(total.base));
  td(tr, percent(total.weight));
  td(tr, signed(total.delta), tone(total.delta));
}
function dataTable(headers) {
  const viewport = node("div", "dp-scroll");
  const table = node("table", "dp-table");
  const tr = table.createTHead().insertRow();
  for (const header of headers) {
    const th = node("th", "", header);
    th.scope = "col";
    tr.append(th);
  }
  viewport.append(table);
  return { viewport, body: table.createTBody(), foot: table.createTFoot() };
}

export function mountPositions(tableSlot, detailRoot, actions) {
  const panel = node("section", "dp-panel");
  panel.setAttribute("aria-labelledby", "dp-title");
  panel.innerHTML = `
    <div class="dp-toolbar">
      <div class="dp-titleline"><span class="dp-list-icon">${icon("list")}</span><h2 id="dp-title">Positions obligataires</h2><span class="dp-count" data-dp-count></span></div>
      <div class="dp-tools">
        <label class="dp-search">${icon("search")}<input type="search" aria-label="Filtrer les positions" data-dp-filter placeholder="Filtrer les positions" autocomplete="off" /></label>
        <select data-dp-group aria-label="Regroupement des positions"><option value="none">Sans regroupement</option><option value="maturity">Par maturité</option></select>
        <details class="dp-menu"><summary aria-label="Options du tableau" title="Options du tableau">${icon("dots")}</summary><div class="dp-pop">
          <label>Aperçu des états<select data-dp-preview><option value="live">Données du portefeuille</option><option value="empty">Tableau vide</option><option value="loading">Chargement</option><option value="error">Erreur de chargement</option></select></label>
        </div></details>
      </div>
    </div>
    <div class="dp-scroll"><table class="dp-table dp-inventory"><caption class="dp-visually-hidden">Positions du portefeuille en euros. Utilisez Maj et un en-tête pour ajouter un critère de tri.</caption><thead><tr></tr></thead><tbody></tbody><tfoot></tfoot></table></div>
    <div data-dp-state class="dp-state" role="status" hidden></div>
    <div class="dp-footer"><span data-dp-foot-count></span><span>Montants en EUR</span></div>`;
  tableSlot.replaceChildren(panel);

  const find = (selector) => panel.querySelector(selector);
  const head = find("thead tr");
  const body = find("tbody");
  const foot = find("tfoot");
  const filter = find("[data-dp-filter]");
  const group = find("[data-dp-group]");
  const preview = find("[data-dp-preview]");
  const message = find("[data-dp-state]");
  const detail = node("section", "dp-detail");
  detailRoot.replaceChildren(detail);
  let model;
  let status = "loading";
  let sorting = [{ key: "years", dir: 1 }];
  let selectedIndex = null;
  let selectedTab = "summary";
  let rows = [];

  for (const [key, label] of fields) {
    const th = node("th");
    th.scope = "col";
    const button = node("button");
    button.type = "button";
    button.dataset.dpSort = key;
    button.title =
      "Trier par " + label.toLowerCase() + " · Maj pour combiner les tris";
    button.append(node("span", "", label), node("span", "dp-sort-mark"));
    th.append(button);
    head.append(th);
  }
  head.addEventListener("click", (event) => {
    const key = event.target.closest("[data-dp-sort]")?.dataset.dpSort;
    if (!key) return;
    const current = sorting.find((s) => s.key === key);
    const sort = { key, dir: current ? -current.dir : 1 };
    sorting = event.shiftKey
      ? current
        ? sorting.map((item) => (item === current ? sort : item))
        : [...sorting, sort]
      : [sort];
    renderTable();
  });
  function clearPreview() {
    preview.value = "live";
    renderTable();
  }
  filter.addEventListener("input", renderTable);
  group.addEventListener("change", renderTable);
  preview.addEventListener("change", () => {
    find("details").open = false;
    renderTable();
    find("summary").focus();
  });
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && find("details").open) {
      find("details").open = false;
      find("summary").focus();
    }
  });
  panel.addEventListener("focusout", (event) => {
    if (event.relatedTarget && !find("details").contains(event.relatedTarget))
      find("details").open = false;
  });
  body.addEventListener("click", (event) => {
    const tr = event.target.closest("tr[data-dp-line]");
    if (tr) actions.detail(Number(tr.dataset.dpLine));
  });
  function showMessage(kind, filtered) {
    message.hidden = false;
    message.dataset.dpState = kind;
    const previewing = preview.value !== "live";
    const isFilter = kind === "empty" && filtered && !previewing;
    const titles = {
      loading: "Chargement des positions…",
      error: "Positions indisponibles",
      empty: isFilter
        ? "Aucune position correspondante"
        : "Aucune position à afficher",
    };
    const notes = {
      loading: "Lecture des données du portefeuille.",
      error: "Le portefeuille n’a pas pu être chargé.",
      empty: isFilter
        ? "Modifiez le filtre pour retrouver une position."
        : "Le tableau ne contient aucune ligne.",
    };
    message.replaceChildren(
      node("strong", "", titles[kind]),
      node("span", "", notes[kind]),
    );
    if (isFilter || kind === "error" || previewing) {
      const btn = node(
        "button",
        "dp-action",
        previewing
          ? "Revenir aux données"
          : isFilter
            ? "Effacer le filtre"
            : "Réessayer",
      );
      btn.type = "button";
      btn.addEventListener("click", () => {
        if (previewing) clearPreview();
        else if (isFilter) {
          filter.value = "";
          renderTable();
          filter.focus();
        } else actions.retry();
      });
      message.append(btn);
    }
  }
  function addPosition(row) {
    const tr = body.insertRow();
    tr.dataset.dpLine = row.index;
    const th = node("th");
    th.scope = "row";
    const link = node("button", "dp-instrument", row.name);
    link.type = "button";
    link.setAttribute("aria-label", "Ouvrir la fiche de " + row.name);
    th.append(link);
    tr.append(th);
    td(tr, tenor(row.years));
    td(tr, percent(row.coupon));
    td(tr, money(row.nominal));
    td(tr, money(row.base));
    td(tr, percent(row.weight));
    td(tr, signed(row.delta), tone(row.delta));
  }
  function renderTable() {
    const state =
      status !== "ready" || preview.value === "live" ? status : preview.value;
    const needle = clean(filter.value);
    const selected = rows.filter(
      (row) =>
        !needle ||
        clean(
          [
            row.name,
            tenor(row.years),
            bucketNames[bucket(row.years)],
            percent(row.coupon),
          ].join(" "),
        ).includes(needle),
    );
    selected.sort((a, b) => {
      for (const { key, dir } of sorting) {
        const delta =
          key === "name" ? locale.compare(a[key], b[key]) : a[key] - b[key];
        if (delta) return dir * delta;
      }
      return a.index - b.index;
    });
    for (const btn of head.querySelectorAll("button")) {
      const idx = sorting.findIndex((s) => s.key === btn.dataset.dpSort);
      const mark = btn.lastElementChild;
      mark.setAttribute("aria-hidden", "true");
      mark.textContent =
        idx < 0
          ? "↕"
          : (sorting[idx].dir > 0 ? "↑" : "↓") +
            (sorting.length > 1 ? String(idx + 1) : "");
      if (idx === 0)
        btn.parentElement.setAttribute(
          "aria-sort",
          sorting[0].dir > 0 ? "ascending" : "descending",
        );
      else btn.parentElement.removeAttribute("aria-sort");
      btn.classList.toggle("dp-active-sort", idx >= 0);
    }
    body.replaceChildren();
    foot.replaceChildren();
    message.hidden = true;
    find(".dp-inventory").setAttribute(
      "aria-busy",
      state === "loading" ? "true" : "false",
    );
    const visibleCount = state === "ready" ? selected.length : 0;
    find("[data-dp-count]").textContent =
      status === "ready" ? String(rows.length) : "—";
    find("[data-dp-foot-count]").textContent =
      state === "ready"
        ? countLabel(visibleCount) + (needle ? " sur " + rows.length : "")
        : state === "empty"
          ? "0 position"
          : "—";
    if (state !== "ready" || !selected.length) {
      showMessage(state === "ready" ? "empty" : state, Boolean(needle));
      return;
    }
    if (group.value === "maturity") {
      for (const [i, name] of bucketNames.entries()) {
        const members = selected.filter((row) => bucket(row.years) === i);
        if (!members.length) continue;
        addTotal(body, name, members, true);
        members.forEach(addPosition);
      }
    } else selected.forEach(addPosition);
    addTotal(
      foot,
      needle ? "Total filtré" : "Total portefeuille",
      selected,
      false,
    );
  }

  const tabs = [
    ["summary", "Synthèse"],
    ["flows", "Échéancier des flux"],
    ["sensitivity", "Sensibilité"],
  ];
  function switchTab(key) {
    selectedTab = key;
    renderDetail();
    detail
      .querySelector('[data-dp-tab="' + key + '"]')
      ?.focus({ preventScroll: true });
  }
  function amountCard(label, value, cls = "") {
    const card = node("div", "dp-metric");
    card.append(node("span", "", label), node("strong", cls, value));
    return card;
  }
  function addKeyValue(list, key, value) {
    const group = node("div");
    group.append(node("dt", "", key), node("dd", "", value));
    list.append(group);
  }
  function viewSummary(content, row) {
    const groupTitle = node("h3", "", "Caractéristiques de la ligne");
    const list = node("dl", "dp-facts");
    addKeyValue(list, "Portefeuille", model.portfolioName);
    addKeyValue(list, "Maturité résiduelle", tenor(row.years));
    addKeyValue(list, "Coupon fixe annuel", percent(row.coupon));
    addKeyValue(list, "Capital nominal", money(row.nominal));
    addKeyValue(list, "Poche de maturité", bucketNames[bucket(row.years)]);
    addKeyValue(list, "Poids en valeur de marché", percent(row.weight));
    addKeyValue(list, "Valorisation après choc", money(row.after));
    addKeyValue(
      list,
      "Courbe de référence",
      "BCE · " + calendar.format(new Date(model.base.date + "T12:00:00Z")),
    );
    content.append(groupTitle, list);
  }
  function viewFlows(content, row) {
    content.append(node("h3", "", "Flux contractuels annuels"));
    const grid = dataTable([
      "Année",
      "Coupon versé",
      "Capital remboursé",
      "Flux total",
    ]);
    const coupon = (row.nominal * row.coupon) / 100;
    for (let i = 1; i <= row.years; i++) {
      const tr = grid.body.insertRow();
      const repayment = i === row.years ? row.nominal : 0;
      td(tr, "Année " + i);
      td(tr, money(coupon));
      td(tr, money(repayment));
      td(tr, money(coupon + repayment));
    }
    const total = grid.foot.insertRow();
    total.className = "dp-total";
    td(total, "Total non actualisé");
    td(total, money(coupon * row.years));
    td(total, money(row.nominal));
    td(total, money(coupon * row.years + row.nominal));
    content.append(grid.viewport);
  }
  function viewSensitivity(content, row) {
    content.append(
      node("h3", "", "Sensibilité à un choc parallèle"),
      node(
        "p",
        "dp-note",
        "Chaque déplacement est appliqué à la courbe de référence. Les flux contractuels sont fixes.",
      ),
    );
    const grid = dataTable([
      "Choc de taux",
      "Valeur simulée",
      "Variation en EUR",
      "Variation en %",
    ]);
    for (const bp of [-100, -50, 0, 50, 100]) {
      const shifted = model.base.rates.map((rate) => rate + bp / 100);
      const risk = calculateRisk(
        [row],
        model.book.tenors,
        model.base.rates,
        shifted,
      );
      const tr = grid.body.insertRow();
      td(tr, (bp > 0 ? "+" : "") + whole.format(bp) + " pb");
      td(tr, money(risk.shockedValue));
      td(tr, signed(risk.delta), tone(risk.delta));
      td(tr, (risk.pct > 0 ? "+" : "") + percent(risk.pct), tone(risk.delta));
    }
    content.append(grid.viewport);
  }
  function renderDetail() {
    if (selectedIndex === null) return;
    detail.replaceChildren();
    const back = node("button", "dp-detail-back");
    back.type = "button";
    back.innerHTML = icon("back");
    back.append("Toutes les positions");
    back.addEventListener("click", () => actions.navigate("positions"));
    detail.append(back);
    const row = rows[selectedIndex];
    if (status !== "ready" || !row) {
      const text =
        status === "error"
          ? "Données indisponibles"
          : status === "loading"
            ? "Chargement de la position…"
            : "Position introuvable";
      detail.append(node("h2", "", text));
      if (status === "error") {
        const retry = node("button", "dp-action", "Réessayer");
        retry.type = "button";
        retry.addEventListener("click", () => actions.retry());
        detail.append(retry);
      }
      return;
    }
    const lead = node(
      "p",
      "dp-detail-context",
      "Taux fixe · " + tenor(row.years) + " · " + model.portfolioName,
    );
    detail.append(lead);
    const metrics = node("div", "dp-metric-grid");
    metrics.append(
      amountCard("Valeur de marché", money(row.base)),
      amountCard("Impact du scénario", signed(row.delta), tone(row.delta)),
      amountCard("Poids du portefeuille", percent(row.weight)),
    );
    detail.append(metrics);
    const tabsPanel = node("section", "dp-tabs-panel");
    const tablist = node("div", "dp-tabs");
    tablist.setAttribute("role", "tablist");
    tablist.setAttribute("aria-label", "Détail de la position");
    const tabContent = node("div", "dp-tab-content");
    tabContent.id = "dp-tab-content";
    tabContent.tabIndex = 0;
    tabContent.setAttribute("role", "tabpanel");
    tabContent.setAttribute("aria-labelledby", "dp-tab-" + selectedTab);
    for (const [key, label] of tabs) {
      const tab = node("button", "", label);
      const active = key === selectedTab;
      tab.type = "button";
      tab.id = "dp-tab-" + key;
      tab.dataset.dpTab = key;
      tab.tabIndex = active ? 0 : -1;
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-selected", String(active));
      tab.setAttribute("aria-controls", tabContent.id);
      tab.addEventListener("click", () => switchTab(key));
      tablist.append(tab);
    }
    tablist.addEventListener("keydown", (e) => {
      const i = tabs.findIndex(([key]) => key === selectedTab);
      const next = {
        ArrowLeft: (i + tabs.length - 1) % tabs.length,
        ArrowRight: (i + 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      }[e.key];
      if (next !== undefined) {
        e.preventDefault();
        switchTab(tabs[next][0]);
      }
    });
    if (selectedTab === "flows") viewFlows(tabContent, row);
    else if (selectedTab === "sensitivity") viewSensitivity(tabContent, row);
    else viewSummary(tabContent, row);
    tabsPanel.append(tablist, tabContent);
    detail.append(tabsPanel);
  }
  renderTable();
  return {
    update(next) {
      model = next;
      status = "ready";
      rows = next.risk.rows.map((row, index) => ({
        ...row,
        index,
        weight: next.risk.currentValue
          ? (100 * row.base) / next.risk.currentValue
          : 0,
      }));
      renderTable();
      renderDetail();
    },
    status(value) {
      status = value;
      renderTable();
      renderDetail();
    },
    showDetail(index) {
      if (selectedIndex !== index) selectedTab = "summary";
      selectedIndex = index;
      renderDetail();
    },
  };
}
