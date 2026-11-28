"""Independently reprice the frozen French interview example with Python 3."""

from bisect import bisect_left
from decimal import Decimal as D, getcontext
import json
from pathlib import Path

getcontext().prec = 40
example = Path(__file__).resolve().parents[1] / "public/data/cas-entretien.json"
case = json.loads(example.read_text(encoding="utf-8"), parse_float=D)
inputs = case["inputs"]
stored = case["result"]
tenors = inputs["book"]["tenors"]
snapshot = max(inputs["book"]["snapshots"], key=lambda observation: observation["date"])
assert snapshot["date"] == stored["baseDate"] == "2026-11-26"
assert inputs["mode"] == "parallel" and inputs["shift"] == 100


def discounted_unit_payments(bond):
    """Base-curve PV of each year's payment on EUR 1 nominal."""
    payments = []
    rates = snapshot["rates"]
    for year in range(1, bond["years"] + 1):
        hi = bisect_left(tenors, year)
        rate = rates[hi]
        if year != tenors[hi]:
            weight = D(year - tenors[hi - 1]) / (tenors[hi] - tenors[hi - 1])
            rate = rates[hi - 1] + weight * (rates[hi] - rates[hi - 1])
        payment = D(bond["coupon"]) / 100
        if year == bond["years"]:
            payment += 1
        payments.append(payment * (-rate * year / 100).exp())
    return payments


units = [discounted_unit_payments(bond) for bond in inputs["positions"]]
original = [D(bond["nominal"]) for bond in inputs["positions"]]
proposed = original.copy()
trade = inputs["transfer"]
for index, proceeds in [(trade["fromIndex"], -trade["amount"]), (trade["toIndex"], trade["amount"])]:
    proposed[index] += D(proceeds) / sum(units[index])


def present_value(nominals, shock_bp):
    # A parallel shift adds the same rate to every future payment's discount rate.
    pv = D(0)
    for nominal, payments in zip(nominals, units):
        for year, base_pv in enumerate(payments, start=1):
            pv += nominal * base_pv * (-D(shock_bp) * year / 10000).exp()
    return pv


def loss_threshold(nominals, base_pv):
    low, high = D(0), D(1000)
    assert base_pv - present_value(nominals, high) >= inputs["target"]
    for _ in range(50):
        middle = (low + high) / 2
        if base_pv - present_value(nominals, middle) >= inputs["target"]:
            high = middle
        else:
            low = middle
    return high


comparison = stored["comparison"]
cases = [
    ("A", original, stored["portfolio"], comparison["originalThreshold"]),
    ("B", proposed, comparison["proposed"], comparison["proposedThreshold"]),
]
pnl = []
print("Portfolio | Initial EUR | Stressed EUR | P&L EUR | DV01 EUR | Loss threshold (bp)")
for label, nominals, saved, threshold in cases:
    initial = present_value(nominals, 0)
    stressed = present_value(nominals, inputs["shift"])
    change = stressed - initial
    dv01 = initial - present_value(nominals, 1)
    trigger = loss_threshold(nominals, initial)
    for key, value in [("initialEUR", initial), ("stressedEUR", stressed),
                       ("changeEUR", change), ("dv01EUR", dv01)]:
        assert round(value, 2) == saved[key], (label, key, value, saved[key])
    assert threshold["reachable"] and round(trigger, 2) == threshold["shiftBp"], (label, trigger)
    pnl.append(change)
    print(f"{label} | {initial:.2f} | {stressed:.2f} | {change:+.2f} | {dv01:.2f} | {trigger:.2f}")

assert abs(present_value(original, 0) - present_value(proposed, 0)) < D("1e-25")
improvement = pnl[1] - pnl[0]
assert round(improvement, 2) == D("625.55"), improvement
print(f"P&L change at equal starting value: {improvement:+.2f} EUR")
