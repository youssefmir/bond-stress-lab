import assert from "node:assert/strict";
import test from "node:test";
import { calculateRisk } from "../public/risk.mjs";

const tenors = [1, 2, 3, 5, 7, 10];
const flat = (rate) => tenors.map(() => rate);
const asContinuousPercent = (annualYield) => 100 * Math.log1p(annualYield);
const bond = (years, coupon = 3, nominal = 100) => ({
  name: `Bond ${years}Y`,
  years,
  coupon,
  nominal,
});

function close(actual, expected) {
  assert.ok(
    Math.abs(actual - expected) < 1e-9,
    `Expected ${actual} to be within 1e-9 of ${expected}`,
  );
}

test("2Y and 10Y 3% coupon bonds move from par to their textbook 4% yield prices", () => {
  const initial = flat(asContinuousPercent(0.03));
  const shocked = flat(asContinuousPercent(0.04));
  const result = calculateRisk([bond(2), bond(10)], tenors, initial, shocked);
  close(result.currentValue, 200);
  for (const row of result.rows) {
    close(row.base, 100);
    const discount = 1.04 ** -row.years;
    close(row.after, (3 * (1 - discount)) / 0.04 + 100 * discount);
  }
  assert.ok(result.rows[1].delta < result.rows[0].delta);
  close(
    result.delta,
    result.rows.reduce((sum, row) => sum + row.delta, 0),
  );
  close(result.shockedValue, result.currentValue + result.delta);
  close(result.pct, (100 * result.delta) / result.currentValue);
});

test("zero-coupon bonds pay only once and respond only to their maturity spot rate", () => {
  const changed = [9, 2, 3, 8, 6, 10];
  const result = calculateRisk([bond(2, 0)], tenors, flat(2), changed);
  close(result.currentValue, 100 * Math.exp(-0.02 * 2));
  close(result.delta, 0);
});

test("each payment uses its own interpolated spot rate, including negative rates", () => {
  const result = calculateRisk([bond(3, 5)], [1, 3], [-1, 3], [2, 4]);
  close(
    result.currentValue,
    5 * Math.exp(0.01) + 5 * Math.exp(-0.02) + 105 * Math.exp(-0.09),
  );
  close(
    result.shockedValue,
    5 * Math.exp(-0.02) + 5 * Math.exp(-0.06) + 105 * Math.exp(-0.12),
  );
});

test("DV01 equals the exact base-curve loss on a parallel 1 bp rise", () => {
  const initial = [-1, 0, 0.25, 2, 3, 4.5];
  const positions = [bond(2, 0), bond(10, 4)];
  const unchanged = calculateRisk(positions, tenors, initial, initial);
  const bumped = calculateRisk(
    positions,
    tenors,
    initial,
    initial.map((rate) => rate + 0.01),
  );
  close(unchanged.dv01, -bumped.delta);
  assert.ok(unchanged.dv01 > 0);
  assert.equal(unchanged.delta, 0);
  assert.equal(unchanged.pct, 0);
});

test("empty portfolios and zero nominal contribute zero", () => {
  for (const positions of [[], [bond(2, 5, 0)]]) {
    const result = calculateRisk(positions, tenors, flat(2), flat(4));
    for (const field of [
      "currentValue",
      "shockedValue",
      "delta",
      "pct",
      "dv01",
    ]) {
      assert.equal(result[field], 0);
    }
  }
});

test("malformed curves and positions raise errors", () => {
  for (const args of [
    [[bond(3)], [1, 3], [1, 3], [2]],
    [[bond(3)], [1, 1], [1, 3], [2, 3]],
    [[bond(3)], [2, 3], [1, 3], [2, 3]],
    [[bond(3)], [1, 3], [NaN, 3], [2, 3]],
    [[bond(11)], tenors, flat(2), flat(4)],
    [[bond(2.5)], tenors, flat(2), flat(4)],
    [[bond(2, 3, -1)], tenors, flat(2), flat(4)],
    [[bond(2, Infinity)], tenors, flat(2), flat(4)],
    [[null], tenors, flat(2), flat(4)],
  ]) {
    assert.throws(() => calculateRisk(...args));
  }
});
