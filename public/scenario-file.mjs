import { compareAllocations } from "./comparison.mjs";
import { mergeBook } from "./market.mjs";
import { solveLossTarget } from "./reverse.mjs";
import { calculateRisk } from "./risk.mjs";

// Bump the engine version if a pricing convention or scenario definition changes.
const FORMAT = "bond-stress-lab";
const VERSION = 1;
const ENGINE = "euro-fixed-rate-v1";
export const MAX_SCENARIO_BYTES = 128 * 1024;
const archiveStart = "2022-01-03";
const archiveEnd = "2022-12-30";

const assumptions = {
  currency: "EUR",
  payments: "Annual fixed coupons; nominal repaid at maturity",
  valuation: "Immediately after coupon payment",
  discounting: "Continuously compounded zero-coupon spot rates",
  interpolation: "Linear in spot rate between tenors",
  historical: "Reprice unchanged remaining cash flows on the two 2022 curves",
  transfer: "Reinvest the full sale proceeds at base-curve prices without fees",
};

function inRange(value, min, max) {
  return Number.isFinite(value) && value >= min && value <= max;
}

function normalizeInputs(input) {
  if (!input || !["parallel", "history", "reverse"].includes(input.mode)) {
    throw new Error("Mode de scénario inconnu.");
  }
  if (!Number.isInteger(input.shift) || !inRange(input.shift, -200, 300)) {
    throw new Error(
      "Le choc doit être compris entre −200 et +300 pb, par pas de 1 pb.",
    );
  }
  if (
    !inRange(input.target, 0, 1e9) ||
    Math.abs(input.target * 100 - Math.round(input.target * 100)) > 0.0001
  ) {
    throw new Error(
      "La perte cible doit être exprimée en euros, au centime près.",
    );
  }
  if (
    !Array.isArray(input.positions) ||
    !inRange(input.positions.length, 1, 50)
  ) {
    throw new Error(
      "Le portefeuille doit comprendre entre 1 et 50 obligations.",
    );
  }
  const positions = input.positions.map((position) => {
    const { name, years, nominal, coupon } = position || {};
    if (
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 96 ||
      /[\u0000-\u001F\u007F]/u.test(name) ||
      !Number.isInteger(years) ||
      !inRange(years, 1, 10) ||
      !inRange(coupon, 0, 100) ||
      !inRange(nominal, 0, 1e9)
    ) {
      throw new Error(
        "Titre invalide : vérifiez le nom, l’échéance, le coupon et le nominal.",
      );
    }
    return { name, years, nominal, coupon };
  });
  let transfer = null;
  if (input.transfer != null) {
    const { fromIndex, toIndex, amount } = input.transfer;
    if (
      !Number.isInteger(fromIndex) ||
      !inRange(fromIndex, 0, positions.length - 1) ||
      !Number.isInteger(toIndex) ||
      !inRange(toIndex, 0, positions.length - 1) ||
      fromIndex === toIndex ||
      !Number.isFinite(amount) ||
      amount < 0
    ) {
      throw new Error(
        "Le transfert doit désigner deux titres distincts et un montant valide.",
      );
    }
    transfer = { fromIndex, toIndex, amount };
  }
  // Validate the ECB series, its dates, each dated source URL and every point.
  const book = mergeBook(input.book, input.book);
  const latestDate = book.snapshots.at(-1).date;
  const keep = new Set([archiveStart, archiveEnd, latestDate]);
  book.snapshots = book.snapshots.filter((snapshot) => keep.has(snapshot.date));
  if (book.snapshots.length !== keep.size) {
    throw new Error(
      "Les deux relevés d’archive de 2022 sont nécessaires pour le rejeu.",
    );
  }
  return {
    book,
    positions,
    mode: input.mode,
    shift: input.shift,
    target: input.target,
    transfer,
  };
}

