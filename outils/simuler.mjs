// Fait jouer l'ordinateur contre lui-même. Exemple : node outils/simuler.mjs 300 4
// Réglages, dans l'ordre : nombre de parties, de joueurs, première graine, Bastos pour gagner, missions pour gagner.
// Vérifie qu'aucune partie ne se bloque et qu'aucune carte ne disparaît, puis affiche des statistiques d'équilibrage.
import { readFileSync } from "node:fs";
import { Partie } from "../js/moteur/partie.js";
import { decider } from "../js/moteur/ia.js";

const lire = (f) => JSON.parse(readFileSync(new URL(`../donnees/${f}.json`, import.meta.url), "utf8"));
const { cartes } = lire("cartes"), reglages = lire("reglages");
const [parties = 200, nombre = 4, depart = 1, victoire = reglages.bastosVictoire, missions = reglages.missionsVictoire] = process.argv.slice(2).map(Number);
reglages.bastosVictoire = victoire;
reglages.missionsVictoire = missions;
const LIMITE = 1500;

export function hasard(graine) {
  let a = graine >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Chaque carte doit se trouver à un endroit, et un seul. */
export function verifierCartes(p) {
  const E = p.etat, vues = [];
  for (const z of [...Object.values(E.pioches), ...Object.values(E.defausses)]) vues.push(...z);
  for (const J of E.joueurs) { vues.push(...J.main, ...J.equip, ...J.devant); const h = J.heros ?? J.reserve; if (h !== null) vues.push(h); }
  for (const q of E.quetes) vues.push(q.uid, ...q.depots, ...q.objets, ...q.victimes, ...q.empilees);
  for (const a of Object.values(E.attaches)) vues.push(...(a.pieces ?? []), ...(a.ensemble ?? []), ...(a.ameliorations ?? []), ...(a.colle !== undefined ? [a.colle] : []));
  if (E.environnement !== null) vues.push(E.environnement);
  if (new Set(vues).size !== vues.length) throw new Error(`Carte en double : ${vues.filter((u, i) => vues.indexOf(u) !== i).map((u) => E.cartes[u])}`);
  if (vues.length !== E.cartes.length) { const s = new Set(vues); throw new Error(`Carte perdue : ${E.cartes.filter((_, u) => !s.has(u))}`); }
  for (const J of E.joueurs) if (J.bastos < 0) throw new Error(`Bastos négatifs pour ${J.nom}`);
}

if (process.argv[1]?.endsWith("simuler.mjs")) {
  const st = { tours: [], morts: 0, limite: 0, missions: 0, demandes: 0, accords: 0, exigences: 0, heros: {}, jouees: {} };
  const debut = Date.now();
  for (let g = depart; g < depart + parties; g++) {
    const joueurs = Array.from({ length: nombre }, (_, i) => ({ nom: `J${i + 1}`, ia: true }));
    const p = new Partie({ cartes, joueurs, graine: g, reglages }), alea = hasard(g * 7919);
    let pas = 0, dernier = -1;
    try {
      while (p.demande && p.etat.tour < LIMITE) {
        if (++pas > 200000) throw new Error("Boucle sans fin");
        const d = p.demande;
        if (p.etat.tour !== dernier && d.contexte === "entretien") { dernier = p.etat.tour; verifierCartes(p); }
        if (d.genre === "pause") p.continuer();
        else { const j = d.joueurs[0]; p.repondre(j, decider(p, j, d, alea)); }
      }
    } catch (e) { console.error(`Graine ${g}, tour ${p.etat.tour}, ${p.demande?.contexte}`); console.error(p.etat.journal.slice(-8).map((x) => x.texte).join("\n")); throw e; }
    if (p.etat.vainqueur === null) { st.limite++; continue; }
    st.tours.push(p.etat.tour / nombre);
    if (p.etat.journal.at(-1).texte.includes("missions")) st.missions++;
    for (const l of p.etat.journal) if (l.ton === "negociation") { if (/ aide /.test(l.texte)) { st.accords++; st.demandes++; } else if (/refuse|Pas d'accord/.test(l.texte)) st.demandes++; else if (/réclame/.test(l.texte)) st.exigences++; }
    p.etat.joueurs.forEach((J) => { st.morts += J.morts; const h = J.heros === null ? null : p.def(J.heros).nom; if (h) { st.heros[h] ??= [0, 0]; st.heros[h][1]++; if (J.id === p.etat.vainqueur) st.heros[h][0]++; } });
    if (g === depart) { const q = Partie.rejouer({ cartes, joueurs, graine: g, reglages }, p.suite); while (q.demande?.genre === "pause") q.continuer(); if (JSON.stringify(q.etat) !== JSON.stringify(p.etat)) throw new Error("La partie rejouée diffère de l'originale"); }
  }
  st.tours.sort((a, b) => a - b);
  const q = (x) => st.tours[Math.floor((st.tours.length - 1) * x)]?.toFixed(0);
  console.log(`${parties} parties à ${nombre} joueurs en ${((Date.now() - debut) / 1000).toFixed(1)} s ; ${st.limite} sans vainqueur après ${LIMITE} tours.`);
  console.log(`Tours par joueur : médiane ${q(0.5)}, de ${q(0.1)} à ${q(0.9)} dans 80 % des cas. Morts par partie : ${(st.morts / parties).toFixed(1)}.`);
  console.log(`Victoires aux missions : ${Math.round((100 * st.missions) / st.tours.length)} %. Par partie : ${(st.demandes / parties).toFixed(1)} demandes d'aide, ${(st.exigences / parties).toFixed(1)} exigences, ${(st.accords / parties).toFixed(1)} accords.`);
  console.log("Victoires par personnage en fin de partie :", Object.entries(st.heros).map(([h, [v, t]]) => `${h} ${Math.round((100 * v) / t)} %`).join(", "));
}
