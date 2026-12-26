// Adversaires gérés par l'ordinateur. Chaque décision ne s'appuie que sur ce qu'un joueur verrait à la table :
// sa propre main, les cartes posées et les informations publiques.

import { choisirAllie, promettre, repondreAide, repondreMarchandage } from "./negociation.js";

/** Actions déjà tentées pendant le tour, pour ne pas hésiter sans fin sur la même. */
const tentatives = new WeakMap();
const REPETABLES = ["entretien", "preparation", "quete"];

/** @returns {string|string[]} Les identifiants des options choisies */
export function decider(p, j, d, alea = Math.random) {
  if (!REPETABLES.includes(d.contexte) || d.genre === "reaction") return reflechir(p, j, d, alea);
  let t = tentatives.get(p);
  if (!t || t.tour !== p.etat.tour) tentatives.set(p, (t = { tour: p.etat.tour, faites: {} }));
  const usees = (o) => (t.faites[`${j}:${o.id}`] ?? 0) >= 2 && !["suite", "fin"].includes(o.id);
  const choix = reflechir(p, j, { ...d, options: { ...d.options, [j]: d.options[j].filter((o) => !usees(o)) } }, alea);
  t.faites[`${j}:${choix}`] = (t.faites[`${j}:${choix}`] ?? 0) + 1;
  return choix;
}
function reflechir(p, j, d, alea) {
  const ia = new Cerveau(p, j, d, alea);
  const choix = ia.choisir();
  const permis = new Set(ia.options.map((o) => o.id));
  const ok = d.max === 1 ? permis.has(choix) : Array.isArray(choix) && choix.length >= d.min && choix.length <= d.max && choix.every((c) => permis.has(c));
  if (ok) return choix;
  if (d.max === 1) return d.defaut && permis.has(d.defaut) ? d.defaut : ia.options[0].id;
  return ia.options.slice(0, d.min).map((o) => o.id);
}

class Cerveau {
  constructor(p, j, d, alea) {
    Object.assign(this, { p, d, alea, E: p.etat, moi: j, j: d.pour ?? j, options: d.options[j], hostile: d.pour !== undefined && d.pour !== j });
    this.J = p.J(this.j);
  }
  a(id) { return this.options.find((o) => o.id === id)?.id; }
  hasard(l) { return l[Math.floor(this.alea() * l.length)]; }
  /** Rival à gêner en priorité : le plus proche de la victoire, un peu plus s'il nous a fait du tort, un peu moins s'il nous a aidés. */
  rival(l) { const note = (k) => this.p.avance(k) - this.E.liens[this.moi][k] * 0.06; return [...l].sort((a, b) => note(b) - note(a) || this.p.power(b).total - this.p.power(a).total)[0]; }

  /** Intérêt de conserver une carte. */
  valeur(u) {
    const p = this.p, d = p.def(u), f = p.profil(u), type = d.effets[0]?.type;
    if (type === "dechet") return 0;
    if (this.J.equip.includes(u)) return this.valeurPortee(u);
    if (this.E.quetes.some((q) => p.manquants(q).some((e) => p.correspond(u, e)))) return 7;
    if (type === "encaisser") return 4 + d.effets[0].valeur;
    if (d.type === "fourberie") return { esquiverMort: 9, annulerFourberie: 5, volerEquipement: 6, esquiverAventure: 6 }[type] ?? 3;
    if (d.type === "consommable") return { fuite: 7, boost: 3 + (d.effets[0]?.valeur ?? 0) / 3 }[type] ?? 2.5;
    if (p.equipable(u)) return 1 + Math.max(0, this.gain(u)) * 2;
    return 1 + f.prix / 4;
  }
  /** POWER moyen utilisable, en comptant à moitié ce qui coûte des Bastos. */
  force(J) {
    const c = { exploit: true, uid: 0, chef: this.j, aides: [], actives: {}, munitions: {}, boosts: {} };
    const base = this.p.power(this.j, c, J).total;
    for (const u of J.equip) { if (this.p.profil(u).effets.some((e) => e.type === "consomme")) c.actives[u] = true; if (this.p.profil(u).effets.some((e) => e.type === "munition")) c.munitions[u] = 3; }
    return base + (this.p.power(this.j, c, J).total - base) * 0.5;
  }
  /** Ce qu'apporterait une carte équipée, en retirant ce qui gêne. */
  gain(u) {
    const p = this.p, f = p.profil(u), J = this.J;
    if (f.type === "sac") return 1.5;
    if (f.type === "mod") return f.effets.some((e) => e.type === "mains") ? 3 : 2;
    let equip = [...J.equip];
    if (f.type === "armure") equip = equip.filter((x) => p.profil(x).emplacement !== f.emplacement);
    else {
      const tries = equip.filter((x) => p.profil(x).mains).sort((a, b) => p.bonusObjet(a) - p.bonusObjet(b));
      while (p.mainsMax(J) - p.mainsPrises({ ...J, equip }) < f.mains) { const x = tries.shift(); if (x === undefined) return -9; equip = equip.filter((y) => y !== x); }
    }
    return this.force({ ...J, equip: [...equip, u] }) - this.force(J);
  }
  /** Ce que coûterait la perte d'un objet déjà porté. */
  valeurPortee(u) {
    const J = this.J, f = this.p.profil(u);
    if (f.type === "sac" || f.type === "mod") return 1 + this.gain(u) * 2;
    return 1 + Math.max(0, this.force(J) - this.force({ ...J, equip: J.equip.filter((x) => x !== u) })) * 2;
  }
  pire(uids) { return [...uids].sort((a, b) => this.valeur(a) - this.valeur(b)); }

