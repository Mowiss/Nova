// Première partie guidée : une vraie partie contre un adversaire, avec les vraies règles.
// Seul l'ordre des pioches est fixé, et l'adversaire suit un rôle. À chaque décision, le guide explique et ne laisse que les choix utiles.
// Tout se déduit de la situation : annuler un choix ou recommencer ne demande rien de particulier.

const MOI = 0, LUI = 1;
const STYLET = "loot-stylet-d-assassin", BRAS = "loot-bras-piston", SACOCHE = "loot-sacoche-banane", GRENADE = "loot-grenade-s-m-o-c-k", BASTOS = "loot-bastos-perdu", GRIMOIRE = "loot-grimoire-boule-de-feu";
const PARADE = "loot-un-plan-previsible", VOL = "loot-mains-baladeuses", HEROS = "hero-la-trifide", HEROS_LUI = "hero-l-elfe";
const GNOME = "ave-gnome-chapardeur", RAPTOR = "ave-raptor-laser", FLAMAND = "ave-flamand-gore", LAPILOPE = "ave-lapilope", PORTE = "ave-exploration-entree", SORTIE = "exp-par-ici-la-sortie", CACHE = "exp-cache-de-bastos-2";
const RAVITAILLEMENT = "ave-ravitaillement", TROPHEE = "ave-trophee";

/** Cartes dans l'ordre où elles sont piochées, les deux joueurs confondus. */
export const PIOCHES = {
  aventure: [GNOME, RAVITAILLEMENT, RAPTOR, "ave-proto-pigeon", PORTE, PORTE, FLAMAND, TROPHEE, LAPILOPE],
  exploration: [CACHE, "exp-cache-de-bastos-1", SORTIE, SORTIE],
  // Les 5 premières cartes de chaque joueur, puis celles gagnées en route
  loot: [STYLET, BRAS, BASTOS, SACOCHE, GRENADE, /* l'adversaire */ GRIMOIRE, SACOCHE, "loot-grasse-matinee", "loot-trou-dans-le-mur", "loot-skraps", PARADE, "loot-soda-novacola", "loot-soda-novacola", "loot-p-q-uantique", VOL, "loot-sac-a-dos"],
};
export const LECONS = ["Préparation", "Le combat", "L'entraide et les missions", "Les Fourberies et le donjon", "La défaite", "La victoire"];

/** Paramètres de la partie. Les quantités de l'atelier sont ignorées, et complétées si une carte du tutoriel venait à manquer. */
export function preparer(cartes, nom, reglages) {
  const besoin = {}, quantites = {};
  for (const id of Object.values(PIOCHES).flat()) besoin[id] = (besoin[id] ?? 0) + 1;
  for (const c of cartes) if (besoin[c.id] > c.quantite) quantites[c.id] = besoin[c.id];
  return {
    tutoriel: true, graine: 2026, ordre: { premier: MOI, pioches: PIOCHES }, quantites,
    joueurs: [{ nom }, { nom: nom === "Jasper" ? "Marley" : "Jasper", ia: true }],
    reglages: { ...reglages, missionsVictoire: 2, bastosVictoire: 10, delaiReaction: 0 },
  };
}
export const lecon = (p) => Math.ceil(p.etat.tour / 2);

/** Rôle de l'adversaire : il s'équipe, aide contre 1 Loot, et tente un vol pendant le troisième tour du joueur. */
export function role(p, j, d) {
  const l = d.options[j], id = (u) => p.etat.cartes[u], trouver = (f) => l.find(f)?.id;
  switch (d.contexte) {
    case "heros": return trouver((o) => id(o.uid) === HEROS_LUI) ?? l[0].id;
    case "preparation": return trouver((o) => o.id.startsWith("equiper:") && [GRIMOIRE, SACOCHE].includes(id(o.uid))) ?? "suite";
    case "reaction": return (p.etat.actif === MOI && lecon(p) === 3 && id(d.uid) === PORTE && trouver((o) => id(o.uid) === VOL)) || "passer";
    case "vol": return trouver((o) => id(o.uid) === STYLET) ?? l[0].id;
    case "aide": return d.sujet.part ? "oui" : trouver((o) => o.id === "plus:1") ?? "oui";
    case "combat": return trouver((o) => o.id === "combattre") ?? "renoncer";
    case "entretien": return "suite";
    case "quete": return "fin";
  }
  if (d.contexte.startsWith("cible:")) return trouver((o) => o.j === MOI) ?? l[0].id;
  if (d.min > 1) return l.slice(0, d.min).map((o) => o.id);
  return d.defaut ?? l[0].id;
}

/**
 * Ce que dit le guide dans la situation actuelle, et les choix qu'il laisse.
 * @returns {{ texte: string, permis?: (o: object) => boolean } | null}  null : rien à dire, le joueur fait comme il veut
 */
