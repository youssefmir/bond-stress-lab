import assert from "node:assert/strict";
import test from "node:test";
import { solveLossTarget } from "../public/reverse.mjs";
import { calculateRisk } from "../public/risk.mjs";

const tenors = [1, 3, 5];
const rates = [-0.5, 1, 2];
const positions = [
  { name: "Short", years: 2, coupon: 1, nominal: 2000 },
  { name: "Long", years: 5, coupon: 3, nominal: 5000 },
];

function lossAt(bp) {
  return -calculateRisk(
    positions,
    tenors,
    rates,
    rates.map((rate) => rate + bp / 100),
  ).delta;
}

test("reverse pricing recovers a known parallel shock to 0.0001 bp", () => {
  const target = lossAt(63.12345);
  const result = solveLossTarget(positions, tenors, rates, target);
  assert.equal(result.reachable, true);
  assert.ok(Math.abs(result.shiftBp - 63.12345) <= 0.0001);
  assert.ok(lossAt(result.shiftBp) >= target);
});

test("the zero-coupon result agrees with an independent closed form", () => {
  const zero = [{ name: "Zero", years: 5, coupon: 0, nominal: 1000 }];
  const expected = -(10000 / 5) * Math.log1p(-0.05);
  const result = solveLossTarget(zero, tenors, [0, 0, 0], 50);
  assert.equal(result.reachable, true);
  assert.ok(Math.abs(result.shiftBp - expected) <= 0.0001);
});

test("distinguishes hitting the cap from missing the target at the cap", () => {
  const cap = 40;
  const atCap = lossAt(cap);
  assert.deepEqual(solveLossTarget(positions, tenors, rates, atCap, cap), {
    reachable: true,
    shiftBp: cap,
  });
  assert.deepEqual(solveLossTarget(positions, tenors, rates, atCap + 1, cap), {
    reachable: false,
    shiftBp: cap,
  });
});

test("handles zero target, zero cap and an empty portfolio", () => {
  assert.deepEqual(solveLossTarget(positions, tenors, rates, 0, 0), {
    reachable: true,
    shiftBp: 0,
  });
  assert.deepEqual(solveLossTarget(positions, tenors, rates, 1, 0), {
    reachable: false,
    shiftBp: 0,
  });
  assert.deepEqual(solveLossTarget([], tenors, rates, 1), {
    reachable: false,
    shiftBp: 1000,
  });
});

test("rejects invalid loss, cap and curve inputs", () => {
  for (const invalid of [-1, Infinity, NaN, "50"]) {
    assert.throws(
      () => solveLossTarget(positions, tenors, rates, invalid),
      RangeError,
    );
    assert.throws(
      () => solveLossTarget(positions, tenors, rates, 50, invalid),
      RangeError,
    );
  }
  assert.throws(() => solveLossTarget(positions, tenors, [], 0), RangeError);
});
