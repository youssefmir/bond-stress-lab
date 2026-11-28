import { calculateRisk } from "./risk.mjs";

const shortDate = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "short",
  timeZone: "UTC",
});
const fullDate = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const number = (value, places = 0) =>
  value.toLocaleString("fr-FR", {
    minimumFractionDigits: places,
    maximumFractionDigits: places,
  });
const signed = (value, places = 0) => {
  const rounded = Number(value.toFixed(places));
  return (
    (rounded < 0 ? "−" : rounded > 0 ? "+" : "") +
    number(Math.abs(value), places)
  );
};
const direction = (value) => (value > 0 ? "ov-up" : value < 0 ? "ov-down" : "");
const day = (iso) => new Date(iso + "T00:00:00Z");
const ns = "http://www.w3.org/2000/svg";
const price = (value, places = 0) => number(value, places) + " €";

function element(tag, cls, label) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (label !== undefined) node.textContent = label;
  return node;
}
function shape(tag, attrs, label) {
  const node = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attrs))
    node.setAttribute(key, value);
  if (label !== undefined) node.textContent = label;
  return node;
}

function indicators(model) {
  const { risk, positions, book, after } = model;
  const stressed = calculateRisk(positions, book.tenors, after, after);
  const duration = (dv01, value) => (value ? (dv01 * 10000) / value : 0);
  const baseDuration = duration(risk.dv01, risk.currentValue);
  const nominal = positions.reduce((sum, p) => sum + p.nominal, 0);
  const vsPar = risk.currentValue - nominal;
  const shiftDv01 = stressed.dv01 - risk.dv01;
  const shiftDuration =
    duration(stressed.dv01, stressed.currentValue) - baseDuration;
  return [
    [
      "Valeur de marché",
      number(risk.currentValue),
      "EUR",
      signed(vsPar) + " €",
      "vs nominal",
      vsPar,
      "Valeur actualisée des flux des positions sur la courbe de référence.",
    ],
    [
      "Impact du scénario",
      signed(risk.delta),
      "EUR",
      signed(risk.pct, 2) + " %",
      "vs référence",
      risk.pct,
      "Variation de valeur du portefeuille sous le choc sélectionné.",
    ],
    [
      "Sensibilité DV01",
      number(risk.dv01, 2),
      "€/pb",
      signed(shiftDv01, 2) + " €/pb",
      "sous choc",
      shiftDv01,
      "Perte de valeur pour une hausse parallèle d’un point de base.",
    ],
    [
      "Duration modifiée",
      number(baseDuration, 2),
      "ans",
      signed(shiftDuration, 2) + " an",
      "sous choc",
      shiftDuration,
      "Approximation par la DV01, divisée par la valeur de marché et multipliée par 10 000.",
    ],
  ];
}

function drawIndicators(root, model) {
  root.replaceChildren(
    ...indicators(model).map(
      ([label, value, unit, change, basis, delta, explanation]) => {
        const box = element("div", "ov-kpi");
        box.title = explanation;
        box.append(element("dt", "ov-kpi-label", label));
        const valueLine = element("dd", "ov-kpi-value");
        valueLine.append(
          element(
            "span",
            label === "Impact du scénario" ? direction(delta) : "",
            value,
          ),
          element("small", "", unit),
        );
        const foot = element("dd", "ov-kpi-note");
        foot.append(
          element("span", "ov-kpi-delta " + direction(delta), change),
          element("span", "", basis),
        );
        box.append(valueLine, foot);
        return box;
      },
    ),
  );
}

function allocations(model) {
  const segments = [
    { label: "1–2 ans", max: 2, amount: 0 },
    { label: "3–5 ans", max: 5, amount: 0 },
    { label: "6–8 ans", max: 8, amount: 0 },
    { label: "9–10 ans", max: 10, amount: 0 },
  ];
  for (const row of model.risk.rows) {
    const band = segments.find((segment) => row.years <= segment.max);
    if (band) band.amount += row.base;
  }
  return segments.map((segment) => ({
    ...segment,
    share: model.risk.currentValue
      ? (segment.amount / model.risk.currentValue) * 100
      : 0,
  }));
}