/** Shared by the live display and the file verifier; shifted rates are percentages. */
export function scenarioCurves({ book, positions, mode, shift, target }) {
  const historicalEnd = book.snapshots.find(
    (entry) => entry.date === archiveEnd,
  );
  const base =
    mode === "history"
      ? book.snapshots.find((entry) => entry.date === archiveStart)
      : book.snapshots.at(-1);
  if (!base || !historicalEnd)
    throw new Error("Les relevés nécessaires au calcul sont absents.");
  const reverse =
    mode === "reverse"
      ? solveLossTarget(positions, book.tenors, base.rates, target)
      : null;
  const shockBp = mode === "history" ? null : (reverse?.shiftBp ?? shift);
  const shockedRates =
    mode === "history"
      ? historicalEnd.rates
      : base.rates.map((rate) => rate + shockBp / 100);
  return { base, historicalEnd, shockedRates, shockBp, reverse };
}

function recalculate(inputs) {
  const { book, positions, transfer, target } = inputs;
  const { base, shockedRates, shockBp, reverse } = scenarioCurves(inputs);
  const comparison = transfer
    ? compareAllocations({
        positions,
        tenors: book.tenors,
        baseRates: base.rates,
        shockedRates,
        ...transfer,
        targetLoss: target,
      })
    : null;
  const portfolio =
    comparison?.before ??
    calculateRisk(positions, book.tenors, base.rates, shockedRates);
  return {
    baseDate: base.date,
    shockBp,
    reverseReachable: reverse?.reachable ?? null,
    portfolio,
    comparison,
  };
}

const twoDecimals = (value) => Number(value.toFixed(2));
function summary(results) {
  function portfolioSummary(portfolio) {
    return {
      initialEUR: twoDecimals(portfolio.currentValue),
      stressedEUR: twoDecimals(portfolio.shockedValue),
      changeEUR: twoDecimals(portfolio.delta),
      dv01EUR: twoDecimals(portfolio.dv01),
      changeByPositionEUR: portfolio.rows.map((row) => twoDecimals(row.delta)),
    };
  }
  function threshold(result) {
    return {
      reachable: result.reachable,
      shiftBp: twoDecimals(result.shiftBp),
    };
  }
  const { baseDate, shockBp, reverseReachable, portfolio, comparison } =
    results;
  return {
    baseDate,
    shockBp: shockBp === null ? null : twoDecimals(shockBp),
    reverseReachable,
    portfolio: portfolioSummary(portfolio),
    comparison: comparison
      ? {
          proposed: portfolioSummary(comparison.after),
          originalThreshold: threshold(comparison.before.threshold),
          proposedThreshold: threshold(comparison.after.threshold),
        }
      : null,
  };
}

// Object member ordering has no meaning in JSON. Array ordering identifies
// the portfolio's positions and their transfer indices and must be preserved.
function sameJson(actual, expected) {
  if (actual === expected) return true;
  if (
    actual === null ||
    expected === null ||
    typeof actual !== "object" ||
    typeof expected !== "object" ||
    Array.isArray(actual) !== Array.isArray(expected)
  )
    return false;
  const keys = Object.keys(expected);
  return (
    keys.length === Object.keys(actual).length &&
    keys.every(
      (key) =>
        Object.hasOwn(actual, key) && sameJson(actual[key], expected[key]),
    )
  );
}

export function exportScenario(state) {
  const inputs = normalizeInputs(state);
  const result = summary(recalculate(inputs));
  return (
    JSON.stringify(
      {
        format: FORMAT,
        version: VERSION,
        engine: ENGINE,
        assumptions,
        inputs,
        result,
      },
      null,
      2,
    ) + "\n"
  );
}

export function importScenario(text) {
  if (
    typeof text !== "string" ||
    new TextEncoder().encode(text).byteLength > MAX_SCENARIO_BYTES
  ) {
    throw new Error(
      "Choisissez un dossier JSON Bond Stress Lab de 128 Kio maximum.",
    );
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Le fichier ne contient pas de JSON valide.");
  }
  if (
    data?.format !== FORMAT ||
    data.version !== VERSION ||
    data.engine !== ENGINE ||
    !sameJson(data.assumptions, assumptions)
  ) {
    throw new Error(
      "Format, version du moteur ou conventions de valorisation incompatibles.",
    );
  }
  const inputs = normalizeInputs(data.inputs);
  const results = recalculate(inputs);
  if (!sameJson(data.result, summary(results))) {
    throw new Error(
      "Les résultats enregistrés diffèrent du nouveau calcul. Vérifiez les données du dossier.",
    );
  }
  return { ...inputs, results };
}
