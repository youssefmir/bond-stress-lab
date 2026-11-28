import { calculateRisk } from "./risk.mjs";
import { solveLossTarget } from "./reverse.mjs";
import { answerQuestion } from "./assistant.mjs";
import { parseScenarioRequest } from "./commands.mjs";
import { mergeBook } from "./market.mjs";

const initialPositions = [
  { name: "Obligation 2 ans", years: 2, coupon: 2, nominal: 40000 },
  { name: "Obligation 5 ans", years: 5, coupon: 3, nominal: 35000 },
  { name: "Obligation 10 ans", years: 10, coupon: 3.5, nominal: 25000 },
];
const state = {
  positions: initialPositions.map((row) => ({ ...row })),
  mode: "parallel",
  shift: 100,
  target: 5000,
  question: "Quelle position explique le plus la variation du portefeuille ?",
};
const el = (id) => document.getElementById(id);
const format = (n, digits = 0) =>
  n.toLocaleString("fr-FR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
const signed = (n, digits = 0) =>
  (Number(n.toFixed(digits)) < 0
    ? "−"
    : Number(n.toFixed(digits)) > 0
      ? "+"
      : "") + format(Math.abs(n), digits);
const euro = (n, digits = 0) => format(n, digits) + " €";
const date = (day) =>
  new Date(day + "T12:00:00Z").toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
let book, context;

function chart(tenors, base, shock) {
  const svg = el("chart");
  const { width, height } = svg.getBoundingClientRect();
  svg.setAttribute("viewBox", "0 0 " + width + " " + height);
  const ns = "http://www.w3.org/2000/svg";
  svg.replaceChildren();
  function add(tag, attrs, label) {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs))
      node.setAttribute(key, value);
    if (label !== undefined) node.textContent = label;
    svg.append(node);
  }
  const low = Math.min(...base, ...shock),
    high = Math.max(...base, ...shock);
  const span = Math.max(high - low, 0.25);
  const rawStep = span / 3;
  const scale = 10 ** Math.floor(Math.log10(rawStep));
  const step = [1, 2, 2.5, 5, 10].find((k) => k * scale >= rawStep) * scale;
  const bottom = Math.floor(low / step) * step,
    top = Math.max(bottom + step, Math.ceil(high / step) * step);
  const x = (tenor) => 40 + ((width - 61) * (tenor - 1)) / 9;
  const y = (rate) =>
    height - 24 - ((height - 38) * (rate - bottom)) / (top - bottom);
  const label = {
    fill: "#c2d2cd",
    "font-size": 12,
    "font-family": "system-ui, sans-serif",
  };
  for (let i = 0; i <= Math.round((top - bottom) / step); i++) {
    const rate = bottom + i * step;
    add("line", {
      x1: 40,
      x2: width - 20,
      y1: y(rate),
      y2: y(rate),
      stroke: "#375457",
      "stroke-width": 1,
    });
    add(
      "text",
      { ...label, x: 31, y: y(rate) + 4, "text-anchor": "end" },
      format(rate, step < 0.1 ? 2 : 1),
    );
  }
  for (const tenor of tenors)
    add(
      "text",
      { ...label, x: x(tenor), y: height - 4, "text-anchor": "middle" },
      tenor + "a",
    );
  const traces = [
    { rates: base, color: "#a7beb8", dash: "5 5" },
    { rates: shock, color: "#d7efa1", dash: "none" },
  ];
  for (const { rates, color, dash } of traces) {
    const points = tenors.map((t, i) => x(t) + "," + y(rates[i])).join(" ");
    add("polyline", {
      points,
      fill: "none",
      stroke: color,
      "stroke-width": 2.6,
      "stroke-dasharray": dash,
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
    });
    for (const [i, t] of tenors.entries())
      add("circle", { cx: x(t), cy: y(rates[i]), r: 2.8, fill: color });
  }
  add(
    "desc",
    {},
    tenors
      .map(
        (t, i) =>
          t +
          " ans : " +
          format(base[i], 2) +
          " % en référence, " +
          format(shock[i], 2) +
          " % après choc.",
      )
      .join(" "),
  );
}

