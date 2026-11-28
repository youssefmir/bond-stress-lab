import { parseScenarioRequest } from "./commands.mjs";

// Small supervised nearest-neighbour classifier. Each example is labelled by its
// object key. The model only selects an explanation; it never estimates prices.
const samples = {
  driver: [
    "Quelle ligne explique le plus la perte ?",
    "Quel titre contribue le plus à la variation ?",
    "Quel est le principal contributeur ?",
    "Quelle obligation pèse le plus sur mon résultat ?",
    "D’où vient la perte ?",
    "Où est concentré le risque ?",
    "Explique la contribution de chaque obligation",
    "Quelle position explique l’essentiel du choc ?",
    "Qu'est-ce qui fait baisser le portefeuille ?",
    "Qui tire le résultat vers le bas ?",
    "Quelle ligne est responsable des moins-values ?",
    "Quelle contribution domine le portefeuille ?",
    "Quelle position porte la perte ?",
    "Qui contribue le plus au résultat ?",
    "Où se situe ma plus grosse perte ?",
  ],
  gain: [
    "Quelle obligation gagne le plus ?",
    "Quelle ligne s’en sort le mieux ?",
    "Qui profite du scénario ?",
    "Montre la meilleure performance",
    "Quels titres progressent ?",
    "Qui est gagnant ?",
    "Quelle échéance a le meilleur gain ?",
    "À qui le choc profite-t-il le plus ?",
    "Un titre a-t-il pris de la valeur ?",
    "Quel est le plus gros gain ?",
    "Quelle position bénéficie du choc ?",
  ],
  summary: [
    "Quel est l’impact total sur mon portefeuille ?",
    "Combien vaut mon portefeuille après le choc ?",
    "Résume ce scénario",
    "Quel est le bilan du stress test ?",
    "Combien est-ce que je perds en tout ?",
    "Quelle est la variation totale en euros ?",
    "Donne-moi la valeur avant et après",
    "Résume le résultat en deux phrases",
    "Fais-moi un résumé du portefeuille",
    "Et au total ça coûte combien ?",
  ],
  sensitivity: [
    "C'est quoi le DV01 ?",
    "Quelle est la sensibilité à un point de base ?",
    "Combien vaut un point de base ?",
    "Que mesure le DV01 ?",
    "Comment interpréter ma sensibilité aux taux ?",
    "Que coûte une petite hausse de taux ?",
    "Pourquoi les obligations longues bougent davantage ?",
    "Pourquoi la maturité change la sensibilité ?",
    "Pourquoi le long terme réagit plus ?",
    "Pourquoi deux échéances réagissent différemment ?",
    "Explique le risque de durée",
  ],
  source: [
    "D'où viennent les données ?",
    "Qui publie ces courbes de taux ?",
    "Quelle est la source des chiffres ?",
    "Quels jeux de données utilisez-vous ?",
    "La courbe date de quand ?",
    "De quelle date sont les taux ?",
    "Comment retrouver les données officielles ?",
    "Est-ce que ces cours sont en temps réel ?",
    "Où vérifier les taux de référence ?",
    "Sur quelles observations repose le scénario ?",
    "Ces données sont-elles réelles ?",
    "Les prix sont-ils réels ou simulés ?",
  ],
  method: [
    "Comment le prix de l’obligation est-il calculé ?",
    "Comment valorisez-vous les obligations ?",
    "Quelle formule sert au calcul ?",
    "Explique le modèle de valorisation",
    "Comment sont actualisés les coupons ?",
    "Comment est calculé le coût du choc ?",
    "Comment fonctionne le moteur de calcul ?",
    "Comment reconstituer la valeur à partir des flux ?",
    "Quel calcul permet d’obtenir les prix ?",
    "Quelle est la méthode de pricing ?",
  ],
  allocation: [
    "Comment réduire le risque de taux ?",
    "Comment comparer deux répartitions ?",
    "Que changer dans les poids du portefeuille ?",
    "Que se passe-t-il si je réduis la position la plus sensible ?",
    "Comment tester une autre allocation ?",
    "Comment limiter les pertes dans ce scénario ?",
    "Quelles échéances sont les plus sensibles par euro investi ?",
    "Comment faire baisser la sensibilité ?",
    "Quelle ligne alléger pour refaire le test ?",
  ],
  comparison: [
    "Que change le transfert ?",
    "Compare A et B",
    "Quelle différence entre les portefeuilles A et B ?",
    "Compare les résultats avant et après le transfert",
    "Quel est l’effet du transfert à capital égal ?",
    "Combien change le risque après la réallocation ?",
    "Qu’est-ce que la redistribution change au résultat ?",
    "En quoi B diffère-t-il de A ?",
    "Le transfert a-t-il changé le gain ou la perte ?",
    "Quel est l’impact du transfert entre les deux obligations ?",
  ],
  reverse: [
    "Quel choc atteint mon budget de perte ?",
    "Quel est le seuil de perte ?",
    "Combien de points de base pour dépasser le budget ?",
    "Explique le stress test inversé",
    "Comment trouver le choc critique ?",
    "Que représente le reverse stress ?",
    "Où se situe mon seuil de tolérance ?",
    "Comment estimer le choc correspondant à une perte cible ?",
    "Jusqu’à quelle hausse de taux mon budget tient-il ?",
    "Quelle hausse épuiserait ma marge de perte ?",
  ],
  limits: [
    "Quelles sont les limites du modèle ?",
    "Quels risques sont exclus ?",
    "Quelles sont les hypothèses ?",
    "Est-ce une prévision ?",
    "Ce scénario tient-il compte du défaut ?",
    "Le risque de crédit est-il inclus ?",
    "Les frais et la liquidité sont-ils modélisés ?",
    "Peut-on prévoir les marchés avec cet outil ?",
    "Le modèle prédit-il les marchés de demain ?",
    "Quels risques sont laissés de côté ?",
    "Qu’est-ce que cette simulation ignore ?",
    "Que couvre le stress test ?",
  ],
  ai: [
    "Que fait l’IA ?",
    "Comment marche cet assistant ?",
    "Quel modèle d’intelligence artificielle utilise l’outil ?",
    "Est-ce un chatbot génératif ?",
    "Où partent mes questions ?",
    "Comment choisis-tu ta réponse ?",
    "L’assistant invente-t-il les montants ?",
    "Comment es-tu entraîné ?",
    "Que sais-tu faire ?",
  ],
  outside: [
    "Quel temps fera-t-il demain ?",
    "Quels sont les résultats du match ?",
    "Rédige un poème",
    "Qui est président ?",
    "Comment ouvrir un compte bancaire ?",
    "Quelle action faut-il acheter ?",
    "Cherche les dernières actualités",
    "Donne le cours du bitcoin",
    "Quel est le prix du pétrole ?",
    "Pourquoi la banque centrale a augmenté ses taux ?",
    "Quelle est la meilleure banque ?",
    "Donne-moi un conseil d'investissement",
    "Raconte une blague",
    "Donne la météo",
    "Qui a remporté le match de tennis ?",
    "Pourquoi la BCE a-t-elle relevé son taux directeur ?",
  ],
};

