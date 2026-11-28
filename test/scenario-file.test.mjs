import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { queryUrl } from "../public/market.mjs";
import {
  exportScenario,
  importScenario,
  MAX_SCENARIO_BYTES,
} from "../public/scenario-file.mjs";

const sample = JSON.parse(
  readFileSync(new URL("../public/data/curves.json", import.meta.url), "utf8"),
);
function example() {
  const book = structuredClone(sample);
  // A deterministic test curve also keeps this fixture stable after data:refresh.
  book.snapshots = [
    ...book.snapshots.filter((s) =>
      ["2022-01-03", "2022-12-30"].includes(s.date),
    ),
    {
      date: "2025-01-02",
      rates: [2, 2.2, 2.4, 2.6, 2.8, 3],
      url: queryUrl("2025-01-02"),
    },
  ];
  return {
    book,
    positions: [
      { name: "Court", years: 2, coupon: 2, nominal: 60000 },
      { name: "Long", years: 10, coupon: 4, nominal: 40000 },
    ],
    mode: "parallel",
    shift: 100,
    target: 5000,
    transfer: { fromIndex: 1, toIndex: 0, amount: 10000 },
  };
}
test("snapshot round-trip fixes the exact inputs, prices, capital and portfolio contributions", () => {
  const s = example(),
    saved = exportScenario(s);
  const serialized = JSON.parse(saved);
  assert.equal(serialized.inputs.book.snapshots.length, 3);
  assert.ok(serialized.engine);
  assert.ok(serialized.assumptions.discounting);
  // Simulate refreshing a market series and editing a position after the save.
  s.book.snapshots.at(-1).rates.fill(9);
  s.positions[0].nominal = 1;
  const loaded = importScenario(saved);
  assert.equal(loaded.positions[0].nominal, 60000);
  assert.equal(loaded.book.snapshots.at(-1).rates[0], 2);
  assert.equal(loaded.results.shockBp, 100);
  assert.equal(loaded.results.baseDate, "2025-01-02");
  assert.equal(loaded.results.reverseReachable, null);
  assert.equal(loaded.results.comparison.amount, 10000);
  assert.ok(
    Math.abs(
      loaded.results.portfolio.currentValue -
        loaded.results.comparison.after.currentValue,
    ) < 1e-8,
  );
  assert.ok(loaded.results.comparison.improvement > 0);
  assert.equal(serialized.result.portfolio.changeByPositionEUR.length, 2);
  assert.deepEqual(JSON.parse(exportScenario(loaded)), serialized);
});

test("saves and replays the historical curves, reachable and capped reverse calculations", () => {
  const s = example();
  s.transfer = null;
  s.mode = "history";
  const history = importScenario(exportScenario(s));
  assert.equal(history.results.baseDate, "2022-01-03");
  assert.equal(history.results.shockBp, null);
  assert.equal(history.results.comparison, null);
  s.mode = "reverse";
  let result = importScenario(exportScenario(s)).results;
  assert.equal(result.reverseReachable, true);
  assert.ok(Math.abs(result.portfolio.delta + 5000) < 0.01);
  s.target = 1e9;
  result = importScenario(exportScenario(s)).results;
  assert.equal(result.reverseReachable, false);
  assert.equal(result.shockBp, 1000);
});

test("frozen file keeps just the latest live observation and both prescribed archives", () => {
  const s = example();
  s.book.snapshots.push({
    date: "2024-12-31",
    rates: Array(6).fill(5),
    url: queryUrl("2024-12-31"),
  });
  const saved = JSON.parse(exportScenario(s));
  assert.deepEqual(
    saved.inputs.book.snapshots.map((s) => s.date),
    ["2022-01-03", "2022-12-30", "2025-01-02"],
  );
  assert.equal(s.book.snapshots.length, 4);
  s.positions = s.positions.slice(0, 1);
  s.transfer = null;
  assert.equal(importScenario(exportScenario(s)).positions.length, 1);
});

test("recalculates output and validates caps, version, conventions and ECB provenance", () => {
  const original = exportScenario(example());
  for (const alter of [
    (d) => (d.result.portfolio.changeEUR += 100),
    (d) => (d.result.comparison.proposedThreshold.shiftBp += 100),
    (d) => (d.inputs.book.snapshots.at(-1).rates[0] += 0.5),
    (d) => (d.inputs.book.snapshots.at(-1).url = "https://example.com"),
    (d) => d.inputs.book.snapshots.shift(),
    (d) => (d.inputs.transfer.fromIndex = 50),
    (d) => (d.inputs.transfer.amount = 1e8),
    (d) => (d.inputs.positions[0].nominal = -1),
    (d) => (d.inputs.positions[0].years = 1.5),
    (d) => (d.inputs.mode = "something-else"),
    (d) => (d.inputs.shift = 3.5),
    (d) => (d.inputs.target = -20),
    (d) => (d.engine = "other-engine"),
    (d) => (d.version = 2),
    (d) => (d.assumptions.currency = "USD"),
  ]) {
    const data = JSON.parse(original);
    alter(data);
    assert.throws(() => importScenario(JSON.stringify(data)));
  }
  for (const input of ["", "{x", "x".repeat(MAX_SCENARIO_BYTES + 1)]) {
    assert.throws(() => importScenario(input));
  }
});

test("recognises equivalent JSON despite reordered object members", () => {
  const data = JSON.parse(exportScenario(example()));
  data.result = Object.fromEntries(Object.entries(data.result).reverse());
  assert.ok(importScenario(JSON.stringify(data)).results.comparison);
});
