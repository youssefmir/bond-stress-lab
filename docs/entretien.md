# Présenter Bond Stress Lab en entretien

**Quelle hausse de taux ferait perdre 5 000 € à ce portefeuille ?** Ouvre « Seuil de perte » avec le portefeuille initial. Sur la courbe BCE du 26 novembre 2026, la réponse est d’environ 113 points de base. Chaque essai du solveur recalcule le prix des trois obligations avec une nouvelle courbe.

**Pourquoi la ligne la plus petite explique-t-elle la plus grosse perte ?** Sélectionne « Choc parallèle » et applique +100 points de base. L’obligation à dix ans représente 25 % du nominal et environ 47 % de la perte totale. Une grande partie de ses paiements arrive plus tard. La hausse du taux d’actualisation s’applique donc sur davantage d’années. Ouvre « Modifier », réduis uniquement cette position, puis montre comment le seuil de 5 000 € se déplace.

**Comment vérifier le calcul ?** Dans les tests, deux obligations de nominal 100 paient un coupon annuel de 3. Avec un rendement actuariel annuel de 3 %, elles valent chacune 100. À 4 %, celle à deux ans vaut 98,11 et celle à dix ans 91,89. Ce cas se vérifie à la main en divisant chaque paiement par 1,04 élevé au nombre d’années qui le sépare de la date de valorisation. Le test convertit ces rendements en taux continus pour le moteur.

**Quelle limite compte pour le rejeu de 2022 ?** Les deux courbes valorisent exactement les mêmes flux futurs. Une personne qui aurait réellement détenu ces titres pendant l’année aurait aussi encaissé des coupons et vu leur échéance se rapprocher. Le rejeu mesure uniquement l’effet du changement de courbe.

**À quoi sert l’IA ?** Tape « Quel choc ferait perdre 5 000 € ? », puis « Quelle ligne explique le plus la perte ? ». La première demande lance le solveur grâce à une grammaire de commandes. Pour la seconde, un classifieur supervisé reconnaît une question sur les contributions et insère les chiffres du portefeuille dans sa réponse. Le bouton « Actualiser les taux » interroge séparément la BCE.
