function validateCurves(tenors, baseRates, shockedRates) {
  if (
    ![tenors, baseRates, shockedRates].every(Array.isArray) ||
    !tenors.length ||
    tenors.length !== baseRates.length ||
    tenors.length !== shockedRates.length
  ) {
    throw new RangeError(
      "Supply one base rate and one shocked rate per tenor.",
    );
  }
  for (let i = 0; i < tenors.length; i++) {
    if (
      !Number.isFinite(tenors[i]) ||
      tenors[i] <= 0 ||
      (i > 0 && tenors[i] <= tenors[i - 1])
    ) {
      throw new RangeError("Tenors must be positive and strictly increasing.");
    }
    if (!Number.isFinite(baseRates[i]) || !Number.isFinite(shockedRates[i])) {
      throw new TypeError(
        "Spot rates must be finite numbers expressed as percentages.",
      );
    }
  }
}

function spotRate(year, tenors, rates) {
  const right = tenors.findIndex((tenor) => tenor >= year);
  if (tenors[right] === year) return rates[right];
  const left = right - 1;
  const fraction = (year - tenors[left]) / (tenors[right] - tenors[left]);
  return rates[left] + fraction * (rates[right] - rates[left]);
}

function valueBond(position, tenors, rates, shiftInPercent = 0) {
  const { years, nominal, coupon } = position;
  const annualCoupon = (nominal * coupon) / 100;
  let value = 0;
  for (let year = 1; year <= years; year++) {
    const payment = annualCoupon + (year === years ? nominal : 0);
    const rate = (spotRate(year, tenors, rates) + shiftInPercent) / 100;
    value += payment * Math.exp(-rate * year);
  }
  if (!Number.isFinite(value))
    throw new RangeError("Bond value exceeds the numeric range.");
  return value;
}

/**
 * Price hypothetical fixed-rate bonds just after a coupon date. Both curves
 * discount the same remaining annual cash flows. Rates and coupons are in %.
 * pct is the signed change as a percentage; dv01 is the loss on a +1bp shift.
 */
export function calculateRisk(positions, tenors, baseRates, shockedRates) {
  if (!Array.isArray(positions))
    throw new TypeError("Positions must be an array.");
  validateCurves(tenors, baseRates, shockedRates);
  let currentValue = 0;
  let shockedValue = 0;
  let dv01 = 0;
  const rows = positions.map((position) => {
    const { name, years, nominal, coupon } = position ?? {};
    if (typeof name !== "string" || !name.trim())
      throw new TypeError("Each bond needs a name.");
    if (
      !Number.isInteger(years) ||
      years < 1 ||
      tenors[0] > 1 ||
      years > tenors.at(-1)
    ) {
      throw new RangeError(
        "Annual cash flows must fall within the supplied curve.",
      );
    }
    if (
      !Number.isFinite(nominal) ||
      nominal < 0 ||
      !Number.isFinite(coupon) ||
      coupon < 0
    ) {
      throw new RangeError(
        "Nominal and coupon must be finite, nonnegative numbers.",
      );
    }
    const base = valueBond(position, tenors, baseRates);
    const after = valueBond(position, tenors, shockedRates);
    currentValue += base;
    shockedValue += after;
    dv01 += base - valueBond(position, tenors, baseRates, 0.01);
    return { name, years, base, after, delta: after - base, nominal, coupon };
  });
  const delta = shockedValue - currentValue;
  return {
    currentValue,
    shockedValue,
    delta,
    pct: currentValue === 0 ? 0 : (delta / currentValue) * 100,
    dv01,
    rows,
  };
}
