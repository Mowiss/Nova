// Moteur de NOVA : applique les règles, sans rien afficher.
//
// Le déroulement est écrit avec des générateurs. Quand une décision est nécessaire, la partie
// s'arrête et remplit `partie.demande`. On répond avec `partie.repondre(joueur, choix)`.
// Une partie se rejoue à l'identique à partir de sa graine et de la liste des réponses (`partie.suite`) :
// c'est ce qui permet de sauvegarder, d'annuler et, plus tard, de jouer à distance.

export const REGLAGES = {
  bastosVictoire: 20, missionsVictoire: 0, // le premier des deux objectifs atteint donne la victoire (0 : pas de victoire aux missions, comme avant la version 0.5)
  lootDepart: 5, limiteMain: 5, nombreMains: 2, prixRepromatologie: 5, delaiReaction: 10, interactionEntreMilieux: false,
  paquetDepart: false, // un personnage neuf pioche dans son propre paquet et garde exactement une arme (faux : il pioche dans le Loot, comme avant la version 1.0)
  defaiteDefausse: false, // perdre un combat coûte autant de cartes que le Loot de la créature, et la mort seulement si l'on n'en a pas assez (faux : la mort, comme avant la version 1.0)
  garderPersonnage: false, // après une mort, le joueur revient avec le même personnage (faux : il en choisit un autre, comme avant la version 0.9)
  piocheAuPassage: false, // franchir une porte (« Exploration » ou « Par ici la sortie ») fait piocher aussitôt dans le nouveau paquet, une fois par tour (faux : au tour suivant, comme avant la version 1.3)
  // Règles essayées puis abandonnées : elles ne servent plus qu'à rejouer les anciens journaux.
  deuxCartes: false, // piocher deux cartes en phase d'aventure et en garder une
  cachesGardees: 0, // POWER demandé pour chaque Bastos d'une cache (0 : caches libres)
};
const PARTOUT = ["passerMains", "volerEquipement", "courtCircuit", "tomber", "ejecter", "trouerSac", "piraterControle", "piraterMain"];
const HOSTILES = ["volerEquipement", "refilerAventure", "detournerCreature", "courtCircuit", "tomber", "trouerSac", "piraterControle", "piraterMain", "faireSauterTour"];
const EMPLACEMENTS = { tete: "couvre-chef", torse: "veste", pieds: "chaussures" };

class Victoire extends Error {
  constructor(j, motif) { super("Victoire"); Object.assign(this, { joueur: j, motif }); }
}

const s = (n) => (n > 1 ? "s" : "");

export class Partie {
  /**
   * @param {object} p
   * @param {object[]} p.cartes  Contenu de donnees/cartes.json
   * @param {{nom:string, ia?:boolean}[]} p.joueurs
   * @param {number} p.graine  Même graine et mêmes réponses : même partie
   * @param {object} [p.reglages]
   * @param {Object<string, number>} [p.quantites]  Nombre d'exemplaires des cartes dont la quantité diffère du catalogue
   * @param {{premier:number, pioches:Object<string, string[]>}} [p.ordre]  Partie préparée : premier joueur, et cartes posées au-dessus de chaque pioche
   */
  constructor({ cartes, joueurs, graine, reglages = {}, quantites = {}, ordre = null }) {
    this.cat = Object.fromEntries(cartes.map((c) => [c.id, c]));
    this.regles = { ...REGLAGES, ...reglages };
    this.suite = [];
    const E = (this.etat = {
      alea: graine >>> 0, cartes: [], pioches: { aventure: [], exploration: [], loot: [], depart: [], personnage: [] }, defausses: { aventure: [], exploration: [], loot: [], depart: [] },
      attaches: {}, quetes: [], environnement: null, revelee: null, combat: null, tour: 0, actif: 0, phase: "preparation", queteFinie: false, journal: [], vainqueur: null,
      joueurs: joueurs.map((p, id) => ({ id, nom: p.nom, ia: Boolean(p.ia), heros: null, reserve: null, lieu: "surface", bastos: 0, main: [], equip: [], devant: [], sauts: 0, bonusTour: 0, bonusProchain: 0, sansArmes: false, modsCoupes: false, controlePar: null, mort: false, morts: 0, missions: [], faits: {} })),
      // liens[a][b] : ce que a pense de b, de -3 (rancune) à 3 (confiance). Tout vient d'actions vues par toute la table.
      liens: joueurs.map(() => joueurs.map(() => 0)),
    });
    for (const c of cartes) if (c.pile !== "depart" || this.regles.paquetDepart) for (let i = 0; i < (quantites[c.id] ?? c.quantite); i++) E.pioches[c.pile].push(E.cartes.push(c.id) - 1);
    for (const p of ["aventure", "exploration", "loot", "depart"]) this.melanger(E.pioches[p]);
    this.premier = ordre?.premier ?? null;
    for (const [pile, ids] of Object.entries(ordre?.pioches ?? {})) for (const id of [...ids].reverse()) {
      const z = E.pioches[pile], i = z.findIndex((u) => E.cartes[u] === id);
      if (i >= 0) z.push(...z.splice(i, 1));
    }
    this.demande = null;
    this.numero = 0;
    this.fil = this.deroulement();
    this.avancer();
  }

  // ---------------------------------------------------------------- Échanges avec l'extérieur
  avancer(reponse) {
    const pas = this.fil.next(reponse);
    this.demande = pas.done ? null : { ...pas.value, numero: ++this.numero };
  }
  /** Les pauses servent seulement à laisser le temps de lire : elles ne font pas partie de la suite. */
  continuer() {
    if (this.demande?.genre === "pause") this.avancer();
  }
  repondre(j, choix) {
    const d = this.demande;
    if (!d || d.genre === "pause") throw new Error("Aucune décision attendue");
    const liste = Array.isArray(choix) ? choix.map(String) : [String(choix)];
    const possibles = d.options[j];
    if (!possibles || liste.some((id) => !possibles.some((o) => o.id === id)) || new Set(liste).size !== liste.length || liste.length < d.min || liste.length > d.max)
      throw new Error(`Réponse refusée (${d.contexte}) : ${JSON.stringify(choix)}`);
    this.suite.push([j, d.max === 1 ? liste[0] : liste]);
    this.avancer({ j, choix: d.max === 1 ? liste[0] : liste });
  }
  /** Correction manuelle en cours de partie. La décision en attente est recalculée. */
  corriger(c) {
    // Les pauses ne sont pas enregistrées : on les termine d'abord, pour que la correction soit rejouée exactement au même moment.
    while (this.demande?.genre === "pause") this.continuer();
    if (!this.demande) return;
    this.suite.push({ corriger: c });
    const J = this.etat.joueurs[c.j], E = this.etat;
    if (c.quoi === "bastos") { J.bastos = Math.max(0, J.bastos + c.valeur); this.dire(`Correction : ${J.nom} passe à ${J.bastos} Bastos.`); }
    if (c.quoi === "ia") { J.ia = c.valeur; this.dire(c.valeur ? `${J.nom} est absent : l'ordinateur joue à sa place.` : `${c.nom && c.nom !== J.nom ? `${c.nom} joue désormais pour ${J.nom}` : `${J.nom} reprend sa place`}.`); }
    if (c.quoi === "lieu") { J.lieu = J.lieu === "surface" ? "interieur" : "surface"; this.dire(`Correction : ${J.nom} passe en ${this.nomLieu(J.lieu)}.`); }
    if (c.quoi === "main" || c.quoi === "dessus") {
      for (const zone of [...Object.values(E.pioches), ...Object.values(E.defausses)]) {
        const i = zone.findIndex((u) => E.cartes[u] === c.carte);
        if (i < 0) continue;
        const [uid] = zone.splice(i, 1);
        if (c.quoi === "main") { J.main.push(uid); this.dire(`Correction : ${J.nom} reçoit une carte de son choix.`); }
        else { E.pioches[this.def(uid).pile].push(uid); this.dire(`Correction : une carte est placée au-dessus de la pioche ${this.def(uid).pile}.`); }
        break;
      }
    }
    this.avancer({ rafraichir: true });
  }
  /** Rejoue une partie sauvegardée. */
  static rejouer(parametres, suite) {
    const p = new Partie(parametres);
    for (const pas of suite) {
      while (p.demande?.genre === "pause") p.continuer();
      if (Array.isArray(pas)) p.repondre(...pas);
      else p.corriger(pas.corriger);
    }
    return p;
  }