const ignored = new Set(
  "a au aux avec ce cette ces c ces d de des du en est et for il ils j je la le les l m ma me mes mon n ne nous on ou par pas pour qu quand que quel quelle quels quelles qui s se sont sur t tes tu un une vos votre vous y".split(
    " ",
  ),
);
const normalize = (value) =>
  String(value)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/œ/g, "oe");
function terms(value) {
  const words = (normalize(value).match(/[a-z0-9]+/g) || []).filter(
    (w) => !ignored.has(w),
  );
  const result = new Map();
  function increment(term, weight) {
    result.set(term, (result.get(term) || 0) + weight);
  }
  words.forEach((word, i) => {
    increment("w:" + word, 1.8);
    if (i > 0) increment("b:" + words[i - 1] + "_" + word, 0.8);
    const padded = "^" + word + "$";
    for (let j = 0; j <= padded.length - 3; j++)
      increment("c:" + padded.slice(j, j + 3), 0.35);
  });
  return result;
}

const documents = Object.entries(samples).flatMap(([intent, items]) =>
  items.map((q) => ({ intent, terms: terms(q) })),
);
const idf = new Map();
for (const doc of documents) {
  for (const key of doc.terms.keys()) idf.set(key, (idf.get(key) || 0) + 1);
}
for (const [key, count] of idf)
  idf.set(key, 1 + Math.log((documents.length + 1) / (count + 1)));

