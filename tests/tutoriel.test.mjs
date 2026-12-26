// La première partie guidée doit aller jusqu'à la victoire, quels que soient les choix laissés au joueur.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Partie } from "../js/moteur/partie.js";
import { guide, lecon, limiter, LECONS, PIOCHES, preparer, role } from "../js/tutoriel.js";

const lire = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
const { cartes } = lire("donnees/cartes.json"), reglages = lire("donnees/reglages.json");

/** Joue le tutoriel de toutes les façons possibles. Renvoie les parties terminées et les textes affichés. */
function toutJouer(catalogue, nom = "Flo") {
  const parametres = { ...preparer(catalogue, nom, reglages), cartes: catalogue }, finies = [], textes = new Set(), aFaire = [[]];
  while (aFaire.length) {
    const suite = aFaire.pop(), p = Partie.rejouer(parametres, suite);
    for (let n = 0; p.demande; n++) {
      assert.ok(n < 300, "le tutoriel tourne en rond");
      const d = p.demande;
      if (d.genre !== "pause" && !d.options[0]) { p.repondre(1, role(p, 1, d)); continue; }
      limiter(p);
      // Mêmes situations que celles où l'écran s'arrête (voir avancer dans js/jeu.js)
      const g = guide(p), affichee = d.genre !== "pause" || (d.bilan ? d.pour !== 0 : d.pour === 0 || p.etat.actif === 0);
      if (affichee) { assert.ok(g, `rien à dire : tour ${p.etat.tour}, ${d.contexte ?? d.titre}`); textes.add(g.texte); }
      if (d.genre === "pause") { p.continuer(); continue; }
      const choix = d.max > 1 ? [d.options[0].slice(0, d.min).map((o) => o.id)] : d.options[0].map((o) => o.id);
      for (const c of choix.slice(1)) aFaire.push([...p.suite, [0, c]]);
      p.repondre(0, choix[0]);
    }
    finies.push(p);
  }
  return { finies, textes };
}

test("Toutes les façons de jouer le tutoriel mènent à la victoire, au même tour", () => {
  const { finies, textes } = toutJouer(cartes);
  assert.ok(finies.length >= 8, `${finies.length} parties`);
  for (const p of finies) {
    assert.equal(p.etat.vainqueur, 0);
    assert.equal(p.J(0).missions.length, 2);
    assert.equal(p.J(0).morts, 0);
    assert.equal(lecon(p), LECONS.length - 1);
  }
  for (const t of textes) {
    assert.ok(t.length < 330, `trop long pour un téléphone : ${t}`);
    assert.ok(!t.includes("\u2014") && !/undefined|null|NaN/.test(t), t);
    assert.equal(t.split("**").length % 2, 1, `gras mal fermé : ${t}`);
  }
});

test("Le tutoriel ne dépend ni des quantités de l'atelier, ni du pseudo", () => {
  const vides = cartes.map((c) => (Object.values(PIOCHES).flat().includes(c.id) ? { ...c, quantite: 0 } : c));
  assert.ok(toutJouer(vides, "Jasper").finies.every((p) => p.etat.vainqueur === 0 && p.nom(1) === "Marley"));
});

test("Sans ordre fixé, une partie se déroule comme avant", () => {
  const p = (plus) => new Partie({ cartes, joueurs: [{ nom: "A" }, { nom: "B" }], graine: 5, reglages, ...plus }).etat;
  assert.deepEqual(p({}).pioches, p({ ordre: null }).pioches);
  const prepare = p({ ordre: { premier: 1, pioches: { loot: ["loot-sac-a-dos"] } } });
  assert.equal(prepare.actif, 1);
  assert.equal(prepare.cartes[prepare.pioches.loot.at(-1)], "loot-sac-a-dos");
  assert.deepEqual([...prepare.pioches.loot].sort(), [...p({}).pioches.loot].sort());
});
