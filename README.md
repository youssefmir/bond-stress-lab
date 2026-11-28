# Bond Stress Lab

How much interest-rate risk would a portfolio manager remove by moving €10,000 from a ten-year bond into a two-year bond? Bond Stress Lab reprices both allocations with the same starting capital and market scenario. A risk analyst can trace the difference to each holding and export the calculation for a colleague to reproduce.

[Open the dashboard](https://bond-stress-lab.vercel.app/) · [Open the worked example](https://bond-stress-lab.vercel.app/?cas=entretien#comparer) · [Présenter le projet en entretien (français)](docs/entretien.md)

![The Bond Stress Lab dashboard showing interest-rate history, the maturity breakdown, a loss alert and the holdings table](docs/demo.png)

The French-language workspace opens on a ten-holding model portfolio. Select a position to inspect its cash flows and sensitivity. In **Validation**, preview a proposed transfer and confirm it to update the simulated allocation. The dashboard includes 41 dated ECB observations for the two- and ten-year rates between 1 October and 26 November 2026. The positions table offers sorting, maturity groups and filtered totals. Its options menu previews the empty, loading and error states. [Historical observations and source](public/data/desk-history.json)

## Reproduce the portfolio decision

The example uses the ECB’s euro-area AAA sovereign spot curve for **26 November 2026**. Portfolio A holds €40,000, €35,000 and €25,000 of face value at two, five and ten years, with annual coupons of 2%, 3% and 3.5%. Portfolio B sells €10,000 of the ten-year bond at its initial **market value** and reinvests the full proceeds in the two-year bond. Both allocations face the same increase of 100 basis points (one percentage point) at every maturity. [ECB yield curves and methodology](https://www.ecb.europa.eu/stats/financial_markets_and_interest_rates/euro_area_yield_curves/html/index.en.html)

| Measure | A · Original | B · After transfer |
| --- | ---: | ---: |
| Initial market value | €99,369.39 | €99,369.39 |
| Loss under +100 bp | €4,454.65 | €3,829.09 |
| Euro loss under +1 bp (DV01) | €46.00 | €39.37 |
| Parallel rise that causes a €5,000 loss | 112.70 bp | 131.74 bp |
| Largest contributor to the +100 bp loss | 10-year bond | 5-year bond |

The transfer reduces the simulated loss by **€625.55**. The engine takes the difference at full precision before displaying cents. A separate audit reproduced the reference values with an independent Python calculation and checked the observations against the ECB’s dated CSVs. You can verify both valuations, P&L, DV01 and the loss thresholds offline from the repo root with `python3 scripts/verify-example.py`. The script reads the frozen example and independently discounts the cash flows using Python’s decimal arithmetic. [Verification script](scripts/verify-example.py) · [Comparison tests](test/comparison.test.mjs)

Under **Comparaison à capital égal**, change **Valeur transférée (€)** to zero. Both portfolios coincide. Restore €10,000 and expand the line-by-line breakdown. Use **Exporter le scénario** to save the positions, transfer, dated curves and scenario in JSON. **Ouvrir un fichier** restores the analysis from those saved inputs and recalculates the results. An analyst can share the same market data even after new observations become available.

## What the assistant does

The French-language assistant runs locally. A supervised text classifier routes questions about the active calculation to explanations. A separate command grammar interprets supported scenario requests. Financial amounts come from the pricing engine.

- Ask **« Si les taux remontent d’un demi-point, je perds combien ? »**. On the reference portfolio, the +50 bp shock gives a loss of €2,263.53 for A.
- Ask **« Le crédit explique-t-il la perte ? »**. The assistant explains that the model only measures interest-rate effects. Credit spreads and default would require additional inputs.
- Ask **« Quel choc ferait perdre 5 000 € ? »** to solve for the parallel rise corresponding to that loss. **Actualiser les taux** separately requests the latest complete ECB observation across all six maturities.

## Scope and implementation

Each fictional bond pays annual fixed coupons and redeems at par. The engine discounts each payment by `exp(−r × t)`, using continuously compounded ECB spot rates and linear interpolation across the six maturities. Valuation is immediately after a coupon date. The reverse stress test uses bisection between 0 and +1,000 bp and reports unreachable targets. The 2022 replay applies two historical curve levels to identical remaining cash flows, holding maturities fixed. The comparison assumes fractional holdings, full payment and zero trading costs.

This independent educational project explores two workflows BlackRock describes publicly for Aladdin, scenario analysis by security and modelling a change in holdings. [Aladdin Risk](https://www.blackrock.com/aladdin/platforms/products/aladdin-risk) · [Portfolio managers](https://www.blackrock.com/aladdin/benefits/portfolio-managers)

## Run locally

Use Node.js 22 or later. There are no third-party runtime dependencies.

```sh
npm start
```

Open the [local worked example](http://localhost:4173/?cas=entretien#comparer). Run `npm test` for automated checks and `npm run data:refresh` to update bundled observations with internet access. Vercel serves the UI from `public/` and runs the on-demand ECB endpoint in `api/curves.js`.
