# Présenter Bond Stress Lab en entretien

Un gérant veut réduire sa sensibilité aux taux en gardant tout son capital investi. Il envisage de vendre 10 000 € d’une obligation à dix ans et de les replacer sur une obligation à deux ans. L’analyste doit quantifier ce qui change, expliquer quelle ligne porte encore le risque et permettre à un collègue de vérifier le calcul. C’est le problème que tu peux faire vivre au recruteur. [Ouvrir le cas d’entretien](https://bond-stress-lab.vercel.app/?cas=entretien#comparer)

## Une démonstration de 90 secondes

| Temps | Ce que tu fais à l’écran | Ce que tu peux dire |
| --- | --- | --- |
| 0–20 s | Ouvre **Comparaison à capital égal**. Montre les colonnes A et B et leur valeur initiale. | « Les deux allocations valent 99 369,39 € sur la courbe BCE du 26 novembre 2026. B vend pour 10 000 € de valeur de marché du dix ans et réinvestit cette somme dans le deux ans. » |
| 20–45 s | Montre la perte sous +100 points de base, puis ouvre **Voir les montants et l’impact par obligation**. | « A perd 4 454,65 € et B perd 3 829,09 €. Le titre à dix ans explique près de 47 % de la perte de A. Après transfert, le cinq ans contribue le plus. » |
| 45–65 s | Montre le **Seuil de perte (€)** de 5 000 € et la hausse correspondante pour chaque allocation. | « Il faut une hausse parallèle de 112,70 points de base pour atteindre cette perte avec A, contre 131,74 avec B. Cela mesure une sensibilité. Aucune probabilité n’est associée à ces chocs. » |
| 65–90 s | Clique sur **Exporter le scénario**, ramène le transfert à zéro, puis utilise **Ouvrir un fichier** pour recharger le JSON. | « À transfert nul, les deux colonnes coïncident. Le fichier sauvegarde les courbes datées, les positions et les hypothèses. En le rouvrant, je retrouve le résultat du cas initial. » |

## Questions à préparer

**Pourquoi conserver la valeur de marché initiale ?** Retirer simplement 10 000 € ferait baisser l’exposition totale. Réinvestir le produit de la vente laisse la même somme investie et permet d’attribuer l’écart simulé au changement de composition. Il faut utiliser le prix de chaque ligne pour convertir les euros transférés en nominal.

**Pourquoi le dix ans est-il plus sensible ?** Une grande partie de ses paiements arrive plus tard. Une variation du taux d’actualisation affecte ces flux sur davantage d’années. Dans l’exemple, le transfert réduit la perte sous +100 pb de **625,55 €**, calculée avant arrondi des deux colonnes. Si les taux baissent, la même réallocation peut aussi réduire le gain. La comparaison répond à une question de risque précise.

**Comment savoir que le résultat est juste ?** Le moteur valorise chaque coupon et le remboursement final aux taux de la courbe BCE. Les tests vérifient notamment la conservation du capital, les contributions par titre, la vente complète d’une ligne et le cas où un seuil est impossible à atteindre. À la racine du dépôt, lance `python3 scripts/verify-example.py`. Ce contre-calcul indépendant lit les taux figés, recalcule les deux valorisations et vérifie les pertes, la DV01 et les chocs seuils. Tu peux le montrer en entretien sans connexion réseau. [Script Python](../scripts/verify-example.py) · [Tests du comparateur](../test/comparison.test.mjs) · [Méthodologie de la BCE](https://www.ecb.europa.eu/stats/financial_markets_and_interest_rates/euro_area_yield_curves/html/index.en.html)

**Quel défaut de l’assistant a changé sa conception ?** Dans la première version, « Si les taux remontent d’un demi-point, je perds combien ? » pouvait reprendre le choc de +100 pb déjà affiché. Essaie cette phrase sur le cas d’entretien. Elle applique désormais +50 pb et donne une perte de **2 263,53 €** pour A. Puis demande « Le crédit explique-t-il la perte ? ». Le modèle doit préciser que le risque de crédit est hors de son périmètre. La grammaire reconnaît les commandes, le classifieur local oriente les explications, et le moteur financier produit les chiffres.

**Quelles limites signalerais-tu à un gérant ?** Les titres sont fictifs, les coupons sont annuels et le transfert autorise des fractions de nominal. Le scénario suppose le paiement intégral, sans frais de transaction. Le rejeu de 2022 conserve les mêmes flux futurs aux deux dates et mesure le changement de courbe. Un rendement effectivement réalisé sur l’année demanderait aussi de suivre les coupons encaissés et le temps écoulé.

**Quel lien avec Aladdin ?** BlackRock décrit l’analyse de scénarios par titre et la simulation de changements de positions comme des usages de sa plateforme. Bond Stress Lab donne un exemple indépendant et vérifiable de ces deux tâches. Pour un entretien quantitatif, approfondis la valorisation et le contre-calcul. Pour un poste d’ingénierie, montre le test qui empêche de vendre plus que la valeur disponible. Pour un entretien produit, fais reformuler la décision par le recruteur après la démonstration. [Aladdin Risk](https://www.blackrock.com/aladdin/platforms/products/aladdin-risk) · [Outils des gérants](https://www.blackrock.com/aladdin/benefits/portfolio-managers)

## Ligne de CV

**Bond Stress Lab** — Simulateur de risque de taux sur courbes BCE. Comparaison d’allocations obligataires à capital égal, calcul du choc correspondant à un seuil de perte et export de scénarios reproductibles. [Démo](https://bond-stress-lab.vercel.app/?cas=entretien#comparer) · [GitHub](https://github.com/youssefmir/bond-stress-lab)