  // ---------------------------------------------------------------- Outils
  hasard(n) {
    let t = (this.etat.alea = (this.etat.alea + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  }
  melanger(t) {
    for (let i = t.length - 1; i > 0; i--) { const k = this.hasard(i + 1); [t[i], t[k]] = [t[k], t[i]]; }
    return t;
  }
  /** `evenement` signale un grand moment ({ type, j }) : l'écran de jeu peut l'animer. */
  dire(texte, uid = null, ton = "", evenement = null) { this.etat.journal.push({ texte, uid, ton, tour: this.etat.tour, ...(evenement && { evenement }) }); }
  J(j) { return this.etat.joueurs[j]; }
  nom(j) { return this.J(j).nom; }
  nomLieu(l) { return l === "surface" ? "Surface" : "Intérieur"; }
  def(uid) { return this.cat[this.etat.cartes[uid]]; }
  effet(uid, type) { return this.def(uid).effets.find((e) => e.type === type); }
  effetHeros(j, type) { const h = this.J(j).heros; return h === null ? undefined : this.effet(h, type); }
  vivants() { return this.etat.joueurs.filter((J) => !J.mort).map((J) => J.id); }
  /** Joueurs vivants dans l'ordre du tour, à partir de celui qui suit j. */
  autres(j) {
    const n = this.etat.joueurs.length;
    return Array.from({ length: n - 1 }, (_, i) => (j + 1 + i) % n).filter((k) => !this.J(k).mort);
  }
  nomCible(cible) { return this.cat[cible.cartes[0]].nom; }
  proche(a, b) { return this.regles.interactionEntreMilieux || this.J(a).lieu === this.J(b).lieu; }
  voisins(j) { const v = this.autres(j); return [...new Set([v[0], v.at(-1)])].filter((k) => k !== undefined && this.proche(j, k)); }

  /** Ce qu'une carte devient une fois en jeu (arme, trophée, ensemble assemblé...). */
  profil(uid) {
    const d = this.def(uid), a = this.etat.attaches[uid];
    if (a?.ensemble) {
      const p = this.effet(uid, "piece");
      return { type: "arme", nom: p.ensemble, bonus: p.bonusEnsemble, mains: p.mains, familles: [p.famille], prix: d.prix, effets: [{ type: "consomme", valeur: p.consomme }] };
    }
    if (d.devientArme) return { type: "arme", nom: d.nom, ...d.devientArme, prix: this.effet(uid, "offre")?.prix ?? 0, effets: [] };
    if (d.type === "creature") return { type: "trophee", nom: d.nom, bonus: 0, mains: this.effet(uid, "gardable")?.mains ?? 0, familles: [], prix: 0, effets: [] };
    return { type: d.type, nom: d.nom, bonus: Number(d.bonus) || 0, mains: d.mains ?? 0, emplacement: d.emplacement, familles: d.familles ?? [], prix: d.prix ?? 0, effets: d.effets };
  }
  equipable(uid) { return ["armure", "sac", "arme", "mod"].includes(this.profil(uid).type); }
  defaussable(uid) { return !this.def(uid).nonDefaussable; }
  mods(j) { return this.J(j).equip.filter((u) => this.profil(u).type === "mod"); }
  /** Tous les effets permanents dont profite un joueur, hors armes. */
  passifs(J) {
    const l = J.heros === null ? [] : this.def(J.heros).effets.map((e) => ({ ...e, source: this.def(J.heros).nom }));
    for (const u of J.equip) {
      const p = this.profil(u);
      if (p.type === "arme" || (p.type === "mod" && J.modsCoupes)) continue;
      for (const e of p.effets) l.push({ ...e, source: p.nom });
    }
    for (const u of J.devant) for (const e of this.def(u).effets) l.push({ ...e, source: this.def(u).nom });
    return l;
  }
  somme(J, type) { return this.passifs(J).filter((e) => e.type === type).reduce((n, e) => n + e.valeur, 0); }
  mainsMax(J) { return this.regles.nombreMains + this.somme(J, "mains"); }
  mainsPrises(J) { return J.equip.reduce((n, u) => n + (this.profil(u).mains || 0), 0); }
  limiteMain(J) { return this.regles.limiteMain + this.somme(J, "tailleMain"); }
  environnement(type) { const u = this.etat.environnement; return u === null ? undefined : this.effet(u, type); }

  /** Valeur d'un objet porté, améliorations comprises. */
  bonusObjet(uid) {
    const a = this.etat.attaches[uid];
    return this.profil(uid).bonus + (a ? (a.pieces?.length ?? 0) + (a.ameliorations ?? []).reduce((n, u) => n + this.effet(u, "demande").amelioration, 0) : 0);
  }
  /** POWER d'un joueur : total et détail. `c` décrit le combat en cours, `J` peut être une copie modifiée (simulation). */
  power(j, c = null, J = this.J(j)) {
    const lignes = [];
    const ajouter = (texte, valeur) => { if (valeur) lignes.push({ texte, valeur }); };
    const passifs = this.passifs(J);
    const neutre = J.lieu === "surface" ? this.environnement("neutraliseFamille")?.famille : null;
    let libres = this.mainsMax(J) - this.mainsPrises(J);
    const familles = new Set();
    for (const u of J.equip) {
      const p = this.profil(u);
      if (p.type === "armure") ajouter(p.nom, p.bonus); // le chiffre d'un MOD décrit son effet, compté plus bas
      if (p.type !== "arme") continue;
      if (J.sansArmes || p.familles.includes(neutre)) continue;
      const ef = (t) => p.effets.find((e) => e.type === t);
      if (ef("consomme") && !c?.actives?.[u]) continue;
      if (ef("munition") && !c?.munitions?.[u]) continue;
      let v = ef("munition") ? c.munitions[u] : p.bonus;
      if (ef("doubleSiAide") && c?.chef === j && c.aides.length) v *= 2;
      if (ef("bonusEnAidant") && c?.aides?.some((a) => a.j === j)) v += ef("bonusEnAidant").valeur;
      if (ef("bonusDeuxMains") && libres > 0) { v += ef("bonusDeuxMains").valeur; libres--; }
      ajouter(p.nom, v + this.bonusObjet(u) - p.bonus);
      p.familles.forEach((f) => familles.add(f));
      for (const e of passifs) if (e.type === "bonusFamille" && e.parArme && p.familles.includes(e.famille)) ajouter(e.source, e.valeur);
    }
    for (const e of passifs) {
      if (e.type === "bonusPower" || e.type === "compagnon") ajouter(e.source, e.valeur);
      if (e.type === "bonusLieu" && e.lieu === J.lieu) ajouter(e.source, e.valeur);
      if (e.type === "bonusFamille" && !e.parArme && familles.has(e.famille)) ajouter(e.source, e.valeur);
      if (e.type === "bonusContreFaible" && c && !c.exploit && this.def(c.uid).power <= e.seuil) ajouter(e.source, e.valeur);
    }
    ajouter("Bonus du tour", J.bonusTour);
    ajouter("Cartes jouées", c?.boosts?.[j]);
    return { total: lignes.reduce((n, l) => n + l.valeur, 0), lignes };
  }
  participants(c) { return [c.chef, ...c.aides.map((a) => a.j)]; }
  powerEquipe(c) { return this.participants(c).reduce((n, k) => n + this.power(k, c).total, 0); }
  powerAdverse(c) {
    const base = this.def(c.uid).power;
    if (c.exploit) return c.seuil ?? base;
    const mod = this.effet(c.uid, "renforceSiMod");
    const fort = mod && this.participants(c).some((k) => this.mods(k).length) ? mod.valeur : 0;
    return Math.max(0, base + c.dope + fort - this.participants(c).reduce((n, k) => n + this.somme(this.J(k), "affaiblitCreature"), 0));
  }
  lootPromis(c) { return c.aides.reduce((n, a) => n + a.part, 0); }
  lootCreature(c) {
    const r = this.def(c.uid).recompense?.valeur;
    const seul = c.aides.length ? 0 : this.effet(c.uid, "bonusLootSeul")?.valeur ?? 0;
    return (parseInt(r, 10) || 0) + c.lootEnPlus + seul;
  }
  /** Meilleur POWER possible avec les armes à Bastos et les cartes de la main. */
  potentiel(j, c = null) {
    const J = this.J(j), faux = { ...(c ?? { chef: j, aides: [], boosts: {}, uid: 0, exploit: true }), actives: { ...c?.actives }, munitions: { ...c?.munitions } };
    let bourse = J.bastos;
    for (const u of [...J.equip].sort((a, b) => this.profil(b).bonus - this.profil(a).bonus)) {
      const e = this.profil(u).effets.find((x) => x.type === "consomme");
      if (e && !faux.actives[u] && bourse >= e.valeur) { faux.actives[u] = true; bourse -= e.valeur; }
      if (this.profil(u).effets.some((x) => x.type === "munition") && !faux.munitions[u]) faux.munitions[u] = Math.max(0, ...J.main.filter((m) => m !== u && this.defaussable(m)).map((m) => this.profil(m).prix));
    }
    const boosts = J.main.map((u) => this.effet(u, "boost")).filter(Boolean);
    const plus = (l) => l.reduce((n, e) => n + e.valeur, 0);
    const avec = this.power(j, faux).total + plus(boosts.filter((e) => !e.sansArmes));
    return boosts.some((e) => e.sansArmes) ? Math.max(avec, this.power(j, faux, { ...J, sansArmes: true }).total + plus(boosts)) : avec;
  }

  correspond(uid, cible) {
    const d = this.def(uid);
    if (cible.cartes) return cible.cartes.includes(d.id) || cible.cartes.includes(d.jumelle);
    if (cible.powerMin) return d.type === "creature" && d.power >= cible.powerMin;
    const p = this.profil(uid);
    if (cible.famille) return p.familles.includes(cible.famille) || Boolean(d.familles?.includes(cible.famille));
    if (cible.type) return p.type === cible.type;
    return Boolean(cible.emplacement) && p.emplacement === cible.emplacement;
  }
  nomCible(cible) {
    if (cible.cartes) return cible.cartes.map((id) => this.cat[id].nom).join(" ou ");
    if (cible.famille) return { outil: "un outil", epee: "une épée", papier: "du papier" }[cible.famille] ?? cible.famille;
    if (cible.powerMin) return `une créature de ${cible.powerMin} POWER ou plus`;
    if (cible.type) return { mod: "un MOD", consommable: "un consommable" }[cible.type] ?? cible.type;
    return cible.emplacement === "pieds" ? "des chaussures" : EMPLACEMENTS[cible.emplacement];
  }
  possessions(j) { const J = this.J(j); return [...J.main, ...J.equip, ...J.devant]; }
  /** Éléments encore attendus par une quête. */
  manquants(q) {
    const reste = [...(this.effet(q.uid, "demande")?.elements ?? [])];
    for (const u of q.depots) { const i = reste.findIndex((e) => this.correspond(u, e)); if (i >= 0) reste.splice(i, 1); }
    return reste;
  }
  /** Le joueur a-t-il de quoi fournir tout ce qui manque ? Renvoie les cartes, sinon null. */
  peutTerminer(j, q) {
    const dispo = this.possessions(j).filter((u) => !this.effet(u, "demande")), choix = [];
    for (const e of this.manquants(q)) {
      const i = dispo.findIndex((u) => this.correspond(u, e));
      if (i < 0) return null;
      choix.push(...dispo.splice(i, 1));
    }
    return choix;
  }

  // ---------------------------------------------------------------- Déplacements de cartes
  piocher(pile) {
    const E = this.etat;
    if (!E.pioches[pile].length) {
      if (!E.defausses[pile].length) return null;
      E.pioches[pile] = this.melanger(E.defausses[pile]);
      E.defausses[pile] = [];
      this.dire(`La défausse ${pile === "depart" ? "du paquet de départ" : pile} est remélangée.`);
    }
    return E.pioches[pile].pop();
  }
  defausser(uid) {
    const a = this.etat.attaches[uid];
    delete this.etat.attaches[uid];
    this.etat.defausses[this.def(uid).pile].push(uid);
    if (a) for (const u of [...(a.pieces ?? []), ...(a.ensemble ?? []), ...(a.ameliorations ?? []), ...(a.colle !== undefined ? [a.colle] : [])]) this.defausser(u);
  }
  oter(j, uid) {
    const J = this.J(j);
    for (const zone of ["main", "equip", "devant"]) {
      const i = J[zone].indexOf(uid);
      if (i < 0) continue;
      J[zone].splice(i, 1);
      const a = this.etat.attaches[uid];
      if (zone === "equip" && a?.colle !== undefined) { this.defausser(a.colle); delete a.colle; }
      return uid;
    }
    throw new Error(`Carte ${uid} absente chez ${J.nom}`);
  }
  jeter(j, uid) { this.defausser(this.oter(j, uid)); }
  /** Remet un objet porté dans la main, avec ses pièces. */
  ranger(j, uid) {
    this.oter(j, uid);
    const a = this.etat.attaches[uid], main = this.J(j).main;
    main.push(uid, ...(a?.pieces ?? []), ...(a?.ensemble ?? []));
    if (a) { delete a.pieces; delete a.ensemble; if (!a.ameliorations) delete this.etat.attaches[uid]; }
  }
  donnerLoot(j, n) {
    const recues = [];
    for (let i = 0; i < n; i++) { const u = this.piocher("loot"); if (u === null) break; this.J(j).main.push(u); recues.push(u); }
    if (recues.length) this.dire(`${this.nom(j)} pioche ${recues.length} Loot.`);
    return recues;
  }
  /**
   * Cartes d'un personnage neuf : exactement une arme parmi elles.
   * Trop d'armes : le joueur en garde une, écarte les autres et repioche autant de cartes, jusqu'à n'en avoir qu'une.
   * Aucune : on tire jusqu'à une arme, qui remplace une carte de sa main. Cette carte et les autres cartes tirées sont remélangées dans le paquet.
   */
  *cartesDeDepart(j) {
    const E = this.etat, J = this.J(j), arme = (u) => this.def(u).type === "arme", nom = (u) => `« ${this.def(u).nom} »`;
    const recevoir = (n, pile = "depart") => { let k = 0; for (; k < n; k++) { const u = this.piocher(pile) ?? this.piocher("loot"); if (u === null) break; J.main.push(u); } return k; }; // paquet épuisé : le Loot complète
    this.dire(`${J.nom} pioche ${recevoir(this.regles.lootDepart)} cartes de départ.`);
    for (let armes; (armes = J.main.filter(arme)).length > 1; ) {
      const garde = yield* this.choisirCarte(j, armes, "Quelle arme garder ?", { contexte: "garderArme", texte: "Une seule arme au départ : les autres sont écartées, puis remplacées par de nouvelles cartes." });
      const trop = armes.filter((u) => u !== garde);
      for (const u of trop) this.jeter(j, u);
      this.dire(`${J.nom} écarte ${trop.map(nom).join(", ")} et repioche.`);
      // Un paquet qui ne contient plus que des armes ne permettrait jamais de s'arrêter.
      const pile = ["depart", "loot"].find((p) => [...E.pioches[p], ...E.defausses[p]].some((u) => !arme(u)));
      if (pile) recevoir(trop.length, pile);
    }
    if (J.main.some(arme)) return;
    let trouvee = null;
    for (const pile of ["depart", "loot"]) {
      const tirees = [];
      for (let u; trouvee === null && (u = this.piocher(pile)) !== null; ) arme(u) ? (trouvee = u) : tirees.push(u);
      E.pioches[pile].push(...tirees);
      this.melanger(E.pioches[pile]);
      if (trouvee !== null) break;
    }
    if (trouvee === null) return; // plus aucune arme disponible
    const libres = J.main.filter((u) => this.defaussable(u));
    const rendue = yield* this.choisirCarte(j, libres.length ? libres : J.main, `Quelle carte échanger contre ${nom(trouvee)} ?`, { contexte: "rendre", texte: "Il faut une arme au départ : la carte choisie retourne dans le paquet.", auto: false });
    if (rendue !== null) {
      this.oter(j, rendue);
      const pile = E.pioches[this.def(rendue).pile];
      pile.push(rendue);
      this.melanger(pile);
    }
    J.main.push(trouvee);
    this.dire(`${J.nom} n'a pas d'arme : une carte de sa main retourne dans le paquet de départ en échange d'une arme.`);
  }
  gagner(j, n, raison = "") {
    if (!n) return;
    this.J(j).bastos += n;
    this.dire(`${this.nom(j)} gagne ${n} Bastos${raison}.`, null, "gain");
    this.verifierVictoire(j);
  }
  verifierVictoire(j) { const J = this.J(j); if (J.bastos >= this.regles.bastosVictoire) throw new Victoire(j, `atteint ${J.bastos} Bastos`); }
  /** Une mission est une quête qui s'accomplit : pas un bar, ni l'Artisan, ni le Marché noir. */
  estMission(uid) { return this.def(uid).type === "quete" && ["demande", "exploit", "rachat"].some((t) => this.effet(uid, t)); }
  accomplirMission(j, uid) {
    const J = this.J(j), but = this.regles.missionsVictoire;
    J.missions.push(this.def(uid).id);
    if (!but) return;
    this.dire(`${J.nom} compte ${J.missions.length} mission${s(J.missions.length)} sur ${but}.`, null, "gain");
    if (J.missions.length >= but) throw new Victoire(j, `accomplit ${but} missions`);
  }
  /** Chemin parcouru vers la victoire, de 0 à 1, selon le plus avancé des deux objectifs. */
  avance(j) {
    const J = this.J(j), R = this.regles;
    return Math.min(1, Math.max(J.bastos / R.bastosVictoire, R.missionsVictoire ? J.missions.length / R.missionsVictoire : 0));
  }
  /** Un service ou un mauvais coup change l'opinion que `qui` a de `envers`. */
  lier(qui, envers, valeur) {
    if (qui === envers) return;
    const l = this.etat.liens[qui];
    l[envers] = Math.max(-3, Math.min(3, l[envers] + valeur));
  }
  perdre(j, n, raison = "") {
    const J = this.J(j), p = Math.min(J.bastos, n);
    J.bastos -= p;
    if (p) this.dire(`${J.nom} perd ${p} Bastos${raison}.`, null, "perte");
    return p;
  }
  changerLieu(j, lieu) {
    const J = this.J(j);
    J.lieu = lieu;
    this.dire(`${J.nom} passe en ${this.nomLieu(lieu)}.`, null, "", { type: "lieu", j: J.id });
    const f = this.environnement("faitFondre");
    if (lieu === "surface" && f) this.fondre(j, f);
  }
  fondre(j, f) {
    const l = this.J(j).equip.filter((u) => this.profil(u).emplacement === f.emplacement);
    for (const u of l) { this.dire(`${this.def(u).nom} de ${this.nom(j)} est détruit.`, u, "perte"); this.jeter(j, u); }
    return l.length > 0;
  }

  // ---------------------------------------------------------------- Questions aux joueurs
  /** Pose une question au joueur j (ou à celui qui le contrôle). `f` décrit la question et peut être rappelée. */
  *demander(j, f) {
    for (;;) {
      const d = f();
      if (!d.options.length) return d.max > 1 || d.min > 1 ? [] : null;
      if (d.auto !== false && d.options.length === 1 && (d.min ?? 1) === 1 && (d.max ?? 1) === 1) return d.options[0].id;
      if (d.min > 1 && d.min === d.max && d.options.length === d.min) return d.options.map((o) => o.id);
      const qui = this.J(j).controlePar ?? j;
      const r = yield { genre: "choix", min: 1, max: 1, ...d, pour: j, joueurs: [qui], options: { [qui]: d.options } };
      if (!r.rafraichir) return r.choix;
    }
  }
  /** Fin du tour d'un joueur : l'écran de jeu peut en montrer le résumé. */
  *bilan(j) { yield { genre: "pause", pour: j, titre: `Tour de ${this.nom(j)}`, bilan: true }; }
  *pause(j, titre = "") { yield { genre: "pause", pour: j, titre }; }
  *choisirCarte(j, uids, titre, plus = {}) {
    const { contexte = "carte", renoncer = null, texte = "", detail } = plus;
    const r = yield* this.demander(j, () => ({ contexte, titre, texte, auto: plus.auto, options: [...uids.map((u) => ({ id: String(u), uid: u, label: this.profil(u).nom, detail: detail?.(u) })), ...(renoncer ? [{ id: "non", label: renoncer }] : [])] }));
    return r === null || r === "non" ? null : Number(r);
  }
  *choisirJoueur(j, liste, titre, contexte, renoncer = null) {
    const r = yield* this.demander(j, () => ({ contexte, titre, options: [...liste.map((k) => ({ id: String(k), j: k, label: this.nom(k) })), ...(renoncer ? [{ id: "non", label: renoncer }] : [])] }));
    return r === null || r === "non" ? null : Number(r);
  }
  *montrer(j, uids, titre) { yield* this.demander(j, () => ({ contexte: "info", titre, montre: uids, auto: false, options: [{ id: "ok", label: "J'ai vu" }] })); }

  // ---------------------------------------------------------------- Réactions
  /** Joueurs que la carte peut viser, selon son effet. */
  cibles(j, type, ctx = {}) {
    const l = this.autres(j).filter((k) => this.proche(j, k)), moi = this.J(j).mort ? [] : [j];
    switch (type) {
      case "passerMains": return this.vivants().length > 1 ? [j] : [];
      case "volerEquipement": return l.filter((k) => this.J(k).equip.length);
      case "courtCircuit": return l.filter((k) => this.mods(k).length && !this.J(k).modsCoupes);
      case "tomber": return [...moi, ...l].filter((k) => this.J(k).lieu === "surface");
      case "ejecter": return [...moi, ...l].filter((k) => this.J(k).lieu === "interieur");
      case "trouerSac": return l.filter((k) => this.J(k).main.some((u) => this.defaussable(u)));
      case "piraterControle": return l.filter((k) => this.mods(k).length && this.J(k).controlePar === null && this.J(j).controlePar === null);
      case "piraterMain": return l.filter((k) => this.mods(k).length && this.J(k).main.length);
      case "faireSauterTour": return l;
      case "refilerAventure": return this.voisins(j).filter((k) => k !== ctx.cible);
      case "detournerCreature": return [...moi, ...l].filter((k) => k !== ctx.cible);
      case "detteDeSang": return l.filter((k) => !this.participants(ctx).includes(k));
      default: return [j];
    }
  }
  /** Cette carte peut-elle être jouée en réaction, à ce moment ? */
  jouable(j, uid, moment, ctx) {
    const type = this.def(uid).effets[0]?.type;
    if (!type) return false;
    if (PARTOUT.includes(type)) return (moment === "revelation" || moment === "combat") && this.cibles(j, type, ctx).length > 0;
    const carte = moment === "revelation" || moment === "combat" ? this.def(ctx.uid).type : null;
    switch (type) {
      case "esquiverAventure": return moment === "revelation" && j === ctx.cible && ["creature", "rencontre"].includes(carte);
      case "refilerAventure": return moment === "revelation" && j === ctx.cible && ["creature", "rencontre"].includes(carte) && this.cibles(j, type, ctx).length > 0;
      case "detournerCreature": return moment === "revelation" && carte === "creature" && this.proche(j, ctx.cible) && this.cibles(j, type, ctx).length > 0;
      case "murerPorte": return moment === "revelation" && Boolean(this.effet(ctx.uid, "entrer") || this.effet(ctx.uid, "sortir")) && this.proche(j, ctx.cible);
      case "dopeCreature": return moment === "combat" && this.proche(j, ctx.chef);
      case "annulerFourberie": return moment === "fourberie" && j !== ctx.par;
      case "prorata": return moment === "butin" && ctx.gains.some((g) => g.j !== j && this.proche(j, g.j) && g.uids.some((u) => this.J(g.j).main.includes(u)));
      case "equiTable": return moment === "butin" && ctx.gains.length > 1 && ctx.gains.some((g) => g.j === j);
      case "detournerHeritage": return moment === "heritage" && j !== ctx.mort;
      default: return false;
    }
  }
  /** Laisse chacun réagir. La fenêtre se rouvre après chaque carte jouée. */
  *fenetre(moment, ctx) {
    const liste = () => {
      const l = {};
      for (const j of this.vivants()) for (const u of this.J(j).main) if (this.jouable(j, u, moment, ctx)) (l[this.J(j).controlePar ?? j] ??= []).push({ id: `${j}:${u}`, uid: u, label: this.def(u).nom });
      return l;
    };
    let passes = new Set();
    while (!ctx.annulee) {
      const options = Object.fromEntries(Object.entries(liste()).filter(([j]) => !passes.has(Number(j))).map(([j, l]) => [j, [...l, { id: "passer", label: "Laisser faire" }]]));
      const joueurs = Object.keys(options).map(Number);
      if (!joueurs.length) return;
      const r = yield { genre: "reaction", contexte: "reaction", moment, sujet: { ...ctx }, uid: ctx.uid, titre: "Voulez-vous réagir ?", min: 1, max: 1, joueurs, options, duree: this.regles.delaiReaction, defaut: "passer" };
      if (r.rafraichir) continue;
      if (r.choix === "passer") { passes.add(r.j); continue; }
      const [qui, uid] = r.choix.split(":").map(Number);
      if (yield* this.jouerCarte(qui, uid, ctx)) passes = new Set();
    }
  }
  /** Joue une carte à effet immédiat. Renvoie false si le joueur renonce au moment de choisir sa cible. */
  *jouerCarte(j, uid, ctx = {}) {
    const d = this.def(uid), type = d.effets[0].type;
    const possibles = this.cibles(j, type, ctx);
    let cible = j;
    if (!["passerMains"].includes(type) && !(possibles.length === 1 && possibles[0] === j)) {
      cible = yield* this.choisirJoueur(j, possibles, `${d.nom} : qui viser ?`, `cible:${type}`, "Renoncer");
      if (cible === null) return false;
    }
    let objet = null;
    if (type === "volerEquipement") {
      objet = yield* this.choisirCarte(j, this.J(cible).equip, `Que prendre à ${this.nom(cible)} ?`, { contexte: "vol", renoncer: "Renoncer" });
      if (objet === null) return false;
    }
    this.jeter(j, uid);
    this.dire(`${this.nom(j)} joue « ${d.nom} »${cible !== j ? ` sur ${this.nom(cible)}` : ""}.`, uid, "fourberie", cible !== j ? { type: "vise", par: j, j: cible } : null);
    if (cible !== j && HOSTILES.includes(type)) this.lier(cible, j, -1);
    yield* this.pause(j, d.nom);
    if (d.type === "fourberie") {
      const f = { par: j, uid, visee: cible, annulee: false };
      yield* this.fenetre("fourberie", f);
      if (f.annulee) return true;
    }
    const C = this.J(cible);
    switch (type) {
      case "annulerFourberie": ctx.annulee = true; this.dire(`« ${this.def(ctx.uid).nom} » est annulée.`, ctx.uid); break;
      case "esquiverAventure": case "murerPorte": ctx.annulee = true; this.dire(`« ${this.def(ctx.uid).nom} » n'a aucun effet.`, ctx.uid); break;
      case "refilerAventure": case "detournerCreature": ctx.cible = cible; this.dire(`${C.nom} affronte « ${this.def(ctx.uid).nom} ».`, ctx.uid); break;
      case "dopeCreature": this.doper(ctx, d.effets[0]); break;
      case "passerMains": yield* this.passerMains(); break;
      case "volerEquipement": if (C.equip.includes(objet)) { this.oter(cible, objet); this.J(j).main.push(objet); this.dire(`${this.nom(j)} vole « ${this.profil(objet).nom} » à ${C.nom}.`, objet); } break;
      case "courtCircuit": C.modsCoupes = true; break;
      case "tomber": this.changerLieu(cible, "interieur"); break;
      case "ejecter": this.changerLieu(cible, "surface"); break;
      case "trouerSac": { const l = C.main.filter((u) => this.defaussable(u)); if (l.length) { const u = l[this.hasard(l.length)]; this.jeter(cible, u); this.dire(`${C.nom} perd « ${this.def(u).nom} ».`, u, "perte"); } break; }
      case "piraterControle": C.controlePar = j; this.dire(`${this.nom(j)} contrôle ${C.nom} jusqu'à la fin du tour.`); break;
      case "piraterMain": yield* this.montrer(j, [...C.main], `La main de ${C.nom}`); break;
      case "faireSauterTour": C.sauts++; this.dire(`${C.nom} sautera son prochain tour.`); break;
      case "prorata": yield* this.prorata(j, ctx); break;
      case "equiTable": this.equiTable(j, ctx); break;
      case "detournerHeritage": ctx.premier = j; break;
    }
    return true;
  }
  doper(c, e) { c.dope += e.power; c.lootEnPlus += e.loot; this.dire(`La créature gagne ${e.power} POWER et ${e.loot} Loot.`); }
  *passerMains() {
    const l = this.vivants(), mains = l.map((j) => this.J(j).main);
    l.forEach((_, i) => { this.J(l[(i + 1) % l.length]).main = mains[i]; });
    this.dire("Chacun passe sa main au joueur à sa gauche.");
    for (const j of l) yield* this.respecterLimite(j);
  }
  *prorata(j, ctx) {
    const l = ctx.gains.filter((g) => g.j !== j && this.proche(j, g.j) && g.uids.some((u) => this.J(g.j).main.includes(u))).map((g) => g.j);
    if (!l.length) { this.dire("Le Loot réclamé vient d'être joué : il n'y a plus rien à partager."); return; }
    const k = yield* this.choisirJoueur(j, l, "À qui réclamer une part ?", "prorata");
    const g = ctx.gains.find((x) => x.j === k);
    const u = yield* this.choisirCarte(k, g.uids.filter((x) => this.J(k).main.includes(x)), `Quelle carte donner à ${this.nom(j)} ?`, { contexte: "donner" });
    this.oter(k, u);
    this.J(j).main.push(u);
    g.uids = g.uids.filter((x) => x !== u);
    this.dire(`${this.nom(k)} donne un Loot à ${this.nom(j)}.`);
  }
  equiTable(j, ctx) {
    const cartes = [];
    for (const g of ctx.gains) { for (const u of g.uids) if (this.J(g.j).main.includes(u)) cartes.push(this.oter(g.j, u)); g.uids = []; }
    this.melanger(cartes);
    const i0 = ctx.gains.findIndex((g) => g.j === j);
    cartes.forEach((u, i) => { const g = ctx.gains[(i0 + i) % ctx.gains.length]; g.uids.push(u); this.J(g.j).main.push(u); });
    this.dire("Le butin est redistribué à parts égales.");
  }

  // ---------------------------------------------------------------- Déroulement
  *deroulement() {
    try {
      yield* this.miseEnPlace();
      for (;;) {
        yield* this.tour(this.etat.actif);
        this.etat.actif = (this.etat.actif + 1) % this.etat.joueurs.length;
      }
    } catch (e) {
      if (!(e instanceof Victoire)) throw e;
      this.etat.vainqueur = e.joueur;
      this.etat.motifVictoire = e.motif;
      this.etat.revelee = this.etat.combat = null;
      this.dire(`${this.nom(e.joueur)} ${e.motif} et gagne la partie !`, null, "gain");
    }
  }
  *miseEnPlace() {
    const E = this.etat, n = E.joueurs.length;
    E.actif = this.premier ?? this.hasard(n);
    this.dire(`${this.nom(E.actif)} commence.`);
    for (let i = 0; i < n; i++) {
      const j = (E.actif + i) % n;
      yield* this.nouveauPersonnage(j);
      const b = this.effetHeros(j, "bastosDepart");
      if (b) this.gagner(j, b.valeur, " de départ");
    }
    for (let i = 0; i < n; i++) yield* this.entretien((E.actif + i) % n, true);
  }
  /** Au début de la partie, le joueur choisit son personnage. Après une mort, il retrouve le même (`reserve`). */
  *nouveauPersonnage(j) {
    const J = this.J(j), libres = this.etat.pioches.personnage, garde = J.reserve !== null;
    const u = garde ? J.reserve : yield* this.choisirCarte(j, libres, "Choisissez votre personnage", { contexte: "heros" });
    if (!garde) libres.splice(libres.indexOf(u), 1);
    Object.assign(J, { heros: u, reserve: null, mort: false, lieu: "surface", bonusTour: 0, sansArmes: false });
    this.dire(garde ? `${J.nom} sort de l'imprimante et incarne de nouveau ${this.def(u).nom}.` : `${J.nom} incarne ${this.def(u).nom}.`, u, "", J.morts ? { type: "retour", j } : null);
    if (this.regles.paquetDepart) yield* this.cartesDeDepart(j);
    else this.donnerLoot(j, this.regles.lootDepart);
  }
  *tour(j) {
    const E = this.etat, J = this.J(j);
    E.tour++;
    E.queteFinie = false;
    J.faits = {};
    // Situation au début du tour, pour montrer ensuite ce qui a changé.
    E.debut = { ligne: E.journal.length, joueurs: E.joueurs.map((K) => ({ bastos: K.bastos, power: this.power(K.id).total, cartes: K.main.length, missions: K.missions.length })) };
    if (J.sauts > 0) {
      J.sauts--;
      this.dire(`${J.nom} saute son tour.`, null, "perte");
      yield* this.pause(j, `${J.nom} saute son tour`);
      yield* this.bilan(j);
      return;
    }
    this.dire(`Tour de ${J.nom}.`, null, "tour");
    E.phase = "entretien";
    if (J.mort) yield* this.nouveauPersonnage(j);
    J.bonusTour = J.bonusProchain;
    J.bonusProchain = 0;
    if (yield* this.entretien(j)) {
      E.phase = "aventure";
      yield* this.aventure(j);
    }
    if (!J.mort) {
      E.phase = "quete";
      yield* this.phaseQuete(j);
      E.phase = "fin";
      yield* this.respecterLimite(j);
    }
    for (const K of E.joueurs) Object.assign(K, { bonusTour: 0, sansArmes: false, modsCoupes: false, controlePar: null });
    yield* this.bilan(j);
  }

  // ---------------------------------------------------------------- Phase 1 : entretien
  /** Actions possibles depuis la main ou l'équipement, hors équipement lui-même. */
  actionsLibres(j, phase) {
    const J = this.J(j), l = [];
    for (const u of J.main) {
      const type = this.def(u).effets[0]?.type;
      if (type === "encaisser") { const n = this.effet(u, type).valeur; l.push({ id: `encaisser:${u}`, uid: u, label: `Encaisser ${n} Bastos` }); }
      if (type === "dechet") l.push({ id: `jeter:${u}`, uid: u, label: "Jeter ce déchet" });
      if (type === "mine") l.push({ id: `miner:${u}`, uid: u, label: "Cacher dans la pioche Aventure" });
      if (type === "grasseMatinee" && phase === "entretien") l.push({ id: `dormir:${u}`, uid: u, label: "Passer la phase d'aventure", enVue: true });
      if (type === "relancerAventure" && phase === "quete" && J.lieu === "surface") l.push({ id: `relancer:${u}`, uid: u, label: "Piocher une nouvelle aventure", enVue: true });
      if ((PARTOUT.includes(type) || type === "faireSauterTour") && this.cibles(j, type).length) l.push({ id: `jouer:${u}`, uid: u, label: type === "faireSauterTour" ? "Lancer sur un joueur" : "Jouer cette carte" });
    }
    for (const u of J.equip) {
      if (this.effet(u, "faireSauterTour") && this.cibles(j, "faireSauterTour").length) l.push({ id: `jouer:${u}`, uid: u, label: "Lancer sur un joueur" });
      if (this.effet(u, "espionner") && !J.modsCoupes && !J.faits[u] && this.autres(j).some((k) => this.proche(j, k) && this.J(k).main.length)) l.push({ id: `espionner:${u}`, uid: u, label: "Regarder une carte adverse" });
      if (this.profil(u).type === "trophee") l.push({ id: `jeter:${u}`, uid: u, label: "Abandonner" });
    }
    return l;
  }
  dernierObjet() { return this.etat.defausses.loot.findLast((u) => this.def(u).type !== "fourberie" && this.def(u).prix) ?? null; }
  *actionLibre(j, choix) {
    const [quoi, id] = choix.split(":"), uid = Number(id), J = this.J(j);
    switch (quoi) {
      case "jeter": this.jeter(j, uid); this.dire(`${J.nom} se débarrasse de « ${this.def(uid).nom} ».`, uid); return true;
      case "encaisser": this.jeter(j, uid); this.gagner(j, this.effet(uid, "encaisser").valeur, ` en encaissant « ${this.def(uid).nom} »`); return true;
      case "miner": {
        this.oter(j, uid);
        const p = this.etat.pioches.aventure;
        p.splice(this.hasard(p.length + 1), 0, uid);
        this.dire(`${J.nom} cache une ${this.def(uid).nom} dans la pioche Aventure.`, uid, "fourberie");
        return true;
      }
      case "jouer": yield* this.jouerCarte(j, uid); return true;
      case "espionner": {
        const k = yield* this.choisirJoueur(j, this.autres(j).filter((x) => this.proche(j, x) && this.J(x).main.length), "Qui espionner ?", "cible:espionner", "Renoncer");
        if (k === null) return true;
        J.faits[uid] = true;
        const m = this.J(k).main;
        this.dire(`${J.nom} regarde une carte de ${this.nom(k)}.`);
        yield* this.montrer(j, [m[this.hasard(m.length)]], `Une carte de ${this.nom(k)}`);
        return true;
      }
    }
    return false;
  }
  /** Renvoie false si le joueur saute la phase d'aventure. */
  *entretien(j, initial = false) {
    const J = this.J(j), E = this.etat;
    yield* this.regulariserMains(j);
    for (;;) {
      if (J.mort) return false;
      const choix = yield* this.demander(j, () => {
        const options = [];
        for (const u of J.main) {
          const p = this.profil(u), piece = this.effet(u, "piece");
          if (this.equipable(u)) {
            const fondu = p.emplacement && J.lieu === "surface" && this.environnement("faitFondre")?.emplacement === p.emplacement;
            if (!fondu && (p.type !== "arme" || p.mains <= this.mainsMax(J))) options.push({ id: `equiper:${u}`, uid: u, label: "Équiper" });
          }
          if (piece) {
            if (J.equip.some((x) => this.profil(x).type === "arme" && this.profil(x).familles.includes(piece.famille) && !E.attaches[x]?.ensemble)) options.push({ id: `monter:${u}`, uid: u, label: "Monter sur une arme à feu" });
            if (this.piecesReunies(j, piece).length >= piece.taille) options.push({ id: `assembler:${u}`, uid: u, label: `Assembler le ${piece.ensemble}` });
          }
        }
        for (const u of J.equip) if (this.profil(u).type !== "trophee") options.push({ id: `ranger:${u}`, uid: u, label: "Remettre en main", secondaire: true });
        const dernier = this.dernierObjet();
        if (!initial) {
          options.push(...this.actionsLibres(j, "entretien"));
          if (this.effetHeros(j, "recyclage") && !J.faits.recyclage && dernier !== null && J.main.some((u) => this.echangeable(u, dernier))) options.push({ id: "recycler", uid: J.heros, label: `Échanger avec « ${this.def(dernier).nom} »` });
        }
        options.push({ id: "suite", label: initial ? "Je suis prêt" : `Piocher une carte ${J.lieu === "surface" ? "Aventure" : "Exploration"}`, principal: true });
        return { contexte: initial ? "preparation" : "entretien", titre: initial ? "Équipez votre personnage" : "Entretien : équipez-vous", texte: "Touchez une carte pour voir ce que vous pouvez en faire.", options, defaut: "suite", auto: !initial && !J.ia ? false : undefined };
      });
      if (choix === "suite") return true;
      const [quoi, id] = choix.split(":"), uid = Number(id);
      if (quoi === "equiper") yield* this.equiper(j, uid);
      else if (quoi === "ranger") { this.ranger(j, uid); this.dire(`${J.nom} range « ${this.def(uid).nom} ».`, uid); yield* this.regulariserMains(j); }
      else if (quoi === "monter") yield* this.monter(j, uid);
      else if (quoi === "assembler") yield* this.assembler(j, uid);
      else if (quoi === "recycler") yield* this.recycler(j);
      else if (quoi === "dormir") {
        const f = { par: j, uid, visee: j, annulee: false };
        this.jeter(j, uid);
        this.dire(`${J.nom} joue « ${this.def(uid).nom} ».`, uid, "fourberie");
        yield* this.fenetre("fourberie", f);
        if (!f.annulee) return false;
      } else yield* this.actionLibre(j, choix);
    }
  }
  echangeable(u, dernier) { return this.def(u).type !== "fourberie" && this.defaussable(u) && this.profil(u).prix >= this.def(dernier).prix; }
  *recycler(j) {
    const J = this.J(j), dernier = this.dernierObjet();
    const u = yield* this.choisirCarte(j, J.main.filter((x) => this.echangeable(x, dernier)), `Que donner contre « ${this.def(dernier).nom} » ?`, { contexte: "ceder", renoncer: "Renoncer" });
    if (u === null) return;
    const d = this.etat.defausses.loot;
    d.splice(d.indexOf(dernier), 1);
    this.jeter(j, u);
    J.main.push(dernier);
    J.faits.recyclage = true;
    this.dire(`${J.nom} échange « ${this.def(u).nom} » contre « ${this.def(dernier).nom} ».`, dernier);
  }
  *equiper(j, uid) {
    const J = this.J(j), p = this.profil(uid), E = this.etat;
    let colle = null;
    if (p.type === "armure") {
      const memes = J.equip.filter((u) => this.profil(u).emplacement === p.emplacement);
      if (memes.length) {
        const pots = J.main.filter((u) => this.effet(u, "colle"));
        const r = yield* this.demander(j, () => ({
          contexte: "remplacer", titre: `Vous portez déjà ${p.emplacement === "tete" ? "un couvre-chef" : p.emplacement === "torse" ? "une veste" : "des chaussures"}`, sujet: { uid }, auto: false,
          options: [...(pots.length ? [{ id: "coller", label: "Coller par-dessus (utilise une colle)" }] : []), ...memes.map((u) => ({ id: String(u), uid: u, label: `Remplacer « ${this.def(u).nom} »` })), { id: "non", label: "Ne rien changer" }],
        }));
        if (r === "non") return;
        if (r === "coller") colle = this.oter(j, pots[0]);
        else this.ranger(j, Number(r));
      }
    }
    if (p.type === "arme") {
      if (p.mains > this.mainsMax(J)) return;
      while (this.mainsMax(J) - this.mainsPrises(J) < p.mains) {
        const u = yield* this.choisirCarte(j, J.equip.filter((x) => this.profil(x).mains), "Vos mains sont pleines : que ranger ?", { contexte: "liberer", renoncer: "Ne rien changer", auto: false });
        if (u === null) return;
        this.ranger(j, u);
      }
    }
    this.oter(j, uid);
    J.equip.push(uid);
    if (colle !== null) (E.attaches[uid] ??= {}).colle = colle;
    this.dire(`${J.nom} équipe « ${p.nom} ».`, uid);
  }
  /** Range des objets tant qu'il faut plus de mains que le personnage n'en a. */
  *regulariserMains(j) {
    const J = this.J(j);
    while (this.mainsPrises(J) > this.mainsMax(J)) {
      const u = yield* this.choisirCarte(j, J.equip.filter((x) => this.profil(x).mains), "Vous n'avez plus assez de mains : que ranger ?", { contexte: "liberer" });
      this.ranger(j, u);
    }
  }
  *monter(j, uid) {
    const J = this.J(j), f = this.effet(uid, "piece").famille;
    const arme = yield* this.choisirCarte(j, J.equip.filter((x) => this.profil(x).type === "arme" && this.profil(x).familles.includes(f) && !this.etat.attaches[x]?.ensemble), "Sur quelle arme ?", { contexte: "monter" });
    this.oter(j, uid);
    ((this.etat.attaches[arme] ??= {}).pieces ??= []).push(uid);
    this.dire(`${J.nom} monte « ${this.def(uid).nom} » sur « ${this.def(arme).nom} ».`, uid);
  }
  piecesReunies(j, piece) {
    const J = this.J(j), ok = (u) => this.effet(u, "piece")?.ensemble === piece.ensemble;
    const montees = J.equip.flatMap((u) => this.etat.attaches[u]?.pieces ?? []);
    const vues = new Set();
    return [...J.main.filter(ok), ...montees.filter(ok)].filter((u) => !vues.has(this.def(u).id) && vues.add(this.def(u).id));
  }
  *assembler(j, uid) {
    const J = this.J(j), pieces = this.piecesReunies(j, this.effet(uid, "piece"));
    for (const a of Object.values(this.etat.attaches)) if (a.pieces) a.pieces = a.pieces.filter((u) => !pieces.includes(u));
    J.main = J.main.filter((u) => !pieces.includes(u));
    const tete = pieces[0];
    J.main.push(tete);
    this.etat.attaches[tete] = { ensemble: pieces.slice(1) };
    this.dire(`${J.nom} assemble le ${this.profil(tete).nom} !`, tete, "gain");
    yield* this.equiper(j, tete);
    if (J.main.includes(tete)) { J.main.push(...pieces.slice(1)); delete this.etat.attaches[tete]; }
  }
  *respecterLimite(j) {
    const J = this.J(j), titre = "Trop de cartes en main";
    const surplus = () => Math.min(J.main.length - this.limiteMain(J), J.main.filter((u) => this.defaussable(u)).length);
    if (J.mort || surplus() <= 0) return;
    yield* this.defausserChoix(j, surplus, titre);
  }
  *defausserChoix(j, combien, titre, { equipement = false, raison = "" } = {}) {
    const J = this.J(j), possibles = () => (equipement ? this.sacrifiables(j) : J.main.filter((u) => this.defaussable(u)));
    let r = yield* this.demander(j, () => {
      const n = combien();
      return { contexte: "defausser", titre, texte: `${n > 1 ? `Choisissez ${n} cartes à défausser` : "Choisissez une carte à défausser"}${equipement ? ", dans votre main ou votre équipement" : ""}.`, min: n, max: n, options: possibles().map((u) => ({ id: String(u), uid: u, label: this.profil(u).nom, ...(J.equip.includes(u) && { detail: "Équipé" }) })) };
    });
    r = r === null ? [] : [r].flat().map(Number);
    for (const u of r) this.jeter(j, u);
    if (r.length) this.dire(`${J.nom} défausse ${r.map((u) => `« ${this.def(u).nom} »`).join(", ")}${raison}.`, null, raison && "perte");
  }

  // ---------------------------------------------------------------- Phase 2 : aventure
  *aventure(j) {
    const porte = yield* this.revelerAventure(j);
    if (!porte || !this.regles.piocheAuPassage || this.J(j).mort) return;
    this.dire(`${this.nom(j)} pioche aussitôt une carte ${this.J(j).lieu === "surface" ? "Aventure" : "Exploration"}.`);
    yield* this.revelerAventure(j);
  }
  /** Pioche une carte et l'applique. Renvoie vrai si le joueur vient de franchir une porte : l'entrée ou la sortie d'un donjon, ni murée ni refilée à un autre. */
  *revelerAventure(j) {
    const E = this.etat, avant = this.J(j).lieu;
    let porte = false;
    for (let essais = 0; essais < 20; essais++) {
      const { uid, vue } = this.regles.deuxCartes ? yield* this.choisirAventure(j) : { uid: this.piocher(this.pileAventure(j)), vue: false };
      if (uid === null) { this.dire("Il n'y a plus de carte à piocher."); return false; }
      const d = this.def(uid);
      E.revelee = uid;
      this.dire(`${this.nom(j)} pioche ${vue ? "deux cartes et garde " : ""}« ${d.nom} ».`, uid, "pioche");
      // Un joueur qui vient de choisir sa carte l'a déjà lue, sauf si un pirate a choisi à sa place.
      if (!vue || this.J(j).controlePar !== null) yield* this.pause(j, d.nom);
      if (this.sansSaQuete(uid)) {
        this.dire("La quête visée n'est pas en jeu : la carte retourne dans la pioche.");
        E.pioches[d.pile].push(uid);
        // Sans cela, une pioche réduite à ces cartes bloquerait la partie.
        if (E.pioches[d.pile].every((u) => this.effet(u, "poserSurQuete"))) E.pioches[d.pile].push(...E.defausses[d.pile].splice(0));
        this.melanger(E.pioches[d.pile]);
        E.revelee = null;
        continue;
      }
      if (this.effet(uid, "mine")) {
        this.perdre(j, this.effet(uid, "mine").valeur, " dans l'explosion");
        this.defausser(uid);
        break;
      }
      const ctx = { uid, cible: j, annulee: false };
      yield* this.fenetre("revelation", ctx);
      if (ctx.annulee) this.defausser(uid);
      else if (d.type === "quete") yield* this.poserQuete(ctx.cible, uid);
      else if (d.type === "environnement") yield* this.changerEnvironnement(uid);
      else if (d.type === "creature") yield* this.combat(ctx.cible, uid);
      else {
        yield* this.rencontre(ctx.cible, uid);
        porte = ctx.cible === j && Boolean(this.effet(uid, "entrer") || this.effet(uid, "sortir")) && this.J(j).lieu !== avant;
      }
      break;
    }
    E.revelee = null;
    E.combat = null;
    return porte;
  }
  pileAventure(j) { return this.J(j).lieu === "surface" ? "aventure" : "exploration"; }
  /** Carte à poser sur une quête absente : elle ne peut pas être jouée. */
  sansSaQuete(uid) {
    const pose = this.effet(uid, "poserSurQuete");
    return Boolean(pose) && !this.etat.quetes.some((q) => this.def(q.uid).id === pose.quete);
  }
  /** Règle à l'essai : le joueur regarde deux cartes, en garde une et glisse l'autre sous la pioche, sans la montrer. */
  *choisirAventure(j) {
    const E = this.etat, pile = this.pileAventure(j), tirees = [], injouables = [];
    while (tirees.length < 2) {
      const u = this.piocher(pile);
      if (u === null) break;
      (this.sansSaQuete(u) ? injouables : tirees).push(u);
    }
    if (injouables.length) { E.pioches[pile].push(...injouables); this.melanger(E.pioches[pile]); }
    if (tirees.length < 2) return { uid: tirees[0] ?? null, vue: false };
    // Une mine explose dès qu'elle est piochée : on ne peut pas l'éviter en gardant l'autre carte.
    const mine = tirees.find((u) => this.effet(u, "mine"));
    const choix = mine ?? Number(yield* this.demander(j, () => ({ contexte: "aventure", titre: "Quelle carte garder ?", texte: "L'autre retourne sous la pioche, sans être montrée.", options: tirees.map((u) => ({ id: String(u), uid: u, label: this.def(u).nom })) })));
    E.pioches[pile].unshift(tirees.find((u) => u !== choix));
    return { uid: choix, vue: mine === undefined };
  }
  *changerEnvironnement(uid) {
    const E = this.etat;
    if (E.environnement !== null) this.defausser(E.environnement);
    E.environnement = uid;
    const f = this.effet(uid, "faitFondre");
    if (f) for (const k of this.vivants()) if (this.J(k).lieu === "surface" && !this.fondre(k, f)) this.perdre(k, f.valeur, " sous la pluie");
  }
  *rencontre(j, uid) {
    let gardee = false;
    for (const e of this.def(uid).effets) {
      if (this.J(j).mort) break;
      const f = this[`r_${e.type}`];
      if (f && (yield* f.call(this, j, e, uid))) gardee = true;
    }
    if (!gardee) this.defausser(uid);
    yield* this.pause(j, this.def(uid).nom);
  }

  *r_entrer(j) { this.changerLieu(j, "interieur"); }
  *r_sortir(j) { this.changerLieu(j, "surface"); }
  *r_attacher(j, e, uid) { this.J(j).devant.push(uid); return true; }
  /** Règle à l'essai : POWER demandé pour prendre une cache de Bastos. */
  garde(uid) { return (this.effet(uid, "gagnerBastos")?.valeur ?? 0) * this.regles.cachesGardees; }
  /** Pour aider à choisir une carte : POWER demandé et POWER actuel du joueur, ou null si la carte n'en demande pas. */
  apercu(j, uid) {
    if (this.garde(uid)) return { besoin: this.garde(uid), total: this.power(j).total };
    if (this.def(uid).type !== "creature") return null;
    const c = { uid, chef: j, aides: [], actives: {}, munitions: {}, boosts: {}, dope: 0, lootEnPlus: 0, exploit: false };
    return { besoin: this.powerAdverse(c), total: this.power(j, c).total };
  }
  *r_gagnerBastos(j, e, uid) {
    const seuil = this.garde(uid);
    if (seuil && this.power(j).total < seuil) {
      // Comme pour une quête à POWER : le joueur peut utiliser ses cartes et ses armes à Bastos, seul et sans risque.
      const c = { exploit: true, uid, seuil, chef: j, aides: [], actives: {}, munitions: {}, boosts: {}, dope: 0, lootEnPlus: 0 };
      if (this.potentiel(j) < seuil || !(yield* this.tenterExploit(c))) {
        this.dire(`La cache reste gardée : il fallait ${seuil} POWER.`, uid, "perte", { type: "gardee", j });
        return;
      }
    }
    this.gagner(j, e.valeur + this.somme(this.J(j), "bonusBastosTrouves"));
  }
  *r_gagnerLoot(j, e) { yield* this.butin([{ j, uids: this.donnerLoot(j, e.valeur) }]); }
  *r_sauterTour(j, e) {
    this.J(j).sauts++;
    this.dire(`${this.nom(j)} sautera son prochain tour.`, null, "perte");
    const l = this.autres(j).filter((k) => this.proche(j, k));
    if (e.invitation && this.J(j).bastos >= e.invitation && l.length) {
      const k = yield* this.choisirJoueur(j, l, `Payer ${e.invitation} Bastos pour retarder aussi un joueur ?`, "inviter", "Non merci");
      if (k !== null) { this.perdre(j, e.invitation); this.J(k).sauts++; this.dire(`${this.nom(k)} sautera aussi son prochain tour.`, null, "perte"); }
    }
  }
  *r_offre(j, e, uid) {
    const c = { exploit: true, uid, seuil: this.def(uid).power, chef: j, aides: [], actives: {}, munitions: {}, boosts: {}, dope: 0, lootEnPlus: 0 };
    let pris = false;
    if (e.deForce && this.potentiel(j) >= c.seuil) {
      const r = yield* this.demander(j, () => ({ contexte: "force", titre: this.def(uid).nom, texte: `Vous pouvez l'acheter ${e.prix} Bastos ou la prendre de force avec ${c.seuil} POWER.`, sujet: { uid }, options: [{ id: "force", label: "Prendre de force" }, { id: "acheter", label: "Voir le prix" }] }));
      if (r === "force") pris = yield* this.tenterExploit(c);
    }
    if (!pris) pris = yield* this.payer(j, e.prix, { uid, troc: e.troc });
    if (pris) { this.J(j).main.push(uid); yield* this.proposerEquiper(j, uid); }
    return pris;
  }
  *proposerEquiper(j, uid) {
    if (this.profil(uid).mains > this.mainsMax(this.J(j))) return;
    const r = yield* this.demander(j, () => ({ contexte: "equiperMaintenant", titre: `Équiper « ${this.profil(uid).nom} » maintenant ?`, sujet: { uid }, options: [{ id: "oui", label: "Équiper" }, { id: "non", label: "Garder en main" }] }));
    if (r === "oui") yield* this.equiper(j, uid);
  }
  /** Achat : paiement, ristourne ou troc. Renvoie true si l'achat est fait. */
  *payer(j, prixBase, { uid, troc = false }) {
    const J = this.J(j), prix = Math.max(0, prixBase - this.somme(J, "reduction"));
    const echange = () => this.possessions(j).filter((u) => u !== uid && !J.devant.includes(u) && this.def(u).type !== "fourberie" && this.profil(u).prix >= prix && this.profil(u).prix > 0);
    const remise = J.main.find((u) => this.effet(u, "ristourne"));
    const valeur = remise === undefined ? 0 : this.effet(remise, "ristourne").valeur;
    const r = yield* this.demander(j, () => {
      const options = [];
      if (J.bastos >= prix) options.push({ id: "payer", label: `Payer ${prix} Bastos` });
      if (remise !== undefined && prix > 0 && J.bastos >= prix - valeur) options.push({ id: "ristourne", uid: remise, label: `Payer ${Math.max(0, prix - valeur)} Bastos avec « ${this.def(remise).nom} »` });
      if (troc && echange().length) options.push({ id: "troc", label: "Échanger un objet" });
      return { contexte: "achat", titre: `Acheter « ${this.profil(uid).nom} » ?`, sujet: { uid, prix }, auto: false, options: [...options, { id: "non", label: options.length ? "Refuser" : "Vous n'avez pas de quoi payer" }], defaut: "non" };
    });
    if (r === "non") return false;
    if (r === "troc") {
      const u = yield* this.choisirCarte(j, echange(), "Quel objet donner en échange ?", { contexte: "ceder", renoncer: "Renoncer", detail: (x) => `${this.profil(x).prix} B` });
      if (u === null) return false;
      this.jeter(j, u);
      this.dire(`${J.nom} échange « ${this.def(u).nom} » contre « ${this.profil(uid).nom} ».`, uid);
      return true;
    }
    let cout = prix;
    if (r === "ristourne") {
      this.jeter(j, remise);
      const f = { par: j, uid: remise, visee: j, annulee: false };
      this.dire(`${J.nom} joue « ${this.def(remise).nom} ».`, remise, "fourberie");
      yield* this.fenetre("fourberie", f);
      if (!f.annulee) cout = Math.max(0, prix - valeur);
      if (J.bastos < cout) return false;
    }
    J.bastos -= cout;
    this.dire(`${J.nom} achète « ${this.profil(uid).nom} » pour ${cout} Bastos.`, uid);
    return true;
  }
  *r_volOffert(j, e) {
    const l = this.autres(j).filter((k) => this.proche(j, k));
    const r = yield* this.demander(j, () => ({
      contexte: "volOffert", titre: "Qui voler ?", auto: false,
      options: [...l.filter((k) => this.J(k).bastos).map((k) => ({ id: `b:${k}`, j: k, label: `${Math.min(e.valeur, this.J(k).bastos)} Bastos à ${this.nom(k)}` })),
        ...l.flatMap((k) => this.J(k).equip.filter((u) => this.profil(u).prix <= e.valeur).map((u) => ({ id: `o:${k}:${u}`, uid: u, j: k, label: `« ${this.def(u).nom} » à ${this.nom(k)}` }))), { id: "non", label: "Ne voler personne" }],
    }));
    if (r === "non") return;
    const [quoi, k, u] = r.split(":").map((x, i) => (i ? Number(x) : x));
    this.lier(k, j, -1);
    if (quoi === "b") this.gagner(j, this.perdre(k, e.valeur));
    else { this.oter(k, u); this.J(j).main.push(u); this.dire(`${this.nom(j)} vole « ${this.def(u).nom} » à ${this.nom(k)}.`, u); }
  }
  *r_choisirLoot(j, e) {
    const l = [];
    for (let i = 0; i < e.piocher; i++) { const u = this.piocher("loot"); if (u !== null) l.push(u); }
    for (let i = 0; i < e.garder && l.length; i++) {
      const u = yield* this.choisirCarte(j, l, "Quelle carte garder ?", { contexte: "garder" });
      l.splice(l.indexOf(u), 1);
      this.J(j).main.push(u);
    }
    this.etat.pioches.loot.push(...l);
    this.melanger(this.etat.pioches.loot);
    this.dire(`${this.nom(j)} garde ${e.garder} Loot.`);
  }
  *r_acheterDefausse(j) {
    const l = this.etat.defausses.loot.filter((u) => this.def(u).type !== "fourberie" && this.def(u).prix);
    if (!l.length) { this.dire("La défausse ne contient aucun objet."); return; }
    const u = yield* this.choisirCarte(j, l, "Quel objet acheter dans la défausse ?", { contexte: "acheterDefausse", renoncer: "Ne rien acheter", auto: false, detail: (x) => `${this.profil(x).prix} B` });
    if (u === null) return;
    const d = this.etat.defausses.loot;
    if (yield* this.payer(j, this.def(u).prix, { uid: u, troc: true })) { d.splice(d.indexOf(u), 1); this.J(j).main.push(u); }
  }
  *r_recuperer(j, e) {
    const l = this.etat.defausses.loot.filter((u) => this.correspond(u, e.cible));
    const u = yield* this.choisirCarte(j, l, "Quelle carte récupérer ?", { contexte: "garder" });
    if (u === null) { this.dire("La défausse ne contient rien d'intéressant."); return; }
    const d = this.etat.defausses.loot;
    d.splice(d.indexOf(u), 1);
    this.J(j).main.push(u);
    this.dire(`${this.nom(j)} récupère « ${this.def(u).nom} ».`, u);
  }
  *r_vendrePlusCher(j) {
    const eq = this.J(j).equip.filter((u) => this.profil(u).prix > 0), max = Math.max(0, ...eq.map((u) => this.profil(u).prix));
    if (!eq.length) { this.dire(`${this.nom(j)} n'a rien à vendre.`); return; }
    const u = yield* this.choisirCarte(j, eq.filter((x) => this.profil(x).prix === max), `Vendre cet objet pour ${max} Bastos ?`, { contexte: "vendre", renoncer: "Refuser" });
    if (u === null) return;
    this.jeter(j, u);
    this.gagner(j, max, ` en vendant « ${this.def(u).nom} »`);
  }
  *r_controleMods(j, e) {
    const n = this.mods(j).length;
    if (n === 0) { if (!this.perdre(j, e.perte, ", rackettés")) this.dire(`${this.nom(j)} n'a rien à se faire voler.`); }
    else if (n === 1) this.dire(`${this.nom(j)} passe son chemin.`);
    else yield* this.butin([{ j, uids: this.donnerLoot(j, e.loot) }]);
  }
  *r_encheres(j) {
    const rendues = [];
    let u;
    while ((u = this.piocher("loot")) !== null && !(this.def(u).type !== "fourberie" && this.def(u).prix)) rendues.push(u);
    this.etat.pioches.loot.push(...rendues);
    this.melanger(this.etat.pioches.loot);
    if (u === null) return;
    const nom = this.def(u).nom;
    this.etat.revelee = u;
    this.dire(`« ${nom} » est mis aux enchères à partir de ${this.def(u).prix} Bastos.`, u);
    yield* this.pause(j, "Enchères");
    let mise = this.def(u).prix - 1, meneur = null, enLice = [...this.autres(j).filter((k) => this.proche(j, k)), j];
    for (let i = 0; enLice.length && !(enLice.length === 1 && enLice[0] === meneur); ) {
      const k = enLice[i % enLice.length];
      if (k === meneur) { i++; continue; }
      if (k === j && meneur === null) { if (enLice.length === 1) break; i++; continue; }
      const prix = mise + 1;
      const r = this.J(k).bastos < prix ? "non" : yield* this.demander(k, () => ({ contexte: "enchere", titre: `Enchères : « ${nom} »`, sujet: { uid: u, prix }, options: [{ id: "oui", label: `Miser ${prix} Bastos` }, { id: "non", label: "Abandonner" }], defaut: "non" }));
      if (r === "oui") { mise = prix; meneur = k; i++; this.dire(`${this.nom(k)} mise ${prix} Bastos.`); }
      else { const p = i % enLice.length; enLice.splice(p, 1); i = p; }
    }
    const gagnant = meneur ?? j;
    if (meneur !== null) this.perdre(meneur, mise);
    this.J(gagnant).main.push(u);
    this.dire(`${this.nom(gagnant)} remporte « ${nom} »${meneur === null ? " gratuitement" : ""}.`, u, "gain");
  }
  *r_defausserMain(j, e) { yield* this.defausserChoix(j, () => Math.min(e.valeur, this.J(j).main.filter((u) => this.defaussable(u)).length), this.def(this.etat.revelee).nom); }
  bars() { return this.etat.quetes.filter((q) => this.effet(q.uid, "bar")); }
  *r_tournee(j, e) {
    this.perdre(j, this.bars().length * e.prixParBar, " pour la tournée");
    for (const k of this.vivants()) if (this.J(k).lieu === "surface") this.J(k).bonusProchain += e.bonus;
    this.dire(`Tous les joueurs en Surface auront +${e.bonus} POWER à leur prochain tour.`);
  }
  *r_bagarre(j, e) {
    const l = [j, ...this.autres(j)].filter((k) => this.J(k).lieu === this.J(j).lieu && this.J(k).bastos >= e.mise);
    if (l.length < 2) { this.dire("Pas assez de participants : la bagarre s'arrête là."); return; }
    l.forEach((k) => { this.J(k).bastos -= e.mise; });
    const scores = l.map((k) => this.power(k).total), max = Math.max(...scores), g = l.filter((_, i) => scores[i] === max);
    this.dire(`Bagarre : ${l.map((k, i) => `${this.nom(k)} ${scores[i]}`).join(", ")}.`);
    const part = Math.floor((l.length * e.mise) / g.length);
    for (const k of g) this.gagner(k, part, " à la bagarre");
  }
  *r_poserSurQuete(j, e, uid) {
    const q = this.etat.quetes.find((x) => this.def(x.uid).id === e.quete);
    if (!q) return false;
    q.victimes.push(uid);
    this.dire(`« ${this.def(q.uid).nom} » a fait ${q.victimes.length} victime${s(q.victimes.length)}.`, q.uid);
    if (q.victimes.length >= this.effet(q.uid, "victimes").max) { this.dire(`« ${this.def(q.uid).nom} » disparaît.`); this.retirerQuete(q, true); }
    return true;
  }
  *r_oublierQuete(j) {
    const q = this.etat.quetes;
    const u = yield* this.choisirCarte(j, q.map((x) => x.uid), "Quelle quête oublier ?", { contexte: "oublier", auto: false });
    if (u === null) { this.dire("Il n'y a aucune quête à oublier."); return; }
    this.dire(`« ${this.def(u).nom} » est défaussée.`, u);
    this.retirerQuete(q.find((x) => x.uid === u), true);
  }
  /** `cause` : la carte responsable, pour que l'écran ne laisse pas croire à une usure de l'objet. */
  *perdreObjet(j, sens, verbe, cause = null) {
    const l = this.J(j).equip;
    if (!l.length) { this.dire(`${this.nom(j)} n'a aucun objet à perdre.`); return; }
    const v = l.map((u) => this.bonusObjet(u)), ref = sens > 0 ? Math.max(...v) : Math.min(...v);
    const u = yield* this.choisirCarte(j, l.filter((_, i) => v[i] === ref), "Quel objet perdre ?", { contexte: "sacrifier" });
    this.jeter(j, u);
    this.dire(`« ${this.def(u).nom} » de ${this.nom(j)} est ${verbe}.`, u, "perte", cause === null ? null : { type: "perdu", j, cause });
  }
  *r_perdreMeilleurObjet(j) { yield* this.perdreObjet(j, 1, "abandonné", this.etat.revelee); }
  *r_perdreBastosSans(j, e) {
    if (this.J(j).equip.some((u) => this.profil(u).emplacement === e.emplacement)) this.dire(`${this.nom(j)} est protégé.`);
    else this.perdre(j, e.valeur);
  }
  *r_vendreA(j, e) {
    const l = this.J(j).main.filter((u) => this.correspond(u, e.cible)).slice(0, 1);
    const u = yield* this.choisirCarte(j, l, `Vendre pour ${e.prix} Bastos ?`, { contexte: "vendre", renoncer: "Refuser" });
    if (u === null) { this.dire("Aucune vente."); return; }
    this.jeter(j, u);
    this.gagner(j, e.prix, ` en vendant « ${this.def(u).nom} »`);
  }

  // ---------------------------------------------------------------- Combat
  *combat(j, uid) {
    const E = this.etat, d = this.def(uid);
    const c = (E.combat = { uid, chef: j, aides: [], refus: [], actives: {}, munitions: {}, boosts: {}, dope: 0, lootEnPlus: 0, exploit: false });
    const mange = this.effet(uid, "mangeBastos");
    if (mange) this.perdre(j, mange.valeur, `, dévoré${s(mange.valeur)}`);
    const paix = this.effet(uid, "paisible");
    const calme = paix && (paix.heros ? paix.heros.includes(this.def(this.J(j).heros).id) : paix.powerMoinsDe ? this.power(j, c).total < paix.powerMoinsDe : true);
    if (calme) {
      const r = yield* this.demander(j, () => ({ contexte: "paisible", titre: `${d.nom} ne vous attaque pas`, sujet: { uid }, options: [{ id: "laisser", label: "La laisser partir" }, { id: "attaquer", label: "L'attaquer" }], defaut: "laisser" }));
      if (r === "laisser") { this.dire(`${this.nom(j)} laisse partir « ${d.nom} ».`, uid); this.defausser(uid); E.combat = null; return; }
    }
    const victoire = yield* this.preparer(c);
    const groupe = this.participants(c);
    if (victoire) yield* this.gagnerCombat(c);
    else {
      this.dire(`« ${d.nom} » l'emporte (${this.powerAdverse(c)} contre ${this.powerEquipe(c)}).`, uid, "perte", { type: "defaite", j: c.chef });
      yield* this.pause(c.chef, "Défaite");
      for (const a of c.aides) this.lier(a.j, c.chef, -1);
      for (const k of groupe) yield* this.subirDefaite(k, c);
      this.defausser(uid);
    }
    if (this.effet(uid, "dissoutPireObjet") && !this.J(c.chef).mort) yield* this.perdreObjet(c.chef, -1, "dissous", uid);
    E.combat = null;
    yield* this.pause(c.chef, victoire ? "Victoire" : "Défaite");
  }
  /** Options d'un participant pour augmenter son POWER. */
  renforts(k, c) {
    const J = this.J(k), l = [];
    const neutre = J.lieu === "surface" ? this.environnement("neutraliseFamille")?.famille : null;
    if (!J.sansArmes) for (const u of J.equip) {
      const p = this.profil(u);
      if (p.type !== "arme" || p.familles.includes(neutre)) continue;
      const e = p.effets.find((x) => x.type === "consomme");
      if (e && !c.actives[u] && J.bastos >= e.valeur) l.push({ id: `activer:${u}`, uid: u, label: `Utiliser « ${p.nom} » : +${this.bonusObjet(u)} pour ${e.valeur} Bastos` });
      if (p.effets.some((x) => x.type === "munition") && !c.munitions[u] && J.main.some((m) => this.defaussable(m) && this.profil(m).prix > 0)) l.push({ id: `charger:${u}`, uid: u, label: `Charger « ${p.nom} »` });
    }
    for (const u of J.main) {
      const e = this.effet(u, "boost");
      if (e) l.push({ id: `boost:${u}`, uid: u, label: `« ${this.def(u).nom} » : +${e.valeur} POWER${e.sansArmes ? " sans armes" : ""}` });
    }
    return l;
  }
  *renforcer(k, c, choix) {
    const [quoi, id] = choix.split(":"), u = Number(id), J = this.J(k);
    if (quoi === "activer") {
      const cout = this.profil(u).effets.find((x) => x.type === "consomme").valeur;
      J.bastos -= cout;
      c.actives[u] = true;
      this.dire(`${J.nom} dépense ${cout} Bastos pour utiliser « ${this.profil(u).nom} ».`, u);
    } else if (quoi === "charger") {
      const m = yield* this.choisirCarte(k, J.main.filter((x) => this.defaussable(x) && this.profil(x).prix > 0), "Quel objet servira de munition ?", { contexte: "munition", renoncer: "Renoncer", detail: (x) => `+${this.profil(x).prix}` });
      if (m === null) return;
      c.munitions[u] = this.profil(m).prix;
      this.jeter(k, m);
      this.dire(`${J.nom} charge « ${this.profil(u).nom} » avec « ${this.def(m).nom} ».`, m);
    } else if (quoi === "boost") {
      const e = this.effet(u, "boost");
      this.jeter(k, u);
      if (e.sansArmes) { J.bonusTour += e.valeur; J.sansArmes = true; }
      else c.boosts[k] = (c.boosts[k] ?? 0) + e.valeur;
      this.dire(`${J.nom} utilise « ${this.def(u).nom} » : +${e.valeur} POWER.`, u);
    }
  }
  /** Le chef de combat se prépare, puis affronte ou renonce. Renvoie true en cas de victoire. */
  *preparer(c) {
    for (;;) {
      const j = c.chef, J = this.J(j);
      const choix = yield* this.demander(j, () => {
        const total = this.powerEquipe(c), besoin = this.powerAdverse(c), options = [], reste = this.lootCreature(c) - this.lootPromis(c);
        if (total >= besoin) options.push({ id: "combattre", label: this.garde(c.uid) ? "Prendre les Bastos" : "Combattre", principal: true });
        options.push(...this.renforts(j, c));
        if (!c.exploit) {
          for (const k of this.autres(j)) if (this.proche(j, k) && !this.participants(c).includes(k) && !c.refus.includes(k)) options.push({ id: `aide:${k}`, j: k, label: `Demander l'aide de ${this.nom(k)} (${this.power(k, c).total} POWER)` });
          for (const u of J.main) {
            const type = this.def(u).effets[0]?.type;
            if (type === "detteDeSang" && this.cibles(j, type, c).length) options.push({ id: `dette:${u}`, uid: u, label: "Forcer un joueur à aider" });
            if (type === "abandonnerAllie" && c.aides.length) options.push({ id: `trahir:${u}`, uid: u, label: "Abandonner votre allié" });
            if (type === "dopeCreature") options.push({ id: `doper:${u}`, uid: u, label: "Renforcer la créature pour gagner plus de Loot" });
          }
        }
        options.push({ id: "renoncer", label: c.exploit ? "Renoncer" : this.regles.defaiteDefausse ? `Abandonner : ${this.enjeuDefaite(j, c)}` : "Abandonner le combat", danger: !c.exploit });
        return { contexte: "combat", titre: this.def(c.uid).nom, sujet: { ...c, total, besoin, reste }, options, auto: false, defaut: total >= besoin ? "combattre" : "renoncer" };
      });
      const [quoi, id] = choix.split(":"), x = Number(id);
      if (quoi === "renoncer") return false;
      if (quoi === "combattre") {
        if (!c.exploit) yield* this.fenetre("combat", c);
        if (this.powerEquipe(c) >= this.powerAdverse(c)) return true;
        this.dire("Le rapport de force a changé !");
      } else if (quoi === "aide") yield* this.demanderAide(c, x);
      else if (quoi === "dette") yield* this.forcerAide(c, x);
      else if (quoi === "doper") { this.jeter(j, x); this.dire(`${J.nom} joue « ${this.def(x).nom} ».`, x); this.doper(c, this.def(x).effets[0]); }
      else if (quoi === "trahir") yield* this.trahir(c, x);
      else yield* this.renforcer(j, c, choix);
    }
  }
  /**
   * Marchandage en plusieurs échanges : le chef propose, l'allié accepte, refuse ou réclame plus, le chef accepte,
   * refuse ou remonte son offre... Chaque nouvelle offre dépasse la précédente : la discussion se termine toujours.
   */
  *demanderAide(c, k) {
    const j = c.chef, max = this.lootCreature(c) - this.lootPromis(c) - (c.aides.length ? 0 : this.effet(c.uid, "bonusLootSeul")?.valeur ?? 0);
    const nombres = (de, a) => Array.from({ length: Math.max(0, a - de + 1) }, (_, i) => ({ id: String(de + i), label: de + i ? `${de + i} Loot` : "Rien du tout" }));
    const refus = (texte) => { c.refus.push(k); this.dire(texte, null, "negociation"); };
    let part = Number(yield* this.demander(j, () => ({ contexte: "promesse", titre: `Que promettre à ${this.nom(k)} ?`, sujet: { k, max }, options: nombres(0, max) })));
    let plafond = max; // une exigence ne peut plus remonter
    for (let echange = 1; ; echange++) {
      const r = yield* this.demander(k, () => ({
        contexte: "aide", titre: echange > 1 ? `${this.nom(j)} propose ${part} Loot` : `${this.nom(j)} demande votre aide`, sujet: { ...c, part, max: plafond, echange, total: this.powerEquipe(c), besoin: this.powerAdverse(c) },
        texte: `Contre « ${this.def(c.uid).nom} » (${this.powerAdverse(c)} POWER). ${part ? `${part} Loot promis.` : "Aucune récompense promise."} En cas d'échec, vous êtes aussi en danger.`,
        options: [{ id: "oui", label: "Accepter", principal: true }, ...nombres(part + 1, plafond).map((o) => ({ id: `plus:${o.id}`, label: `Réclamer ${o.label}` })), { id: "non", label: "Refuser" }], defaut: "non",
      }));
      if (r === "non") return refus(`${this.nom(k)} refuse d'aider ${this.nom(j)}.`);
      if (r === "oui") break;
      const veut = (plafond = Number(r.slice(5)));
      this.dire(`${this.nom(k)} réclame ${veut} Loot à ${this.nom(j)}.`, null, "negociation");
      const ok = yield* this.demander(j, () => ({ contexte: "marchandage", titre: `${this.nom(k)} réclame ${veut} Loot`, sujet: { k, veut, part, max, echange }, options: [{ id: "oui", label: `Accepter (${veut} Loot)`, principal: true }, ...nombres(part + 1, veut - 1).map((o) => ({ id: `offre:${o.id}`, label: `Proposer ${o.label}` })), { id: "non", label: "Refuser" }] }));
      if (ok === "non") return refus(`Pas d'accord entre ${this.nom(j)} et ${this.nom(k)}.`);
      part = ok === "oui" ? veut : Number(ok.slice(6));
      if (ok === "oui") break;
      this.dire(`${this.nom(j)} propose ${part} Loot.`, null, "negociation");
    }
    this.dire(`${this.nom(k)} aide ${this.nom(j)}${part ? ` contre ${part} Loot` : ""}.`, null, "negociation");
    yield* this.rejoindre(c, k, part);
  }
  *rejoindre(c, k, part) {
    c.aides.push({ j: k, part });
    for (;;) {
      const r = yield* this.demander(k, () => ({ contexte: "renfort", titre: "Renforcer votre aide ?", sujet: { ...c, total: this.powerEquipe(c), besoin: this.powerAdverse(c) }, options: [...this.renforts(k, c), { id: "pret", label: "C'est bon", principal: true }], defaut: "pret" }));
      if (r === "pret") return;
      yield* this.renforcer(k, c, r);
    }
  }
  *forcerAide(c, uid) {
    const k = yield* this.choisirJoueur(c.chef, this.cibles(c.chef, "detteDeSang", c), "Qui doit payer sa dette ?", "cible:detteDeSang", "Renoncer");
    if (k === null) return;
    this.jeter(c.chef, uid);
    this.dire(`${this.nom(c.chef)} joue « ${this.def(uid).nom} » sur ${this.nom(k)}.`, uid, "fourberie", { type: "vise", par: c.chef, j: k });
    const f = { par: c.chef, uid, visee: k, annulee: false };
    yield* this.fenetre("fourberie", f);
    this.lier(k, c.chef, -1);
    if (!f.annulee) c.aides.push({ j: k, part: 0, force: true });
  }
  *trahir(c, uid) {
    const j = c.chef, k = c.aides[0].j;
    this.jeter(j, uid);
    this.dire(`${this.nom(j)} joue « ${this.def(uid).nom} ».`, uid, "fourberie", { type: "vise", par: j, j: k });
    const f = { par: j, uid, visee: k, annulee: false };
    yield* this.fenetre("fourberie", f);
    this.lier(k, j, -3);
    if (f.annulee) return;
    c.chef = k;
    c.aides.shift();
    c.refus.push(j);
    this.dire(`${this.nom(j)} s'éclipse et laisse ${this.nom(k)} face à la créature.`);
  }
  *gagnerCombat(c) {
    const { uid, chef } = c, d = this.def(uid), n = this.lootCreature(c);
    this.dire(`« ${d.nom} » est vaincu (${this.powerEquipe(c)} contre ${this.powerAdverse(c)}).`, uid, "gain", { type: "victoire", j: c.chef });
    const cartes = [];
    for (let i = 0; i < n; i++) { const u = this.piocher("loot"); if (u !== null) cartes.push(u); }
    this.melanger(cartes);
    const gains = [...c.aides.map((a) => ({ j: a.j, uids: cartes.splice(0, a.part) }))];
    gains.unshift({ j: chef, uids: cartes });
    for (const g of gains) if (g.uids.length) { this.J(g.j).main.push(...g.uids); this.dire(`${this.nom(g.j)} reçoit ${g.uids.length} Loot.`); }
    for (const a of c.aides) if (!a.force) { this.lier(chef, a.j, 1); if (a.part) this.lier(a.j, chef, 1); }
    yield* this.garderCreature(chef, uid);
    yield* this.butin(gains.filter((g) => g.j === chef || c.aides.some((a) => a.j === g.j)));
  }
  /** La dépouille peut servir à une quête, être gardée, ou partir à la défausse. */
  *garderCreature(j, uid) {
    const J = this.J(j), quetes = J.lieu === "surface" ? this.etat.quetes.filter((x) => this.manquants(x).some((e) => this.correspond(uid, e)) && !(this.manquants(x).length === 1 && this.etat.queteFinie)) : [];
    let q = quetes[0];
    const garde = this.effet(uid, "gardable");
    const differentes = quetes.filter((x, i) => quetes.findIndex((y) => this.def(y.uid).id === this.def(x.uid).id) === i);
    if (differentes.length > 1) {
      // Plusieurs quêtes différentes la demandent : le joueur choisit laquelle.
      const prix = (x) => this.effet(x.uid, "demande").bastos;
      const r = yield* this.demander(j, () => ({ contexte: "depouilleChoix", titre: `À quelle quête donner « ${this.def(uid).nom} » ?`, sujet: { uid }, options: [...differentes.map((x) => ({ id: String(x.uid), fin: this.manquants(x).length === 1, prix: prix(x), label: `« ${this.def(x.uid).nom} »${prix(x) ? ` : ${prix(x)} Bastos${this.manquants(x).length > 1 ? " une fois terminée" : ""}` : ""}` })), { id: "non", label: "Aucune" }] }));
      if (r !== "non") { yield* this.deposer(j, quetes.find((x) => x.uid === Number(r)), uid, true); return; }
      q = null;
    }
    if (q) {
      const r = yield* this.demander(j, () => ({ contexte: "depouille", titre: `Donner « ${this.def(uid).nom} » à la quête « ${this.def(q.uid).nom} » ?`, sujet: { uid, fin: this.manquants(q).length === 1 }, options: [{ id: "oui", label: "Donner" }, { id: "non", label: "Non" }] }));
      if (r === "oui") { yield* this.deposer(j, q, uid, true); return; }
    }
    if (garde && this.mainsMax(J) >= garde.mains) {
      const r = yield* this.demander(j, () => ({ contexte: "garderCreature", titre: `Garder « ${this.def(uid).nom} » ?`, texte: "Elle occupera une main.", sujet: { uid }, options: [{ id: "oui", label: "La garder" }, { id: "non", label: "La laisser" }] }));
      if (r === "oui") { J.equip.push(uid); yield* this.regulariserMains(j); if (J.main.includes(uid)) this.jeter(j, uid); return; }
    }
    this.defausser(uid);
  }
  *butin(gains) { yield* this.fenetre("butin", { gains, annulee: false }); }
  /** Cartes qu'un joueur peut défausser pour survivre : sa main et son équipement. */
  sacrifiables(k) { const J = this.J(k); return [...J.main, ...J.equip].filter((u) => this.defaussable(u)); }
  /** Nombre de cartes que coûte une défaite, ou null si le joueur n'en a pas assez : c'est alors la mort. */
  prixDefaite(k, c) { const n = this.lootCreature(c); return this.regles.defaiteDefausse && this.sacrifiables(k).length >= n ? n : null; }
  /** Ce que risque un joueur en cas de défaite, en quelques mots. */
  enjeuDefaite(k, c) {
    const n = this.prixDefaite(k, c), J = this.J(k);
    return n !== null ? `défausser ${n} carte${s(n)}` : J.bastos >= this.regles.prixRepromatologie ? `payer ${this.regles.prixRepromatologie} Bastos` : "mourir";
  }
  *subirDefaite(k, c) {
    const J = this.J(k), { uid } = c, prix = this.prixDefaite(k, c);
    const r = yield* this.demander(k, () => {
      const options = [];
      for (const u of J.main) if (this.effet(u, "fuite") || this.effet(u, "esquiverAventure")) options.push({ id: `fuir:${u}`, uid: u, label: `Fuir avec « ${this.def(u).nom} »` });
      if (this.effetHeros(k, "fuiteContreCarte") && J.main.some((u) => this.defaussable(u)) && prix !== 1) options.push({ id: "autotomie", uid: J.heros, label: "Fuir en défaussant une carte" });
      if (prix !== null) return { contexte: "fuite", titre: `${J.nom} a perdu le combat`, texte: `Il faut défausser ${prix} carte${s(prix)}, sauf en fuyant.`, options: [...options, { id: "payer", label: `Défausser ${prix} carte${s(prix)}` }], defaut: "payer" };
      return { contexte: "fuite", titre: `${J.nom} est en danger`, texte: "Sans fuite, c'est la mort.", options: options.length ? [...options, { id: "mourir", label: "Accepter la mort", danger: true }] : [{ id: "mourir", label: "" }], defaut: options[0]?.id };
    });
    if (r.startsWith("fuir:")) {
      const u = Number(r.slice(5));
      this.jeter(k, u);
      this.dire(`${J.nom} fuit avec « ${this.def(u).nom} ».`, u);
      if (this.def(u).type !== "fourberie") return;
      const f = { par: k, uid: u, visee: k, annulee: false };
      yield* this.fenetre("fourberie", f);
      if (!f.annulee) return;
    }
    if (r === "autotomie") { yield* this.defausserChoix(k, () => 1, "Quelle carte sacrifier ?"); this.dire(`${J.nom} s'échappe.`); return; }
    // Les Fourberies jouées pendant une fuite ont pu changer la main : on recompte.
    const n = this.prixDefaite(k, c);
    if (n !== null) { yield* this.defausserChoix(k, () => n, "Le prix de la défaite", { equipement: true, raison: " pour survivre" }); return; }
    if (this.effet(uid, "devoreMeilleurObjet") && J.equip.length) yield* this.perdreObjet(k, 1, "dévoré", uid);
    yield* this.mourir(k);
  }
  /** Mort d'un personnage : Assurance vie, puis régénération payante, sinon décès et héritage. */
  *mourir(k) {
    const J = this.J(k), prix = this.regles.prixRepromatologie;
    const definitive = J.lieu === "surface" && this.environnement("sansResurrection");
    if (!definitive) {
      for (const u of J.main.filter((x) => this.effet(x, "esquiverMort"))) {
        const r = yield* this.demander(k, () => ({ contexte: "repromaton", titre: `Utiliser « ${this.def(u).nom} » ?`, texte: J.bastos >= prix ? `Sinon, vous paierez ${prix} Bastos.` : "Sinon, votre personnage meurt.", sujet: { uid: u }, options: [{ id: "oui", label: "L'utiliser" }, { id: "non", label: "Non" }], defaut: "oui" }));
        if (r === "non") break;
        this.jeter(k, u);
        this.dire(`${J.nom} joue « ${this.def(u).nom} ».`, u, "fourberie");
        const f = { par: k, uid: u, visee: k, annulee: false };
        yield* this.fenetre("fourberie", f);
        if (!f.annulee) { this.dire(`${J.nom} trompe la mort.`, null, "", { type: "sauve", j: J.id }); return; }
      }
      if (J.bastos >= prix) { this.perdre(k, prix, " pour être régénéré"); return; }
    }
    this.dire(`${J.nom} est mort.`, J.heros, "perte", { type: "mort", j: J.id });
    J.morts++;
    const ctx = { mort: k, premier: null, annulee: false };
    J.mort = true;
    yield* this.fenetre("heritage", ctx);
    const lots = this.melanger([...J.main, ...J.equip, ...Array(J.bastos).fill("B")]);
    for (const u of [...J.main, ...J.equip]) {
      const a = this.etat.attaches[u];
      if (!a) continue;
      if (a.colle !== undefined) { this.defausser(a.colle); delete a.colle; }
      lots.push(...(a.pieces ?? []), ...(a.ensemble ?? []));
      delete a.pieces;
      delete a.ensemble;
      if (!a.ameliorations) delete this.etat.attaches[u];
    }
    for (const u of J.devant) this.defausser(u);
    if (!this.regles.garderPersonnage) this.etat.pioches.personnage.push(J.heros);
    Object.assign(J, { reserve: this.regles.garderPersonnage ? J.heros : null, heros: null, main: [], equip: [], devant: [], bastos: 0, sauts: 0, bonusTour: 0, bonusProchain: 0, lieu: "surface", controlePar: null });
    const l = this.autres(k);
    if (l.length) {
      const pauvre = Math.min(...l.map((x) => this.J(x).bastos));
      const debut = ctx.premier ?? l.find((x) => this.J(x).bastos === pauvre), i0 = l.indexOf(debut);
      this.dire(`Son héritage est partagé, en commençant par ${this.nom(debut)}.`);
      lots.forEach((x, i) => { const K = this.J(l[(i0 + i) % l.length]); if (x === "B") K.bastos++; else K.main.push(x); });
      for (const x of l) this.verifierVictoire(x);
    } else for (const x of lots) if (x !== "B") this.defausser(x);
    yield* this.pause(k, `${J.nom} est mort`);
  }

  // ---------------------------------------------------------------- Phase 3 : quêtes
  *poserQuete(j, uid) {
    const E = this.etat, bombe = this.effet(uid, "bombe");
    const deja = bombe && E.quetes.find((q) => this.def(q.uid).id === this.def(uid).id);
    if (deja) {
      deja.empilees.push(uid);
      this.dire(`Une ${this.def(uid).nom} de plus : ${deja.empilees.length + 1} sur ${bombe.autres + 1}.`, uid, "perte");
      if (deja.empilees.length >= bombe.autres) {
        this.dire(`${this.def(uid).nom} explose !`, uid, "perte", { type: "explosion", j });
        this.retirerQuete(deja, true);
        yield* this.pause(j, "Explosion");
        for (const k of this.vivants()) if (this.J(k).lieu === "surface" && !this.J(k).mort) yield* this.mourir(k);
      }
      return;
    }
    const q = { uid, depots: [], objets: [], victimes: [], empilees: [] };
    E.quetes.push(q);
    const m = this.effet(uid, "marche");
    if (m) {
      const rendues = [];
      let u;
      while (q.objets.length < m.nombre && (u = this.piocher("loot")) !== null) (m.types.includes(this.def(u).type) ? q.objets : rendues).push(u);
      E.pioches.loot.push(...rendues);
      this.melanger(E.pioches.loot);
    }
  }
  retirerQuete(q, avecDepots) {
    const E = this.etat;
    E.quetes.splice(E.quetes.indexOf(q), 1);
    if (avecDepots) this.defausser(q.uid);
    for (const u of [...q.depots, ...q.objets, ...q.victimes, ...q.empilees]) this.defausser(u);
  }
  actionsQuete(j) {
    const E = this.etat, J = this.J(j), l = [];
    if (J.lieu !== "surface") return l;
    for (const q of E.quetes) {
      const d = this.def(q.uid), id = q.uid, a = (t) => this.effet(q.uid, t), manque = this.manquants(q);
      for (const u of a("demande") ? this.possessions(j) : []) {
        if (!manque.some((e) => this.correspond(u, e)) || (manque.length === 1 && E.queteFinie)) continue;
        l.push({ id: `deposer:${id}:${u}`, uid: u, quete: id, label: manque.length === 1 ? `Accomplir « ${d.nom} » en donnant « ${this.def(u).nom} »` : `Donner « ${this.def(u).nom} » à « ${d.nom} »`, fin: manque.length === 1, mission: manque.length === 1 });
      }
      if (a("exploit") && !E.queteFinie && this.potentiel(j) >= d.power) l.push({ id: `exploit:${id}`, quete: id, uid: id, label: `Tenter « ${d.nom} » (${d.power} POWER)`, mission: true });
      const vendables = a("rachat") && !E.queteFinie ? this.rachetables(j, q) : [];
      if (vendables.length) { const prix = Math.max(...vendables.map((u) => this.prixRachat(q, u))); l.push({ id: `racheter:${id}`, quete: id, uid: id, label: `Accomplir « ${d.nom} » en vendant ${vendables.length === 1 ? `« ${this.def(vendables[0]).nom} »` : "un objet"} (${prix} Bastos)`, mission: true }); }
      if (a("atelier") && J.main.filter((u) => this.correspond(u, a("atelier").cible)).length >= a("atelier").nombre) l.push({ id: `atelier:${id}`, quete: id, uid: id, label: `Échanger ${a("atelier").nombre} ${this.nomCible(a("atelier").cible)} contre ${a("atelier").loot} Loot` });
      if (a("bar") && !J.faits.verre && J.bastos >= a("bar").prix) l.push({ id: `boire:${id}`, quete: id, uid: id, label: `Boire un verre au « ${d.nom} » (${a("bar").prix} Bastos)` });
      if (a("bar")) for (const u of J.devant) if (this.effet(u, "aDeposerAuBar")) l.push({ id: `bar:${id}:${u}`, uid: u, quete: id, label: `Déposer « ${this.def(u).nom} » au « ${d.nom} »` });
      if (a("marche")) for (const u of q.objets) l.push({ id: `marche:${id}:${u}`, uid: u, quete: id, label: `Acheter « ${this.def(u).nom} » (${this.def(u).prix} Bastos ou échange)` });
    }
    return l;
  }
  prixRachat(q, u) {
    const o = this.effet(q.uid, "rachat").offres.find((x) => this.correspond(u, x.cible));
    return o ? o.prix ?? this.profil(u).prix + o.prixPlus : 0;
  }
  rachetables(j, q) { return this.possessions(j).filter((u) => !this.J(j).devant.includes(u) && this.prixRachat(q, u)); }
  *phaseQuete(j) {
    const E = this.etat, J = this.J(j);
    for (;;) {
      if (J.mort) return;
      const choix = yield* this.demander(j, () => {
        const options = [...this.actionsQuete(j), ...this.actionsLibres(j, "quete")];
        return { contexte: "quete", titre: J.lieu === "surface" ? "Quêtes et fin de tour" : "Fin de tour", texte: options.length ? "Touchez une carte pour voir ce que vous pouvez en faire." : "", options: [...options, { id: "fin", label: "Terminer mon tour", principal: true }], defaut: "fin" };
      });
      if (choix === "fin") return;
      const [quoi, a, b] = choix.split(":"), q = E.quetes.find((x) => x.uid === Number(a)), u = Number(b);
      if (quoi === "deposer") yield* this.deposer(j, q, u);
      else if (quoi === "exploit") {
        const c = (E.combat = { exploit: true, uid: q.uid, chef: j, aides: [], refus: [], actives: {}, munitions: {}, boosts: {}, dope: 0, lootEnPlus: 0 });
        if (yield* this.tenterExploit(c)) {
          E.queteFinie = true;
          this.retirerQuete(q, false);
          this.dire(`${J.nom} accomplit « ${this.def(q.uid).nom} » !`, q.uid, "gain", { type: "quete", j: J.id });
          (this.effet(q.uid, "compagnon") ? J.devant : J.main).push(q.uid);
          this.accomplirMission(j, q.uid);
          if (J.main.includes(q.uid)) yield* this.proposerEquiper(j, q.uid);
        }
        E.combat = null;
      } else if (quoi === "racheter") yield* this.racheter(j, q);
      else if (quoi === "atelier") {
        const e = this.effet(q.uid, "atelier");
        for (const x of J.main.filter((y) => this.correspond(y, e.cible)).slice(0, e.nombre)) this.jeter(j, x);
        this.dire(`${J.nom} fait fondre ${e.nombre} ${this.nomCible(e.cible)} chez « ${this.def(q.uid).nom} ».`, q.uid);
        this.donnerLoot(j, e.loot);
      } else if (quoi === "boire") {
        const e = this.effet(q.uid, "bar");
        this.perdre(j, e.prix, " pour un verre");
        J.bonusProchain += e.bonus;
        J.faits.verre = true;
      } else if (quoi === "bar") { this.jeter(j, u); this.dire(`${J.nom} dépose « ${this.def(u).nom} » au bar.`, u); this.gagner(j, this.effet(u, "aDeposerAuBar").bastos); }
      else if (quoi === "marche") {
        if (yield* this.payer(j, this.def(u).prix, { uid: u, troc: true })) {
          q.objets.splice(q.objets.indexOf(u), 1);
          J.main.push(u);
          if (!q.objets.length) { this.retirerQuete(q, true); this.dire(`« ${this.def(q.uid).nom} » ferme boutique.`); }
        }
      } else if (quoi === "relancer") {
        const uid = Number(a), f = { par: j, uid, visee: j, annulee: false };
        this.jeter(j, uid);
        this.dire(`${J.nom} joue « ${this.def(uid).nom} ».`, uid, "fourberie");
        yield* this.fenetre("fourberie", f);
        if (!f.annulee) { E.phase = "aventure"; yield* this.aventure(j); E.phase = "quete"; }
      } else yield* this.actionLibre(j, choix);
    }
  }
  *tenterExploit(c) { return yield* this.preparer(c); }
  *racheter(j, q) {
    const e = this.effet(q.uid, "rachat"), l = this.rachetables(j, q);
    let r = yield* this.demander(j, () => ({ contexte: "racheter", titre: `Que vendre à « ${this.def(q.uid).nom} » ?`, sujet: { uid: q.uid }, min: 1, max: e.plusieurs ? l.length : 1, auto: false, options: [...l.map((u) => ({ id: String(u), uid: u, label: this.def(u).nom, detail: `${this.prixRachat(q, u)} B` })), ...(e.plusieurs && l.length > 1 ? [] : [{ id: "non", label: "Rien" }])] }));
    r = [r].flat();
    if (r.includes("non")) return;
    this.etat.queteFinie = true;
    const total = r.reduce((n, u) => n + this.prixRachat(q, Number(u)), 0);
    for (const u of r) this.jeter(j, Number(u));
    this.retirerQuete(q, true);
    this.gagner(j, total, ` grâce à « ${this.def(q.uid).nom} »`);
    this.accomplirMission(j, q.uid);
  }
  *deposer(j, q, u, depouille = false) {
    const J = this.J(j), nom = this.def(q.uid).nom;
    if (!depouille) {
      const a = this.etat.attaches[u];
      if (a?.pieces) { J.main.push(...a.pieces); delete a.pieces; }
      this.oter(j, u);
    }
    q.depots.push(u);
    this.dire(`${J.nom} donne « ${this.def(u).nom} » à la quête « ${nom} ».`, u);
    if (this.manquants(q).length) return;
    this.etat.queteFinie = true;
    const e = this.effet(q.uid, "demande");
    this.dire(`${J.nom} termine « ${nom} » !`, q.uid, "gain", { type: "quete", j: J.id });
    if (e.amelioration) {
      const armes = [...J.equip, ...J.main].filter((x) => this.profil(x).type === "arme");
      const arme = yield* this.choisirCarte(j, armes, "Quelle arme améliorer ?", { contexte: "ameliorer" });
      this.retirerQuete(q, arme === null);
      if (arme !== null) ((this.etat.attaches[arme] ??= {}).ameliorations ??= []).push(q.uid);
      this.accomplirMission(j, q.uid);
      return;
    }
    this.retirerQuete(q, true);
    this.gagner(j, e.bastos, ` grâce à « ${nom} »`);
    this.accomplirMission(j, q.uid);
  }
}