  choisir() {
    const { d, p } = this;
    if (this.hostile) return this.saboter();
    if (d.genre === "reaction") return this.reagir();
    const [type, detail] = d.contexte.split(":");
    if (type === "cible") return this.viser(detail);
    return this[`_${type}`]?.() ?? d.defaut ?? this.options[0].id;
  }
  /** Quand il contrôle un rival, l'ordinateur prend les pires décisions pour lui. */
  saboter() {
    const c = this.d.contexte;
    if (c === "entretien") return this.a("suite");
    if (c === "quete") return this.a("fin");
    if (c === "aventure") return this.parInteret().at(-1).id;
    if (c === "combat") return this.a("renoncer");
    if (c === "fuite") return this.a("mourir") ?? this.a("payer");
    if (c === "paisible") return this.a("attaquer");
    if (c === "aide") return this.a("non");
    if (c === "defausser") return this.pire(this.options.map((o) => o.uid)).reverse().slice(0, this.d.min).map(String).reduce((l, x) => (this.d.max === 1 ? x : [...l, x]), []);
    return this.a("non") ?? this.d.defaut ?? this.options[0].id;
  }
  _heros() { return this.hasard(this.options).id; }
  _info() { return "ok"; }
  _preparation() { return this._entretien(); }
  _entretien() {
    const { p } = this, or = this.options.find((o) => o.id.startsWith("encaisser:"));
    if (or) return or.id;
    for (const o of this.options) if (o.id.startsWith("jeter:") && p.effet(o.uid, "dechet")) return o.id;
    const ass = this.options.find((o) => o.id.startsWith("assembler:"));
    if (ass) return ass.id;
    const eq = this.options.filter((o) => o.id.startsWith("equiper:")).map((o) => ({ id: o.id, g: this.gain(o.uid) })).sort((a, b) => b.g - a.g)[0];
    if (eq && eq.g > 0) return eq.id;
    const mt = this.options.find((o) => o.id.startsWith("monter:"));
    if (mt) return mt.id;
    return this.fourberieLibre() ?? this.a("suite");
  }
  /** Cartes jouables pendant son propre tour. */
  fourberieLibre() {
    const { p, J } = this;
    for (const o of this.options) {
      const [quoi] = o.id.split(":"), type = o.uid === undefined ? null : p.def(o.uid).effets[0]?.type;
      if (quoi === "miner" && J.lieu === "interieur") return o.id;
      if (quoi === "miner" && this.alea() < 0.3) return o.id;
      if (quoi !== "jouer") continue;
      const l = p.cibles(this.j, type);
      if (type === "volerEquipement" && l.some((k) => p.J(k).equip.some((u) => p.bonusObjet(u) >= 3))) return o.id;
      if (type === "faireSauterTour" && l.some((k) => p.avance(k) >= 0.6)) return o.id;
      if (type === "trouerSac" && this.alea() < 0.3) return o.id;
      if (type === "passerMains" && J.main.length <= 2 && p.autres(this.j).some((k) => p.J(k).main.length >= 5)) return o.id;
      if (type === "ejecter" && J.lieu === "interieur" && this.E.quetes.some((q) => p.peutTerminer(this.j, q)?.length)) return o.id;
    }
    return null;
  }
  _quete() {
    const { p, J } = this;
    const direct = this.options.find((o) => o.id.startsWith("encaisser:")) ?? this.options.find((o) => o.id.startsWith("bar:")) ?? this.options.find((o) => o.id.startsWith("atelier:"));
    if (direct) return direct.id;
    for (const o of this.options) {
      const q = this.E.quetes.find((x) => x.uid === o.quete);
      if (o.id.startsWith("deposer:")) {
        const l = p.peutTerminer(this.j, q);
        const paie = p.estMission(q.uid);
        if (l && paie && l.includes(o.uid) && !this.E.queteFinie) return o.id;
        if (J.main.length > p.limiteMain(J) && !p.defaussable(o.uid) && J.main.includes(o.uid)) return o.id;
      }
      if (o.id.startsWith("exploit:")) return o.id; // proposé seulement si le POWER requis est à portée
      if (o.id.startsWith("racheter:")) return o.id;
      if (o.id.startsWith("boire:") && J.bastos >= 2 && J.bastos <= 6 && this.alea() < 0.25) return o.id;
      if (o.id.startsWith("marche:") && p.equipable(o.uid) && this.gain(o.uid) >= Math.max(2.5, p.def(o.uid).prix * 0.8) && J.bastos >= p.def(o.uid).prix && J.bastos < 13) return o.id;
    }
    const re = this.options.find((o) => o.id.startsWith("relancer:"));
    if (re && p.power(this.j).total >= 6) return re.id;
    return this.fourberieLibre() ?? this.a("fin");
  }
  _aventure() { return this.parInteret()[0].id; }
  parInteret() { return [...this.options].sort((a, b) => this.interetAventure(b.uid) - this.interetAventure(a.uid)); }
  /** Ce que rapporterait une carte piochée en phase d'aventure. */
  interetAventure(u) {
    const { p, J } = this, d = p.def(u), force = p.potentiel(this.j), butin = parseInt(d.recompense?.valeur, 10) || 1;
    if (d.type === "creature") return force >= d.power ? 2 + butin : p.effet(u, "paisible") ? 0 : -5;
    if (d.type === "quete") return p.effet(u, "bombe") ? 0 : 1.5;
    const e = d.effets[0] ?? {};
    switch (e.type) {
      case "gagnerBastos": return p.garde(u) && force < p.garde(u) ? 0 : 4 * (e.valeur + p.somme(J, "bonusBastosTrouves"));
      case "gagnerLoot": return 1.3 * e.valeur;
      case "vendreA": return J.main.some((x) => p.correspond(x, e.cible)) ? 4 * e.prix : 0;
      case "entrer": return force >= 4 ? 2.5 : 0;
      case "sortir": return this.E.quetes.some((q) => p.peutTerminer(this.j, q)?.length) ? 3 : 0.5;
      case "attacher": return p.effet(u, "bonusBastosTrouves") ? 3 : -1;
      case "perdreMeilleurObjet": return J.equip.length ? -3 : 0;
      case "sauterTour": case "defausserMain": return -4;
      case "perdreBastosSans": return -2;
      default: return 0.5;
    }
  }
  _defausser() {
    const l = this.pire(this.options.map((o) => o.uid)).slice(0, this.d.min).map(String);
    return this.d.max === 1 ? l[0] : l;
  }
  premierePire() { const o = this.options.filter((x) => x.uid !== undefined); return o.length ? String(this.pire(o.map((x) => x.uid))[0]) : this.a("non"); }
  premiereMeilleure() { const o = this.options.filter((x) => x.uid !== undefined); return o.length ? String(this.pire(o.map((x) => x.uid)).at(-1)) : this.a("non"); }
  _sacrifier() { return this.premierePire(); }
  _liberer() { const o = this.options.filter((x) => x.uid !== undefined).sort((a, b) => this.p.bonusObjet(a.uid) - this.p.bonusObjet(b.uid)); return String(o[0].uid); }
  _donner() { return this.premierePire(); }
  _ceder() { return this.premierePire(); }
  _munition() { return this.premierePire(); }
  _garder() { return this.premiereMeilleure(); }
  _vol() { return [...this.options].filter((o) => o.uid !== undefined).sort((a, b) => this.p.bonusObjet(b.uid) - this.p.bonusObjet(a.uid))[0].id; }
  _ameliorer() { return [...this.options].sort((a, b) => this.J.equip.includes(b.uid) - this.J.equip.includes(a.uid) || this.p.bonusObjet(b.uid) - this.p.bonusObjet(a.uid))[0].id; }
  _monter() { return this._ameliorer(); }
  _remplacer() { return this.a("coller") ?? this._liberer(); }
  _equiperMaintenant() { return this.gain(this.d.sujet.uid) > 0 ? "oui" : "non"; }
  _force() { return "force"; }
  _achat() {
    const { p, J, d } = this, u = d.sujet.uid, g = p.equipable(u) ? this.gain(u) : 0;
    if (this.a("troc") && g >= 2) return "troc";
    if (g < 2.5 || J.bastos >= 13) return "non";
    return this.a("ristourne") ?? (J.bastos - d.sujet.prix >= 0 && g >= d.sujet.prix * 0.8 ? this.a("payer") : null) ?? "non";
  }
  _acheterDefausse() {
    const l = this.options.filter((o) => o.uid !== undefined && this.p.equipable(o.uid) && this.p.def(o.uid).prix <= this.J.bastos).map((o) => ({ o, g: this.gain(o.uid) })).sort((a, b) => b.g - a.g);
    return l[0]?.g >= 3 ? l[0].o.id : "non";
  }
  _enchere() { const { p, d, J } = this, u = d.sujet.uid; return p.equipable(u) && this.gain(u) >= d.sujet.prix * 0.8 && J.bastos < 14 ? "oui" : "non"; }
  _vendre() { const u = this.options[0].uid, prix = this.p.def(u).prix; return this.d.contexte === "vendre" && (this.J.bastos >= 10 || prix >= 3 || this.p.bonusObjet(u) <= prix) ? this.options[0].id : "non"; }
  _racheter() {
    const o = this.options.filter((x) => x.uid !== undefined).sort((a, b) => parseInt(b.detail, 10) - parseInt(a.detail, 10));
    return this.d.max === 1 ? o[0].id : o.map((x) => x.id);
  }
  _volOffert() {
    const b = this.options.filter((o) => o.id.startsWith("b:"));
    if (b.length) return b.sort((x, y) => this.p.J(y.j).bastos - this.p.J(x.j).bastos)[0].id;
    return this.options[0].id;
  }
  _inviter() { const k = this.rival(this.options.filter((o) => o.j !== undefined).map((o) => o.j)); return this.p.avance(k) >= 0.5 ? String(k) : "non"; }
  _prorata() { return String(this.rival(this.options.map((o) => o.j))); }
  _oublier() { return this.hasard(this.options).id; }
  _paisible() { const c = this.E.combat; return this.p.power(this.j, c).total >= this.p.powerAdverse(c) ? "attaquer" : "laisser"; }
  _depouille() { return this.d.sujet.fin || this.alea() < 0.3 ? "oui" : "non"; }
  _depouilleChoix() { return this.options.filter((o) => o.id !== "non").sort((a, b) => b.fin - a.fin || b.prix - a.prix)[0].id; }
  _garderCreature() { return this.E.quetes.some((q) => this.p.manquants(q).some((e) => this.p.correspond(this.d.sujet.uid, e))) ? "oui" : "non"; }
  _repromaton() { return "oui"; }
  _fuite() {
    const fuir = this.options.filter((o) => o.id.startsWith("fuir:")).sort((a, b) => this.valeur(a.uid) - this.valeur(b.uid))[0], prix = this.a("payer") && this.p.prixDefaite(this.j, this.E.combat);
    if (!prix) return fuir?.id ?? this.a("autotomie") ?? "mourir";
    // Fuir coûte une carte précise, payer coûte les moins utiles.
    const cout = this.pire(this.p.sacrifiables(this.j)).slice(0, prix).reduce((n, u) => n + this.valeur(u), 0);
    return this.a("autotomie") ?? (fuir && this.valeur(fuir.uid) < cout ? fuir.id : "payer");
  }
  _garderArme() { return this.premiereMeilleure(); }
  _rendre() { return this.premierePire(); }
  viser(type) {
    const l = this.options.filter((o) => o.j !== undefined).map((o) => o.j);
    if (type === "tomber" || type === "ejecter") return String(l.includes(this.j) && type === "ejecter" ? this.j : this.rival(l.filter((k) => k !== this.j)) ?? l[0]);
    if (type === "detteDeSang") return String([...l].sort((a, b) => this.p.power(b).total - this.p.power(a).total)[0]);
    if (type === "refilerAventure") return String(this.rival(l));
    if (type === "detournerCreature") return String(this.cibleCreature(l) ?? l[0]);
    if (type === "volerEquipement") return String([...l].sort((a, b) => Math.max(...this.p.J(b).equip.map((u) => this.p.bonusObjet(u))) - Math.max(...this.p.J(a).equip.map((u) => this.p.bonusObjet(u))))[0]);
    return String(this.rival(l));
  }
  /** Attirer la créature sur soi si elle est facile, sinon sur un rival qui ne peut pas la battre. */
  cibleCreature(l) {
    const p = this.p, u = this.E.revelee, f = p.def(u).power, n = parseInt(p.def(u).recompense.valeur, 10);
    if (l.includes(this.j) && p.power(this.j).total >= f && n >= 2) return this.j;
    const faibles = l.filter((k) => k !== this.j && p.power(k).total + 3 < f);
    return faibles.length && this.E.actif === this.j ? this.rival(faibles) : null;
  }

