import { calculateRisk } from "./risk.mjs";
import { solveLossTarget } from "./reverse.mjs";

function describeAllocation(positions, risk, tenors, baseRates, targetLoss) {
  let driver = null;
  for (const row of risk.rows) {
    if (Math.abs(row.delta) > Math.abs(driver?.delta ?? 0)) driver = row;
  }
  return {
    ...risk,
    driver,
    threshold: solveLossTarget(positions, tenors, baseRates, targetLoss),
  };
}

/**
 * Compare two allocations after transferring `amount` EUR of market value
 * between existing lines, valued at the base curve. Nominals can be fractional.
 * Cash flows, base rates and the test scenario use calculateRisk's conventions.
 * Each threshold is a separate parallel-up stress from that same base curve.
 * The signed improvement is the change in simulated P&L (B minus A).
 * A driver is the largest absolute line P&L, with the first line breaking ties.
 */
export function compareAllocations({
  positions,
  tenors,
  baseRates,
  shockedRates,
  fromIndex,
  toIndex,
  amount,
  targetLoss = 5000,
}) {
  const initial = calculateRisk(positions, tenors, baseRates, shockedRates);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new RangeError("Indiquez un montant de transfert positif ou nul.");
  }
  if (positions.length > 0) {
    const validLines = [fromIndex, toIndex].every(
      (index) =>
        Number.isInteger(index) && index >= 0 && index < positions.length,
    );
    if (!validLines || fromIndex === toIndex) {
      throw new RangeError(
        "Choisissez deux lignes distinctes du portefeuille.",
      );
    }
  }
  const available = initial.rows[fromIndex]?.base ?? 0;
  if (amount > available) {
    throw new RangeError(
      "Le montant dépasse la valeur de marché de la ligne à vendre.",
    );
  }

  const afterPositions = positions.map((position) => ({ ...position }));
  if (amount > 0) {
    const seller = afterPositions[fromIndex];
    const buyer = afterPositions[toIndex];
    // Unit pricing also lets the user buy into a line with zero starting nominal.
    const unitPrice = calculateRisk(
      [{ ...buyer, nominal: 1 }],
      tenors,
      baseRates,
      baseRates,
    ).currentValue;
    if (unitPrice <= 0) {
      throw new RangeError("Le prix de la ligne à acheter doit être positif.");
    }
    seller.nominal *= (available - amount) / available;
    buyer.nominal += amount / unitPrice;
  }

  const revised = calculateRisk(
    afterPositions,
    tenors,
    baseRates,
    shockedRates,
  );
  return {
    before: describeAllocation(
      positions,
      initial,
      tenors,
      baseRates,
      targetLoss,
    ),
    after: describeAllocation(
      afterPositions,
      revised,
      tenors,
      baseRates,
      targetLoss,
    ),
    afterPositions,
    improvement: revised.delta - initial.delta,
    amount,
  };
}