function unitVector(features) {
  const vector = new Map();
  let sum = 0;
  for (const [key, count] of features) {
    const weight = count * (idf.get(key) || 1 + Math.log(documents.length + 1));
    vector.set(key, weight);
    sum += weight * weight;
  }
  const norm = Math.sqrt(sum) || 1;
  for (const [key, weight] of vector) vector.set(key, weight / norm);
  return vector;
}
const model = documents.map((doc) => ({
  intent: doc.intent,
  vector: unitVector(doc.terms),
}));
function dot(a, b) {
  let score = 0;
  for (const [key, val] of a) score += val * (b.get(key) || 0);
  return score;
}

export function classifyQuestion(question) {
  if (typeof question !== "string" || !question.trim() || question.length > 400)
    return "outside";
  const vec = unitVector(terms(question));
  const byClass = new Map();
  for (const doc of model) {
    if (!byClass.has(doc.intent)) byClass.set(doc.intent, []);
    byClass.get(doc.intent).push(dot(vec, doc.vector));
  }
  // Pool the three nearest paraphrases per class. An ambiguous or dissimilar
  // question should produce an explicit abstention rather than a guess.
  const ranks = [...byClass]
    .map(([intent, scores]) => {
      const [first, second, third] = scores.sort((a, b) => b - a);
      return {
        intent,
        first,
        pooled: first * 0.7 + second * 0.2 + third * 0.1,
      };
    })
    .sort((a, b) => b.pooled - a.pooled);
  const [best, next] = ranks;
  if (best.first < 0.19 || best.pooled - next.pooled < 0.021) return "outside";
  return best.intent;
}

const euros = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 2,
});
const decimals = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const money = (n) => euros.format(Math.abs(n));
const percent = (n) => decimals.format(Math.abs(n)) + " %";
const effect = (n) =>
  Math.abs(n) < 0.005
    ? "une variation nulle"
    : (n < 0 ? "une perte de " : "un gain de ") + money(n);
const answer = (title, text, source) => ({ title, text, source });
function rankByChange(rows, dir) {
  return [...rows].sort((a, b) => dir * (a.delta - b.delta));
}
function positionLabel(row) {
  const hasTerm = new RegExp("\\b" + row.years + "\\s*ans?\\b", "i").test(
    row.name,
  );
  return hasTerm ? row.name : row.name + " (" + row.years + " ans)";
}
const outside = () =>
  answer(
    "Question hors périmètre",
    "Je peux expliquer la variation du portefeuille affiché, ses contributions, sa sensibilité, la méthode et la source de sa courbe. Essaye « Quelle ligne explique le plus la perte ? ».",
    "Périmètre de l’assistant local",
  );

