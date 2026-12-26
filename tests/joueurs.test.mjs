// Version pour les testeurs, et cartes qui changent la phase d'aventure.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { Partie } from "../js/moteur/partie.js";
import { nettoyer } from "../js/moteur/quantites.js";

const racine = new URL("../", import.meta.url), lire = (f) => JSON.parse(readFileSync(new URL(f, racine), "utf8"));
const { cartes } = lire("donnees/cartes.json");

test("« Grasse matinée » est proposée avec les boutons du tour, sans avoir à toucher la carte", () => {
  const p = new Partie({ cartes, joueurs: [{ nom: "A" }, { nom: "B", ia: true }], graine: 3, reglages: lire("donnees/reglages.json") });
  const u = p.etat.cartes.findIndex((c) => (c.id ?? c) === "loot-grasse-matinee");
  p.J(0).main.push(u);
  const o = p.actionsLibres(0, "entretien").find((x) => x.id === `dormir:${u}`);
  assert.equal(o?.enVue, true);
});

test("La version pour les testeurs contient le jeu, mais ni l'atelier, ni les outils", () => {
  execFileSync("sh", ["outils/preparer-joueurs.sh"], { cwd: racine });
  const la = (f) => existsSync(new URL(`joueurs/${f}`, racine));
  for (const f of ["index.html", "docs/livret-regles.md", "js/jeu.js", "js/moteur/partie.js", "donnees/cartes.json", "donnees/version-joueurs.json", "_headers"]) assert.ok(la(f), f);
  for (const f of ["js/atelier.js", "js/cadrage.js", "outils", "tests", "README.md", ".git"]) assert.ok(!la(f), f);
  assert.match(readFileSync(new URL("joueurs/index.html", racine), "utf8"), /data-version="joueurs"/);
});

test("Les quantités montrées aux testeurs sont toutes valables", () => {
  const { quantites } = lire("donnees/version-joueurs.json").atelier;
  assert.deepEqual(nettoyer(cartes, quantites), quantites);
});
