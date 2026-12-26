import { resume } from "./moteur/quantites.js";

// Journal complet d'une partie, à lire ou à transmettre pour analyse. La dernière ligne permet de rejouer la partie à l'identique.
export const DEBUT_DONNEES = "DONNÉES POUR REJOUER LA PARTIE (ne pas modifier)";

/** 754 secondes : « 12:34 » */
export function minutes(s) {
  if (s === undefined || s === null) return "--:--";
  const d = (n) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${d(Math.floor(s / 60) % 60)}:${d(s % 60)}` : `${d(Math.floor(s / 60))}:${d(s % 60)}`;
}

/** « 3 missions ou 20 Bastos » */
export const objectif = (R) => `${R.missionsVictoire ? `${R.missionsVictoire} missions ou ` : ""}${R.bastosVictoire} Bastos`;
/** Règles essayées puis abandonnées, encore actives dans une ancienne partie. */
export function reglesEssai(R) {
  return [R.deuxCartes && "deux cartes piochées, une gardée", R.cachesGardees && `caches gardées (${R.cachesGardees} POWER par Bastos)`].filter(Boolean).join(" ; ");
}
export function texteJournal({ cartes, partie, parametres, heures, debutPartie, annulations, empreinte, version, titres = {}, titresLisibles = [] }) {
  const E = partie.etat, R = partie.regles, date = new Date(debutPartie);
  const jeu = heures.reduce((n, s, i) => n + Math.min(300, i ? s - heures[i - 1] : 0), 0);
  const corrections = partie.suite.filter((x) => !Array.isArray(x) && x.corriger.quoi !== "ia").length;
  const bilan = E.joueurs.map((J) => {
    const siens = E.journal.filter((l) => l.texte.startsWith(`${J.nom} gagne `) && l.ton === "gain").map((l) => l.texte.slice(J.nom.length).match(/^ gagne (\d+) Bastos(.*)\.$/)).filter(Boolean);
    const total = (l) => l.reduce((n, m) => n + Number(m[1]), 0);
    const heros = J.heros !== null ? partie.def(J.heros).nom : J.reserve !== null ? `${partie.def(J.reserve).nom}, en attente de retour` : "sans personnage";
    return `${J.nom} (${J.ia ? "ordinateur" : "humain"}, ${heros}) : ${J.missions.length} mission${J.missions.length > 1 ? "s" : ""}, ${J.bastos} Bastos, POWER ${partie.power(J.id).total}, ${J.morts} mort${J.morts > 1 ? "s" : ""}. Bastos gagnés : ${total(siens)}, dont ${total(siens.filter((m) => !m[2]))} trouvés ou volés.`;
  });
  const lignes = E.journal.map((l, i) => `[${minutes(heures[i])}] ${l.ton === "tour" ? `--- Tour ${l.tour} --- ` : ""}${l.texte}`);
  const quand = date.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
  const d = (n) => String(n).padStart(2, "0");
  return {
    date: quand,
    fichier: `nova-partie-${date.getFullYear()}-${d(date.getMonth() + 1)}-${d(date.getDate())}-${d(date.getHours())}h${d(date.getMinutes())}.txt`,
    texte: [
      "JOURNAL DE PARTIE NOVA", "",
      `Version du jeu : ${version}`,
      `Début : ${quand}`,
      `Durée de jeu : ${minutes(jeu)} (les arrêts comptent pour 5 minutes au plus)`,
      `Objectif : ${objectif(R)}. Temps pour réagir : ${R.delaiReaction ? `${R.delaiReaction} secondes` : "sans limite"}.`,
      ...(reglesEssai(R) ? [`Règles à l'essai : ${reglesEssai(R)}.`] : []),
      ...(parametres.quantites ? ["Paquets modifiés dans l'atelier :", ...resume(cartes, parametres.quantites).map((l) => `  ${l}`)] : ["Paquets de cartes : quantités d'origine."]),
      ...(titresLisibles.length ? [`Titres modifiés dans l'atelier : ${titresLisibles.join(", ")}.`] : []),
      `Résultat : ${E.vainqueur === null ? `partie en cours, tour ${E.tour}` : `${partie.nom(E.vainqueur)} gagne au tour ${E.tour}`}`,
      `Choix annulés : ${annulations}. Corrections manuelles : ${corrections}.`, "",
      "JOUEURS", ...bilan, "",
      "DÉROULEMENT (minutes:secondes depuis le début)", ...lignes, "",
      DEBUT_DONNEES, JSON.stringify({ version, empreinte, parametres, ...(titresLisibles.length ? { titres } : {}), suite: partie.suite }), "",
    ].join("\n"),
  };
}