  // ---------------------------------------------------------------- Combat
  _combat() {
    const { p, d, J } = this, c = d.sujet, manque = c.besoin - c.total, butin = p.lootCreature(c);
    const op = (t) => this.options.filter((o) => o.id.startsWith(`${t}:`));
    if (manque <= 0) {
      const dope = op("doper")[0];
      return dope && manque < 0 ? dope.id : "combattre";
    }
    const moyens = [];
    for (const o of op("activer")) moyens.push({ id: o.id, v: p.bonusObjet(o.uid), cout: p.profil(o.uid).effets[0].valeur * 1.5 });
    for (const o of op("boost")) moyens.push({ id: o.id, v: p.effet(o.uid, "boost").valeur - (p.effet(o.uid, "boost").sansArmes ? J.equip.filter((u) => p.profil(u).type === "arme").reduce((n, u) => n + p.bonusObjet(u), 0) : 0), cout: 1 + p.effet(o.uid, "boost").valeur / 3 });
    for (const o of op("charger")) moyens.push({ id: o.id, v: Math.max(...J.main.map((u) => p.profil(u).prix)), cout: 2 });
    const atteignable = moyens.reduce((n, m) => n + Math.max(0, m.v), 0) >= manque;
    if (c.exploit) {
      // Une cache gardée ne mérite pas de dépenser plus qu'elle ne rapporte.
      const cache = p.effet(c.uid, "gagnerBastos")?.valeur, prix = Math.min(moyens.reduce((n, m) => n + m.cout, 0), ...moyens.filter((m) => m.v >= manque).map((m) => m.cout));
      return atteignable && !(cache && prix > cache + p.somme(J, "bonusBastosTrouves")) ? this.moinsCher(moyens, manque) : "renoncer";
    }
    const seul = moyens.filter((m) => m.v >= manque).sort((a, b) => a.cout - b.cout)[0], allie = butin > p.lootPromis(c) ? choisirAllie(p, c) : null;
    if (seul && seul.cout <= Math.max(2.5, allie?.mini === Infinity ? 9 : allie?.mini ?? 9)) return seul.id;
    if (allie && (allie.mini !== Infinity || !atteignable)) return `aide:${allie.k}`;
    // Perdre ne coûte parfois que quelques cartes : inutile de dépenser bien plus pour l'éviter.
    const prix = p.prixDefaite(this.j, c), cout = moyens.filter((m) => m.v >= manque).reduce((n, m) => Math.min(n, m.cout), moyens.reduce((n, m) => n + m.cout, 0));
    if (atteignable && (prix === null || cout <= butin * 1.3 + prix)) return this.moinsCher(moyens, manque);
    const dette = op("dette")[0];
    if (dette && p.cibles(this.j, "detteDeSang", c).some((k) => p.power(k, c).total >= manque)) return dette.id;
    return op("trahir")[0]?.id ?? "renoncer";
  }
  moinsCher(moyens, manque) { return (moyens.filter((m) => m.v >= manque).sort((a, b) => a.cout - b.cout)[0] ?? moyens.sort((a, b) => b.v - a.v)[0]).id; }
  _promesse() { return String(promettre(this.p, this.j, this.d)); }
  _aide() { return repondreAide(this.p, this.j, this.d, this.alea); }
  _marchandage() { return repondreMarchandage(this.p, this.j, this.d); }
  _renfort() {
    const s = this.d.sujet, m = s.besoin - s.total;
    if (m <= 0) return "pret";
    return this.options.find((o) => o.id.startsWith("activer:"))?.id ?? this.options.find((o) => o.id.startsWith("boost:"))?.id ?? "pret";
  }

