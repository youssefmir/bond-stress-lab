import { compareAllocations } from "./comparison.mjs";

const el = (id) => document.getElementById(id);
const euro = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
});
const signedEuro = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  signDisplay: "exceptZero",
});
const bp = new Intl.NumberFormat("fr-FR", {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
});

export function setTransferFields(positions, transfer) {
  for (const id of ["sell-bond", "buy-bond"]) {
    const select = el(id);
    select.replaceChildren();
    if (id === "sell-bond") select.add(new Option("Aucun transfert", "-1"));
    positions.forEach((row, idx) =>
      select.add(new Option(row.name, String(idx))),
    );
  }
  el("sell-bond").value = transfer?.fromIndex ?? -1;
  el("sell-bond").disabled = positions.length < 2;
  el("buy-bond").value = transfer?.toIndex ?? 0;
  el("transfer-amount").value = transfer?.amount ?? 0;
}

export function readTransfer() {
  const fromIndex = Number(el("sell-bond").value);
  if (fromIndex < 0) return null;
  if (!el("transfer-amount").checkValidity()) {
    throw new Error("Saisissez un montant de transfert valide en euros.");
  }
  return {
    fromIndex,
    toIndex: Number(el("buy-bond").value),
    amount: el("transfer-amount").valueAsNumber,
  };
}

function tableRow(body, label, values) {
  const row = body.insertRow();
  const heading = document.createElement("th");
  heading.scope = "row";
  heading.textContent = label;
  row.append(heading);
  for (const value of values) row.insertCell().textContent = value;
}

function thresholdText(result) {
  return result.reachable ? bp.format(result.shiftBp) + " pb" : "> 1 000 pb";
}

export function updateComparison(
  { positions, tenors, baseRates, shockedRates, targetLoss },
  basis,
) {
  const inactive = Number(el("sell-bond").value) < 0;
  el("buy-bond").disabled = inactive;
  el("transfer-amount").disabled = inactive;
  el("compare-error").hidden = true;
  el("compare-result").hidden = true;
  el("save-scenario").disabled = false;
  try {
    if (!el("compare-target").checkValidity())
      throw new Error(
        "Saisissez un seuil de perte compris entre 0 et 1 milliard d’euros, au centime près.",
      );
    const transfer = readTransfer();
    if (!transfer) {
      el("compare-error").textContent =
        positions.length < 2
          ? "Deux obligations sont nécessaires pour comparer une réallocation."
          : "Sélectionnez une obligation à vendre pour comparer les allocations.";
      el("compare-error").hidden = false;
      return null;
    }
    const comparison = compareAllocations({
      positions,
      tenors,
      baseRates,
      shockedRates,
      targetLoss,
      ...transfer,
    });
    const { before, after, improvement } = comparison;
    const body = el("compare-table-body");
    body.replaceChildren();
    tableRow(body, "Valeur de départ", [
      euro.format(before.currentValue),
      euro.format(after.currentValue),
    ]);
    tableRow(body, "Variation sous le choc", [
      signedEuro.format(before.delta),
      signedEuro.format(after.delta),
    ]);
    tableRow(body, "Perte pour +1 pb", [
      euro.format(before.dv01),
      euro.format(after.dv01),
    ]);
    tableRow(body, "Choc pour perdre " + euro.format(targetLoss), [
      thresholdText(before.threshold),
      thresholdText(after.threshold),
    ]);
    const lines = el("compare-lines");
    lines.replaceChildren();
    before.rows.forEach((row, i) => {
      const other = after.rows[i];
      tableRow(lines, row.name, [
        euro.format(row.base),
        euro.format(other.base),
        signedEuro.format(row.delta),
        signedEuro.format(other.delta),
      ]);
    });
    el("trade-impact").textContent = signedEuro.format(improvement);
    const atPar = Math.abs(improvement) < 0.005;
    el("trade-detail").textContent = atPar
      ? "Les deux allocations ont le même impact au centime près."
      : improvement > 0
        ? "B conserve davantage de valeur après ce choc."
        : "A conserve davantage de valeur après ce choc.";
    el("trade-basis").textContent = basis;
    el("compare-result").hidden = false;
    return comparison;
  } catch (error) {
    el("save-scenario").disabled = true;
    el("compare-error").textContent = error.message;
    el("compare-error").hidden = false;
    return null;
  }
}

export function bindTransferFields(onChange) {
  for (const id of ["sell-bond", "buy-bond"]) {
    el(id).addEventListener("change", () => {
      const other = el(id === "sell-bond" ? "buy-bond" : "sell-bond");
      if (other.value === el(id).value && Number(other.value) >= 0) {
        const alternative = [...other.options].find(
          (option) =>
            Number(option.value) >= 0 && option.value !== el(id).value,
        );
        if (alternative) other.value = alternative.value;
      }
      onChange();
    });
  }
  el("transfer-amount").addEventListener("input", onChange);
}
