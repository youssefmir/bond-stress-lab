import { compareAllocations } from "./comparison.mjs";

const money = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
});
const signed = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  signDisplay: "exceptZero",
});

export function mountValidation(root) {
  root.innerHTML = `
    <div class="allocation-workbench">
      <div class="allocation-grid">
        <section class="allocation-ticket" aria-labelledby="ticket-title">
          <header><h2 id="ticket-title">Saisie du transfert</h2><span class="allocation-kind">Valeur de marché · EUR</span></header>
          <form id="allocation-form">
            <label for="allocation-sell">Ligne à vendre</label>
            <select id="allocation-sell" name="seller" required></select>
            <small id="allocation-available"></small>
            <label for="allocation-buy">Ligne à acheter</label>
            <select id="allocation-buy" name="buyer" required></select>
            <label for="allocation-amount">Valeur à transférer (€)</label>
            <input id="allocation-amount" name="amount" required type="number" step="0.01" min="0.01" autocomplete="off" inputmode="decimal">
            <div class="allocation-notice">Le produit de la vente est intégralement réinvesti dans la ligne achetée, au prix de la courbe de référence.</div>
            <button id="allocation-submit" type="submit">Valider le transfert simulé</button>
          </form>
        </section>
        <section class="allocation-review" aria-labelledby="review-title">
          <header><h2 id="review-title">Contrôle avant validation</h2><span id="allocation-phase" class="allocation-kind"></span></header>
          <p id="allocation-basis"></p>
          <p id="allocation-error" role="status" hidden></p>
          <div id="allocation-impact" hidden>
            <div class="allocation-callout"><span>Écart de résultat sous le choc</span><strong id="allocation-impact-value"></strong><small>Variante B moins portefeuille A</small></div>
            <table aria-label="Mesures comparées du transfert">
              <thead><tr><th scope="col">Contrôle</th><th scope="col">Avant · A</th><th scope="col">Après · B</th></tr></thead><tbody id="allocation-checks"></tbody>
            </table>
          </div>
          <div id="allocation-done" role="status" hidden><strong>Transfert validé dans la simulation</strong><p id="allocation-receipt"></p><a href="#comparer">Voir la comparaison A/B</a></div>
        </section>
      </div>
    </div>`;
  const el = (id) => root.querySelector("#allocation-" + id);
  const sell = el("sell"),
    buy = el("buy"),
    amount = el("amount");
  let model, draft, signature;

  function invalidate(message) {
    draft = null;
    el("submit").disabled = true;
    el("impact").hidden = true;
    el("error").hidden = false;
    el("error").textContent = message;
    el("phase").textContent = "À compléter";
  }

  function render() {
    el("done").hidden = true;
    el("available").textContent = "";
    if (!model) {
      el("basis").textContent = "";
      invalidate("Chargement du portefeuille…");
      return;
    }
    el("basis").textContent = model.portfolioName + " · " + model.scenarioLabel;
    if (model.positions.length < 2) {
      invalidate("Deux obligations sont nécessaires pour saisir un transfert.");
      return;
    }
    const fromIndex = Number(sell.value),
      toIndex = Number(buy.value);
    el("available").textContent =
      "Valeur disponible à la vente · " +
      money.format(model.risk.rows[fromIndex].base);
    if (!amount.validity.valid || !Number.isFinite(amount.valueAsNumber)) {
      invalidate("Saisissez une valeur positive en euros, au centime près.");
      return;
    }
    const transfer = { fromIndex, toIndex, amount: amount.valueAsNumber };
    try {
      const result = compareAllocations({
        positions: model.positions,
        tenors: model.book.tenors,
        baseRates: model.base.rates,
        shockedRates: model.after,
        targetLoss: model.target,
        ...transfer,
      });
      draft = transfer;
      const { before, after, improvement } = result;
      const gain = el("impact-value");
      gain.textContent = signed.format(improvement);
      gain.className =
        Math.abs(improvement) < 0.005
          ? ""
          : improvement > 0
            ? "allocation-up"
            : "allocation-down";
      const checks = el("checks");
      checks.replaceChildren();
      for (const [measure, initial, proposed, fmt] of [
        ["Capital initial", before.currentValue, after.currentValue, money],
        ["Résultat sous le choc", before.delta, after.delta, signed],
        ["Perte pour +1 pb", before.dv01, after.dv01, money],
        [
          "Valeur de la ligne vendue",
          before.rows[fromIndex].base,
          after.rows[fromIndex].base,
          money,
        ],
        [
          "Valeur de la ligne achetée",
          before.rows[toIndex].base,
          after.rows[toIndex].base,
          money,
        ],
      ]) {
        const row = checks.insertRow();
        const heading = document.createElement("th");
        heading.scope = "row";
        heading.textContent = measure;
        row.append(heading);
        row.insertCell().textContent = fmt.format(initial);
        row.insertCell().textContent = fmt.format(proposed);
      }
      el("error").hidden = true;
      el("impact").hidden = false;
      el("phase").textContent = "Prêt à valider";
      el("submit").disabled = false;
    } catch (error) {
      invalidate(error.message);
    }
  }

  el("form").addEventListener("input", render);
  el("form").addEventListener("submit", (event) => {
    event.preventDefault();
    render();
    if (!draft) return;
    const submitted = { ...draft };
    document.dispatchEvent(
      new CustomEvent("desk:apply-transfer", { detail: submitted }),
    );
    el("done").hidden = false;
    el("phase").textContent = "Validé";
    el("receipt").textContent =
      money.format(submitted.amount) +
      " de " +
      model.positions[submitted.fromIndex].name +
      " vers " +
      model.positions[submitted.toIndex].name +
      ".";
    el("submit").disabled = true;
  });
  render();

  return {
    update(next) {
      model = next;
      const nextSignature = JSON.stringify([
        next.portfolioId,
        next.positions.map((row) => [row.name, row.years, row.coupon]),
      ]);
      if (signature !== nextSignature) {
        signature = nextSignature;
        for (const select of [sell, buy]) {
          select.replaceChildren(
            ...next.positions.map(
              (row, index) => new Option(row.name, String(index)),
            ),
          );
        }
        sell.value = String(
          next.transfer?.fromIndex ?? Math.max(0, next.positions.length - 1),
        );
        buy.value = String(next.transfer?.toIndex ?? 0);
        const available = next.risk.rows[Number(sell.value)]?.base ?? 0;
        amount.value =
          next.transfer?.amount ?? Math.min(10000, Math.floor(available));
      }
      sell.disabled =
        buy.disabled =
        amount.disabled =
          next.positions.length < 2;
      render();
    },
  };
}
