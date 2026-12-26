// Parties à plusieurs appareils : chacun doit voir exactement la même chose.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Partie } from "../js/moteur/partie.js";
import { appliquer, controle, deciderEnCommun } from "../js/moteur/commun.js";

const { cartes } = JSON.parse(readFileSync(new URL("../donnees/cartes.json", import.meta.url), "utf8"));
const reglages = { bastosVictoire: 10, missionsVictoire: 2, lootDepart: 5, limiteMain: 5, nombreMains: 2, prixRepromatologie: 5 };
const joueurs = [{ nom: "Ana" }, { nom: "Bob" }, { nom: "Cléo" }, { nom: "Lavabo", ia: true }];
const nouvelle = (graine) => new Partie({ cartes, joueurs, graine, reglages });
/** Avance jusqu'à la prochaine décision d'un humain. */
function jusquaHumain(p) {
  for (;;) {
    const d = p.demande;
    if (!d) return null;
    if (d.genre === "pause") { p.continuer(); continue; }
    const robot = d.joueurs.find((j) => p.J(j).ia);
    if (robot === undefined) return d;
    p.repondre(robot, deciderEnCommun(p, robot, d));
  }
}
const recevoir = (p, e) => { jusquaHumain(p); assert.equal(controle(p), e.e, "les appareils ne sont plus d'accord"); return appliquer(p, e); };

for (const graine of [11, 12, 13]) test(`trois appareils et un ordinateur restent d'accord (graine ${graine})`, () => {
  const ecrans = [nouvelle(graine), nouvelle(graine), nouvelle(graine)], suite = [];
  let x = graine;
  const alea = () => (x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const envoyer = (e) => { suite.push(JSON.parse(JSON.stringify(e))); return ecrans.map((p) => recevoir(p, suite.at(-1))); };
  for (let n = 0; n < 700; n++) {
    const d = ecrans.map(jusquaHumain)[0];
    if (!d) break;
    const p = ecrans[0], j = d.joueurs[Math.floor(alea() * d.joueurs.length)];
    if (n === 40) envoyer({ j: 0, c: { corriger: { quoi: "ia", j: 1, valeur: true } }, hote: true, e: controle(p) });
    else if (n === 90) envoyer({ j: 1, c: { corriger: { quoi: "ia", j: 1, valeur: false } }, hote: false, e: controle(p) });
    else if (n === 60) envoyer({ j: 0, c: { corriger: { quoi: "bastos", j: 0, valeur: 1 } }, hote: true, e: controle(p) });
    else assert.deepEqual(envoyer({ j, c: deciderEnCommun(p, j, d), hote: false, e: controle(p) }), [true, true, true]);
  }
  ecrans.forEach(jusquaHumain);
  assert.deepEqual(ecrans[1].etat, ecrans[0].etat);
  assert.deepEqual(ecrans[2].etat, ecrans[0].etat);
  // Un joueur qui recharge sa page retrouve la même partie, et le journal se rejoue à l'identique.
  const retour = nouvelle(graine);
  for (const e of suite) recevoir(retour, e);
  jusquaHumain(retour);
  assert.deepEqual(retour.etat, ecrans[0].etat);
  const relue = Partie.rejouer({ cartes, joueurs, graine, reglages }, ecrans[0].suite);
  jusquaHumain(relue);
  assert.deepEqual(relue.etat, ecrans[0].etat);
});

test("un choix impossible ou non autorisé est ignoré", () => {
  const p = nouvelle(5);
  const d = jusquaHumain(p), autre = [0, 1, 2].find((j) => !d.joueurs.includes(j)), avant = controle(p);
  assert.equal(appliquer(p, { j: d.joueurs[0], c: "n'existe pas", hote: false }), false);
  assert.equal(appliquer(p, { j: autre, c: d.options[d.joueurs[0]][0].id, hote: false }), false);
  assert.equal(appliquer(p, { j: 1, c: { corriger: { quoi: "bastos", j: 1, valeur: 1 } }, hote: false }), false, "seul l'hôte corrige");
  assert.equal(appliquer(p, { j: 0, c: { corriger: { quoi: "ia", j: 3, valeur: false } }, hote: true }), false, "on ne libère pas la place d'un autre");
  assert.equal(controle(p), avant);
});

test("il reste toujours un humain à la table", () => {
  const p = nouvelle(6), confier = (j) => { jusquaHumain(p); return appliquer(p, { j: 0, c: { corriger: { quoi: "ia", j, valeur: true } }, hote: true }); };
  assert.deepEqual([confier(1), confier(2), confier(0)], [true, true, false]);
});