function drawAllocation(host, model) {
  host.replaceChildren();
  const shares = allocations(model);
  for (const { label, amount, share } of shares) {
    const row = element("div", "ov-allocation-row");
    const head = element("div", "ov-allocation-label");
    head.append(
      element("span", "", label),
      element("span", "ov-allocation-pct", number(share, 1) + " %"),
    );
    const track = element("div", "ov-bartrack");
    const bar = element("span", "ov-bar");
    bar.style.width = share + "%";
    track.append(bar);
    row.title = price(amount, 2) + " sur " + price(model.risk.currentValue, 2);
    row.append(head, track);
    host.append(row);
  }
  if (!shares.length) host.textContent = "Aucune exposition à répartir.";
}

function actionRow(title, note, severity, click) {
  const button = element("button", "ov-action");
  button.type = "button";
  const dot = element("span", "ov-marker " + severity);
  dot.setAttribute("aria-hidden", "true");
  const copy = element("span", "ov-action-copy");
  copy.append(element("strong", "", title), element("span", "", note));
  const arrow = element("span", "ov-action-arrow", "›");
  arrow.setAttribute("aria-hidden", "true");
  button.append(dot, copy, arrow);
  button.addEventListener("click", click);
  return button;
}

function drawAlerts(host, model, actions) {
  const { risk, target } = model;
  const loss = Math.round(Math.max(-risk.delta, 0) * 100) / 100;
  const usage = target > 0 ? (loss / target) * 100 : 0;
  const lossRows = risk.rows
    .map((row, i) => ({ row, i }))
    .filter(({ row }) => row.delta < 0)
    .sort((a, b) => a.row.delta - b.row.delta);
  const grossLoss = lossRows.reduce((sum, { row }) => sum - row.delta, 0);
  const first = lossRows[0];
  const topShare = first ? (-first.row.delta / grossLoss) * 100 : 0;
  let count = 0;
  const actionsHost = host.querySelector(".ov-actions");
  const items = [];
  if (usage >= 80) {
    count++;
    items.push(
      actionRow(
        usage >= 100 ? "Seuil de perte atteint" : "Seuil de perte proche",
        number(usage, 1) + " % du budget consommé",
        "ov-marker-alert",
        () => actions.navigate("simulation"),
      ),
    );
  }
  if (first && topShare >= 40) {
    count++;
    items.push(
      actionRow(
        "Risque concentré",
        first.row.name + " · " + number(topShare, 1) + " % des pertes brutes",
        "ov-marker-alert",
        () => actions.detail(first.i),
      ),
    );
  }
  if (!count) {
    const allClear = element("div", "ov-clear", "Aucun dépassement détecté.");
    items.push(allClear);
  }
  actionsHost.replaceChildren(...items);
  host.querySelector(".ov-alert-count").textContent = String(count).padStart(
    2,
    "0",
  );
  const budget = host.querySelector(".ov-budget");
  budget.querySelector("output").textContent = number(usage, 1) + " %";
  const fill = budget.querySelector(".ov-budget-fill");
  fill.style.width = Math.min(100, usage) + "%";
  fill.classList.toggle("ov-budget-high", usage >= 100);
  budget.querySelector(".ov-budget-amount").textContent =
    price(loss) + " / " + price(target);
  const room = target - loss;
  budget.querySelector(".ov-budget-note").textContent =
    room >= 0
      ? price(room) + " de marge sous le seuil"
      : price(-room) + " au-delà du seuil";
}

function timeSeries(model, archive, span) {
  const two = model.book.tenors.indexOf(2);
  const ten = model.book.tenors.indexOf(10);
  if (two < 0 || ten < 0) return [];
  const rows = new Map(archive.map((row) => [row[0], row]));
  for (const snapshot of model.book.snapshots) {
    rows.set(snapshot.date, [
      snapshot.date,
      snapshot.rates[two],
      snapshot.rates[ten],
    ]);
  }
  const end = day(model.base.date).getTime();
  const start = end - (span - 1) * 86400000;
  return [...rows.values()]
    .filter((row) => {
      const date = day(row[0]).getTime();
      return date >= start && date <= end;
    })
    .sort((a, b) => a[0].localeCompare(b[0]));
}

