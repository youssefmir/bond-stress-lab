import test from "node:test";
import assert from "node:assert/strict";
import { parseScenarioRequest as parse } from "../public/commands.mjs";

test("explicit signed and directed rate commands with French units", () => {
  for (const [prompt, shiftBp] of [
    ["Et si les taux montent de 75 pb ?", 75],
    ["Si les taux baissent de 50 pb ?", -50],
    ["Simule +1,25 %", 125],
    ["Simule +1,25 points de pourcentage", 125],
    ["Simule −1 pb", -1],
    ["Peux-tu simuler un choc parallèle de -2 % ?", -200],
    ["Et si le taux augmente de 3 % ?", 300],
    ["Simule une baisse des taux de 12 points de base", -12],
    ["Si les taux diminuent de 0,05 % ?", -5],
    ["Teste +1 bp", 1],
    ["Applique +1 bps sur mon portefeuille.", 1],
    ["Teste 0 pb", 0],
  ])
    assert.deepEqual(parse(prompt), { mode: "parallel", shiftBp }, prompt);
});

test("reverse commands and the explicitly supported history replay", () => {
  assert.deepEqual(parse("Quel choc ferait perdre 5 000 € ?"), {
    mode: "reverse",
    target: 5000,
  });
  assert.deepEqual(
    parse("Quelle hausse des taux entraînerait une perte de 1 234,50 euros ?"),
    { mode: "reverse", target: 1234.5 },
  );
  assert.deepEqual(parse("Teste un seuil de perte de 1 000 000 000 EUR"), {
    mode: "reverse",
    target: 1e9,
  });
  assert.deepEqual(parse("Rejoue 2022"), { mode: "history" });
  assert.deepEqual(parse("Peux-tu rejouer le choc historique de 2022 ?"), {
    mode: "history",
  });
});

test("malformed, out-of-range or contradictory explicit commands never generate an action", () => {
  for (const prompt of [
    "Simule +301 pb",
    "Simule −201 pb",
    "Simule +2,6 pb",
    "Simule +0,005 %",
    "Simule une hausse de −20 pb",
    "Simule une baisse de +1 %",
    "Simule 50 pb",
    "Simule +5",
    "Teste +25 pb ou +50 pb",
    "Quel choc ferait perdre 1 000 000 001 € ?",
    "Quel choc ferait perdre -10 euros ?",
    "Rejoue 2025",
    "Quel choc ferait perdre 20 % ?",
    "Quel choc ferait perdre 1,001 € ?",
  ]) {
    const result = parse(prompt);
    assert.ok(result?.error, prompt);
    assert.equal(result.mode, undefined);
  }
});

test("discussion, dates, negation and unsupported commands do not change state", () => {
  for (const prompt of [
    "Que représente +75 pb ?",
    "Que mesure un point de base ?",
    "Pourquoi les taux montent de 75 pb ?",
    "La courbe 2022 est de quelle date ?",
    "Explique le rejeu 2022",
    "Ne simule pas +25 pb",
    "Ne rejoue jamais 2022",
    "Sans simuler de hausse, explique le DV01",
    "« Rejoue 2022 »",
    "Si le pétrole monte de 50 %, que se passe-t-il ?",
    "Quel est mon budget de perte actuel ?",
    "Je cherche à savoir ce que signifie « +2 % »",
    "Définis le seuil de perte",
    "Simule le 1er avril 2022",
    "Teste les taux à +1 %",
    null,
    [],
  ])
    assert.equal(parse(prompt), null, String(prompt));
});

test("fractional French percentage points run the requested shock, including with an outcome question", () => {
  for (const [prompt, shiftBp] of [
    ["Si les taux remontent d’un demi-point, je perds combien ?", 50],
    ["Si les taux baissent d’un demi-point, je gagne combien ?", -50],
    ["Combien je perds si les taux montent d’un quart de point ?", 25],
    ["Et si le taux redescend de trois quarts de point ?", -75],
    ["Simule une hausse de 0,5 point de pourcentage.", 50],
    ["Simule une baisse d’un point de base.", -1],
    ["Si les taux remontent de 50 points de base ?", 50],
  ])
    assert.deepEqual(parse(prompt), { mode: "parallel", shiftBp }, prompt);
  assert.ok(parse("Si les taux remontent d’un demi-point de base ?").error);
});

test("unknown hypothetical rate changes ask for clarification without a portfolio result", () => {
  for (const prompt of [
    "Si la courbe se déforme, je perds combien ?",
    "Combien je perds si les taux remontent légèrement ?",
    "Si les taux ne baissent que d’un poil ?",
    "Et si les taux montent de 25 pb puis de 50 pb ?",
    "Que se passerait-il en cas de hausse des taux ?",
    "Et si le taux passe à 4 % ?",
    "Les taux passent de 3 à 4 % ?",
    "En cas de forte remontée des taux ?",
    "Les taux remontent d’un demi pour cent : je perds combien ?",
    "Une baisse d’un demi pour cent ?",
  ]) {
    const result = parse(prompt);
    assert.ok(result?.error, prompt);
    assert.equal(result.mode, undefined);
    assert.doesNotMatch(result.error, /€/);
  }
});
