// Quantités de cartes choisies dans l'atelier. On ne garde que les écarts avec le catalogue : { "ave-zombie": 2 }.
// Une partie emporte ses quantités avec elle : les changer ensuite ne touche ni une partie commencée, ni son journal.

/** Nombre maximal d'exemplaires d'une même carte. */
export const MAXIMUM = 40;
/** En dessous, une partie à 6 joueurs manquerait de cartes. */
export const MINIMUM = { personnage: 6, aventure: 20, exploration: 20, loot: 60, depart: 30 };

export const quantite = (carte, q = {}) => q[carte.id] ?? carte.quantite;
export const totalPile = (cartes, q, pile) => cartes.reduce((n, c) => n + (c.pile === pile ? quantite(c, q) : 0), 0);
export const modifiees = (cartes, q) => cartes.filter((c) => quantite(c, q) !== c.quantite);

/** Écarte ce qui n'a plus de sens : carte disparue du catalogue, valeur impossible ou identique à l'origine, paquet trop petit. */
export function nettoyer(cartes, q) {
  const propre = {};
  for (const c of cartes) { const n = q?.[c.id]; if (Number.isInteger(n) && n >= 0 && n <= MAXIMUM && n !== c.quantite) propre[c.id] = n; }
  for (const [pile, min] of Object.entries(MINIMUM)) if (totalPile(cartes, propre, pile) < min) for (const c of cartes) if (c.pile === pile) delete propre[c.id];
  return propre;
}
/** Nouvelle quantité d'une carte, ramenée à ce qui est permis. */
export function borner(cartes, q, carte, n) {
  const autres = totalPile(cartes, q, carte.pile) - quantite(carte, q);
  return Math.min(MAXIMUM, Math.max(0, MINIMUM[carte.pile] - autres, Math.round(n) || 0));
}

/** Une carte peut-elle servir à ce que demande une quête ? (d'après sa fiche, sans tenir compte des effets en cours) */
const convient = (c, cible) => (cible.cartes ? cible.cartes.includes(c.id) || cible.cartes.includes(c.jumelle) : cible.famille ? Boolean(c.familles?.includes(cible.famille) || c.effets.some((e) => e.familles?.includes(cible.famille))) : cible.powerMin ? c.type === "creature" && c.power >= cible.powerMin : cible.type ? c.type === cible.type : c.emplacement === cible.emplacement);
/** Cartes encore en jeu, mais devenues inutiles à cause des quantités choisies. */
export function sansIssue(cartes, q) {
  const nom = Object.fromEntries(cartes.map((c) => [c.id, c.nom])), alertes = [];
  if (!cartes.some((c) => c.pile === "depart" && c.type === "arme" && quantite(c, q))) alertes.push({ id: "depart", texte: "Le paquet de départ n'a plus d'arme : elles seront prises dans le Loot." });
  const reste = (cible) => cartes.reduce((n, c) => n + (convient(c, cible) ? quantite(c, q) : 0), 0);
  for (const c of cartes) {
    if (!quantite(c, q)) continue;
    const demande = c.effets.find((e) => e.type === "demande"), rachat = c.effets.find((e) => e.type === "rachat"), pose = c.effets.find((e) => e.type === "poserSurQuete");
    const manque = demande?.elements.find((e) => reste(e) < demande.elements.filter((x) => JSON.stringify(x) === JSON.stringify(e)).length);
    if (manque) alertes.push({ id: c.id, texte: `« ${c.nom} » est impossible à terminer : pas assez de ${manque.cartes ? `« ${manque.cartes.map((id) => nom[id]).join(" ou ")} »` : { outil: "cartes Outil", papier: "cartes en papier", mod: "MODs", consommable: "consommables", creature: "créatures assez fortes" }[manque.famille ?? manque.type] ?? "cartes demandées"}.` });
    else if (rachat && !rachat.offres.some((o) => reste(o.cible))) alertes.push({ id: c.id, texte: `« ${c.nom} » n'a plus rien à acheter.` });
    else if (pose && !reste({ cartes: [pose.quete] })) alertes.push({ id: c.id, texte: `« ${c.nom} » ne sert plus à rien sans « ${nom[pose.quete]} ».` });
  }
  return alertes.filter((a, i) => alertes.findIndex((b) => b.texte === a.texte) === i);
}