function showAnswer() {
  const answer = answerQuestion(state.question, context);
  el("reply-title").textContent = answer.title;
  el("reply-text").textContent = answer.text;
  el("reply-source").textContent = answer.source || "";
}
function sourceLink(text, url) {
  const a = document.createElement("a");
  a.href = url;
  a.textContent = text;
  a.target = "_blank";
  a.rel = "noreferrer";
  return a;
}
function draw() {
  const history = state.mode === "history";
  const base = history
    ? book.snapshots.find((item) => item.date === "2022-01-03")
    : book.snapshots.at(-1);
  const historicalEnd = book.snapshots.find(
    (item) => item.date === "2022-12-30",
  );
  let shockBp = state.shift,
    reverse = null;
  if (state.mode === "reverse") {
    reverse = solveLossTarget(
      state.positions,
      book.tenors,
      base.rates,
      state.target,
    );
    shockBp = reverse.shiftBp;
    el("reverse-output").textContent = reverse.reachable
      ? signed(shockBp, 2) + " pb"
      : "Hors plage (max. +1 000 pb)";
  }
  const scenarioLabel = history
    ? "Rejeu du " + date(historicalEnd.date)
    : reverse
      ? "Seuil de perte · " + euro(state.target)
      : "Choc parallèle · " + signed(shockBp) + " pb";
  const after = history
    ? historicalEnd.rates
    : base.rates.map((rate) => rate + shockBp / 100);
  context = {
    ...calculateRisk(state.positions, book.tenors, base.rates, after),
    baseLabel: "BCE du " + date(base.date),
    scenarioLabel,
    curveSource: "Banque centrale européenne",
    curveDate: date(base.date),
    shiftBp: history ? null : shockBp,
    mode: history ? "history" : "parallel",
    reverseTarget: reverse ? state.target : null,
    reverseReachable: reverse?.reachable,
  };
  el("headline").textContent = signed(context.delta) + " €";
  el("headline").title = signed(context.delta, 2) + " €";
  el("pct").textContent = signed(context.pct, 2) + " %";
  el("pct").classList.toggle("gain", context.delta >= 0);
  el("initial").textContent = euro(context.currentValue);
  el("ending").textContent = euro(context.shockedValue);
  el("dv01").textContent = euro(context.dv01, 2);
  el("shift-output").textContent = signed(state.shift) + " pb";
  el("summary").textContent =
    reverse && !reverse.reachable
      ? "au choc maximal de +1 000 pb"
      : "de la valeur initiale";
  for (const key of ["parallel", "history", "reverse"])
    el(key + "-controls").hidden = key !== state.mode;
  for (const btn of document.querySelectorAll("[data-mode]"))
    btn.setAttribute("aria-pressed", btn.dataset.mode === state.mode);
  chart(book.tenors, base.rates, after);
  const tbody = el("positions");
  tbody.replaceChildren();
  for (const row of context.rows) {
    const tr = tbody.insertRow(),
      name = tr.insertCell();
    const label = document.createElement("span"),
      coupon = document.createElement("small");
    label.className = "bond-name";
    label.textContent = row.name;
    coupon.textContent = "Coupon " + format(row.coupon, 1) + " %";
    name.append(label, coupon);
    tr.insertCell().textContent = euro(row.nominal);
    const impact = tr.insertCell();
    impact.textContent = signed(row.delta, 2) + " €";
    impact.className = row.delta < 0 ? "loss" : row.delta > 0 ? "profit" : "";
  }
  el("sources").replaceChildren(
    sourceLink("Méthode BCE", book.source.url),
    sourceLink("CSV du " + date(base.date), base.url),
  );
  if (history)
    el("sources").append(
      sourceLink("CSV du " + date(historicalEnd.date), historicalEnd.url),
    );
  showAnswer();
}
function bind() {
  for (const btn of document.querySelectorAll("[data-mode]"))
    btn.onclick = () => {
      state.mode = btn.dataset.mode;
      state.question =
        state.mode === "reverse"
          ? "Explique le stress test inversé"
          : "Quelle position explique le plus la variation du portefeuille ?";
      el("question").value = "";
      draw();
    };
  el("shift").oninput = (event) => {
    state.shift = Number(event.target.value);
    draw();
  };
  el("target").oninput = (event) => {
    const input = event.target;
    if (!input.value || !input.checkValidity()) {
      el("reverse-output").textContent = "Saisir une perte valide";
      return;
    }
    state.target = input.valueAsNumber;
    draw();
  };
  el("target").onblur = (event) => {
    event.target.value = state.target;
    draw();
  };
  const ask = (question) => {
    const command = parseScenarioRequest(question);
    if (command?.error) {
      el("reply-title").textContent = "Préciser le scénario";
      el("reply-text").textContent = command.error;
      el("reply-source").textContent = "Scénario affiché conservé";
      return;
    }
    if (command) {
      state.mode = command.mode;
      if (command.mode === "parallel") {
        state.shift = command.shiftBp;
        el("shift").value = state.shift;
      } else if (command.mode === "reverse") {
        state.target = command.target;
        el("target").value = state.target;
      }
      state.question =
        command.mode === "reverse"
          ? "Explique le stress test inversé"
          : "Quelle position explique le plus la variation du portefeuille ?";
      draw();
      return;
    }
    state.question = question;
    showAnswer();
  };
  el("ask").onsubmit = (event) => {
    event.preventDefault();
    if (el("question").value.trim()) ask(el("question").value.trim());
  };
  for (const btn of document.querySelectorAll("[data-ask]"))
    btn.onclick = () => {
      el("question").value = btn.dataset.ask;
      ask(btn.dataset.ask);
    };
  el("edit").onclick = () => {
    const fields = el("edit-fields");
    fields.replaceChildren();
    for (const [i, row] of state.positions.entries()) {
      const field = document.createElement("label");
      field.className = "field";
      field.append(row.name + " (€)");
      const input = document.createElement("input");
      Object.assign(input, {
        type: "number",
        name: "bond" + i,
        min: "0",
        max: "1000000000",
        step: "1",
        required: true,
        value: String(row.nominal),
      });
      field.append(input);
      fields.append(field);
    }
    el("editor").showModal();
  };
  el("close").onclick = () => el("editor").close();
  el("reset").onclick = () => {
    [...el("edit-fields").querySelectorAll("input")].forEach(
      (input, i) => (input.value = initialPositions[i].nominal),
    );
  };
  el("edit-form").onsubmit = (event) => {
    event.preventDefault();
    for (const [i, input] of [
      ...el("edit-fields").querySelectorAll("input"),
    ].entries())
      state.positions[i].nominal = input.valueAsNumber;
    el("editor").close();
    draw();
  };
  document
    .querySelector('nav a[href="#methode"]')
    .addEventListener("click", () => (el("details").open = true));
  el("refresh").onclick = async () => {
    const button = el("refresh");
    button.disabled = true;
    el("fresh").textContent = "Interrogation de la BCE…";
    try {
      const response = await fetch("/api/curves", {
        signal: AbortSignal.timeout(18000),
      });
      if (!response.ok) throw new Error("Source indisponible");
      book = mergeBook(book, await response.json());
      draw();
      el("fresh").textContent =
        "BCE vérifiée · " + date(book.snapshots.at(-1).date);
    } catch {
      el("fresh").textContent =
        "Actualisation indisponible · observation conservée du " +
        date(book.snapshots.at(-1).date);
    } finally {
      button.disabled = false;
    }
  };
}

async function start() {
  try {
    const response = await fetch("./data/curves.json");
    if (!response.ok) throw new Error("Observation indisponible");
    const bundled = await response.json();
    book = mergeBook(bundled, bundled);
    el("fresh").textContent =
      "Dernier relevé intégré · " + date(book.snapshots.at(-1).date);
    bind();
    draw();
    new ResizeObserver(() => draw()).observe(el("chart"));
  } catch (error) {
    el("error").hidden = false;
    el("error").textContent =
      "Impossible de charger le portefeuille. Rechargez la page pour réessayer.";
    console.error(error);
    el("refresh").disabled = true;
  }
}
start();
