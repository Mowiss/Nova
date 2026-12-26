import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Partie } from "../js/moteur/partie.js";
import { decider } from "../js/moteur/ia.js";
import { borner, MAXIMUM, MINIMUM, modifiees, nettoyer, quantite, resume, sansIssue, totalPile } from "../js/moteur/quantites.js";
import { hasard, verifierCartes } from "../outils/simuler.mjs";

const lire = (f) => JSON.parse(readFileSync(new URL(`../donnees/${f}.json`, import.meta.url), "utf8"));
const { cartes } = lire("cartes"), reglages = { ...lire("reglages"), missionsVictoire: 2, bastosVictoire: 10 };
const joueurs = (n) => Array.from({ length: n }, (_, i) => ({ nom: `J${i + 1}`, ia: true }));
const compter = (p, id) => p.etat.cartes.filter((x) => x === id).length;

test("sans modification, la partie est exactement celle d'avant", () => {
  const a = new Partie({ cartes, joueurs: joueurs(3), graine: 5, reglages }), b = new Partie({ cartes, joueurs: joueurs(3), graine: 5, reglages, quantites: {} });
  assert.deepEqual(a.etat, b.etat);
});
test("les quantités choisies composent les pioches, paquet par paquet", () => {
  const p = new Partie({ cartes, joueurs: joueurs(2), graine: 1, reglages, quantites: { "ave-zombie": 0, "exp-zombie": 9 } });
  assert.equal(compter(p, "ave-zombie"), 0);
  assert.equal(compter(p, "exp-zombie"), 9);
  assert.equal(compter(p, "ave-slime"), cartes.find((c) => c.id === "ave-slime").quantite);
});
test("les valeurs impossibles sont ignorées ou ramenées aux limites", () => {
  assert.deepEqual(nettoyer(cartes, { inconnue: 3, "ave-zombie": -1, "ave-slime": 2.5, "exp-slime": MAXIMUM + 1, "exp-zombie": cartes.find((c) => c.id === "exp-zombie").quantite, "loot-skraps": 1 }), { "loot-skraps": 1 });
  assert.deepEqual(nettoyer(cartes, null), {});
  assert.deepEqual(nettoyer(cartes, Object.fromEntries(cartes.filter((c) => c.pile === "aventure").map((c) => [c.id, 0]))), {});
  const zombie = cartes.find((c) => c.id === "ave-zombie");
  assert.equal(borner(cartes, {}, zombie, 999), MAXIMUM);
  assert.equal(borner(cartes, {}, zombie, "abc"), 0);
  // Les derniers personnages ne peuvent pas être retirés
  const q = {};
  for (const c of cartes.filter((x) => x.pile === "personnage")) q[c.id] = borner(cartes, q, c, 0);
  assert.equal(totalPile(cartes, q, "personnage"), MINIMUM.personnage);
});
test("une quête devenue impossible est signalée", () => {
  assert.deepEqual(sansIssue(cartes, {}), []);
  assert.match(sansIssue(cartes, { "loot-pince-coupante-laser": 0 })[0].texte, /Gigabombe.*Pince coupante/);
  assert.match(sansIssue(cartes, { "ave-proto-pigeon": 2 })[0].texte, /Green Soylen/);
  assert.deepEqual(sansIssue(cartes, { "loot-pince-coupante-laser": 0, "ave-la-gigabombe": 0 }), []);
  assert.equal(sansIssue(cartes, { "ave-jacques-l-etripeur": 0 }).length, 1);
});
test("le résumé donne l'ancienne et la nouvelle quantité", () => {
  const n = cartes.find((c) => c.id === "exp-cache-de-bastos-3").quantite;
  assert.match(resume(cartes, { "exp-cache-de-bastos-3": 0 })[0], new RegExp(`^Exploration .*Cache de Bastos \\(3\\) ${n} → 0$`));
  assert.deepEqual(resume(cartes, {}), []);
});
test("des paquets tirés au hasard ne bloquent jamais une partie", () => {
  for (let g = 1; g <= 24; g++) {
    const alea = hasard(g * 31), nombre = 2 + (g % 5), brut = {};
    // Du paquet presque vide au paquet gonflé
    for (const c of cartes) { const r = alea(); if (r < 0.75) brut[c.id] = r < 0.45 ? 0 : Math.floor(alea() * (g % 3 ? 4 : 15)); }
    const q = {};
    for (const c of cartes) q[c.id] = brut[c.id] ?? c.quantite;
    for (const pile of Object.keys(MINIMUM)) for (const c of cartes.filter((x) => x.pile === pile)) while (totalPile(cartes, q, pile) < MINIMUM[pile] && q[c.id] < 3) q[c.id]++;
    const quantites = nettoyer(cartes, q);
    assert.ok(modifiees(cartes, quantites).length > 60, `graine ${g} : peu de cartes modifiées`);
    const p = new Partie({ cartes, joueurs: joueurs(nombre), graine: g, reglages, quantites });
    let pas = 0, controles = 0, dernier = -1;
    while (p.demande && p.etat.tour < 250) {
      assert.ok(++pas < 40000, `graine ${g} : boucle sans fin`);
      const d = p.demande;
      if (d.contexte === "entretien" && p.etat.tour !== dernier) { dernier = p.etat.tour; verifierCartes(p); controles++; }
      if (d.genre === "pause") p.continuer(); else p.repondre(d.joueurs[0], decider(p, d.joueurs[0], d, alea));
    }
    assert.ok(controles > 3);
    for (const c of cartes) assert.equal(compter(p, c.id), c.pile === "depart" ? 0 : quantite(c, quantites));
    const copie = Partie.rejouer({ cartes, joueurs: joueurs(nombre), graine: g, reglages, quantites }, p.suite);
    for (const x of [p, copie]) while (x.demande?.genre === "pause") x.continuer();
    assert.equal(copie.etat.tour, p.etat.tour);
  }
});
