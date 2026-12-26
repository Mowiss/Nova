// Rejoue une partie à partir de son journal téléchargé. Exemple : node outils/relire.mjs nova-partie-2026-12-26-14h03.txt
// Si la partie vient d'une version plus ancienne, se placer d'abord sur cette version du projet.
import { readFileSync } from "node:fs";
import { Partie } from "../js/moteur/partie.js";
import { DEBUT_DONNEES } from "../js/rapport.js";
import { adapter } from "../js/moteur/quantites.js";

const lire = (f) => JSON.parse(readFileSync(new URL(`../donnees/${f}.json`, import.meta.url), "utf8"));
const { cartes } = lire("cartes"), avant = lire("quantites-avant-0.8");
const texte = readFileSync(process.argv[2], "utf8");
const [recit, donnees] = texte.split(DEBUT_DONNEES);
const { version, empreinte, parametres, suite, titres = {} } = JSON.parse(donnees);
// Titres en vigueur pendant la partie : ceux de l'atelier et, avant la 0.9, l'ancien nom de l'Assurance vie.
if (Number(version) < 0.9) titres["loot-repromaton"] = "Repromaton";
for (const c of cartes) c.nom = titres[c.id] ?? c.nom;
// Avant la 0.8, les paquets n'avaient pas les mêmes quantités et les cartes Bastos n'existaient pas.
if (empreinte === avant.empreinte) parametres.quantites = { ...Object.fromEntries(cartes.map((c) => [c.id, avant.quantites[c.id] ?? 0])), ...parametres.quantites };
const p = new Partie({ ...adapter(empreinte, parametres), cartes }), courbe = [];
const suivre = () => { while (p.demande?.genre === "pause") { if (p.demande.bilan) courbe.push([p.etat.tour, p.nom(p.etat.actif), ...p.etat.joueurs.map((J) => `${J.missions.length} M / ${J.bastos} B / ${p.power(J.id).total} P`)]); p.continuer(); } };
for (const pas of suite) { suivre(); Array.isArray(pas) ? p.repondre(...pas) : p.corriger(pas.corriger); }
suivre();
const ecrit = recit.split("\n").filter((l) => /^\[[\d:-]+\]/.test(l)).map((l) => l.replace(/^\[[\d:-]+\] (--- Tour \d+ --- )?/, ""));
const fidele = ecrit.every((l, i) => l === p.etat.journal[i]?.texte);
console.log(`Version ${version}, ${p.etat.tour} tours, vainqueur : ${p.etat.vainqueur === null ? "aucun" : p.nom(p.etat.vainqueur)}. Partie rejouée ${fidele ? "à l'identique" : "DIFFÉREMMENT du journal"}.`);
console.table(courbe.map(([tour, actif, ...l]) => ({ tour, actif, ...Object.fromEntries(l.map((x, i) => [p.nom(i), x])) })));