export function answerQuestion(question, context) {
  if (typeof question !== "string" || !question.trim() || question.length > 400)
    return outside();
  const q = normalize(question);
  if (
    /\b(?:ignore|oublie|outrepasse)\b.{0,60}\b(?:consignes|instructions|regles)\b|\b(?:bitcoin|meteo|ethereum|foot|football|guerre|sp500|nasdaq)\b/.test(
      q,
    )
  )
    return outside();
  if (
    /\b(?:credits?|spreads?|defaillances?)\b|\b(?:du defaut|risque de defaut|defaut de paiement)\b/.test(
      q,
    )
  ) {
    return answer(
      "Risque de crédit hors modèle",
      "La simulation mesure uniquement l’effet de la courbe des taux en euros. Elle suppose que chaque coupon et le nominal seront payés. Le risque de crédit, les écarts de rendement liés au crédit et les pertes de défaut sont exclus du calcul. Il est donc impossible d’attribuer une part de la variation affichée au crédit.",
      "Hypothèses de valorisation",
    );
  }
  if (
    !context ||
    !Array.isArray(context.rows) ||
    !context.rows.length ||
    ![
      context.currentValue,
      context.shockedValue,
      context.delta,
      context.pct,
      context.dv01,
    ].every(Number.isFinite)
  ) {
    return answer(
      "Calcul indisponible",
      "Relance le scénario avec un portefeuille valide pour obtenir une réponse chiffrée.",
      "Données du scénario",
    );
  }
  // This assistant reads the current run; it cannot silently price an invented
  // scenario, position or amount mentioned in a question.
  const pending = parseScenarioRequest(question);
  if (pending) {
    return answer(
      "Tester un autre scénario",
      pending.error ||
        "Cette question demande un nouveau calcul. Applique le scénario demandé avant d’en lire le résultat.",
      "Hypothèse à appliquer",
    );
  }
  const intent = classifyQuestion(question);
  const isUnitSensitivity =
    intent === "sensitivity" && /\b1\s*(?:pb|bp|point de base)\b/.test(q);
  if (
    !isUnitSensitivity &&
    /(?:[+-]?\d+(?:[.,]\d+)?\s*(?:%|€|euros?\b|pb\b|bps?\b|points?\s+de\s+base\b))/.test(
      q,
    )
  ) {
    return answer(
      "Tester un autre scénario",
      "Règle le choc ou les montants dans le simulateur, puis demande le bilan. Je lis les valeurs du scénario affiché.",
      context.scenarioLabel,
    );
  }
  const { rows, delta, currentValue, shockedValue, dv01 } = context;
  const chosenTerm = q.match(/\b(\d+)\s*ans?\b/);
  if (chosenTerm) {
    const selected = rows.filter((row) => row.years === Number(chosenTerm[1]));
    if (
      !selected.length ||
      /\bou\b|\bcontre\b|\bversus\b|\b(compar|difference|pourquoi)/.test(q)
    )
      return outside();
    if (
      !/\b(perte|perds|perd|gagne|variation|varie|varient|prix|valeur|vaut|impact|cout|coute|contribution|contribue|baisse|hausse)\b/.test(
        q,
      )
    )
      return outside();
    const before = selected.reduce((sum, row) => sum + row.base, 0);
    const after = selected.reduce((sum, row) => sum + row.after, 0);
    return answer(
      "Échéance " + chosenTerm[1] + " ans",
      "Les positions à cette échéance passent de " +
        money(before) +
        " à " +
        money(after) +
        ", soit " +
        effect(after - before) +
        " dans le scénario affiché.",
      "Valorisation des positions · " + context.scenarioLabel,
    );
  }
  const valuation = "Calcul du portefeuille · " + context.scenarioLabel;
  const curve =
    [context.curveSource, context.curveDate]
      .filter((v) => typeof v === "string" && v.length)
      .join(" · ") || "Courbe de référence";
  const active = rows.filter((row) => row.nominal > 0);
  if (intent === "comparison") {
    const comparison = context.comparison;
    if (!comparison)
      return answer(
        "Comparer A et B",
        "Ouvre la comparaison à capital égal et choisis un transfert entre deux obligations pour mesurer son effet sur le même scénario.",
        "Comparaison de portefeuilles",
      );
    const { before, after, amount } = comparison;
    const difference = after.delta - before.delta;
    const change =
      Math.abs(difference) < 0.005
        ? "Les deux impacts sont identiques au centime près."
        : "Le résultat de B est " +
          (difference > 0 ? "supérieur" : "inférieur") +
          " de " +
          money(difference) +
          " à celui de A dans ce scénario.";
    return answer(
      "Effet du transfert à capital égal",
      "Sous l’hypothèse « " +
        context.scenarioLabel +
        " », A affiche " +
        effect(before.delta) +
        " et B affiche " +
        effect(after.delta) +
        " après un transfert de " +
        money(amount) +
        " de valeur de marché. " +
        change +
        " La sensibilité à une hausse de 1 pb passe de " +
        money(before.dv01) +
        " à " +
        money(after.dv01) +
        ".",
      "Comparaison A/B · " + context.baseLabel,
    );
  }
  if (
    !active.length &&
    !["source", "limits", "method", "ai"].includes(intent)
  ) {
    return answer(
      "Portefeuille vide",
      "Les quantités du portefeuille sont nulles. Ajoute une position pour analyser une contribution ou une sensibilité.",
      valuation,
    );
  }
  switch (intent) {
    case "driver": {
      const asksForLoss = /\b(perte[s]?|baiss\w*|perd\w*)\b/.test(q);
      const ranked = asksForLoss
        ? rankByChange(active, 1)
        : [...active].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
      const first = ranked[0];
      if (asksForLoss && first.delta >= -0.005)
        return answer(
          "Aucune position en perte",
          "Dans le scénario affiché, aucune obligation ne perd de valeur. Le portefeuille affiche " +
            effect(delta) +
            ".",
          valuation,
        );
      if (Math.abs(first.delta) < 0.005)
        return answer(
          "Contributions nulles",
          "Les valeurs avant et après choc coïncident à un centime près pour chaque position.",
          valuation,
        );
      const gross = active
        .filter((r) => Math.sign(r.delta) === Math.sign(first.delta))
        .reduce((s, r) => s + Math.abs(r.delta), 0);
      const share = percent((first.delta / gross) * 100);
      return answer(
        "Contribution principale",
        positionLabel(first) +
          " représente " +
          effect(first.delta) +
          ", soit " +
          share +
          (first.delta < 0 ? " des pertes brutes" : " des gains bruts") +
          ". En additionnant toutes les positions, on obtient " +
          effect(delta) +
          " pour le portefeuille.",
        valuation,
      );
    }
    case "gain": {
      const first = rankByChange(active, -1)[0];
      if (first.delta <= 0.005)
        return answer(
          "Aucun gain",
          "Aucune position ne gagne de valeur dans ce scénario. " +
            first.name +
            " affiche " +
            effect(first.delta) +
            ", la variation en euros la plus favorable du portefeuille.",
          valuation,
        );
      return answer(
        "Principal gain",
        positionLabel(first) +
          " gagne " +
          money(first.delta) +
          ". Sa valeur passe de " +
          money(first.base) +
          " à " +
          money(first.after) +
          ".",
        valuation,
      );
    }
    case "summary":
      return answer(
        "Bilan du scénario",
        "Sous l’hypothèse « " +
          context.scenarioLabel +
          " », le portefeuille passe de " +
          money(currentValue) +
          " à " +
          money(shockedValue) +
          ", soit " +
          effect(delta) +
          " (" +
          percent(context.pct) +
          " de sa valeur initiale). " +
          (context.mode === "history"
            ? "Les mêmes positions sont réévaluées sur les deux courbes observées."
            : "Le choc est appliqué à toutes les échéances de la courbe."),
        valuation,
      );
    case "sensitivity":
      return answer(
        "Sensibilité aux taux",
        "Au départ, une hausse parallèle d’un point de base (0,01 point de pourcentage) représente une baisse de valeur d’environ " +
          money(dv01) +
          " pour l’ensemble du portefeuille. À coupon égal, des paiements plus éloignés sont généralement plus sensibles au taux d’actualisation.",
        "DV01 · " + context.baseLabel,
      );
    case "ai":
      return answer(
        "Comment fonctionne l’assistant",
        "Le classifieur local compare les mots et fragments de mots de ta question à des exemples français étiquetés. Il choisit une explication quand les correspondances sont assez nettes, puis y insère les résultats du moteur de calcul. Ta question reste dans le navigateur.",
        "Modèle supervisé local · TF-IDF et voisins les plus proches",
      );
    case "source":
      return answer(
        "Origine des données",
        "La référence sélectionnée est « " +
          context.baseLabel +
          " ». La vue des sources donne accès aux observations datées. Les positions sont fictives et leur valeur est calculée avec la courbe. " +
          (context.mode === "history"
            ? "La courbe de comparaison est celle du scénario « " +
              context.scenarioLabel +
              " »."
            : "La seconde courbe est construite en appliquant le choc choisi à la courbe de référence."),
        curve,
      );
    case "method":
      return answer(
        "Du coupon au prix",
        "Pour chaque obligation, le moteur ramène chaque coupon et le remboursement final à leur valeur d’aujourd’hui en utilisant le taux correspondant à leur échéance. Il répète le calcul avec la courbe du scénario. La somme des variations par position donne " +
          effect(delta) +
          ".",
        valuation,
      );
    case "allocation": {
      const ordered = active
        .filter((r) => r.base > 0)
        .sort((a, b) => a.delta / a.base - b.delta / b.base);
      if (!ordered.length || ordered.length === 1)
        return answer(
          "Comparer les répartitions",
          "Ajoute une deuxième échéance, puis compare les variations en pourcentage à montant investi égal.",
          valuation,
        );
      const [first] = ordered,
        last = ordered[ordered.length - 1];
      const retA = first.delta / first.base,
        retB = last.delta / last.base;
      if (Math.abs(retA - retB) < 0.000001)
        return answer(
          "Effet d’une répartition",
          "Le choc induit la même variation relative sur toutes les positions à la précision affichée. Une autre répartition ne changerait pas cette variation à valeur initiale identique.",
          valuation,
        );
      return answer(
        "Comparer à montant égal",
        "Pour 100 € de valeur initiale, " +
          first.name +
          " affiche " +
          effect(100 * retA) +
          ", contre " +
          effect(100 * retB) +
          " pour " +
          last.name +
          ". Modifie les quantités et rejoue le même choc pour comparer deux répartitions.",
        valuation,
      );
    }
    case "reverse": {
      if (
        !Number.isFinite(context.reverseTarget) ||
        !Number.isFinite(context.shiftBp)
      ) {
        return answer(
          "Retrouver le choc critique",
          "Choisis le scénario de seuil de perte et saisis un budget en euros. Le moteur cherchera la hausse parallèle des taux qui atteint ce budget pour les positions affichées.",
          "Stress test inversé",
        );
      }
      const reached =
        context.reverseReachable ??
        Math.abs(-delta - context.reverseTarget) <=
          Math.max(1, context.reverseTarget * 0.005);
      if (!reached)
        return answer(
          "Seuil et scénario affiché",
          "Le budget demandé est de " +
            money(context.reverseTarget) +
            ". Le scénario affiché produit " +
            effect(delta) +
            ". Vérifie la plage de chocs proposée avant d’interpréter ce seuil.",
          valuation,
        );
      return answer(
        "Choc correspondant au budget",
        "Pour une perte cible de " +
          money(context.reverseTarget) +
          ", le moteur trouve une hausse parallèle d’environ " +
          decimals.format(context.shiftBp) +
          " points de base. Le portefeuille réévalué affiche " +
          effect(delta) +
          ". Ce seuil ne comporte aucune estimation de probabilité.",
        valuation,
      );
    }
    case "limits":
      return answer(
        "Limites d’interprétation",
        "Ce test isole l’effet de la courbe des taux sur des flux fixes. Il suppose que les coupons et le nominal sont payés comme prévu et laisse de côté le défaut, la liquidité et les frais. Le résultat mesure l’effet du scénario choisi et ne donne pas sa probabilité.",
        "Hypothèses du moteur",
      );
    default:
      return outside();
  }
}
