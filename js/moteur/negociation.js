// Négociation des adversaires gérés par l'ordinateur. Chacun pèse ce qu'il gagne, ce qu'il risque, l'avance de l'autre
// et le passé commun, puis marchande selon son caractère. Tout repose sur des informations visibles par la table.
// L'unité de compte est la carte Loot.

export const TEMPERAMENTS = [
  { nom: "calculateur", exigence: 1, prudence: 1, rancune: 1 },
  { nom: "conciliant", exigence: 0.5, prudence: 1, rancune: 0.6 },
  { nom: "gourmand", exigence: 1.7, prudence: 0.8, rancune: 0.8 },
  { nom: "rancunier", exigence: 1, prudence: 1, rancune: 2 },
  { nom: "prudent", exigence: 1, prudence: 1.7, rancune: 1 },
];
/** Caractère d'un adversaire. Celui d'un humain est inconnu : on le suppose calculateur. */
export const temperament = (p, j) => (p.J(j).ia ? TEMPERAMENTS[j % TEMPERAMENTS.length] : TEMPERAMENTS[0]);

/** Ce que perdrait un joueur s'il était battu dans ce combat. */
export function prixDeLaDefaite(p, j, c) {
  const J = p.J(j), prix = p.prixDefaite(j, c);
  if (prix !== null) return prix * (p.sacrifiables(j).length > prix + 3 ? 0.5 : 0.8);
  if (J.main.some((u) => p.effet(u, "fuite") || p.effet(u, "esquiverMort"))) return 1;
  if (J.bastos >= p.regles.prixRepromatologie) return 4;
  return 1 + J.bastos * 0.8 + J.main.length * 0.4 + J.equip.reduce((n, u) => n + p.profil(u).prix, 0) * 0.3;
}
/** Cette victoire donnerait-elle au chef la dernière carte de sa dernière mission ? */
function victoireImminente(p, j, uid) {
  const J = p.J(j), but = p.regles.missionsVictoire;
  return p.etat.quetes.some((q) => {
    const m = p.manquants(q);
    if (m.length !== 1 || !p.correspond(uid, m[0])) return false;
    return (but && J.missions.length + 1 >= but) || J.bastos + (p.effet(q.uid, "demande").bastos ?? 0) >= p.regles.bastosVictoire;
  });
}
const total = (p, c) => p.powerEquipe(c);
const disponibles = (p, c) => p.autres(c.chef).filter((k) => p.proche(c.chef, k) && !p.participants(c).includes(k) && !c.refus.includes(k));
/** Joueurs capables, à eux seuls, de faire gagner le combat. */
export const alliesPossibles = (p, c) => disponibles(p, c).filter((k) => total(p, c) + p.power(k, c).total >= p.powerAdverse(c));
/** Avec l'aide de k, un autre joueur encore disponible suffirait-il ? Il doit rester un Loot à lui promettre. */
const troisieme = (p, c, k, max) => max >= 2 && disponibles(p, c).some((x) => x !== k && total(p, c) + p.power(k, c).total + p.power(x, c).total >= p.powerAdverse(c));

/**
 * Point de vue d'un allié sollicité.
 * @returns {{mini:number, vise:number, motif:string}} mini : part en dessous de laquelle il refuse (Infinity : jamais) ;
 * vise : part qu'il réclame d'abord ; motif : ce qui pèse le plus contre l'accord.
 */
export function pointDeVueAllie(p, k, c, max) {
  const j = c.chef, K = p.J(k), t = temperament(p, k), marge = total(p, c) + p.power(k, c).total - p.powerAdverse(c);
  const aTrois = marge < 0 && p.power(k, c).total > 0 && troisieme(p, c, k, max);
  if (marge < 0 && !aTrois) return { mini: Infinity, vise: Infinity, motif: "faible" };
  if (victoireImminente(p, j, c.uid)) return { mini: Infinity, vise: Infinity, motif: "victoire" };
  const lien = p.etat.liens[k][j], avance = p.avance(j), temoins = p.autres(j).filter((x) => x !== k && p.proche(j, x) && p.J(x).main.length).length;
  const poids = {
    risque: ((marge <= 0 ? 0.2 : marge <= 2 ? 0.12 : 0.05) * Math.min(1, temoins / 2) + (aTrois ? 0.15 : 0)) * prixDeLaDefaite(p, k, c) * t.prudence,
    avance: avance >= 0.5 ? (avance - 0.4) * (avance >= p.avance(k) ? 4 : 2) : 0,
    rancune: lien < 0 ? -lien * 0.45 * t.rancune : 0,
    heritage: p.J(j).bastos < p.regles.prixRepromatologie ? 0.05 * (p.J(j).main.length + p.J(j).equip.length + p.J(j).bastos) : 0.25,
  };
  const contre = Object.values(poids).reduce((a, b) => a + b, 0) - Math.max(0, lien) * 0.4;
  const valeur = K.main.length >= p.limiteMain(K) ? 0.75 : K.main.length <= 2 ? 1.25 : 1; // une main pleine n'a que faire d'un Loot de plus
  const mini = contre <= -0.5 ? 0 : Math.max(1, Math.ceil(contre / valeur - 0.15));
  const motif = Object.entries(poids).sort((a, b) => b[1] - a[1])[0][0];
  if (aTrois) return mini < max ? { mini, vise: Math.min(max - 1, mini + (t.exigence > 1.2 ? 1 : 0)), motif: "trois" } : { mini: Infinity, vise: Infinity, motif };
  if (mini > max) return { mini: Infinity, vise: Infinity, motif };
  const seul = alliesPossibles(p, c).every((x) => x === k);
  const vise = Math.min(max, mini + Math.round((max - mini) * (seul ? 0.6 : 0.25) * t.exigence));
  return { mini, vise, motif: seul && vise > mini && poids[motif] < 1 ? "seul" : motif };
}
/** Réponse de l'allié : « oui », « non » ou « plus:n ». Il cède du terrain à chaque échange, sans passer sous son minimum. */
export function repondreAide(p, k, d, alea) {
  const s = d.sujet, { mini, vise } = pointDeVueAllie(p, k, s, s.max);
  if (mini === Infinity) return "non";
  const demande = Math.min(s.max, Math.max(mini, vise - (s.echange - 1)));
  if (s.part >= demande || (s.part >= mini && alea() < 0.2)) return "oui";
  return `plus:${demande}`;
}