  // ---------------------------------------------------------------- Réactions
  reagir() {
    const { p, d, E } = this, s = d.sujet, moment = d.moment;
    const notes = this.options.filter((o) => o.uid !== undefined && o.id.startsWith(`${this.moi}:`)).map((o) => ({ id: o.id, note: this.interet(p.def(o.uid).effets[0].type, moment, s) }));
    const m = notes.sort((a, b) => b.note - a.note)[0];
    return m && m.note > this.alea() ? m.id : "passer";
  }
  /** Probabilité (0 à 1) de jouer cette carte maintenant. */
  interet(type, moment, s) {
    const { p, E } = this, moi = this.moi;
    if (moment === "fourberie") return s.visee === moi && s.par !== moi ? 0.85 : 0.05;
    if (moment === "heritage") return 1;
    if (moment === "butin") {
      if (type === "prorata") return 0.7;
      const total = s.gains.reduce((n, g) => n + g.uids.length, 0), moiG = s.gains.find((g) => g.j === moi)?.uids.length ?? 0;
      return type === "equiTable" && Math.ceil(total / s.gains.length) > moiG ? 0.8 : 0;
    }
    const d = p.def(s.uid), cible = moment === "combat" ? s.chef : s.cible;
    const mauvaise = ["sauterTour", "defausserMain", "tournee", "perdreMeilleurObjet", "attacher", "controleMods"].includes(d.effets[0]?.type);
    const danger = d.type === "creature" && p.potentiel(moi) < d.power;
    if (type === "esquiverAventure") return danger ? 0.95 : mauvaise ? 0.4 : 0;
    if (type === "refilerAventure") return danger ? 1 : mauvaise ? 0.7 : 0;
    if (type === "detournerCreature") return this.cibleCreature(p.cibles(moi, type, s)) !== null ? 0.8 : 0;
    if (type === "murerPorte") return cible === moi ? 0.1 : 0.3;
    const rival = cible !== moi && p.avance(cible) >= 0.4;
    if (moment === "combat") {
      const marge = p.powerEquipe(s) - p.powerAdverse(s), dedans = p.participants(s).includes(moi);
      if (dedans) return 0;
      if (type === "dopeCreature") return marge === 0 ? 0.9 : 0;
      if (type === "volerEquipement") return Math.max(0, ...p.J(cible).equip.map((u) => p.bonusObjet(u))) > marge ? 0.9 : 0.1;
      if (type === "courtCircuit") return p.mods(cible).length && marge <= 2 ? 0.6 : 0;
      return 0;
    }
    if (type === "piraterControle") return rival && d.type === "creature" && p.mods(cible).length && d.power > p.power(cible).total ? 0.9 : 0;
    if (type === "volerEquipement") return p.cibles(moi, type).some((k) => p.J(k).equip.some((u) => p.bonusObjet(u) >= 4)) ? 0.4 : 0;
    if (type === "trouerSac") return rival ? 0.4 : 0.05;
    if (type === "tomber") return rival ? 0.35 : 0.03;
    return 0;
  }
}