export function guide(p) {
  const d = p.demande, E = p.etat, J = p.J(MOI), lui = p.nom(LUI);
  if (!d) return null;
  const id = (u) => (u === null || u === undefined ? null : E.cartes[u]), nom = (x) => `**${p.cat[x].nom}**`;
  const power = p.power(MOI).total, l = lecon(p), revelee = id(E.revelee), dit = (texte, permis) => ({ texte, permis });
  const seul = (...debuts) => (o) => debuts.some((x) => o.id === x || o.id.startsWith(`${x}:`));
  const aEquiper = [STYLET, BRAS, SACOCHE].find((x) => J.main.some((u) => id(u) === x));

  if (d.bilan) {
    if (l === 1) return dit(`${lui} a joué à son tour. Il a révélé une quête, ${nom(RAVITAILLEMENT)} : elle reste **sur la table, ouverte à tous**. Elle demande 2 consommables et compte comme une **mission**.`);
    if (l === 2) return dit(`Votre première mission est **acquise**, même si votre personnage meurt plus tard. Pendant ce temps, ${lui} a gagné un combat et pioché un Loot. Méfiez-vous…`);
    if (l === 3) return dit(`${lui} est entré en Intérieur à son tour. Retenez-le : on n'aide et on ne vise que les joueurs qui sont dans le **même lieu** que soi.`);
    if (l === 4) return dit(`${lui} est ressorti et a révélé ${nom(TROPHEE)} : la quête demande une créature de **4 POWER ou plus**, donnée juste après l'avoir vaincue. C'est votre chance !`);
    return null;
  }
  if (d.genre === "pause") {
    const derniere = E.journal.at(-1);
    if (d.titre === "Victoire") return l === 1 ? dit(`Gagné ! Vous avez pioché 1 Loot : ${nom(PARADE)}. Gardez cette carte, elle vous servira bientôt.`)
      : l === 2 ? dit(`Gagné ! ${lui} reçoit 1 Loot tiré au hasard, les 2 autres sont pour vous. Ce sont des **consommables** : juste ce que demande la quête.`) : null;
    if (d.titre === "Défaite") return E.combat ? dit("Perdu, mais pas mort. Voyons comment vous en sortir.")
      : dit(`**Et sans assez de cartes à défausser ?** ${nom("loot-repromaton")} vous sauve. Sinon, vous payez 5 Bastos. Sinon, votre personnage **meurt** : ses cartes et ses Bastos vont aux autres. Il revient au tour suivant, avec de nouvelles cartes et **toutes ses missions**.`);
    if (id(derniere?.uid) === VOL) return dit(`Quand une carte est révélée, les autres joueurs peuvent réagir avec une **Fourberie**. ${lui} en profite pour essayer de voler votre arme !`);
    if (id(derniere?.uid) === PARADE) return dit("Bien joué : le vol est annulé et votre arme reste à vous. Une carte jouée part à la défausse.");
    if (derniere?.evenement?.type === "lieu") return dit(J.lieu === "interieur" ? "Vous voilà en **Intérieur**. En franchissant une porte, on **pioche aussitôt** dans le nouveau paquet : voyons ce que cache ce donjon."
      : "Vous revoilà en **Surface**, où l'on trouve les quêtes. Et comme vous venez de franchir une porte, vous piochez aussitôt une carte **Aventure**.");
    if (revelee === CACHE && derniere?.ton === "gain") return dit(`Vous avez **${J.bastos} Bastos**. Ils servent à survivre, à marchander avec certaines cartes, et surtout à gagner : 10 suffisent dans cette partie.`);
    switch (revelee) {
      case GNOME: return dit(`Une créature ! Elle a **${p.cat[GNOME].power} POWER** et rapporte **1 Loot**, c'est-à-dire une carte. Vous avez ${power} POWER : c'est gagné d'avance.`);
      case RAPTOR: return dit(`Un gros morceau : **${p.cat[RAPTOR].power} POWER**, et vous n'en avez que ${power}. Seul, vous perdez. Mais il rapporte **3 Loot**, de quoi intéresser ${lui}.`);
      case PORTE: return dit("Une porte ! Cette carte vous fait entrer en **Intérieur**, dans un donjon.");
      case CACHE: return dit("Des Bastos ! En Intérieur, on ne trouve pas de quêtes, mais des trésors, des créatures et des pièges.");
      case SORTIE: return dit("La sortie ! Cette carte vous ramène à l'air libre.");
      case FLAMAND: return dit(`Aïe : **${p.cat[FLAMAND].power} POWER** contre ${power}. Et ${lui} est encore en Intérieur : il ne peut pas vous aider. Cette fois, vous allez perdre.`);
      case LAPILOPE: return dit(`**${p.cat[LAPILOPE].power} POWER**, et vous en avez ${power}. Une égalité suffit pour gagner, et c'est la créature qu'il vous faut !`);
    }
    return null;
  }
  if (!d.options[MOI]) return null;
  switch (d.contexte) {
    case "heros": return dit(`Bienvenue sur Aldébaran ! Vous allez apprendre le jeu en 5 tours, contre ${lui}. Le premier qui accomplit **2 missions** ou réunit **10 Bastos** gagne. Choisissez ${nom(HEROS)} : elle a +1 POWER en Surface.`, (o) => id(o.uid) === HEROS);
    case "preparation":
      if (aEquiper) return dit({
        [STYLET]: `Voici vos cartes de départ, en bas de l'écran. Touchez ${nom(STYLET)}, puis « Équiper ». **Une arme gardée en main ne donne aucun POWER.**`,
        [BRAS]: `Votre POWER passe à ${power}. Équipez aussi ${nom(BRAS)} : ce MOD renforce les armes de corps à corps.`,
        [SACOCHE]: `Vous avez ${power} POWER. Équipez ${nom(SACOCHE)} : un sac permet de garder plus de cartes en main.`,
      }[aEquiper], (o) => o.id.startsWith("equiper:") && id(o.uid) === aEquiper);
      return dit(`Vous avez **${power} POWER** : c'est votre force au combat. Touchez « Je suis prêt ».`, seul("suite"));
    case "entretien":
      if (d.options[MOI].some((o) => o.id.startsWith("encaisser:"))) return dit(`À vous ! Un tour commence par l'**entretien** : on s'équipe et on encaisse. Touchez ${nom(BASTOS)} dans votre main, puis encaissez.`, seul("encaisser"));
      return dit(l === 1 ? "Place à l'**aventure** : touchez la pioche Aventure, ou le bouton pour piocher."
        : l === 2 ? "À vous. Rien à équiper cette fois : piochez une carte Aventure."
        : l === 3 ? "Il vous faut une deuxième mission. Piochez une carte Aventure."
        : l === 4 ? "Vous êtes toujours en Intérieur : c'est donc la pioche **Exploration** qui vous attend."
        : "Il ne vous manque qu'**une mission** pour gagner. Piochez !", seul("suite"));
    case "combat":
      if (l === 2 && !E.combat.aides.length) return dit(`Demandez de l'aide : les POWER **s'additionnent**. ${lui} en a ${p.power(LUI).total}, et ${power} + ${p.power(LUI).total} = ${power + p.power(LUI).total}. Juste assez !`, seul("aide"));
      if (l === 2) return dit(`Vous voilà à ${p.powerEquipe(E.combat)} contre ${p.powerAdverse(E.combat)}. Celui qui aide partage aussi le risque : en cas de défaite, ${lui} paierait comme vous. Combattez !`, seul("combattre"));
      if (l === 4) return dit(`Perdre un combat coûte **autant de cartes que le Loot** de la créature : ici, ${p.prixDefaite(MOI, E.combat)}. Abandonnez pour voir ce qui se passe.`, seul("renoncer"));
      return dit(l === 1 ? "Pour gagner, il suffit d'**égaler ou de dépasser** le POWER de la créature. Combattez !" : "Combattez !", seul("combattre"));
    case "promesse": return dit(`Que promettre à ${lui} ? Seulement du **Loot à gagner dans ce combat**, jamais vos Bastos ni vos cartes. Essayez « Rien du tout » pour le voir marchander.`, seul("0", "1"));
    case "marchandage": return dit(`${lui} réclame sa part. On peut accepter, proposer moins ou refuser. Ici, vous avez besoin de lui : acceptez.`, seul("oui"));
    case "reaction": return dit(`Vous avez la parade : ${nom(PARADE)} annule n'importe quelle Fourberie. Jouez-la !`, (o) => id(o.uid) === PARADE);
    case "quete": {
      const reste = E.quetes.find((q) => id(q.uid) === RAVITAILLEMENT), donnable = (o) => o.id.startsWith("deposer:") && id(o.uid) !== GRENADE;
      if (!reste || !d.options[MOI].some(donnable)) return dit("Vous avez fait tout ce qui était possible. Terminez votre tour.", seul("fin"));
      return dit(reste.depots.length ? "Encore un ! **Celui qui donne le dernier élément** remporte seul la mission et la récompense."
        : `Le tour se termine par les **quêtes**. Donnez un consommable à ${nom(RAVITAILLEMENT)}.`, donnable);
    }
    case "fuite": return dit(`Deux solutions : **fuir** avec ${nom(GRENADE)}, qui ne coûte que cette carte, ou **défausser 2 cartes** de votre main ou de votre équipement. À vous de choisir !`);
    case "defausser": return dit("Touchez les 2 cartes, puis validez. Le guide met votre arme et votre MOD à l'abri : ils vous serviront au prochain tour. Dans une vraie partie, vous choisissez librement.", (o) => ![STYLET, BRAS].includes(id(o.uid)));
    case "depouille": return dit(`Donnez la créature à ${nom(TROPHEE)} : ce sera votre **deuxième mission**, et la victoire !`, seul("oui"));
  }
  return null;
}
/** Retire de la décision en cours les choix que le guide ne propose pas. Il en laisse toujours au moins un. */
export function limiter(p) {
  const d = p.demande, l = d?.options?.[MOI], permis = l && guide(p)?.permis;
  if (!permis) return;
  const garde = l.filter(permis);
  if (garde.length >= Math.max(1, d.min)) d.options[MOI] = garde;
}
