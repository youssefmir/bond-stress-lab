export const tenors = [1, 2, 3, 5, 7, 10];
export const seriesKey = "B.U2.EUR.4F.G_N_A.SV_C_YM.";
const seriesPath = tenors.map((year) => `SR_${year}Y`).join("+");
const endpoint = `https://data-api.ecb.europa.eu/service/data/YC/${seriesKey}${seriesPath}`;

export const source = {
  name: "Banque centrale européenne · Courbe zéro-coupon souveraine AAA en euros",
  url: "https://www.ecb.europa.eu/stats/financial_markets_and_interest_rates/euro_area_yield_curves/html/index.en.html",
  seriesUrl:
    "https://data.ecb.europa.eu/data/datasets/YC/YC.B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y",
  compounding: "continuous",
  unit: "percent",
};

export function queryUrl(date) {
  const url = new URL(endpoint);
  if (date) {
    url.searchParams.set("startPeriod", date);
    url.searchParams.set("endPeriod", date);
  } else {
    // The last complete day may differ from the last available observation of one tenor.
    url.searchParams.set("lastNObservations", "10");
  }
  url.searchParams.set("detail", "dataonly");
  url.searchParams.set("format", "csvdata");
  return url.href;
}

function validateBook(book) {
  if (
    !Array.isArray(book?.snapshots) ||
    book.snapshots.length === 0 ||
    !Array.isArray(book.tenors) ||
    book.tenors.length !== tenors.length ||
    !tenors.every((year, i) => book.tenors[i] === year) ||
    !Object.entries(source).every(
      ([key, value]) => book.source?.[key] === value,
    )
  ) {
    throw new Error(
      "Les données ne correspondent pas à la courbe souveraine AAA de la BCE.",
    );
  }
  const dates = new Set();
  for (const snapshot of book.snapshots) {
    const day = snapshot?.date;
    const timestamp = Date.parse(day);
    if (
      typeof day !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
      !Number.isFinite(timestamp) ||
      new Date(timestamp).toISOString().slice(0, 10) !== day ||
      day < "2004-09-06" ||
      dates.has(day) ||
      snapshot.url !== queryUrl(day)
    ) {
      throw new Error("La date ou le lien de l’observation BCE est invalide.");
    }
    // Bounds in percentage points catch unit/magnitude errors for euro-area AAA spot yields.
    if (
      !Array.isArray(snapshot.rates) ||
      snapshot.rates.length !== tenors.length ||
      !tenors.every(
        (_, i) =>
          Number.isFinite(snapshot.rates[i]) &&
          snapshot.rates[i] >= -20 &&
          snapshot.rates[i] <= 50,
      )
    ) {
      throw new Error("Taux manquants ou hors plage dans l’observation BCE.");
    }
    dates.add(day);
  }
}

export function mergeBook(currentBook, incoming) {
  validateBook(currentBook);
  validateBook(incoming);
  const byDate = new Map();
  for (const { date, rates } of [
    ...currentBook.snapshots,
    ...incoming.snapshots,
  ]) {
    byDate.set(date, { date, rates: [...rates], url: queryUrl(date) });
  }
  return {
    source: { ...source },
    tenors: [...tenors],
    snapshots: [...byDate.values()].sort((a, b) =>
      a.date.localeCompare(b.date),
    ),
  };
}
