import assert from "node:assert/strict";
import test from "node:test";
import { compareAllocations } from "../public/comparison.mjs";
import { calculateRisk } from "../public/risk.mjs";

// Pinned independently of a future data refresh. ECB AAA EUR spot curve, 2026-11-26.
const tenors = [1, 2, 3, 5, 7, 10];
const baseRates = [
  2.9669105619, 3.0307478957, 3.0237120903, 3.0528445422, 3.1447583496,
  3.3053343107,
];
const positions = Object.freeze([
  Object.freeze({ name: "Court", years: 2, coupon: 2, nominal: 40000 }),
  Object.freeze({ name: "Intermédiaire", years: 5, coupon: 3, nominal: 35000 }),
  Object.freeze({ name: "Long", years: 10, coupon: 3.5, nominal: 25000 }),
]);
const input = {
  positions,
  tenors,
  baseRates,
  shockedRates: baseRates.map((rate) => rate + 1),
  fromIndex: 2,
  toIndex: 0,
  amount: 10000,
};

function close(actual, expected, tolerance = 1e-8) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${actual} vs ${expected}`,
  );
}

test("€10,000 market-value transfer reproduces the independent ECB audit at equal initial capital", () => {
  const { before, after, afterPositions, improvement, amount } =
    compareAllocations(input);
  close(before.currentValue, 99369.3874779078);
  close(after.currentValue, before.currentValue);
  close(after.rows[0].base - before.rows[0].base, amount);
  close(before.rows[2].base - after.rows[2].base, amount);
  assert.deepEqual(after.rows[1], before.rows[1]);
  assert.notEqual(afterPositions[0].nominal - positions[0].nominal, amount);
  close(before.delta, -4454.64621631846);
  close(after.delta, -3829.09291388398);
  close(improvement, 625.553302434485);
  close(before.dv01, 45.999384361657);
  close(after.dv01, 39.374075348596);
  assert.equal(before.driver.name, "Long");
  assert.equal(after.driver.name, "Intermédiaire");
  assert.equal(before.threshold.reachable, true);
  assert.equal(after.threshold.reachable, true);
  close(before.threshold.shiftBp, 112.700068057363, 0.0001);
  close(after.threshold.shiftBp, 131.73655830818, 0.0001);
});

test("can liquidate a line and invest the proceeds in a zero-nominal line under a shaped shock", () => {
  const held = positions.map((position, i) => ({
    ...position,
    nominal: i === 0 ? 0 : position.nominal,
  }));
  const twist = baseRates.map((rate, i) => rate + (i < 3 ? -0.75 : 0.35));
  const before = calculateRisk(held, tenors, baseRates, twist);
  const result = compareAllocations({
    ...input,
    positions: held,
    shockedRates: twist,
    amount: before.rows[2].base,
    targetLoss: 90000,
  });
  assert.equal(result.afterPositions[2].nominal, 0);
  assert.ok(result.afterPositions[0].nominal > 0);
  close(result.after.rows[0].base, before.rows[2].base);
  close(result.after.currentValue, result.before.currentValue);
  close(
    result.after.delta,
    calculateRisk(result.afterPositions, tenors, baseRates, twist).delta,
  );
  assert.equal(result.before.threshold.reachable, false);
  assert.equal(result.after.threshold.reachable, false);
});

test("zero transfer returns two independent equivalent allocations, including an empty portfolio", () => {
  const neutral = compareAllocations({
    ...input,
    amount: 0,
    shockedRates: baseRates,
    targetLoss: 0,
  });
  assert.deepEqual(neutral.before, neutral.after);
  assert.deepEqual(neutral.afterPositions, positions);
  assert.notEqual(neutral.afterPositions[0], positions[0]);
  assert.equal(neutral.improvement, 0);
  assert.equal(neutral.after.driver, null);
  assert.deepEqual(neutral.after.threshold, { reachable: true, shiftBp: 0 });

  for (const empty of [[], positions.map((row) => ({ ...row, nominal: 0 }))]) {
    const result = compareAllocations({
      ...input,
      positions: empty,
      amount: 0,
    });
    assert.equal(result.after.currentValue, 0);
    assert.deepEqual(result.after.threshold, {
      reachable: false,
      shiftBp: 1000,
    });
    assert.equal(result.after.driver, null);
    assert.throws(
      () => compareAllocations({ ...input, positions: empty, amount: 1 }),
      RangeError,
    );
  }
});

test("rejects overselling, invalid amounts, mistaken instruments and invalid threshold", () => {
  const max = calculateRisk(positions, tenors, baseRates, baseRates).rows[2]
    .base;
  for (const amount of [max + 0.0001, -1, NaN, Infinity, "100"]) {
    assert.throws(() => compareAllocations({ ...input, amount }), RangeError);
  }
  for (const [fromIndex, toIndex] of [
    [-1, 1],
    [1, 3],
    [0, 0],
    [1.2, 2],
    [undefined, 1],
    ["0", 2],
  ]) {
    assert.throws(
      () => compareAllocations({ ...input, fromIndex, toIndex }),
      RangeError,
    );
  }
  assert.throws(
    () => compareAllocations({ ...input, targetLoss: -5 }),
    RangeError,
  );
});

test("a shift down compares gains and a reversed allocation can reduce scenario P&L", () => {
  const gains = compareAllocations({
    ...input,
    shockedRates: baseRates.map((rate) => rate - 1),
  });
  assert.ok(gains.before.delta > 0 && gains.after.delta > 0);
  assert.ok(gains.improvement < 0);
  close(gains.after.currentValue, gains.before.currentValue);
  close(
    gains.after.rows.reduce((sum, row) => sum + row.delta, 0),
    gains.after.delta,
  );
});
