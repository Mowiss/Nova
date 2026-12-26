// Ce que l'écran doit pouvoir expliquer : qui vise qui, et quelle carte détruit un objet.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { decider } from "../js/moteur/ia.js";
import { Partie } from "../js/moteur/partie.js";

const lire = (f) => JSON.parse(readFileSync(new URL(`../donnees/${f}.json`, import.meta.url), "utf8"));
const { cartes } = lire("cartes"), reglages = { ...lire("reglages"), delaiReaction: 0 };
function jouer(graine) {
  const p = new Partie({ cartes, joueurs: ["Ada", "Bob", "Cléo", "Dan"].map((nom) => ({ nom, ia: true })), graine, reglages });
  for (let i = 0; p.demande && p.etat.tour < 150 && i < 40000; i++) p.demande.genre === "pause" ? p.continuer() : p.repondre(p.demande.joueurs[0], decider(p, p.demande.joueurs[0], p.demande));
  return p;
}
const parties = [11, 12, 13, 14, 15, 16].map(jouer), lignes = parties.flatMap((p) => p.etat.journal.map((l) => ({ p, l })));

test("chaque Fourberie jouée sur quelqu'un indique son auteur et sa cible", () => {
  const visees = lignes.filter(({ l }) => / joue « .+ » sur /.test(l.texte));
  assert.ok(visees.length > 8, `${visees.length} cartes visant un joueur`);
  for (const { p, l } of visees) {
    assert.equal(l.evenement?.type, "vise", l.texte);
    assert.ok(l.texte.startsWith(`${p.nom(l.evenement.par)} joue`) && l.texte.endsWith(` sur ${p.nom(l.evenement.j)}.`), l.texte);
  }
});
test("un objet détruit par une créature ou un piège nomme la carte responsable", () => {
  const perdus = lignes.filter(({ l }) => / est (dissous|dévoré|abandonné)\.$/.test(l.texte));
  assert.ok(perdus.length > 5);
  const attendu = { dissous: "dissoutPireObjet", "dévoré": "devoreMeilleurObjet", "abandonné": "perdreMeilleurObjet" };
  for (const { p, l } of perdus) assert.ok(p.effet(l.evenement.cause, attendu[l.texte.match(/est (\S+)\.$/)[1]]), l.texte);
});
test("tirer avec une arme à feu ne la fait pas perdre", () => {
  let tirs = 0;
  for (let graine = 21; graine < 27; graine++) {
    const p = new Partie({ cartes, joueurs: ["Ada", "Bob", "Cléo"].map((nom) => ({ nom, ia: true })), graine, reglages });
    for (let i = 0; p.demande && p.etat.tour < 150 && i < 40000; i++) {
      if (p.demande.genre === "pause") { p.continuer(); continue; }
      const j = p.demande.joueurs[0], c = decider(p, j, p.demande);
      p.repondre(j, c);
      if (String(c).startsWith("activer:")) { tirs++; assert.ok(p.J(j).equip.includes(Number(c.slice(8)))); }
    }
  }
  assert.ok(tirs > 3);
});
