# Bond Stress Lab

[Open the live demo](https://bond-stress-lab.vercel.app) · [Guide d’entretien en français](docs/entretien.md)

How far would euro interest rates have to rise for a bond portfolio to lose €5,000? Bond Stress Lab answers that question by repricing each future payment. The French-language demo also shows which holding contributes most to the loss and how the answer changes when you edit the portfolio.

![Bond Stress Lab showing the effect of a parallel rate shock](docs/demo.png)

## Try a scenario

The example portfolio holds €100,000 in face value across three fictional bonds. The figures below use the bundled European Central Bank (ECB) curve for 26 November 2026.

| Maturity | Annual coupon | Face value | Value change at +100 bp |
| --- | ---: | ---: | ---: |
| 2 years | 2.0% | €40,000 | −€768.11 |
| 5 years | 3.0% | €35,000 | −€1,603.80 |
| 10 years | 3.5% | €25,000 | −€2,082.74 |

1. Select **Choc parallèle** and set the shift to +100 basis points (one percentage point). The portfolio moves from €99,369.39 to €94,914.74. The 10-year bond accounts for about 47% of the €4,454.65 loss despite holding only 25% of the face value.
2. Select **Seuil de perte** and enter €5,000. The solver finds a parallel rise of **112.70 bp**. Choose **Modifier**, reduce the 10-year face value, then repeat to see how much further rates would have to rise.
3. Select **Rejouer 2022** with the original positions. Moving from the 3 January to the 30 December ECB curve produces a €15,076.77 loss. This isolates the change in rates by holding the remaining payments and maturities fixed at both dates.

## Method and limits

Each bond pays one coupon per year and repays its face value at maturity. Valuation takes place immediately after a coupon payment. For a cash flow due in year `t`, the engine multiplies it by `exp(−r × t)`, where `r` is the continuously compounded annual spot rate expressed as a decimal. It linearly interpolates between the six published tenors (1, 2, 3, 5, 7 and 10 years).

DV01 measures the euro loss from a one-basis-point parallel rise. The reverse solver uses bisection on a range of 0–1,000 bp and reports when a target exceeds that range. The model assumes full payment and excludes credit spreads, transaction costs and liquidity effects. Scenarios measure sensitivity and have no assigned probability.

The local assistant classifies French questions by similarity to labelled examples and selects an explanation populated with the current calculation. Ambiguous phrasing can select the wrong topic or trigger an abstention. An explicit request such as **« Quel choc ferait perdre 5 000 € ? »** runs a new calculation through a small French command grammar. The classifier handles explanations, and all amounts come from the pricing engine. Questions stay in the browser.

## Run locally

Use Node.js 22 or later. The project has no third-party runtime dependencies.

```sh
npm start
```

Open [localhost on port 4173](http://localhost:4173). Run `npm test` for the automated checks. To update the bundled observations, run `npm run data:refresh` with internet access.

Vercel serves the frontend from `public/` and runs `api/curves.js` for on-demand refreshes. The endpoint selects the most recent date common to all six tenors. Each bundled snapshot in `public/data/curves.json` includes a dated ECB query for reproducing it. [ECB euro area yield curves](https://www.ecb.europa.eu/stats/financial_markets_and_interest_rates/euro_area_yield_curves/html/index.en.html)