function mountHistory(card) {
  const svg = card.querySelector("svg");
  const zone = card.querySelector(".ov-plot");
  const readout = card.querySelector(".ov-readout");
  const source = card.querySelector(".ov-source");
  let archive = [],
    archiveUrl,
    model,
    selected = null,
    span = 60,
    points = [],
    coordinates;
  let disposed = false;
  const observer = new ResizeObserver(() => draw());
  observer.observe(zone);

  function captions(i) {
    const row = points[i];
    if (!row) return;
    readout.replaceChildren(
      element("span", "ov-read-date", shortDate.format(day(row[0]))),
      element("span", "ov-legend ov-ten", "10 ans"),
      element("b", "", number(row[2], 2) + " %"),
      element("span", "ov-legend ov-two", "2 ans"),
      element("b", "", number(row[1], 2) + " %"),
    );
    zone.setAttribute("aria-valuenow", i);
    zone.setAttribute(
      "aria-valuetext",
      fullDate.format(day(row[0])) +
        ", taux 10 ans " +
        number(row[2], 2) +
        " %, taux 2 ans " +
        number(row[1], 2) +
        " %",
    );
  }
  function draw() {
    if (!model || disposed || !zone.clientWidth) return;
    points = timeSeries(model, archive, span);
    svg.replaceChildren();
    if (!points.length) {
      readout.textContent = "Aucun relevé sur cette période.";
      return;
    }
    const width = zone.clientWidth,
      height = zone.clientHeight;
    const l = 35,
      r = 10,
      t = 10,
      b = 23,
      innerWidth = width - l - r,
      innerHeight = height - t - b;
    if (innerWidth <= 0 || innerHeight <= 0) return;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const rates = points.flatMap((row) => [row[1], row[2]]);
    const min = Math.min(...rates),
      max = Math.max(...rates);
    const desiredStep = Math.max(0.05, (max - min) / 3.6);
    const scale = 10 ** Math.floor(Math.log10(desiredStep));
    const step =
      [1, 2, 2.5, 5, 10].find((n) => n * scale >= desiredStep) * scale;
    const bottom = Math.floor((min + 0.000001) / step) * step,
      top = Math.max(bottom + step, Math.ceil(max / step) * step);
    const y = (v) => t + ((top - v) / (top - bottom)) * innerHeight;
    const times = points.map((row) => day(row[0]).getTime());
    const range = times.at(-1) - times[0];
    const x = (i) =>
      l + innerWidth * (range ? (times[i] - times[0]) / range : 0.5);
    coordinates = times.map((_, i) => x(i));
    for (let i = 0; i <= Math.round((top - bottom) / step); i++) {
      const rate = bottom + i * step,
        yy = y(rate);
      svg.append(
        shape("line", {
          x1: l,
          x2: width - r,
          y1: yy,
          y2: yy,
          class: "ov-gridline",
        }),
        shape(
          "text",
          { x: l - 6, y: yy + 3, "text-anchor": "end", class: "ov-tick" },
          number(rate, step < 0.1 ? 2 : 1),
        ),
      );
    }
    const tickCount = Math.min(points.length, width < 450 ? 3 : 4);
    for (let i = 0; i < tickCount; i++) {
      const index =
        tickCount > 1
          ? Math.round(((points.length - 1) * i) / (tickCount - 1))
          : 0;
      svg.append(
        shape(
          "text",
          {
            x: x(index),
            y: height - 3,
            "text-anchor":
              i === 0 ? "start" : i === tickCount - 1 ? "end" : "middle",
            class: "ov-tick",
          },
          shortDate.format(day(points[index][0])),
        ),
      );
    }
    const cursor = Math.min(
      Math.max(0, selected ?? points.length - 1),
      points.length - 1,
    );
    if (selected !== null)
      svg.append(
        shape("line", {
          x1: x(cursor),
          x2: x(cursor),
          y1: t,
          y2: height - b,
          class: "ov-cursor",
        }),
      );
    for (const [column, klass] of [
      [1, "ov-line-two"],
      [2, "ov-line-ten"],
    ]) {
      const d = points
        .map(
          (row, i) =>
            (i ? "L" : "M") + x(i).toFixed(2) + " " + y(row[column]).toFixed(2),
        )
        .join(" ");
      svg.append(
        shape("path", { d, class: "ov-line " + klass }),
        shape("circle", {
          cx: x(cursor),
          cy: y(points[cursor][column]),
          r: 3,
          class: "ov-point " + klass,
        }),
      );
    }
    zone.setAttribute("aria-valuemax", points.length - 1);
    captions(cursor);
  }
  function pointer(e) {
    if (!coordinates?.length) return;
    const location = e.clientX - zone.getBoundingClientRect().left;
    selected = coordinates.reduce(
      (best, x, i) =>
        Math.abs(x - location) < Math.abs(coordinates[best] - location)
          ? i
          : best,
      0,
    );
    draw();
  }
  zone.addEventListener("pointermove", pointer);
  zone.addEventListener("pointerleave", () => {
    selected = null;
    draw();
  });
  zone.addEventListener("keydown", (e) => {
    const current = selected ?? points.length - 1;
    if (
      !points.length ||
      !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)
    )
      return;
    e.preventDefault();
    selected =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? points.length - 1
          : Math.max(
              0,
              Math.min(
                points.length - 1,
                current + (e.key === "ArrowLeft" ? -1 : 1),
              ),
            );
    draw();
  });
  for (const button of card.querySelectorAll("[data-span]")) {
    button.addEventListener("click", () => {
      span = Number(button.dataset.span);
      selected = null;
      for (const option of card.querySelectorAll("[data-span]"))
        option.setAttribute("aria-pressed", String(option === button));
      draw();
    });
  }
  fetch(new URL("./data/desk-history.json", import.meta.url))
    .then(async (response) => {
      if (!response.ok) throw new Error("Historique indisponible");
      const data = await response.json();
      if (disposed) return;
      archive = data.observations;
      archiveUrl = data.source;
      if (model) update(model);
    })
    .catch(() => {
      /* The dated observations in the validated book remain available. */
    });
  function update(value) {
    model = value;
    selected = null;
    const first = archive.at(0),
      last = archive.at(-1);
    const archiveCurrent =
      first && model.base.date >= first[0] && model.base.date <= last[0];
    source.href = archiveCurrent ? archiveUrl : model.base.url;
    draw();
  }
  return {
    update,
    dispose() {
      disposed = true;
      observer.disconnect();
    },
  };
}