const PILES = { aventure: "Aventure", exploration: "Exploration", loot: "Loot", depart: "Départ", personnage: "Personnages" };
/** « Cache de Bastos (3) » : distingue les cartes de même nom dont seule la valeur change. */
export const nomPrecis = (c) => (/-\d$/.test(c.id) && c.recompense?.valeur ? `${c.nom} (${c.recompense.valeur})` : c.nom);
/** Résumé lisible, à copier ou à joindre au journal d'une partie. */
export function resume(cartes, q) {
  return Object.keys(PILES).flatMap((pile) => {
    const l = modifiees(cartes, q).filter((c) => c.pile === pile);
    return l.length ? [`${PILES[pile]} (${totalPile(cartes, {}, pile)} → ${totalPile(cartes, q, pile)} cartes) : ${l.map((c) => `${nomPrecis(c)} ${c.quantite} → ${quantite(c, q)}`).join(", ")}`] : [];
  });
}

/** La 1.1 a changé ces quantités. Une partie ou un journal plus ancien garde les siennes : sans cela, il ne se rejouerait pas à l'identique. */
export const AVANT_1_1 = {
  empreintes: [590670400, -1476536196, 751141228],
  quantites: {"ave-exploration-entree": 10, "exp-par-ici-la-sortie": 18, "ave-la-bete-des-plaines": 2, "ave-prouve-ta-valeur": 2, "ave-cyberscalibur": 1, "ave-orage-detraqueur": 3, "ave-pluie-radio-acide": 3, "exp-trappe-a-pointes": 5, "exp-boulet-geant": 3, "ave-beau-temps": 2, "exp-banc-d-amneduses": 2, "ave-piege-a-corbours": 1, "ave-marley-le-producteur": 1, "ave-plus-de-papier": 1, "ave-trophee": 0, "ave-prime": 0, "ave-ravitaillement": 0},
};
/** La 1.3 a pris pour origine la répartition choisie par l'auteur dans l'atelier. Même protection pour les parties des versions 1.1 et 1.2. */
export const AVANT_1_3 = {
  empreintes: [185353517],
  quantites: {"ave-cyberscalibur": 2, "ave-la-bete-des-plaines": 4, "ave-prouve-ta-valeur": 3, "ave-victor-magnus": 2, "ave-the-elder-scroll": 1, "ave-exploration-entree": 6, "ave-marley-le-producteur": 0, "ave-piege-a-corbours": 0, "ave-le-collectionneur": 2, "ave-plus-de-papier": 0, "ave-beau-temps": 0, "ave-corbours": 1, "ave-licorne-bicylindre": 2, "ave-marouflard": 5, "ave-pneumocoq": 5, "ave-proto-pigeon": 5, "ave-raptor-laser": 4, "ave-flamand-gore": 3, "ave-slime": 6, "exp-banc-d-amneduses": 0, "exp-cache-de-bastos-1": 5, "exp-cache-de-bastos-2": 3, "exp-salle-du-tresor-1": 5, "exp-salle-du-tresor-2": 4, "exp-salle-du-tresor-3": 3, "exp-salle-du-tresor-4": 2, "exp-salle-du-tresor-5": 1, "exp-slime": 4, "exp-marouflard": 5, "exp-zombie": 5, "exp-netrunner": 3, "exp-rattatron": 5, "exp-gnome-chapardeur": 5, "exp-terrafuge": 5, "loot-sacoche-banane": 6, "loot-sac-a-main": 5, "loot-sac-a-dos": 4, "loot-valise": 3, "loot-bastos-perdu": 3, "loot-paire-de-bastos": 2, "loot-poignee-de-bastos": 1, "loot-barillet-garni": 1, "loot-chargeur-plein": 1, "dep-bat-a-clou": 2, "dep-stylet-d-assassin": 5, "dep-revolver-bolt-38": 1, "dep-bras-piston": 7, "dep-sacoche-banane": 4, "dep-sac-a-main": 4, "dep-skraps": 2, "dep-grenade-s-m-o-c-k": 7, "dep-bastos-perdu": 5, "dep-grasse-matinee": 4, "dep-repromaton": 3, "ave-trophee": 5, "ave-prime": 3},
};
/** Une partie plus ancienne que le catalogue, mais que l'on sait encore reprendre. */
export const connue = (empreinte) => [AVANT_1_1, AVANT_1_3].some((v) => v.empreintes.includes(empreinte));
/** Rend à une partie ancienne les quantités de son époque. Celles de la 1.0 passent après, car elles sont plus anciennes ; les réglages du joueur l'emportent toujours. */
export function adapter(empreinte, parametres) {
  if (!connue(empreinte)) return parametres;
  return { ...parametres, quantites: { ...AVANT_1_3.quantites, ...(AVANT_1_1.empreintes.includes(empreinte) ? AVANT_1_1.quantites : {}), ...parametres.quantites } };
}
