import { calculateRisk } from "./risk.mjs";
import {
  scenarioCurves,
  exportScenario,
  importScenario,
  MAX_SCENARIO_BYTES,
} from "./scenario-file.mjs";
import {
  readTransfer,
  setTransferFields,
  updateComparison,
  bindTransferFields,
} from "./comparison-view.mjs";
import { answerQuestion } from "./assistant.mjs";
import { parseScenarioRequest } from "./commands.mjs";
import { mergeBook } from "./market.mjs";

// Model bonds with annual fixed coupons, valued on the same sovereign spot curve.
const corePositions = [
  { name: "Réserve euro 1 an", years: 1, coupon: 2.0, nominal: 155000 },
  { name: "Trésorerie euro 2 ans", years: 2, coupon: 2.25, nominal: 130000 },
  { name: "Allocation courte 3 ans", years: 3, coupon: 2.5, nominal: 110000 },
  { name: "Coupon fixe 4 ans", years: 4, coupon: 2.75, nominal: 95000 },
  { name: "Référence euro 5 ans", years: 5, coupon: 3.0, nominal: 145000 },
  {
    name: "Allocation intermédiaire 6 ans",
    years: 6,
    coupon: 3.0,
    nominal: 80000,
  },
  { name: "Réserve longue 7 ans", years: 7, coupon: 3.25, nominal: 105000 },
  { name: "Coupon fixe 8 ans", years: 8, coupon: 3.25, nominal: 75000 },
  { name: "Allocation longue 9 ans", years: 9, coupon: 3.5, nominal: 50000 },
  { name: "Référence euro 10 ans", years: 10, coupon: 3.5, nominal: 55000 },
];
const defensivePositions = [215000, 195000, 120000, 90000, 85000, 45000].map(
  (nominal, index) => ({ ...corePositions[index], nominal }),
);
const presets = {
  core: {
    name: "Allocation centrale",
    positions: corePositions,
    target: 50000,
  },
  defensive: {
    name: "Allocation défensive",
    positions: defensivePositions,
    target: 37500,
  },
};
const names = {
  core: presets.core.name,
  defensive: presets.defensive.name,
  interview: "Cas d’entretien",
  imported: "Dossier importé",
};
const copyPositions = (positions) => positions.map((row) => ({ ...row }));
let portfolioId = "core";
const storedPositions = new Map();
const state = {
  positions: copyPositions(corePositions),
  mode: "parallel",
  shift: 100,
  target: presets.core.target,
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
const status = (kind) =>
  document.dispatchEvent(new CustomEvent("desk:status", { detail: kind }));
let book, liveBook, context, plottedCurves;
let startingPositions = corePositions;
let initializing = false;
let initialized = false;
let dataRevision = 0;
let marketLabel = "";

function chart(tenors, base, shock) {
  const svg = el("chart");
  const { width, height } = svg.getBoundingClientRect();
  if (width < 75 || height < 40) return;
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
    fill: "var(--muted)",
    "font-size": 12,
    "font-family": "var(--sans)",
  };
  for (let i = 0; i <= Math.round((top - bottom) / step); i++) {
    const rate = bottom + i * step;
    add("line", {
      x1: 40,
      x2: width - 20,
      y1: y(rate),
      y2: y(rate),
      stroke: "var(--line)",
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
    { rates: base, color: "var(--muted)", dash: "5 5" },
    { rates: shock, color: "var(--accent)", dash: "none" },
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
  el("reply-basis").textContent =
    context.scenarioLabel + " · référence du " + context.curveDate;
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
  const {
    base,
    historicalEnd,
    shockedRates: after,
    shockBp,
    reverse,
  } = scenarioCurves({ ...state, book });
  if (reverse) {
    el("reverse-output").textContent = reverse.reachable
      ? signed(shockBp, 2) + " pb"
      : "Hors plage (max. +1 000 pb)";
  }
  const scenarioLabel = history
    ? "Rejeu du " + date(historicalEnd.date)
    : reverse
      ? "Seuil de " +
        euro(state.target, 2) +
        " · choc " +
        signed(shockBp, 2) +
        " pb"
      : "Choc parallèle · " + signed(shockBp) + " pb";
  const comparison = updateComparison(
    {
      positions: state.positions,
      tenors: book.tenors,
      baseRates: base.rates,
      shockedRates: after,
      targetLoss: state.target,
    },
    scenarioLabel + " · BCE du " + date(base.date),
  );
  context = {
    ...(comparison?.before ??
      calculateRisk(state.positions, book.tenors, base.rates, after)),
    comparison,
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
  el("pct").dataset.sign =
    context.delta < 0 ? "negative" : context.delta > 0 ? "positive" : "flat";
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
  plottedCurves = [book.tenors, base.rates, after];
  chart(...plottedCurves);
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
  let transfer = null;
  if (comparison) transfer = readTransfer();
  document.dispatchEvent(
    new CustomEvent("desk:model", {
      detail: {
        positions: state.positions,
        risk: context,
        book,
        base,
        after,
        scenarioLabel,
        shiftBp: history ? null : shockBp,
        target: state.target,
        portfolioId,
        portfolioName: names[portfolioId],
        transfer,
        sourceLabel: marketLabel,
      },
    }),
  );
}
function restoreScenario(saved, label, id) {
  portfolioId = id;
  book = saved.book;
  state.positions = saved.positions;
  startingPositions = saved.positions.map((row) => ({ ...row }));
  state.mode = saved.mode;
  state.shift = saved.shift;
  state.target = saved.target;
  state.question = saved.transfer
    ? "Que change le transfert ?"
    : "Quel est le bilan du stress test ?";
  setTransferFields(state.positions, saved.transfer);
  el("shift").value = state.shift;
  el("target").value = state.target;
  el("compare-target").value = state.target;
  el("question").value = "";
  marketLabel = label + " · taux figés du " + date(book.snapshots.at(-1).date);
  el("fresh").textContent = marketLabel;
  draw();
}

function bind() {
  bindTransferFields(draw);
  el("save-scenario").onclick = () => {
    try {
      const json = exportScenario({ ...state, book, transfer: readTransfer() });
      const url = URL.createObjectURL(
        new Blob([json], { type: "application/json" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "bond-stress-" + book.snapshots.at(-1).date + ".json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      el("file-note").textContent =
        "Exporté avec les courbes, les positions et les résultats A/B.";
    } catch (error) {
      el("file-note").textContent = error.message;
    }
  };
  el("load-scenario").onclick = () => el("scenario-file").click();
  el("scenario-file").onchange = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    const revision = ++dataRevision;
    el("refresh").disabled = false;
    el("fresh").textContent = marketLabel;
    try {
      if (file.size > MAX_SCENARIO_BYTES)
        throw new Error("Ce fichier dépasse la limite de 128 Kio.");
      const saved = importScenario(await file.text());
      if (revision !== dataRevision) return;
      rememberPositions();
      restoreScenario(saved, "Dossier ouvert", "imported");
      status("ready");
      el("file-note").textContent =
        "Fichier vérifié : les montants ont été recalculés.";
    } catch (error) {
      if (revision === dataRevision)
        el("file-note").textContent = "Ouverture impossible. " + error.message;
    } finally {
      event.target.value = "";
    }
  };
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
  for (const id of ["target", "compare-target"]) {
    const input = el(id),
      other = el(id === "target" ? "compare-target" : "target");
    input.oninput = () => {
      if (!input.value || !input.checkValidity()) {
        el("save-scenario").disabled = true;
        if (id === "target")
          el("reverse-output").textContent = "Saisir une perte valide";
        else {
          el("compare-result").hidden = true;
          el("compare-error").textContent =
            "Saisissez un seuil de perte valide.";
          el("compare-error").hidden = false;
        }
        return;
      }
      state.target = input.valueAsNumber;
      other.value = state.target;
      draw();
    };
    input.onblur = () => {
      input.value = state.target;
      other.value = state.target;
      draw();
    };
  }
  const ask = (question) => {
    const command = parseScenarioRequest(question);
    if (command?.error) {
      el("reply-basis").textContent =
        "Demande à préciser · aucun nouveau calcul";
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
        el("compare-target").value = state.target;
      }
      state.question =
        command.mode === "reverse"
          ? "Explique le stress test inversé"
          : "Quel est le bilan du stress test ?";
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
        step: "any",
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
      (input, i) => (input.value = startingPositions[i].nominal),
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
    .querySelector("#comparer .case-link")
    .addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
        return;
      if (new URLSearchParams(location.search).get("cas") === "entretien") {
        requestedPortfolio = "interview";
        selectPortfolio(requestedPortfolio).catch(failed);
      }
    });
  el("refresh").onclick = async () => {
    const button = el("refresh");
    const revision = ++dataRevision;
    const previousLabel = marketLabel;
    button.disabled = true;
    el("fresh").textContent = "Interrogation de la BCE…";
    try {
      const response = await fetch("/api/curves", {
        signal: AbortSignal.timeout(18000),
      });
      if (!response.ok) throw new Error("Source indisponible");
      const incoming = await response.json();
      if (revision !== dataRevision) return;
      liveBook = mergeBook(liveBook, incoming);
      book = liveBook;
      marketLabel = "BCE vérifiée · " + date(book.snapshots.at(-1).date);
      draw();
      el("fresh").textContent = marketLabel;
    } catch {
      if (revision === dataRevision)
        el("fresh").textContent =
          "Actualisation indisponible · " + previousLabel;
    } finally {
      if (revision === dataRevision) button.disabled = false;
    }
  };
}

function rememberPositions() {
  if (Object.hasOwn(presets, portfolioId)) {
    storedPositions.set(portfolioId, copyPositions(state.positions));
  }
}

async function selectPortfolio(id) {
  if (id !== "interview" && !Object.hasOwn(presets, id)) return;
  const revision = ++dataRevision;
  el("error").hidden = true;
  el("refresh").disabled = false;
  if (id === "interview") {
    status("loading");
    let frozen;
    try {
      const response = await fetch("./data/cas-entretien.json");
      if (!response.ok) throw new Error("Cas d’entretien indisponible.");
      frozen = importScenario(await response.text());
    } catch (error) {
      if (revision !== dataRevision) return;
      throw error;
    }
    if (revision !== dataRevision) return;
    rememberPositions();
    restoreScenario(frozen, "Cas d’entretien", "interview");
    el("file-note").textContent =
      "Exemple daté chargé. Chaque montant a été recalculé.";
  } else {
    rememberPositions();
    const preset = presets[id];
    portfolioId = id;
    book = liveBook;
    state.positions = copyPositions(
      storedPositions.get(id) ?? preset.positions,
    );
    startingPositions = preset.positions;
    state.mode = "parallel";
    state.shift = 100;
    state.target = preset.target;
    state.question =
      "Quelle position explique le plus la variation du portefeuille ?";
    const seller = state.positions.length - 1;
    const available = calculateRisk(
      state.positions,
      book.tenors,
      book.snapshots.at(-1).rates,
      book.snapshots.at(-1).rates,
    ).rows[seller].base;
    setTransferFields(state.positions, {
      fromIndex: seller,
      toIndex: 0,
      amount: Math.min(10000, Math.floor(available)),
    });
    el("question").value = "";
    el("shift").value = state.shift;
    el("target").value = el("compare-target").value = state.target;
    marketLabel =
      "Dernier relevé disponible · " + date(book.snapshots.at(-1).date);
    el("fresh").textContent = marketLabel;
    el("file-note").textContent =
      "Fichier JSON avec les positions, le transfert et les taux datés.";
    draw();
  }
  status("ready");
}

let requestedPortfolio =
  new URLSearchParams(location.search).get("cas") === "entretien"
    ? "interview"
    : "core";
function failed(error) {
  el("error").hidden = false;
  el("error").textContent =
    "Impossible de charger le portefeuille. Réessayez depuis le tableau de bord.";
  status("error");
  console.error(error);
}
async function start() {
  if (initializing) return;
  initializing = true;
  status("loading");
  try {
    if (!liveBook) {
      const response = await fetch("./data/curves.json");
      if (!response.ok) throw new Error("Observations indisponibles.");
      const bundled = await response.json();
      liveBook = mergeBook(bundled, bundled);
    }
    if (!initialized) {
      bind();
      new ResizeObserver(() => {
        if (plottedCurves) chart(...plottedCurves);
      }).observe(el("chart"));
      initialized = true;
    }
    await selectPortfolio(requestedPortfolio);
  } catch (error) {
    failed(error);
  } finally {
    initializing = false;
  }
}
document.addEventListener("desk:retry", start);
document.addEventListener("desk:portfolio", (event) => {
  if (!Object.hasOwn(presets, event.detail) && event.detail !== "interview")
    return;
  requestedPortfolio = event.detail;
  if (initialized) selectPortfolio(requestedPortfolio).catch(failed);
});
document.addEventListener("desk:apply-transfer", (event) => {
  if (!initialized || !book) return;
  setTransferFields(state.positions, event.detail);
  draw();
});
start();