function mountSplitter(layout, handle) {
  const key = "bond-stress-desk-monitor-width";
  const bounds = { min: 210, max: 340 };
  function resize(px) {
    const value = Math.round(Math.min(bounds.max, Math.max(bounds.min, px)));
    layout.style.setProperty("--ov-sidebar", value + "px");
    handle.setAttribute("aria-valuenow", value);
    return value;
  }
  let size = 244;
  try {
    const stored = Number(localStorage.getItem(key));
    if (stored >= bounds.min && stored <= bounds.max) size = stored;
  } catch {}
  resize(size);
  function save() {
    try {
      localStorage.setItem(key, String(size));
    } catch {}
  }
  handle.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener("pointermove", (e) => {
    if (handle.hasPointerCapture(e.pointerId))
      size = resize(layout.getBoundingClientRect().right - e.clientX);
  });
  handle.addEventListener("lostpointercapture", save);
  handle.addEventListener("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    size = resize(
      e.key === "Home"
        ? bounds.min
        : e.key === "End"
          ? bounds.max
          : size + (e.key === "ArrowLeft" ? 12 : -12),
    );
    save();
  });
}

export function mountOverview(root, actions) {
  root.classList.add("ov");
  root.innerHTML = `
  <dl class="ov-kpis" aria-label="Indicateurs du portefeuille"></dl>
  <div class="ov-body">
    <div class="ov-main">
      <div class="ov-charts">
        <section class="ov-card ov-history">
          <header class="ov-card-header"><h2>Évolution des taux</h2><div class="ov-ranges" aria-label="Fenêtre historique">
            <button type="button" data-span="7" aria-pressed="false" title="7 derniers jours">7 j</button>
            <button type="button" data-span="30" aria-pressed="false" title="30 derniers jours">30 j</button>
            <button type="button" data-span="60" aria-pressed="true" title="60 derniers jours">60 j</button>
          </div></header>
          <div class="ov-caption">Rendements zéro-coupon souverains AAA · %</div>
          <div class="ov-plot" role="slider" tabindex="0" aria-label="Relevés de la BCE, utiliser les flèches pour parcourir les dates" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><svg aria-hidden="true" focusable="false"></svg></div>
          <div class="ov-chart-footer"><div class="ov-readout"></div><a class="ov-source" target="_blank" rel="noreferrer" title="Données sources de la Banque centrale européenne">BCE</a></div>
        </section>
        <section class="ov-card ov-alloc">
          <header class="ov-card-header"><h2>Répartition par maturité</h2></header>
          <div class="ov-caption">Poids dans la valeur de marché</div>
          <div class="ov-allocations"></div>
          <div class="ov-chart-footer"><span>Total portefeuille</span><b class="ov-allocation-total">—</b></div>
        </section>
      </div>
      <div id="desk-table-slot"></div>
    </div>
    <div class="ov-resizer" role="separator" tabindex="0" aria-label="Largeur du panneau de surveillance" aria-orientation="vertical" aria-valuemin="210" aria-valuemax="340"></div>
    <aside class="ov-rail" aria-label="Surveillance du risque">
      <section class="ov-card ov-alerts">
        <header class="ov-card-header"><h2>Alertes de risque</h2><span class="ov-alert-count" aria-label="Nombre d’alertes">—</span></header>
        <div class="ov-actions"></div>
        <div class="ov-budget">
          <div class="ov-budget-head"><h3>Budget de perte</h3><output>—</output></div>
          <div class="ov-budget-track"><span class="ov-budget-fill"></span></div>
          <div class="ov-budget-amount">—</div><div class="ov-budget-note"></div>
        </div>
      </section>
      <section class="ov-card ov-market">
        <header class="ov-card-header"><h2>Courbe de référence</h2></header>
        <table aria-label="Taux zéro-coupon par maturité"><thead><tr><th>Maturité</th><th>Taux</th><th>Choc</th></tr></thead><tbody></tbody></table>
        <div class="ov-market-foot"><span>Pente 10 ans − 2 ans</span><b>—</b></div>
      </section>
      <section class="ov-card ov-operations">
        <header class="ov-card-header"><h2>À traiter</h2></header>
        <button type="button" class="ov-shortcut" data-action="validation"><span class="ov-shortcut-icon" aria-hidden="true">✓</span><span>Revoir un transfert</span><span aria-hidden="true">›</span></button>
      </section>
    </aside>
  </div>`;
  const find = (s) => root.querySelector(s);
  const kpis = find(".ov-kpis");
  const history = mountHistory(find(".ov-history"));
  mountSplitter(find(".ov-body"), find(".ov-resizer"));
  find('[data-action="validation"]').addEventListener("click", () =>
    actions.validate(),
  );
  function status(kind) {
    root.dataset.state = kind;
    if (kind === "loading" || kind === "error") {
      const labels = [
        "Valeur de marché",
        "Impact du scénario",
        "Sensibilité DV01",
        "Duration modifiée",
      ];
      kpis.replaceChildren(
        ...labels.map((label) => {
          const box = element("div", "ov-kpi");
          box.append(
            element("dt", "ov-kpi-label", label),
            element("dd", "ov-kpi-value", "—"),
            element(
              "dd",
              "ov-kpi-note",
              kind === "loading" ? "Chargement…" : "Indisponible",
            ),
          );
          return box;
        }),
      );
    }
  }
  function update(model) {
    root.dataset.state = "ready";
    drawIndicators(kpis, model);
    drawAllocation(find(".ov-allocations"), model);
    find(".ov-allocation-total").textContent = model.risk.currentValue
      ? "100,0 %"
      : "0,0 %";
    drawAlerts(find(".ov-alerts"), model, actions);
    const maturity = (y) => model.book.tenors.indexOf(y);
    const rates = find(".ov-market tbody");
    rates.replaceChildren(
      ...[2, 5, 10].map((years) => {
        const i = maturity(years);
        const row = element("tr");
        const label = element("th", "", years + " ans");
        label.scope = "row";
        row.append(
          label,
          element("td", "", number(model.base.rates[i], 2) + " %"),
          element(
            "td",
            "",
            signed((model.after[i] - model.base.rates[i]) * 100) + " pb",
          ),
        );
        return row;
      }),
    );
    find(".ov-market-foot b").textContent =
      signed(
        (model.base.rates[maturity(10)] - model.base.rates[maturity(2)]) * 100,
        1,
      ) + " pb";
    history.update(model);
  }
  status("loading");
  return { update, status, dispose: () => history.dispose() };
}
