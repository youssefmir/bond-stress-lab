// A deliberately closed command grammar, separate from explanatory intent
// classification. A similar-sounding question cannot mutate a simulation.
const numeric = String.raw`[+-]?\s*\d+(?: \d{3})*(?:[,.]\d+)?`;
const rateUnit = String.raw`(?:pb|bps?|%|points?(?: de base| de pourcentage)?)`;
const euroUnit = String.raw`(?:€|eur|euros?)`;
const amount = new RegExp("^(" + numeric + ")\\s*" + euroUnit + "$");
const rate = new RegExp("^(" + numeric + ")\\s*(" + rateUnit + ")$");
const numberValue = (s) => Number(s.replace(/\s/g, "").replace(",", "."));
const bounds = () => ({
  error:
    "Choisis un choc de −200 à +300 points de base, par pas de 1 pb (0,01 point de pourcentage).",
});
const clarify = () => ({
  error:
    "Quelle variation de taux veux-tu tester ? Indique son sens et son unité, par exemple « Simule −75 pb ». Un demi-point de pourcentage correspond à 50 pb.",
});

function normalise(question) {
  return question
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[’‘]/g, "'")
    .replace(/[−–]/g, "-")
    .replace(/[‑‐]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[?!.,;]+$/g, "")
    .trim()
    .replace(/^(?:s'il (?:te|vous) plait|svp|stp)[, ]+/, "")
    .replace(/[, ]+(?:s'il (?:te|vous) plait|stp|svp|merci)$/, "")
    .replace(/^(?:peux[- ]tu|pouvez[- ]vous) (?:me )?/, "");
}

function readShock(rest, direction) {
  // Keep the unit attached to the fraction: half a percentage point and
  // half a basis point differ by a factor of 100.
  const expressed = rest
    .replace(/^un demi[- ]point\b/, "0,5 point")
    .replace(/^un quart de point\b/, "0,25 point")
    .replace(/^trois quarts de point\b/, "0,75 point")
    .replace(/^un point\b/, "1 point");
  const parsed = rate.exec(expressed);
  if (!parsed) return clarify();
  const rawNumber = parsed[1].trim();
  if (
    (direction > 0 && rawNumber.startsWith("-")) ||
    (direction < 0 && rawNumber.startsWith("+"))
  ) {
    return {
      error:
        "Le signe contredit la direction du choc. Essaie « Simule une baisse de 25 pb ».",
    };
  }
  if (
    direction === 0 &&
    !/^[+-]/.test(rawNumber) &&
    numberValue(rawNumber) !== 0
  ) {
    return {
      error:
        "Précise le sens du choc, par exemple « Simule +75 pb » ou « Simule −75 pb ».",
    };
  }
  let value = numberValue(rawNumber);
  if (direction < 0) value = -Math.abs(value);
  if (parsed[2] === "%" || /^points?(?: de pourcentage)?$/.test(parsed[2]))
    value *= 100;
  const wholeBp = Math.round(value);
  if (
    !Number.isFinite(value) ||
    Math.abs(wholeBp - value) > 1e-8 ||
    wholeBp < -200 ||
    wholeBp > 300
  )
    return bounds();
  return { mode: "parallel", shiftBp: wholeBp === 0 ? 0 : wholeBp };
}

export function parseScenarioRequest(question) {
  if (typeof question !== "string" || question.length > 400) return null;
  const q = normalise(question);
  // Negation and quoted requests can describe actions rather than instruct one.
  if (!q || /(?:\b(?:ne|non|sans|pas|jamais|sauf)\b|\bn'|[«»"“”])/.test(q))
    return isHypotheticalRateQuestion(q) ? clarify() : null;

  const replay =
    /^(?:rejoue[rz]?|rejouons) (?:le )?(?:(?:scenario|choc|stress test|mouvement)(?: historique)? (?:de |d')?)?(?:l'annee |en )?(\d{4})$/.exec(
      q,
    );
  if (replay)
    return replay[1] === "2022"
      ? { mode: "history" }
      : {
          error:
            "Le rejeu disponible compare les courbes du 3 janvier et du 30 décembre 2022.",
        };

  const reverse =
    /^(?:(?:quel choc|quelle (?:hausse|variation)(?: (?:des |de )?taux)?) (?:ferait perdre|(?:provoquerait|entrainerait|produirait) une perte de)|(?:cherche[r]?|calcule[r]?|teste[r]?|simule[r]?) (?:une perte cible|(?:un |le )?(?:budget|seuil) de perte) de) (.+)$/.exec(
      q,
    );
  if (reverse) {
    const found = amount.exec(reverse[1]);
    if (!found)
      return {
        error:
          "Indique une seule perte cible en euros, par exemple « Quel choc ferait perdre 5 000 € ? ».",
      };
    const target = numberValue(found[1]);
    if (!Number.isFinite(target) || target < 0 || target > 1e9)
      return {
        error:
          "Le budget de perte doit être compris entre 0 et 1 milliard d’euros.",
      };
    if (Math.abs(target * 100 - Math.round(target * 100)) > 0.0001)
      return { error: "Indique le budget en euros, au centime près." };
    return { mode: "reverse", target };
  }

  const conditionalText = q
    .replace(
      /^(?:combien (?:est-ce que )?je (?:perds|gagne)|je (?:perds|gagne) combien|que se passe-t-il) si /,
      "si ",
    )
    .replace(
      /,? (?:je (?:perds|gagne) combien|combien (?:est-ce que )?je (?:perds|gagne)|quelle (?:sera |serait )?(?:ma|la) perte|que se passe-t-il)$/,
      "",
    );
  const conditional =
    /^(?:et )?si (?:les taux|le taux) ((?:re)?mont(?:e|ent)|augment(?:e|ent)|grimp(?:e|ent)|(?:re)?baiss(?:e|ent)|redescend(?:ent)?|diminu(?:e|ent)|recul(?:e|ent)|(?:progress|chut)(?:e|ent)) (?:de |d')(.+)$/.exec(
      conditionalText,
    );
  if (conditional)
    return readShock(
      conditional[2],
      /^(?:(?:re)?baiss|redescend|diminu|recul|chut)/.test(conditional[1])
        ? -1
        : 1,
    );

  const command =
    /^(?:simule[rz]?|teste[rz]?|applique[rz]?|lance[rz]?) (.+)$/.exec(q);
  if (command) {
    const body = command[1].replace(/ sur (?:mon|le) portefeuille$/, "");
    const directed =
      /^(?:une? |la |la nouvelle )?(hausse|baisse|augmentation|diminution)(?: (?:des |du |de )?taux)? (?:de |d')(.+)$/.exec(
        body,
      );
    if (directed)
      return readShock(
        directed[2],
        /^(baisse|diminution)$/.test(directed[1]) ? -1 : 1,
      );
    const shock =
      /^(?:(?:un |le )?choc(?: parallele)? (?:de |d')?)?([+\-\d].*)$/.exec(
        body,
      );
    if (shock) return readShock(shock[1], 0);
  }
  // An unsupported hypothetical must not fall through to a summary of
  // whichever shock happened to be selected before the question.
  return isHypotheticalRateQuestion(q) ? clarify() : null;
}

function isHypotheticalRateQuestion(q) {
  const subject = /\b(?:taux|courbe|choc|points?|pb|bps?|pour cent)\b/.test(q);
  return (
    subject &&
    (/\b(?:si|supposons|supposant|hypothese ou|cas ou|en cas de)\b|\ben cas d'/.test(
      q,
    ) ||
      /^(?:le |les )?taux (?:pass|remont|mont|descend|baiss|augment)\w*\b/.test(
        q,
      ) ||
      /\b(?:demi[- ]pour cent)\b/.test(q) ||
      /\b(?:avec|pour|apres|sous)\s+(?:un[e]? |le |la )?(?:hausse|baisse|variation|choc)\b/.test(
        q,
      ) ||
      /\b(?:taux|courbe)\b.*\b(?:remontaient|montaient|baissaient|doublaient|chutaient|augmentaient)\b/.test(
        q,
      ))
  );
}