/** Point de vue du chef : le meilleur allié à solliciter, ou null. */
export function choisirAllie(p, c) {
  const max = p.lootCreature(c) - p.lootPromis(c), seuls = alliesPossibles(p, c);
  let l = seuls.map((k) => ({ k, ...pointDeVueAllie(p, k, c, max) }));
  if (l.every((x) => x.mini === Infinity)) { // personne ne suffit ou n'accepte seul : on tente une alliance à trois
    const duo = disponibles(p, c).filter((k) => !seuls.includes(k)).map((k) => ({ k, ...pointDeVueAllie(p, k, c, max) })).filter((x) => x.mini !== Infinity);
    if (duo.length > 1) l = duo;
  }
  const cout = (x) => (x.mini === Infinity ? 99 : x.mini) + (p.avance(x.k) >= 0.6 ? 1 : 0) - p.etat.liens[c.chef][x.k] * 0.2;
  return l.sort((a, b) => cout(a) - cout(b))[0] ?? null;
}
/** Première offre : au plus juste, un peu en dessous pour un gourmand. */
export function promettre(p, j, d) {
  const { k, max } = d.sujet, { mini } = pointDeVueAllie(p, k, p.etat.combat, max);
  if (mini === Infinity) return max; // sans grand espoir : autant tout proposer
  return Math.max(0, Math.min(max, mini - (temperament(p, j).exigence > 1.2 ? 1 : 0)));
}
/** Réponse du chef à une exigence : « oui », « non » ou « offre:n ». */
export function repondreMarchandage(p, j, d) {
  const { k, veut, part, max, echange } = d.sujet, c = p.etat.combat, t = temperament(p, j);
  const autres = alliesPossibles(p, c).filter((x) => x !== k).map((x) => pointDeVueAllie(p, x, c, max).mini).filter((m) => m !== Infinity);
  // Une défaite coûte cher : sans autre allié, presque tout prix est bon. Avec un autre allié, on ne paie guère plus que lui.
  const limite = autres.length ? Math.min(max, Math.min(...autres) + 1) : prixDeLaDefaite(p, j, c) + max >= max * (1 + (p.avance(k) >= 0.8 ? 0.8 : 0)) ? max : Math.ceil(max / 2);
  const milieu = part + Math.ceil((veut - part) / 2);
  if (veut <= limite && (veut - part <= 1 || echange > 2 || t.exigence < 1)) return "oui";
  const offre = Math.min(limite, milieu);
  return offre > part && offre < veut ? `offre:${offre}` : veut <= limite ? "oui" : "non";
}

/** Ce que l'adversaire dit au joueur en prenant sa décision. */
export function replique(p, j, d, choix) {
  const s = d.sujet, n = (x) => `${x} Loot`;
  if (d.contexte === "promesse") {
    const c = p.etat.combat, manque = `J'ai ${total(p, c)} POWER, il m'en faut ${p.powerAdverse(c)}.`;
    return Number(choix) ? `${manque} ${n(choix)} si vous m'aidez ?` : `${manque} Un coup de main ? Je m'en souviendrai.`;
  }
  if (d.contexte === "marchandage") return choix === "oui" ? `${n(s.veut)}, c'est d'accord.` : choix === "non" ? "Trop cher. Je me débrouillerai sans vous." : `${n(choix.slice(6))}, c'est mon offre.`;
  const { motif } = pointDeVueAllie(p, j, s, s.max);
  if (choix === "oui" && motif === "trois") return "Je vous suis, mais il nous faut encore quelqu'un.";
  if (choix === "oui") return p.etat.liens[j][s.chef] >= 2 ? "Pour vous, toujours." : s.echange > 1 ? "Marché conclu." : "D'accord, je vous suis.";
  if (choix === "non") return { faible: "Même avec moi, vous n'y arriveriez pas.", victoire: "Pour vous offrir la victoire ? Non merci.", avance: "Vous êtes trop près de la victoire.", rancune: "Je n'ai pas oublié ce que vous m'avez fait.", risque: "Trop dangereux pour si peu de Loot." }[motif] ?? "Je n'ai rien à y gagner.";
  const prix = n(choix.slice(5));
  if (s.echange > 1) return Number(choix.slice(5)) <= pointDeVueAllie(p, j, s, s.max).mini ? `${prix}, c'est mon dernier prix.` : `${prix}, je peux descendre jusque-là.`;
  return { avance: `Vous avez déjà de l'avance : ce sera ${prix}.`, rancune: `Après ce que vous m'avez fait ? ${prix}, pas moins.`, risque: `C'est risqué. Il me faut ${prix}.`, seul: `Vous n'avez que moi sous la main : ${prix}.`, trois: `À trois, c'est jouable. ${prix} pour moi, et trouvez un autre allié.` }[motif] ?? `${prix} et je vous suis.`;
}
/** Opinion d'un adversaire, en quelques mots. */
export function humeur(p, k, envers) {
  return ["vous en veut beaucoup", "vous en veut", "se méfie de vous", "n'a pas d'avis sur vous", "vous apprécie", "vous fait confiance", "vous suivrait n'importe où"][p.etat.liens[k][envers] + 3];
}
