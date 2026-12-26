// Partie jouée sur plusieurs appareils. Chacun fait tourner le même moteur ; seuls les choix des humains circulent,
// numérotés dans un ordre unique. L'ordinateur est rejoué partout à l'identique : son hasard est tiré de l'état de la partie.
import { decider } from "./ia.js";

/** Résumé chiffré de la situation : s'il diffère entre deux appareils, ils ne montrent plus la même partie. */
export const controle = (p) => (p.etat.alea ^ Math.imul(p.suite.length + 1, 0x9e3779b1) ^ Math.imul(p.etat.journal.length, 0x85ebca6b)) >>> 0;

function hasardCommun(p) {
  let g = controle(p);
  return () => {
    let t = (g = (g + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Choix de l'ordinateur, le même sur tous les appareils. */
export const deciderEnCommun = (p, robot, d) => decider(p, robot, d, hasardCommun(p));

const humains = (p) => p.etat.joueurs.filter((J) => !J.ia).length;
/**
 * Applique un choix reçu. Un choix impossible est ignoré : le résultat est le même partout.
 * @param {{j:number, c:string|string[]|{corriger:object}, hote:boolean}} e
 * @returns {boolean} Le choix a-t-il été appliqué ?
 */
export function appliquer(p, { j, c, hote }) {
  const x = c?.corriger;
  if (x?.quoi === "ia") {
    // Un absent peut être confié à l'ordinateur, tant qu'il reste un humain. Une place ne se reprend que par celui qui l'occupe.
    if (!p.J(x.j) || p.J(x.j).ia === x.valeur || (x.valeur ? humains(p) < 2 : x.j !== j)) return false;
  } else if (x && !hote) return false;
  try {
    x ? p.corriger(x) : p.repondre(j, c);
    return true;
  } catch { return false; }
}
