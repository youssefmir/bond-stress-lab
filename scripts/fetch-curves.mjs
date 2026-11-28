import { writeFile, rename } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { tenors, seriesKey, source, queryUrl } from "../public/market.mjs";

export { tenors, source, queryUrl };
export const archiveDates = ["2022-01-03", "2022-12-30"];

export function latestCompleteSnapshot(csv, date) {
  // With detail=dataonly the ECB returns identifiers, dates and numbers, with no text metadata.
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  const fields = header.replace(/^\uFEFF/, "").split(",");
  const keyColumn = fields.indexOf("KEY");
  const dateColumn = fields.indexOf("TIME_PERIOD");
  const valueColumn = fields.indexOf("OBS_VALUE");
  if ([keyColumn, dateColumn, valueColumn].includes(-1))
    throw new Error("Unrecognized ECB header");
  const keys = new Map(
    tenors.map((year) => [`YC.${seriesKey}SR_${year}Y`, year]),
  );
  const dates = new Map();
  for (const row of rows) {
    const cells = row.split(",");
    const year = keys.get(cells[keyColumn]);
    const day = cells[dateColumn];
    const value = cells[valueColumn]?.trim();
    if (!year || !/^\d{4}-\d{2}-\d{2}$/.test(day) || (date && day !== date))
      continue;
    if (!value || !Number.isFinite(Number(value))) continue;
    if (!dates.has(day)) dates.set(day, new Map());
    const rates = dates.get(day);
    if (rates.has(year) && rates.get(year) !== Number(value))
      throw new Error("Conflicting ECB observation");
    rates.set(year, Number(value));
  }
  for (const day of [...dates.keys()].sort().reverse()) {
    const rates = dates.get(day);
    if (rates.size === tenors.length) {
      return {
        date: day,
        rates: tenors.map((year) => rates.get(year)),
        url: queryUrl(day),
      };
    }
  }
  throw new Error("No complete ECB curve for the requested period");
}

export async function fetchCurve(date, request = fetch) {
  const response = await request(queryUrl(date), {
    signal: AbortSignal.timeout(8500),
  });
  if (!response.ok) throw new Error(`ECB returned HTTP ${response.status}`);
  return latestCompleteSnapshot(await response.text(), date);
}

export function dataset(snapshots) {
  return {
    source,
    tenors,
    snapshots: [
      ...new Map(snapshots.map((snap) => [snap.date, snap])).values(),
    ].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

async function refreshFile() {
  const snapshots = await Promise.all(
    [...archiveDates, undefined].map((date) => fetchCurve(date)),
  );
  const data = dataset(snapshots);
  const output = new URL("../public/data/curves.json", import.meta.url);
  const temp = new URL(`${output.href}.${process.pid}.tmp`);
  await writeFile(temp, JSON.stringify(data, null, 2) + "\n", "utf8");
  await rename(temp, output);
  console.log(
    "ECB snapshots saved:",
    data.snapshots.map((entry) => entry.date).join(", "),
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  refreshFile().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
