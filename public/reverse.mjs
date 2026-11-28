import { calculateRisk } from "./risk.mjs";

/**
 * Find the smallest parallel upward shift that loses targetLoss in currency
 * units. Nonnegative cash flows make the loss monotone as the curve rises.
 */
export function solveLossTarget(
  positions,
  tenors,
  baseRates,
  targetLoss,
  maxBp = 1000,
) {
  if (
    !Number.isFinite(targetLoss) ||
    targetLoss < 0 ||
    !Number.isFinite(maxBp) ||
    maxBp < 0
  ) {
    throw new RangeError(
      "Target loss and maximum shift must be finite and nonnegative.",
    );
  }

  function lossAt(shiftBp) {
    const shifted = baseRates.map((rate) => rate + shiftBp / 100);
    return -calculateRisk(positions, tenors, baseRates, shifted).delta;
  }

  // Pricing the upper bound also validates the portfolio and curve.
  const maximumLoss = lossAt(maxBp);
  if (targetLoss === 0) return { reachable: true, shiftBp: 0 };
  if (targetLoss >= maximumLoss)
    return { reachable: targetLoss === maximumLoss, shiftBp: maxBp };

  let lower = 0;
  let upper = maxBp;
  while (upper - lower > 0.0001) {
    const middle = lower + (upper - lower) / 2;
    if (middle === lower || middle === upper) break;
    if (lossAt(middle) >= targetLoss) upper = middle;
    else lower = middle;
  }
  return { reachable: true, shiftBp: upper };
}
