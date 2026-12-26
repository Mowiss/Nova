// Vérifie les règles et les cartes, une situation à la fois. À lancer avec : node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Partie } from "../js/moteur/partie.js";
import { decider } from "../js/moteur/ia.js";
import { humeur, pointDeVueAllie, replique, TEMPERAMENTS } from "../js/moteur/negociation.js";
import { DEBUT_DONNEES, texteJournal } from "../js/rapport.js";
import { adapter, AVANT_1_1, AVANT_1_3, connue } from "../js/moteur/quantites.js";
import { hasard, verifierCartes } from "../outils/simuler.mjs";

const { cartes } = JSON.parse(readFileSync(new URL("../donnees/cartes.json", import.meta.url), "utf8"));
const loot = (n) => `loot-${n}`, ave = (n) => `ave-${n}`, exp = (n) => `exp-${n}`;

/** Prépare une table : chaque joueur reçoit exactement les cartes demandées. */
class Table {
  constructor(joueurs, { reglages } = {}) {
    this.p = new Partie({ cartes, joueurs: joueurs.map((_, i) => ({ nom: `J${i}` })), graine: 7, reglages, quantites: { ...AVANT_1_3.quantites, ...AVANT_1_1.quantites, "ave-trophee": 1, "ave-prime": 1, "ave-ravitaillement": 1 } }); // cartes en réserve comprises
    const p = this.p, E = p.etat;
    while (E.phase === "preparation") {
      if (p.demande.genre === "pause") { p.continuer(); continue; }
      const d = p.demande, j = d.joueurs[0], o = d.options[j];
      p.repondre(j, d.contexte === "heros" ? (o.find((x) => p.def(x.uid).id === `hero-${joueurs[d.pour].heros ?? "le-demon"}`) ?? o[0]).id : "suite");
    }
    for (const J of E.joueurs) { E.defausses.loot.push(...J.main.splice(0)); J.bastos = 0; J.sauts = 0; }
    joueurs.forEach((x, i) => {
      const J = E.joueurs[i];
      for (const id of x.main ?? []) J.main.push(this.prendre(id));
      for (const id of x.equip ?? []) J.equip.push(this.prendre(id));
      for (const id of x.devant ?? []) J.devant.push(this.prendre(id));
      J.bastos = x.bastos ?? 0;
      J.lieu = x.lieu ?? "surface";
    });
    E.quetes = [];
    this.fin(); // termine le tour d'installation
  }
  prendre(id) {
    const E = this.p.etat;
    for (const z of [...Object.values(E.pioches), ...Object.values(E.defausses)]) { const i = z.findIndex((u) => E.cartes[u] === id); if (i >= 0) return z.splice(i, 1)[0]; }
    throw new Error(`Carte introuvable : ${id}`);
  }
  J(i) { return this.p.etat.joueurs[i]; }
  uid(i, id) { const J = this.J(i); return [...J.main, ...J.equip, ...J.devant].find((u) => this.p.etat.cartes[u] === id); }
  a(i, id) { return this.uid(i, id) !== undefined; }
  dessus(id) { const u = this.prendre(id); this.p.etat.pioches[this.p.def(u).pile].push(u); return u; }
  quete(id) { const q = { uid: this.prendre(id), depots: [], objets: [], victimes: [], empilees: [] }; this.p.etat.quetes.push(q); return q; }
  get d() { while (this.p.demande?.genre === "pause") this.p.continuer(); return this.p.demande; }
  ids() { const d = this.d; return d.joueurs.flatMap((j) => d.options[j].map((o) => o.id)); }
  rep(choix, j = this.d.joueurs[0]) { this.d; this.p.repondre(j, choix); }
  /** Répond « contexte » attendu avec l'option dont l'identifiant commence par `debut`. */
  si(contexte, debut) {
    assert.equal(this.d.contexte, contexte, `attendu ${contexte}, reçu ${this.d.contexte} (${this.ids()})`);
    const j = this.d.joueurs.find((k) => this.d.options[k].some((o) => o.id.startsWith(debut)));
    assert.notEqual(j, undefined, `option ${debut} absente : ${this.ids()}`);
    this.p.repondre(j, this.d.options[j].find((o) => o.id.startsWith(debut)).id);
  }
  jouer(i, id, contexte = this.d.contexte) { this.si(contexte, this.d.genre === "reaction" ? `${i}:${this.uid(i, id)}` : `jouer:${this.uid(i, id)}`); }
  /** Laisse faire jusqu'au prochain entretien, au joueur suivant. */
  fin() {
    for (let n = 0; n < 60; n++) {
      const d = this.d;
      if (n && d.contexte === "entretien") return;
      if (d.genre === "reaction") this.rep("passer");
      else if (d.contexte === "entretien") { const dehors = this.J(d.pour).lieu === "surface"; this.p.etat.pioches[dehors ? "aventure" : "exploration"].push(this.prendre(dehors ? "ave-beau-temps" : "exp-l-aventurier-perdu")); this.rep("suite"); }
      else if (d.max > 1) this.rep(d.options[d.joueurs[0]].slice(0, d.min).map((o) => o.id));
      else this.rep(d.defaut ?? d.options[d.joueurs[0]][0].id);
    }
    throw new Error("Le tour ne finit pas");
  }
  /** Amène le joueur i à son entretien. */
  tour(i) { for (let n = 0; n < 8 && !(this.d.contexte === "entretien" && this.d.pour === i); n++) this.fin(); assert.equal(this.d.pour, i); return this; }
  /** Fait piocher la carte au joueur dont c'est le tour. */
  pioche(id) { this.dessus(id); this.si("entretien", "suite"); return this; }
}
const table = (...j) => new Table(j);

test("Victoire immédiate à 20 Bastos", () => {
  const t = table({ bastos: 0 }, {}).tour(0);
  t.J(0).bastos = 17; t.J(0).lieu = "interieur";
  t.pioche(exp("cache-de-bastos-3")); t.d;
  assert.equal(t.p.etat.vainqueur, 0);
});
test("Équipement : un seul objet par emplacement, sauf avec la colle", () => {
  const t = table({ main: [loot("cosmocombie"), loot("veste-de-crooner"), loot("colle-univer-cell")] }, {}).tour(0);
  t.si("entretien", `equiper:${t.uid(0, loot("cosmocombie"))}`);
  assert.equal(t.p.power(0).total, 3);
  t.si("entretien", `equiper:${t.uid(0, loot("veste-de-crooner"))}`);
  t.si("remplacer", "coller");
  assert.equal(t.p.power(0).total, 4);
  assert.equal(t.J(0).main.length, 0);
  verifierCartes(t.p);
  t.si("entretien", `ranger:${t.uid(0, loot("veste-de-crooner"))}`);
  verifierCartes(t.p);
  assert.ok(t.p.etat.defausses.loot.some((u) => t.p.def(u).id === loot("colle-univer-cell")));
});
test("Deux mains au plus, trois pour le Troll", () => {
  const m = [loot("mekatana"), loot("beam-blade"), loot("bat-a-clou")];
  const t = table({ main: m }, { main: [loot("stylet-d-assassin"), loot("novembeam")], heros: "le-troll" }).tour(0);
  t.si("entretien", `equiper:${t.uid(0, m[0])}`); t.si("entretien", `equiper:${t.uid(0, m[1])}`);
  assert.equal(t.p.power(0).total, 7);
  t.si("entretien", `equiper:${t.uid(0, m[2])}`); t.si("liberer", "non");
  assert.equal(t.J(0).equip.length, 2);
  t.tour(1);
  t.si("entretien", `equiper:${t.uid(1, loot("novembeam"))}`); t.si("entretien", `equiper:${t.uid(1, loot("stylet-d-assassin"))}`);
  assert.equal(t.p.power(1).total, 8);
});
test("Triple canon : +2 avec une seconde main libre", () => {
  const t = table({ equip: [loot("triple-canon-scie")] }, {}).tour(0);
  assert.equal(t.p.power(0).total, 5);
  t.J(0).equip.push(t.prendre(loot("mekatana")));
  assert.equal(t.p.power(0).total, 8);
});
test("Droïde, Cooltek, bras Piston et orage", () => {
  const t = table({ heros: "la-droide", equip: [loot("beam-blade"), loot("veste-cooltek"), loot("bras-piston")] }, {}).tour(0);
  assert.equal(t.p.power(0).total, 2 + 2 + 1 + 1 + 1);
  t.p.etat.environnement = t.prendre(ave("orage-detraqueur"));
  assert.equal(t.p.power(0).total, 2);
  t.J(0).lieu = "interieur";
  assert.equal(t.p.power(0).total, 7);
});
test("Trifide : +1 en Surface seulement", () => {
  const t = table({ heros: "la-trifide" }, {}).tour(0);
  assert.equal(t.p.power(0).total, 1);
  t.J(0).lieu = "interieur";
  assert.equal(t.p.power(0).total, 0);
});
test("Humain : 2 Bastos de départ", () => {
  const p = new Partie({ cartes, joueurs: [{ nom: "A" }, { nom: "B" }], graine: 3 });
  const j = p.demande.joueurs[0];
  p.repondre(j, p.demande.options[j].find((o) => p.def(o.uid).id === "hero-l-humain").id);
  while (p.etat.phase === "preparation") p.demande.genre === "pause" ? p.continuer() : p.repondre(p.demande.joueurs[0], p.demande.defaut ?? p.demande.options[p.demande.joueurs[0]][0].id);
  assert.equal(p.etat.joueurs[j].bastos, 2);
});
test("Combat gagné : Loot pioché, créature défaussée", () => {
  const t = table({ equip: [loot("mekatana")] }, {}).tour(0).pioche(ave("lapilope"));
  t.si("combat", "combattre"); t.d;
  assert.equal(t.J(0).main.length, 1);
  assert.ok(t.p.etat.defausses.aventure.some((u) => t.p.def(u).id === ave("lapilope")));
});
test("Aide : le POWER s'additionne et le Loot promis est versé", () => {
  const t = table({ equip: [loot("mekatana")] }, { equip: [loot("cosmocombie")] }).tour(0).pioche(ave("raptor-laser"));
  assert.ok(!t.ids().includes("combattre"));
  t.si("combat", "aide:1"); t.si("promesse", "1"); t.si("aide", "oui"); t.si("combat", "combattre"); t.d;
  assert.equal(t.J(0).main.length, 2); assert.equal(t.J(1).main.length, 1);
});
test("Marchandage : l'aide réclame plus", () => {
  const t = table({ equip: [loot("mekatana")] }, { equip: [loot("cosmocombie")] }).tour(0).pioche(ave("raptor-laser"));
  t.si("combat", "aide:1"); t.si("promesse", "0"); t.si("aide", "plus:2"); t.si("marchandage", "oui"); t.si("combat", "combattre"); t.d;
  assert.equal(t.J(0).main.length, 1); assert.equal(t.J(1).main.length, 2);
});
test("Pas d'aide entre Surface et Intérieur", () => {
  const t = table({}, { lieu: "interieur" }).tour(0).pioche(ave("raptor-laser"));
  assert.deepEqual(t.ids(), ["renoncer"]);
});
test("Mort riche : 5 Bastos, tout est conservé", () => {
  const t = table({ bastos: 7, main: [loot("skraps")] }, {}).tour(0).pioche(ave("raptor-laser"));
  t.si("combat", "renoncer"); t.d;
  assert.equal(t.J(0).bastos, 2); assert.ok(t.a(0, loot("skraps"))); assert.equal(t.J(0).mort, false);
});
test("Mort pauvre : héritage partagé, nouveau personnage au tour suivant", () => {
  const t = table({ bastos: 3, main: [loot("skraps")], equip: [loot("cosmocombie")] }, { bastos: 1 }, {}).tour(0).pioche(ave("le-catken"));
  t.si("combat", "renoncer"); t.d;
  assert.equal(t.J(0).mort, true);
  assert.equal(t.J(1).main.length + t.J(2).main.length + t.J(1).bastos + t.J(2).bastos, 2 + 3 + 1);
  assert.ok(t.J(2).main.length + t.J(2).bastos >= 2, "le plus pauvre est servi en premier");
  verifierCartes(t.p);
  t.tour(0);
  assert.equal(t.J(0).mort, false); assert.equal(t.J(0).main.length, 5); assert.equal(t.J(0).bastos, 0);
});
test("Fuite : la grenade évite la mort", () => {
  const t = table({ main: [loot("grenade-s-m-o-c-k")] }, {}).tour(0).pioche(ave("le-catken"));
  t.si("combat", "renoncer"); t.si("fuite", "fuir"); t.d;
  assert.equal(t.J(0).mort, false);
});
test("Repromaton, puis Plan prévisible qui l'annule", () => {
  const t = table({ main: [loot("repromaton")] }, { main: [loot("un-plan-previsible")] }).tour(0).pioche(ave("le-catken"));
  t.si("combat", "renoncer"); t.si("repromaton", "oui"); t.jouer(1, loot("un-plan-previsible")); t.d;
  assert.equal(t.J(0).mort, true);
});
test("Comète : pas de résurrection, même payée", () => {
  const t = table({ bastos: 9, main: [loot("repromaton")] }, {}).tour(0);
  t.p.etat.environnement = t.prendre(ave("comete-millenaire"));
  t.pioche(ave("le-catken")); t.si("combat", "renoncer"); t.d;
  assert.equal(t.J(0).mort, true);
});
test("Créatures paisibles : Licorne, Flamand et Tyrannus", () => {
  let t = table({}, {}).tour(0).pioche(ave("licorne-bicylindre")); t.si("paisible", "laisser"); assert.equal(t.J(0).mort, false);
  t = table({ heros: "l-elfe" }, {}).tour(0).pioche(ave("flamand-gore")); t.si("paisible", "laisser");
  t = table({}, {}).tour(0).pioche(ave("flamand-gore")); assert.equal(t.d.contexte, "combat");
  t = table({}, {}).tour(0).pioche(ave("tyrannus")); t.si("paisible", "laisser");
  t = table({ equip: [loot("mekatana")] }, {}).tour(0).pioche(ave("tyrannus")); assert.equal(t.d.contexte, "combat");
});
test("Marouflard, Netrunner, Slime, Corbours, Miaounotaure", () => {
  let t = table({ bastos: 3, equip: [loot("mekatana")] }, {}).tour(0).pioche(ave("marouflard")); t.si("combat", "combattre"); t.d; assert.equal(t.J(0).bastos, 2);
  t = table({ equip: [loot("bradditionnel")] }, {}).tour(0).pioche(ave("netrunner")); assert.equal(t.d.sujet.besoin, 10);
  t = table({ equip: [loot("mekatana"), loot("veste-de-crooner")] }, {}).tour(0).pioche(ave("slime")); t.si("combat", "combattre"); t.d; assert.ok(!t.a(0, loot("veste-de-crooner")) && t.a(0, loot("mekatana")));
  t = table({ bastos: 5, equip: [loot("mekatana"), loot("veste-de-crooner")] }, {}).tour(0).pioche(ave("corbours")); t.si("combat", "renoncer"); t.d; assert.ok(t.a(0, loot("veste-de-crooner")) && !t.a(0, loot("mekatana")));
  t = table({ lieu: "interieur", main: [loot("pain-de-c-6"), loot("huile-de-violence")] }, {}).tour(0).pioche(exp("miaounotaure")); t.si("combat", "boost"); t.si("combat", "boost"); t.si("combat", "combattre"); t.d; assert.equal(t.J(0).main.length, 6);
});
test("Armes à feu gratuites, JunkGun, huile et stimulant", () => {
  let t;
  for (const [arme, bonus] of [["revolver-bolt-38", 3], ["desert-beagle-50", 10], ["mitrailleuse-lourde", 10]]) {
    t = table({ bastos: 2, equip: [loot(arme)] }, {}).tour(0).pioche(ave("raptor-laser"));
    assert.equal(t.d.sujet.total, bonus); assert.ok(!t.d.options[0].some((o) => o.id.startsWith("activer:"))); assert.equal(t.J(0).bastos, 2);
  }
  assert.ok(!cartes.some((c) => c.effets.some((e) => e.type === "consomme")));
  t = table({ equip: [loot("junkgun")], main: [loot("novembeam")] }, {}).tour(0).pioche(ave("raptor-laser")); t.si("combat", "charger"); if (t.d.contexte === "munition") t.si("munition", String(t.uid(0, loot("novembeam")))); assert.equal(t.d.sujet.total, 8);
  t = table({ equip: [loot("mekatana")], main: [loot("huile-de-violence")] }, {}).tour(0).pioche(ave("raptor-laser")); t.si("combat", "boost"); assert.equal(t.d.sujet.total, 10);
  t = table({ equip: [loot("mekatana")] }, { main: [loot("stimulant-de-combat")] }).tour(0).pioche(ave("zombie")); t.si("combat", "combattre"); t.jouer(1, loot("stimulant-de-combat")); t.d; assert.equal(t.J(0).main.length, 2);
});
test("Gigablade doublée par une aide, Stylet en aidant", () => {
  const t = table({ equip: [loot("gigablade")] }, { equip: [loot("stylet-d-assassin")] }).tour(0).pioche(ave("raptor-laser"));
  assert.equal(t.d.sujet.total, 2); t.si("combat", "aide:1"); t.si("promesse", "0"); t.si("aide", "oui"); assert.equal(t.d.sujet.total, 4 + 3);
});
test("B.F.G : pièce montée, puis les quatre réunies", () => {
  const p = ["triple-canon-b-f-g", "viseur-holo-b-f-g", "culasse-cal-92-b-f-g", "crosse-tactique-b-f-g"].map(loot);
  const t = table({ bastos: 1, main: p, equip: [loot("triple-canon-scie")] }, {}).tour(0);
  t.si("entretien", `monter:${t.uid(0, p[0])}`); assert.equal(t.p.power(0).total, 6); verifierCartes(t.p);
  t.si("entretien", "assembler"); verifierCartes(t.p); assert.equal(t.p.power(0).total, 3, "la seconde main tient le B.F.G");
  t.pioche(ave("raptor-laser")); t.si("combat", "activer"); assert.equal(t.d.sujet.total, 11);
});
test("Fourberies de réaction : Bullet time, Poussette, Steak, Porte murée", () => {
  let t = table({ main: [loot("bullet-time")] }, {}).tour(0).pioche(ave("le-catken")); t.jouer(0, loot("bullet-time")); t.d; assert.equal(t.J(0).mort, false);
  t = table({ main: [loot("poussette-amicale")] }, {}).tour(0).pioche(ave("le-catken")); t.jouer(0, loot("poussette-amicale")); if (t.d.contexte.startsWith("cible")) t.rep("1"); assert.equal(t.d.pour, 1);
  t = table({}, { equip: [loot("mekatana")], main: [loot("steak-de-raptor")] }).tour(0).pioche(ave("lapilope")); t.jouer(1, loot("steak-de-raptor")); if (t.d.contexte.startsWith("cible")) t.rep("1"); t.si("combat", "combattre"); t.d; assert.equal(t.J(1).main.length, 1);
  t = table({}, { main: [loot("porte-muree")] }).tour(0).pioche(ave("exploration-entree")); t.jouer(1, loot("porte-muree")); t.d; assert.equal(t.J(0).lieu, "surface");
});
test("Dette de sang, trahison et Équi-table", () => {
  let t = table({ main: [loot("dette-de-sang"), loot("ah-finalement-non")] }, { bastos: 5, equip: [loot("cosmocombie")] }).tour(0).pioche(ave("le-catken"));
  t.si("combat", "dette"); if (t.d.contexte.startsWith("cible")) t.rep("1"); assert.equal(t.d.sujet.total, 3);
  t.si("combat", "trahir"); assert.equal(t.d.pour, 1); t.si("combat", "renoncer"); t.d; assert.equal(t.J(1).bastos, 0); assert.equal(t.J(0).mort, false);
  t = table({ equip: [loot("mekatana")] }, { equip: [loot("cosmocombie")], main: [loot("equi-table")] }).tour(0).pioche(ave("raptor-laser"));
  t.si("combat", "aide:1"); t.si("promesse", "0"); t.si("aide", "oui"); t.si("combat", "combattre"); t.jouer(1, loot("equi-table")); t.d; assert.equal(t.J(1).main.length, 2); assert.equal(t.J(0).main.length, 1);
});
test("Prorata, Testament et Trou dans le sac", () => {
  let t = table({ equip: [loot("mekatana")] }, { main: [loot("prorata-participatif")] }).tour(0).pioche(ave("lapilope")); t.si("combat", "combattre"); t.jouer(1, loot("prorata-participatif")); if (t.d.contexte.startsWith("cible")) t.rep("0"); t.d; assert.equal(t.J(0).main.length, 0); assert.equal(t.J(1).main.length, 1);
  t = table({ main: [loot("skraps")] }, {}, { bastos: 9, main: [loot("testament-falsifie")] }).tour(0).pioche(ave("le-catken")); t.si("combat", "renoncer"); t.jouer(2, loot("testament-falsifie")); t.d; assert.ok(t.a(2, loot("skraps")));
  t = table({ main: [loot("trou-dans-le-sac")] }, { main: [loot("mekatana")] }).tour(0); t.jouer(0, loot("trou-dans-le-sac")); if (t.d.contexte.startsWith("cible")) t.rep("1"); t.d; assert.equal(t.J(1).main.length, 0);
});
test("Hacks et court-circuit : il faut un MOD", () => {
  let t = table({ main: [loot("hack-controle")] }, {}).tour(0); assert.ok(!t.ids().some((x) => x.startsWith("jouer")));
  t = table({ main: [loot("court-circuit")] }, { equip: [loot("bradditionnel")] }).tour(0); t.jouer(0, loot("court-circuit")); if (t.d.contexte.startsWith("cible")) t.rep("1"); t.d; assert.equal(t.p.mainsMax(t.J(1)), 2);
  t = table({}, { main: [loot("hack-controle")] }).tour(0); t.J(0).equip.push(t.prendre(loot("metalskin"))); t.pioche(ave("raptor-laser")); t.jouer(1, loot("hack-controle")); if (t.d.contexte.startsWith("cible")) t.rep("0"); assert.equal(t.d.contexte, "combat"); assert.deepEqual(t.d.joueurs, [1]); assert.equal(t.d.pour, 0);
});
test("Rencontres : troll, Mamy-Traillette, cargaison, collectionneur, TROMS", () => {
  let t = table({ bastos: 4 }, {}).tour(0).pioche(ave("un-troll-opportuniste")); t.si("achat", "payer"); assert.equal(t.J(0).bastos, 0); t.si("equiperMaintenant", "oui"); assert.equal(t.p.power(0).total, 5);
  t = table({ equip: [loot("mekatana")] }, {}).tour(0).pioche(ave("un-troll-opportuniste")); t.si("force", "force"); t.si("combat", "combattre"); t.si("equiperMaintenant", "non"); assert.ok(t.a(0, ave("un-troll-opportuniste")));
  t = table({ main: [loot("mekatana")] }, {}).tour(0).pioche(ave("mamy-traillette")); t.si("achat", "troc"); if (t.d.contexte === "ceder") t.rep(String(t.uid(0, loot("mekatana")))); t.d; assert.ok(t.a(0, ave("mamy-traillette")));
  t = table({}, {}).tour(0).pioche(ave("la-cargaison-perdue")); t.rep(t.ids()[0]); t.d; assert.equal(t.J(0).main.length, 1);
  t = table({ equip: [loot("novembeam"), loot("cosmocombie")] }, {}).tour(0).pioche(ave("le-collectionneur")); t.si("vendre", String(t.uid(0, loot("novembeam")))); t.d; assert.equal(t.J(0).bastos, 8);
  t = table({ bastos: 2 }, {}).tour(0).pioche(ave("les-troms")); t.d; assert.equal(t.J(0).bastos, 0);
  t = table({ equip: [loot("metalskin"), loot("bradditionnel")] }, {}).tour(0).pioche(ave("les-troms")); t.d; assert.equal(t.J(0).main.length, 1);
});
test("Rencontres : bagarre, tournée, banana boyz, papier, trappe, boulet, mollets", () => {
  let t = table({ bastos: 1, equip: [loot("mekatana")] }, { bastos: 1 }, {}).tour(0).pioche(ave("bagarre-generale")); t.d; assert.equal(t.J(0).bastos, 2); assert.equal(t.J(1).bastos, 0);
  t = table({ bastos: 5 }, {}).tour(0); t.quete(ave("le-bar-bar")); t.quete(ave("le-pink-flamingo")); t.pioche(ave("tournee-generale")); t.d; assert.equal(t.J(0).bastos, 3); assert.equal(t.J(1).bonusProchain, 1);
  t = table({}, { bastos: 5 }).tour(0).pioche(ave("les-banana-boyz")); t.si("volOffert", "b:1"); t.d; assert.equal(t.J(0).bastos, 2);
  t = table({ main: [loot("skraps"), loot("mekatana"), loot("beam-blade")] }, {}).tour(0).pioche(ave("plus-de-papier")); t.d; assert.deepEqual(t.J(0).main.map((u) => t.p.def(u).id), [loot("skraps")]);
  t = table({ bastos: 1, lieu: "interieur" }, {}).tour(0).pioche(exp("trappe-a-pointes")); t.d; assert.equal(t.J(0).bastos, 0);
  t = table({ lieu: "interieur", equip: [loot("mekatana"), loot("veste-de-crooner")] }, {}).tour(0).pioche(exp("boulet-geant")); t.d; assert.ok(!t.a(0, loot("mekatana")));
  t = table({ lieu: "interieur", devant: [exp("les-yeux-mollets")] }, {}).tour(0).pioche(exp("cache-de-bastos-1")); t.d; assert.equal(t.J(0).bastos, 3); assert.equal(t.p.power(0).total, -2);
});
test("Enchères : gratuites si personne ne mise, payantes sinon", () => {
  let t = table({}, {}).tour(0); t.dessus(loot("mekatana")); t.pioche(ave("les-encheres-secretes")); t.d; assert.ok(t.a(0, loot("mekatana")));
  t = table({ bastos: 9 }, { bastos: 9 }).tour(0); t.dessus(loot("mekatana")); t.pioche(ave("les-encheres-secretes")); t.si("enchere", "oui"); t.si("enchere", "oui"); t.si("enchere", "non"); t.d; assert.equal(t.J(0).bastos, 5); assert.ok(t.a(0, loot("mekatana")));
});
test("Pluie radio-acide et mine protonique", () => {
  let t = table({ equip: [loot("tres-haut-de-forme")] }, { bastos: 2 }, { bastos: 2, lieu: "interieur" }).tour(0).pioche(ave("pluie-radio-acide")); t.d; assert.equal(t.J(0).equip.length, 0); assert.equal(t.J(1).bastos, 1); assert.equal(t.J(2).bastos, 2);
  t = table({ bastos: 5 }, {}).tour(0); const u = t.prendre(loot("mine-protonique")); t.p.etat.pioches.aventure.push(u); t.si("entretien", "suite"); t.d; assert.equal(t.J(0).bastos, 3); verifierCartes(t.p);
});
test("Quêtes : contribution partielle, un autre joueur termine", () => {
  const t = table({ main: [loot("tres-haut-de-forme")] }, { main: [loot("veste-de-crooner"), loot("paire-de-moonboots")] }).tour(0); t.quete(ave("timothe-lansdal"));
  t.pioche(ave("beau-temps")); t.si("quete", "deposer"); t.tour(1); t.pioche(ave("beau-temps")); t.si("quete", "deposer"); t.si("quete", "deposer"); t.d; assert.equal(t.J(1).bastos, 4); assert.equal(t.p.etat.quetes.length, 0); verifierCartes(t.p);
});
test("Quêtes à POWER : arme, compagnon, puis corgi rendu à la vieille", () => {
  let t = table({ main: [loot("pain-de-c-6")], equip: [loot("armure-pillow-mk2")] }, {}).tour(0); t.quete(ave("cyberscalibur")); t.pioche(ave("beau-temps")); t.si("quete", "exploit"); t.si("combat", "boost"); t.si("combat", "combattre"); t.si("equiperMaintenant", "oui"); assert.equal(t.p.power(0).total, 9);
  t = table({ devant: [ave("la-bete-des-plaines")] }, {}).tour(0); assert.equal(t.p.power(0).total, 2); t.quete(ave("la-vieille-et-le-chien")); t.pioche(ave("beau-temps")); t.si("quete", "deposer"); t.d; assert.equal(t.J(0).bastos, 5);
  t = table({}, {}).tour(0); t.quete(ave("cyberscalibur")); t.pioche(ave("beau-temps")); assert.notEqual(t.d.contexte, "quete", "pas proposée sans le POWER requis");
});
test("Une seule quête terminée par tour", () => {
  const t = table({ main: [loot("p-q-uantique"), loot("paire-de-moonboots")] }, {}).tour(0); t.quete(ave("the-elder-scroll")); t.quete(ave("lonesome-cowboy")); t.pioche(ave("beau-temps")); t.si("quete", "deposer"); assert.equal(t.J(0).bastos, 4); assert.notEqual(t.d.contexte, "quete");
});
test("Green Soylen, Justin et la Forge", () => {
  let t = table({ equip: [loot("mekatana")] }, {}).tour(0); t.quete(ave("green-soylen")).depots.push(t.prendre(ave("proto-pigeon")), t.prendre(ave("proto-pigeon"))); t.pioche(ave("proto-pigeon")); t.si("combat", "combattre"); t.si("depouille", "oui"); t.d; assert.equal(t.J(0).bastos, 6);
  t = table({ main: [loot("pain-de-c-6"), loot("soda-novacola")] }, {}).tour(0); t.pioche(ave("crevette-arc-en-ciel")); t.si("combat", "boost"); t.si("combat", "boost"); t.si("combat", "combattre"); t.si("garderCreature", "oui"); t.d; assert.equal(t.p.mainsPrises(t.J(0)), 1); t.tour(0); t.quete(ave("a-la-table-de-justin")); t.pioche(ave("beau-temps")); t.si("quete", `deposer:${t.p.etat.quetes[0].uid}`); t.d; assert.equal(t.J(0).bastos, 6);
  t = table({ main: Array(3).fill(loot("catalyseur-d-energie")), equip: [loot("mekatana")] }, {}).tour(0); t.quete(ave("la-forge-chtonienne")); t.pioche(ave("beau-temps")); for (let i = 0; i < 3; i++) t.si("quete", "deposer"); t.d; assert.equal(t.p.power(0).total, 9); verifierCartes(t.p);
});
test("Rachats, artisan, bar et marché noir", () => {
  let t = table({ main: [loot("skraps"), loot("skraps"), loot("tournevis-sonique")] }, {}).tour(0); t.quete(ave("kessaoutss-le-droide")); t.pioche(ave("beau-temps")); t.si("quete", "racheter"); t.rep(t.ids()); t.d; assert.equal(t.J(0).bastos, 6);
  t = table({ equip: [loot("paire-de-turbottes")] }, {}).tour(0); t.quete(ave("lonesome-cowboy")); t.pioche(ave("beau-temps")); t.si("quete", "racheter"); t.rep(t.ids()[0]); t.d; assert.equal(t.J(0).bastos, 3);
  t = table({ main: Array(3).fill(loot("skraps")) }, {}).tour(0); t.quete(ave("l-artisan")); t.pioche(ave("beau-temps")); t.si("quete", "atelier"); t.d; assert.equal(t.J(0).main.length, 1);
  t = table({ bastos: 2, devant: [ave("fetard-un-peu-relou")] }, {}).tour(0); t.quete(ave("le-bar-bar")); t.pioche(ave("beau-temps")); t.si("quete", "bar:"); assert.equal(t.J(0).bastos, 7); t.si("quete", "boire"); t.d; assert.equal(t.J(0).bastos, 6); t.tour(0); assert.equal(t.p.power(0).total, 1);
  t = table({ bastos: 15 }, {}).tour(0).pioche(ave("le-marche-noir")); t.d; assert.equal(t.p.etat.quetes[0].objets.length, 2); t.si("quete", "marche"); t.si("achat", "payer"); assert.equal(t.J(0).main.length, 1); verifierCartes(t.p);
});
test("Gigabombe : explosion à la troisième, désamorçage", () => {
  let t = table({ bastos: 6 }, { bastos: 1 }, { bastos: 1, lieu: "interieur" }).tour(0); t.quete(ave("la-gigabombe")).empilees.push(t.prendre(ave("la-gigabombe"))); t.pioche(ave("la-gigabombe")); t.d; assert.equal(t.J(1).mort, true); assert.equal(t.J(2).mort, false); assert.equal(t.p.etat.quetes.length, 0); verifierCartes(t.p);
  t = table({ main: [loot("tournevis-sonique"), loot("pince-coupante-laser")] }, {}).tour(0); t.quete(ave("la-gigabombe")); t.pioche(ave("beau-temps")); t.si("quete", "deposer"); t.si("quete", "deposer"); t.d; assert.equal(t.p.etat.quetes.length, 0);
});
test("Jacques : trois piles de cadavres le font disparaître", () => {
  const t = table({}, {}).tour(0), q = t.quete(ave("jacques-l-etripeur")); q.victimes.push(t.prendre(ave("pile-de-cadavres-1")), t.prendre(ave("pile-de-cadavres-2"))); t.pioche(ave("pile-de-cadavres-3")); t.d; assert.equal(t.p.etat.quetes.length, 0); verifierCartes(t.p);
});
test("Limite de main : 5 cartes, 6 pour le Démon, plus les sacs, $kraps indéfaussables", () => {
  const t = table({ heros: "l-elfe", main: [...Array(6).fill(loot("skraps")), loot("mekatana")] }, { heros: "le-demon", equip: [loot("sac-a-dos")] }).tour(0);
  assert.equal(t.p.limiteMain(t.J(0)), 5); assert.equal(t.p.limiteMain(t.J(1)), 9);
  t.pioche(ave("beau-temps")); t.d; assert.equal(t.J(0).main.length, 6); assert.ok(!t.a(0, loot("mekatana")));
});
test("Elfe : échange avec le dernier objet défaussé", () => {
  const t = table({ heros: "l-elfe", main: [loot("novembeam")] }, {}).tour(0); const u = t.dessus(loot("mekatana")); t.p.etat.pioches.loot.pop(); t.p.etat.defausses.loot.push(u);
  t.p.corriger({ quoi: "bastos", j: 0, valeur: 0 });
  t.si("entretien", "recycler"); if (t.d.contexte === "ceder") t.rep(String(t.uid(0, loot("novembeam")))); assert.ok(t.a(0, loot("mekatana"))); assert.ok(!t.ids().includes("recycler"));
});
test("Foghorien et Vantryxienne", () => {
  let t = table({ heros: "le-foghorien", main: [loot("mekatana")] }, {}).tour(0).pioche(ave("le-catken")); t.si("combat", "renoncer"); t.si("fuite", "autotomie"); t.d; assert.equal(t.J(0).mort, false); assert.equal(t.J(0).main.length, 0);
  t = table({ heros: "la-vantryxienne", bastos: 3 }, {}).tour(0).pioche(ave("un-troll-opportuniste")); t.si("achat", "payer"); assert.equal(t.J(0).bastos, 0);
});
test("Sauter un tour et Matra K.K", () => {
  const t = table({ equip: [loot("matra-k-k")] }, {}, {}).tour(0); t.jouer(0, loot("matra-k-k")); if (t.d.contexte.startsWith("cible")) t.rep("1"); t.fin(); assert.equal(t.d.pour, 2);
});
test("Correction manuelle et annulation par rejeu", () => {
  const joueurs = [{ nom: "A" }, { nom: "B" }], q = { cartes, joueurs, graine: 11 }, p = new Partie(q);
  const avance = (x, n) => { while (n) { if (x.demande.genre === "pause") x.continuer(); else { const j = x.demande.joueurs[0]; x.repondre(j, x.demande.defaut ?? x.demande.options[j][0].id); n--; } } };
  avance(p, 4); while (p.demande.genre === "pause") p.continuer();
  p.corriger({ quoi: "bastos", j: 0, valeur: 4 }); p.corriger({ quoi: "main", j: 1, carte: "loot-novembeam" }); avance(p, 3);
  const copie = Partie.rejouer(q, p.suite); while (p.demande.genre === "pause") p.continuer(); while (copie.demande.genre === "pause") copie.continuer();
  assert.deepEqual(copie.etat, p.etat); assert.ok(p.etat.joueurs[0].bastos >= 0);
});
const vise = (t, j) => { if (t.d.contexte.startsWith("cible")) t.rep(String(j)); };
test("Sauter un tour : piège, et invitation payée de Marley", () => {
  let t = table({}, {}).tour(0).pioche(ave("piege-a-corbours")); t.d; assert.equal(t.J(0).sauts, 1); t.tour(1); t.fin(); assert.equal(t.d.pour, 1);
  t = table({ bastos: 1 }, {}).tour(0).pioche(ave("marley-le-producteur")); t.si("inviter", "1"); t.d; assert.equal(t.J(0).bastos, 0); assert.equal(t.p.etat.journal.filter((l) => l.texte.endsWith("saute son tour.")).length, 2);
});
test("Prospector et Décharge fouillent la défausse", () => {
  let t = table({ bastos: 5 }, {}).tour(0); t.p.etat.defausses.loot = t.p.etat.defausses.loot.filter((u) => { t.p.etat.pioches.loot.unshift(u); return false; }); t.p.etat.defausses.loot.push(t.prendre(loot("mekatana")), t.prendre(loot("soda-novacola")));
  t.pioche(ave("le-prospector")); t.rep(t.d.options[0].find((o) => o.label === "Mékatana").id); t.si("achat", "payer"); t.d; assert.equal(t.J(0).bastos, 2); assert.ok(t.a(0, loot("mekatana"))); verifierCartes(t.p);
  t.tour(0).pioche(ave("la-decharge-de-cite-017")); t.d; assert.ok(t.a(0, loot("soda-novacola"))); verifierCartes(t.p);
});
test("Sortie, trésor, aventurier perdu et amnéduses", () => {
  let t = table({ lieu: "interieur" }, {}).tour(0).pioche(exp("par-ici-la-sortie")); t.d; assert.equal(t.J(0).lieu, "surface");
  t = table({ lieu: "interieur" }, {}).tour(0).pioche(exp("salle-du-tresor-3")); t.d; assert.equal(t.J(0).main.length, 3);
  t = table({ lieu: "interieur", main: [loot("soda-novacola")] }, {}).tour(0).pioche(exp("l-aventurier-perdu")); t.rep(t.ids()[0]); t.d; assert.equal(t.J(0).bastos, 4);
  t = table({ lieu: "interieur" }, {}).tour(0); t.quete(ave("cyberscalibur")); t.pioche(exp("banc-d-amneduses")); t.rep(t.ids()[0]); t.d; assert.equal(t.p.etat.quetes.length, 0);
});
test("Déchet, Œil jetable et piratage de la main", () => {
  let t = table({ main: [loot("en-faiiit-non")] }, {}).tour(0); t.si("entretien", "jeter"); assert.equal(t.J(0).main.length, 0);
  t = table({ equip: [loot("oeil-jetable")] }, { main: [loot("mekatana")] }).tour(0); t.si("entretien", "espionner"); vise(t, 1); assert.equal(t.d.contexte, "info"); assert.equal(t.d.montre.length, 1); t.rep("ok"); assert.ok(!t.ids().some((x) => x.startsWith("espionner")));
  t = table({ main: [loot("hack-rediffusion")] }, { equip: [loot("metalskin")], main: [loot("mekatana"), loot("beam-blade")] }).tour(0); t.jouer(0, loot("hack-rediffusion")); vise(t, 1); assert.equal(t.d.montre.length, 2);
});
test("Mains échangées, vol, ristourne", () => {
  let t = table({ main: [loot("a-qui-qu-il-est-ce-sac")] }, { main: [loot("mekatana"), loot("beam-blade")] }).tour(0); t.jouer(0, loot("a-qui-qu-il-est-ce-sac")); t.d; assert.equal(t.J(0).main.length, 2); assert.equal(t.J(1).main.length, 0);
  t = table({ main: [loot("mains-baladeuses")] }, { equip: [loot("mekatana")] }).tour(0); t.jouer(0, loot("mains-baladeuses")); vise(t, 1); if (t.d.contexte === "vol") t.rep(t.ids()[0]); t.d; assert.ok(t.a(0, loot("mekatana"))); assert.equal(t.J(1).equip.length, 0);
  t = table({ bastos: 3, main: [loot("grosse-ristourne")] }, {}).tour(0).pioche(ave("un-troll-opportuniste")); t.si("achat", "ristourne"); assert.equal(t.J(0).bastos, 0); assert.ok(t.a(0, ave("un-troll-opportuniste")));
});
test("Grasse matinée, Here we go again, trous", () => {
  let t = table({ main: [loot("grasse-matinee")] }, {}).tour(0); const n = t.p.etat.pioches.aventure.length; t.si("entretien", "dormir"); t.d; assert.equal(t.p.etat.pioches.aventure.length, n);
  t = table({ main: [loot("here-we-go-again")] }, {}).tour(0); t.dessus(exp("cache-de-bastos-2")); t.pioche(ave("beau-temps")); t.dessus(ave("piege-a-corbours")); t.si("quete", "relancer"); t.d; assert.equal(t.J(0).sauts, 1);
  t = table({ main: [loot("trou-dans-le-sol"), loot("trou-dans-le-mur")] }, {}).tour(0); t.jouer(0, loot("trou-dans-le-sol")); vise(t, 0); t.d; assert.equal(t.J(0).lieu, "interieur"); t.jouer(0, loot("trou-dans-le-mur")); vise(t, 0); t.d; assert.equal(t.J(0).lieu, "surface");
});
test("La main d'un joueur peut contenir une pièce ou une arme améliorée volée sans rien perdre", () => {
  const t = table({ main: [loot("mains-baladeuses")] }, { equip: [loot("revolver-bolt-38")] }).tour(0); t.p.etat.attaches[t.uid(1, loot("revolver-bolt-38"))] = { pieces: [t.prendre(loot("viseur-holo-b-f-g"))] };
  t.jouer(0, loot("mains-baladeuses")); vise(t, 1); if (t.d.contexte === "vol") t.rep(t.ids()[0]); t.d; assert.equal(t.p.bonusObjet(t.uid(0, loot("revolver-bolt-38"))), 4); verifierCartes(t.p);
});
test("Corrections au hasard, même pendant une pause : la partie rejouée est identique", () => {
  const ids = cartes.filter((c) => c.pile !== "personnage").map((c) => c.id);
  for (let graine = 1; graine <= 40; graine++) {
    const q = { cartes, joueurs: [1, 2, 3].map((n) => ({ nom: `J${n}`, ia: true })), graine }, p = new Partie(q), alea = hasard(graine * 31);
    for (let n = 0; p.demande && n < 400; n++) {
      if (p.demande.contexte === "entretien") verifierCartes(p); // en plein combat, la carte affrontée n'est nulle part ailleurs
      if (alea() < 0.06) {
        const j = p.vivants()[Math.floor(alea() * p.vivants().length)], carte = ids[Math.floor(alea() * ids.length)], x = alea();
        p.corriger(x < 0.3 ? { quoi: "bastos", j, valeur: 1 } : x < 0.5 ? { quoi: "lieu", j } : x < 0.7 && carte.startsWith("loot-") ? { quoi: "main", j, carte } : { quoi: "dessus", j, carte });
      } else if (p.demande.genre === "pause") p.continuer();
      else { const j = p.demande.joueurs[0]; p.repondre(j, decider(p, j, p.demande, alea)); }
    }
    const copie = Partie.rejouer(q, p.suite);
    for (const x of [p, copie]) while (x.demande?.genre === "pause") x.continuer();
    assert.deepEqual(copie.etat, p.etat);
  }
});
test("Journal téléchargé : complet, horodaté et rejouable", () => {
  const parametres = { joueurs: [1, 2, 3].map((n) => ({ nom: `J${n}`, ia: true })), graine: 5, reglages: { bastosVictoire: 10 } }, p = new Partie({ ...parametres, cartes }), alea = hasard(5);
  while (p.demande) p.demande.genre === "pause" ? p.continuer() : p.repondre(p.demande.joueurs[0], decider(p, p.demande.joueurs[0], p.demande, alea));
  const { texte } = texteJournal({ partie: p, parametres, heures: p.etat.journal.map((_, i) => i * 7), debutPartie: 0, annulations: 0, empreinte: 1, version: "test" });
  for (const l of p.etat.journal) assert.ok(texte.includes(l.texte));
  assert.match(texte, /\n\[01:10\] /);
  const { parametres: q, suite } = JSON.parse(texte.split(DEBUT_DONNEES)[1]), copie = Partie.rejouer({ ...q, cartes }, suite);
  while (copie.demande) copie.continuer();
  assert.deepEqual(copie.etat, p.etat);
});
const ESSAI = { reglages: { deuxCartes: true, cachesGardees: 2 } };
/** Place deux cartes au-dessus de leur pioche : elles seront tirées ensemble. */
const deux = (t, a, b) => { t.dessus(a); t.dessus(b); if (t.d.contexte === "entretien") t.rep("suite"); return t; };
test("Deux cartes piochées : une est jouée, l'autre retourne sous la pioche sans être nommée", () => {
  const t = deux(new Table([{ equip: [loot("mekatana")] }, {}], ESSAI).tour(0), ave("zombie"), ave("le-catken")), zombie = t.d.options[0].find((o) => t.p.def(o.uid).id === ave("zombie"));
  assert.equal(t.d.contexte, "aventure");
  assert.equal(t.d.options[0].length, 2);
  t.rep(zombie.id);
  assert.equal(t.p.etat.revelee, zombie.uid);
  assert.equal(t.p.def(t.p.etat.pioches.aventure[0]).id, ave("le-catken"));
  assert.ok(t.p.etat.journal.at(-1).texte.includes("garde « Zombie »"));
  assert.ok(!t.p.etat.journal.some((l) => l.texte.includes("Catken")));
});
test("Deux cartes piochées : une mine explose toujours, une carte sans sa quête est remplacée", () => {
  let t = new Table([{ bastos: 5 }, {}], ESSAI).tour(0);
  t.p.etat.pioches.aventure.push(t.prendre(loot("mine-protonique")));
  t.dessus(ave("beau-temps")); t.rep("suite"); t.d;
  assert.ok(t.J(0).bastos < 5);
  assert.equal(t.p.def(t.p.etat.pioches.aventure[0]).id, ave("beau-temps"));
  t = deux(new Table([{}, {}], ESSAI).tour(0), ave("beau-temps"), ave("pile-de-cadavres-1"));
  assert.ok(t.d.options[0].every((o) => !t.p.def(o.uid).id.includes("cadavres")));
  verifierCartes({ etat: { ...t.p.etat, pioches: { ...t.p.etat.pioches, aventure: [...t.p.etat.pioches.aventure, ...t.d.options[0].map((o) => o.uid)] } } });
});
test("Cartes Bastos : de 1 à 5, encaissées pendant son tour, avant l'aventure ou en fin de tour", () => {
  const ids = ["bastos-perdu", "paire-de-bastos", "poignee-de-bastos", "barillet-garni", "chargeur-plein"].map(loot);
  ids.forEach((id, i) => {
    const t = table({ main: [id] }, { main: [ids[0]] }).tour(0);
    assert.ok(!t.ids().includes(`encaisser:${t.uid(1, ids[0])}`)); // jamais celle d'un autre
    t.si("entretien", "encaisser:"); t.d;
    assert.equal(t.J(0).bastos, i + 1); assert.ok(!t.a(0, id));
    verifierCartes({ etat: t.p.etat });
  });
  let t = table({ main: [ids[2]] }, {}).tour(0).pioche(ave("beau-temps")); t.si("quete", "encaisser:"); t.d; assert.equal(t.J(0).bastos, 3);
  // Le dernier Bastos fait gagner aussitôt
  t = new Table([{ bastos: 16, main: [ids[4]] }, {}], { reglages: { bastosVictoire: 20 } }).tour(0); t.si("entretien", "encaisser:"); t.d; assert.equal(t.p.etat.vainqueur, 0);
});
test("Caches gardées : 2 POWER par Bastos, les cartes jouées comptent, aucun risque en cas d'échec", () => {
  const regle = { reglages: { cachesGardees: 2 } }, cache = (n, moi) => new Table([{ lieu: "interieur", ...moi }, {}], regle).tour(0).pioche(exp(`cache-de-bastos-${n}`));
  let t = cache(1, { equip: [loot("mekatana")] }); t.d; assert.equal(t.J(0).bastos, 1);
  t = cache(5, {}); t.d; assert.equal(t.J(0).bastos, 0); assert.ok(!t.J(0).mort); assert.ok(t.p.etat.journal.some((l) => l.texte.includes("il fallait 10 POWER")));
  t = cache(5, { main: [loot("pain-de-c-6")] }); t.si("combat", "boost:"); t.si("combat", "combattre"); t.d; assert.equal(t.J(0).bastos, 5);
  t = cache(5, { main: [loot("pain-de-c-6")] }); t.si("combat", "renoncer"); t.d; assert.equal(t.J(0).bastos, 0); assert.ok(t.a(0, loot("pain-de-c-6")));
});
test("Sans la règle, une cache reste libre même avec un POWER négatif", () => {
  const t = new Table([{ lieu: "interieur", devant: [exp("les-yeux-mollets")] }, {}]).tour(0).pioche(exp("cache-de-bastos-2")); t.d;
  assert.equal(t.p.power(0).total, -2); assert.equal(t.J(0).bastos, 4);
});
test("Règles à l'essai : parties complètes, sans carte perdue et rejouables", () => {
  for (const graine of [3, 11, 27, 58]) {
    const parametres = { cartes, joueurs: [0, 1, 2].map((i) => ({ nom: `J${i}`, ia: true })), graine, reglages: { bastosVictoire: 10, ...ESSAI.reglages } }, p = new Partie(parametres), alea = hasard(graine);
    while (p.demande) {
      if (p.demande.contexte === "entretien") verifierCartes(p);
      if (p.demande.genre === "pause") p.continuer(); else p.repondre(p.demande.joueurs[0], decider(p, p.demande.joueurs[0], p.demande, alea));
    }
    const q = Partie.rejouer(parametres, p.suite);
    while (q.demande?.genre === "pause") q.continuer();
    assert.deepEqual(q.etat, p.etat);
  }
});
const DOUBLE = { reglages: { missionsVictoire: 2 } };
test("Double objectif : la dernière mission donne la victoire, même sans Bastos", () => {
  const t = new Table([{ main: [loot("tournevis-sonique"), loot("pince-coupante-laser"), loot("skraps")] }, {}], DOUBLE).tour(0);
  t.quete(ave("la-gigabombe")); t.quete(ave("kessaoutss-le-droide")); t.pioche(ave("beau-temps"));
  t.si("quete", "deposer:"); t.si("quete", "deposer:");
  assert.deepEqual(t.J(0).missions, [ave("la-gigabombe")]);
  t.fin(); t.tour(0).pioche(ave("beau-temps")); t.si("quete", "racheter:"); if (t.d) t.rep(t.d.options[0].filter((o) => o.id !== "non").slice(0, 1).map((o) => o.id));
  assert.equal(t.d, null);
  assert.equal(t.p.etat.vainqueur, 0);
  assert.ok(t.p.etat.journal.at(-1).texte.includes("accomplit 2 missions"));
});
test("Double objectif : les Bastos suffisent aussi, et seules les vraies missions comptent", () => {
  const t = new Table([{ bastos: 18, lieu: "interieur" }, {}], DOUBLE).tour(0).pioche(exp("cache-de-bastos-2")); t.d;
  assert.equal(t.p.etat.vainqueur, 0);
  const compte = (id) => t.p.estMission(t.p.etat.cartes.indexOf(id));
  for (const id of ["cyberscalibur", "la-gigabombe", "jacques-l-etripeur", "lonesome-cowboy", "la-forge-chtonienne"]) assert.ok(compte(ave(id)), id);
  for (const id of ["le-bar-bar", "l-artisan", "le-marche-noir", "zombie"]) assert.ok(!compte(ave(id)), id);
});
test("Marchandage en plusieurs échanges : offres croissantes, exigences qui ne remontent pas", () => {
  const t = table({}, { equip: [loot("gigablade")] }).tour(0); t.p.etat.joueurs[1].bonusTour = 20; t.pioche(ave("corbours"));
  t.si("combat", "aide:1"); t.si("promesse", "0"); t.si("aide", "plus:4");
  assert.ok(t.ids().includes("offre:3") && !t.ids().includes("offre:4"));
  t.si("marchandage", "offre:1"); assert.ok(t.ids().includes("plus:4") && !t.ids().includes("plus:5") && !t.ids().includes("plus:1"));
  t.si("aide", "plus:3"); t.si("marchandage", "offre:2"); t.si("aide", "oui"); t.si("combat", "combattre"); t.d;
  assert.equal(t.J(1).main.length, 2);
  assert.equal(t.p.etat.liens[0][1], 1); assert.equal(t.p.etat.liens[1][0], 1);
});
/** Table où le joueur 0 (humain) affronte un Raptor laser et peut appeler les adversaires. */
const raptor = (chef = {}, liens = 0) => {
  const t = table({ ...chef }, {}, {}, {}, {}).tour(0);
  t.p.etat.joueurs.forEach((J, i) => { J.ia = i > 0; if (i) J.bonusTour = 9; });
  t.p.etat.liens.forEach((l, k) => { if (k) l[0] = liens; });
  t.pioche(ave("raptor-laser")); t.d;
  return t;
};
test("Négociateur : le caractère, la rancune et l'avance changent ses exigences", () => {
  const vue = (t, k) => pointDeVueAllie(t.p, k, t.p.etat.combat, 3);
  const calme = raptor(), conciliant = TEMPERAMENTS.findIndex((x) => x.nom === "conciliant"), gourmand = TEMPERAMENTS.findIndex((x) => x.nom === "gourmand"), rancunier = TEMPERAMENTS.findIndex((x) => x.nom === "rancunier");
  assert.ok(vue(calme, gourmand).vise > vue(calme, conciliant).vise);
  assert.equal(vue(raptor({}, 3), conciliant).mini, 0, "un ami aide sans contrepartie");
  assert.ok(vue(raptor({}, -3), rancunier).mini > vue(calme, rancunier).mini);
  const t = raptor(); for (const J of t.p.etat.joueurs) J.bonusTour = 0; // même à trois, le compte n'y est pas
  assert.equal(vue(t, 1).motif, "faible");
});
test("Négociateur : il n'aide jamais à accomplir la mission qui ferait gagner l'autre", () => {
  const t = new Table([{}, {}], { reglages: { missionsVictoire: 1 } }).tour(0); t.p.etat.joueurs[1].ia = true; t.p.etat.joueurs[1].bonusTour = 30;
  t.quete(ave("a-la-table-de-justin")); t.pioche(ave("crevette-arc-en-ciel")); t.si("combat", "aide:1"); t.si("promesse", "3");
  const d = t.d, choix = decider(t.p, 1, d);
  assert.equal(choix, "non");
  assert.ok(replique(t.p, 1, d, choix).includes("victoire"));
});
test("Négociateur : toute discussion se termine, et chaque décision a sa réplique", () => {
  const alea = hasard(5);
  for (let essai = 0; essai < 300; essai++) {
    const t = raptor({ bastos: Math.floor(alea() * 19) }, Math.floor(alea() * 7) - 3), k = 1 + Math.floor(alea() * 4);
    t.si("combat", `aide:${k}`);
    for (let n = 0; ["promesse", "aide", "marchandage"].includes(t.d.contexte); n++) {
      assert.ok(n < 12, "discussion sans fin");
      const d = t.d, j = d.joueurs[0], o = d.options[j], choix = d.contexte === "aide" ? decider(t.p, j, d, alea) : o[Math.floor(alea() * o.length)].id;
      if (d.contexte === "aide") assert.match(replique(t.p, j, d, choix), /^[A-ZÀ-Ý0-9].*[.?!]$/);
      t.p.repondre(j, choix);
    }
    assert.equal(typeof humeur(t.p, k, 0), "string");
  }
});
test("Négociateur : une alliance à trois est possible quand personne ne suffit seul", () => {
  const t = raptor(); t.p.etat.joueurs.forEach((J, i) => { J.bonusTour = i === 1 || i === 2 ? 4 : 0; });
  const vue = pointDeVueAllie(t.p, 1, t.p.etat.combat, 3);
  assert.equal(vue.motif, "trois"); assert.ok(vue.vise < 3, "il reste un Loot pour le troisième");
  assert.equal(pointDeVueAllie(t.p, 1, t.p.etat.combat, 1).motif, "faible");
  t.p.etat.joueurs[0].ia = true;
  const premier = decider(t.p, 0, t.d); assert.match(premier, /^aide:[12]$/);
  for (let n = 0; n < 20 && t.d.contexte !== "combat" || t.p.etat.combat?.aides.length < 2; n++) t.p.repondre(t.d.joueurs[0], decider(t.p, t.d.joueurs[0], t.d, () => 0.9));
  assert.equal(t.p.etat.combat.aides.length, 2);
});
test("Une mission à portée est signalée avec ce qu'elle rapporte", () => {
  const t = new Table([{ main: [loot("novembeam"), loot("tournevis-sonique")] }, {}], DOUBLE).tour(0);
  t.quete(ave("le-village-trifide")); t.quete(ave("la-gigabombe")); t.pioche(ave("beau-temps"));
  while (t.d.contexte !== "quete") t.rep(t.d.options[0].at(-1).id);
  const o = t.d.options[0], vente = o.find((x) => x.id.startsWith("racheter:")), don = o.find((x) => x.id.startsWith("deposer:"));
  assert.ok(vente.mission); assert.match(vente.label, /Accomplir « Le Village trifide » .*Novembeam.*2 Bastos/);
  assert.ok(!don.mission, "donner un objet sans terminer n'est pas une mission accomplie");
});
test("Retour après une mort : le même personnage, sans choix, avec 5 nouvelles cartes", () => {
  const t = new Table([{ heros: "le-troll", main: [loot("skraps")], bastos: 2 }, { heros: "la-droide" }, {}], { reglages: { garderPersonnage: true } });
  const heros = t.J(0).heros;
  t.tour(0).pioche(ave("raptor-laser")); t.si("combat", "renoncer"); t.d;
  assert.equal(t.J(0).mort, true); assert.equal(t.J(0).heros, null); assert.equal(t.J(0).reserve, heros);
  assert.ok(!t.p.etat.pioches.personnage.includes(heros)); verifierCartes(t.p);
  const revient = () => t.p.etat.journal.find((l) => l.evenement?.type === "retour");
  for (let i = 0; i < 400 && !revient(); i++) { const d = t.p.demande; if (d.genre === "pause") { t.p.continuer(); continue; } const j = d.joueurs[0]; t.p.repondre(j, decider(t.p, j, d, () => 0.5)); }
  assert.equal(t.J(0).mort, false); assert.equal(t.J(0).heros, heros); assert.equal(t.J(0).reserve, null);
  assert.equal(revient().evenement.j, 0); assert.match(revient().texte, /incarne de nouveau Le Troll/); verifierCartes(t.p);
});

// ---------------------------------------------------------------- Le prix de la défaite
const rancon = (...j) => new Table(j, { reglages: { defaiteDefausse: true } });
test("Défaite : on défausse autant de cartes que le Loot de la créature, main et équipement au choix", () => {
  const t = rancon({ main: [loot("mekatana"), loot("veste-cooltek"), loot("skraps")], equip: [loot("bat-a-clou"), loot("sac-a-dos")] }, {}).tour(0).pioche(ave("raptor-laser"));
  assert.match(t.d.options[0].find((o) => o.id === "renoncer").label, /défausser 3 cartes/);
  t.si("combat", "renoncer"); assert.equal(t.d.contexte, "defausser"); assert.equal(t.d.min, 3);
  assert.equal(t.ids().length, 4, "les $kraps ne se défaussent pas");
  t.rep([loot("mekatana"), loot("veste-cooltek"), loot("bat-a-clou")].map((id) => String(t.uid(0, id)))); t.d;
  assert.equal(t.J(0).mort, false); assert.ok(t.a(0, loot("sac-a-dos"))); assert.ok(t.a(0, loot("skraps"))); assert.equal(t.J(0).main.length + t.J(0).equip.length, 2);
  assert.ok(t.p.etat.journal.some((l) => /défausse .*Mékatana.* pour survivre\.$/.test(l.texte)));
});
test("Défaite : pas assez de cartes, c'est la mort, ou 5 Bastos", () => {
  let t = rancon({ main: [loot("mekatana"), loot("skraps")], equip: [loot("bat-a-clou")] }, {}).tour(0).pioche(ave("raptor-laser"));
  assert.match(t.d.options[0].find((o) => o.id === "renoncer").label, /mourir/); t.si("combat", "renoncer"); t.d; assert.equal(t.J(0).mort, true);
  t = rancon({ main: [loot("mekatana")], bastos: 5 }, {}).tour(0).pioche(ave("raptor-laser")); t.si("combat", "renoncer"); t.d;
  assert.equal(t.J(0).mort, false); assert.equal(t.J(0).bastos, 0); assert.ok(t.a(0, loot("mekatana")));
});
test("Défaite : on peut fuir au lieu de défausser", () => {
  let t = rancon({ main: [loot("grenade-s-m-o-c-k"), loot("mekatana"), loot("veste-cooltek"), loot("bat-a-clou")] }, {}).tour(0).pioche(ave("raptor-laser"));
  t.si("combat", "renoncer"); assert.deepEqual(t.ids().map((x) => x.split(":")[0]), ["fuir", "payer"]); t.si("fuite", "fuir"); t.d; assert.equal(t.J(0).main.length, 3); assert.equal(t.J(0).mort, false);
  // L'autotomie du Foghorien ne sert à rien quand la défaite coûte déjà une seule carte.
  t = rancon({ heros: "le-foghorien", main: [loot("mekatana"), loot("veste-cooltek")] }, {}).tour(0).pioche(ave("lapilope")); t.si("combat", "renoncer"); assert.equal(t.d.contexte, "defausser"); assert.equal(t.d.min, 1);
});
test("Défaite à plusieurs : chacun paie la quantité entière, seul celui qui ne peut pas meurt", () => {
  const t = rancon({ main: [loot("mekatana"), loot("veste-cooltek"), loot("sac-a-dos"), loot("valise")] }, { main: [loot("veste-de-crooner"), loot("paire-de-moonboots")], equip: [loot("revolver-bolt-38")] }, { main: [loot("paire-de-turbottes"), loot("tres-haut-de-forme")] }).tour(0).pioche(ave("raptor-laser"));
  for (const k of [1, 2]) { t.si("combat", `aide:${k}`); if (t.d.contexte === "promesse") t.rep(t.d.options[0][0].id); t.si("aide", "oui"); if (t.d.contexte === "renfort") t.rep("pret"); }
  t.si("combat", "renoncer"); t.rep(t.d.options[0].slice(0, 3).map((o) => o.id));
  for (let n = 0; n < 5 && t.d.contexte !== "entretien" && t.d.contexte !== "quete"; n++) t.rep(t.d.genre === "reaction" ? "passer" : t.d.options[t.d.joueurs[0]].slice(0, t.d.min).map((o) => o.id));
  const paye = t.p.etat.journal.filter((l) => / pour survivre\.$/.test(l.texte)).map((l) => [l.texte.slice(0, 2), l.texte.match(/«/g).length]);
  assert.deepEqual(paye, [["J0", 3], ["J1", 3]]); assert.deepEqual([0, 1, 2].map((k) => t.J(k).mort), [false, false, true]);
});

test("Version 2.0 : les 5 cartes de départ viennent du Loot, il n'y a plus de paquet Départ", () => {
  const reglages = JSON.parse(readFileSync(new URL("../donnees/reglages.json", import.meta.url), "utf8"));
  const p = new Partie({ cartes, joueurs: [{ nom: "A" }, { nom: "B", ia: true }, { nom: "C", ia: true }], graine: 8, reglages });
  while (p.demande.contexte === "heros") p.repondre(p.demande.joueurs[0], p.demande.options[p.demande.joueurs[0]][0].id);
  assert.equal(p.demande.contexte, "preparation");
  for (const J of p.etat.joueurs) { assert.equal(J.main.length, 5); assert.ok(J.main.every((u) => p.def(u).pile === "loot")); }
  assert.ok(!p.etat.cartes.some((id) => id.startsWith("dep-")));
});

// ---------------------------------------------------------------- Paquet de départ (seulement pour rejouer les parties des versions 1.0 à 1.9)
const depart = (graine, nombre, quantites = {}, reglages = {}) => new Partie({ cartes, joueurs: Array.from({ length: nombre }, (_, i) => ({ nom: `J${i}`, ia: true })), graine, quantites, reglages: { paquetDepart: true, defaiteDefausse: true, garderPersonnage: true, delaiReaction: 0, ...reglages } });
const armes = (p, J) => J.main.filter((u) => p.def(u).type === "arme").length;
/** Joue jusqu'au premier entretien ; rend les décisions rencontrées. */
function installer(p, graine) {
  const vues = [], alea = hasard(graine * 13);
  while (p.demande.contexte !== "preparation" && p.demande.contexte !== "entretien") { if (p.demande.genre === "pause") { p.continuer(); continue; } const d = p.demande; vues.push(d.contexte); if (d.contexte === "garderArme") assert.ok(d.options[d.joueurs[0]].length > 1); p.repondre(d.joueurs[0], decider(p, d.joueurs[0], d, alea)); }
  return vues;
}
test("Paquet de départ : 5 cartes, exactement une arme", () => {
  const vues = new Set();
  for (let g = 1; g <= 120; g++) {
    const p = depart(g, 2 + (g % 5)); for (const v of installer(p, g)) vues.add(v); verifierCartes(p);
    for (const J of p.etat.joueurs) { assert.equal(J.main.length, 5); assert.equal(armes(p, J), 1); assert.ok(J.main.every((u) => p.def(u).pile === "depart")); }
  }
  assert.ok(vues.has("garderArme") && vues.has("rendre"));
});
test("Paquet de départ : sans arme, la carte rendue et les cartes tirées retournent dans le paquet", () => {
  for (let g = 1; ; g++) {
    const p = depart(g, 2), alea = hasard(g);
    while (["heros", "garderArme"].includes(p.demande.contexte)) p.repondre(p.demande.joueurs[0], decider(p, p.demande.joueurs[0], p.demande, alea));
    if (p.demande.contexte !== "rendre") continue;
    const j = p.demande.pour, u = Number(p.demande.options[j][0].id); assert.equal(armes(p, p.etat.joueurs[j]), 0);
    p.repondre(j, String(u));
    assert.ok(p.etat.pioches.depart.includes(u) || p.etat.joueurs[1 - j].main.includes(u) || p.etat.defausses.depart.includes(u)); assert.equal(armes(p, p.etat.joueurs[j]), 1); assert.equal(p.etat.joueurs[j].main.length, 5);
    break;
  }
});
test("Paquet de départ : il sert aussi au retour après une mort, et rien d'autre ne le vide", () => {
  let retours = 0;
  for (let g = 1; g <= 30; g++) { // on meurt peu : il faut assez de parties pour voir des retours
    const p = depart(g, 4, {}, { bastosVictoire: 10, missionsVictoire: 2 }), alea = hasard(g);
    for (let i = 0; p.demande && i < 6000; i++) {
      if (p.demande.contexte === "entretien") verifierCartes(p);
      const avant = p.etat.joueurs.map((J) => J.mort); if (p.demande.genre === "pause") p.continuer(); else p.repondre(p.demande.joueurs[0], decider(p, p.demande.joueurs[0], p.demande, alea));
      p.etat.joueurs.forEach((J, j) => { if (avant[j] && !J.mort && p.demande?.contexte === "entretien") { retours++; assert.equal(J.main.length, 5); assert.equal(armes(p, J), 1); } });
    }
  }
  assert.ok(retours > 3);
});
test("Paquet de départ : tout en armes, sans arme ou presque vide, la partie démarre quand même", () => {
  const dep = cartes.filter((c) => c.pile === "depart"), tout = (f) => Object.fromEntries(dep.map((c) => [c.id, f(c)]));
  for (const q of [tout((c) => (c.type === "arme" ? 10 : 0)), tout((c) => (c.type === "arme" ? 0 : 3)), tout(() => 0)]) for (let g = 1; g <= 5; g++) {
    const p = depart(g, 6, q); installer(p, g); verifierCartes(p);
    for (const J of p.etat.joueurs) { assert.equal(J.main.length, 5); assert.equal(armes(p, J), 1); }
  }
});
test("Cartes de départ : elles valent leurs jumelles du Loot pour les quêtes, et restent absentes des anciennes parties", () => {
  const p = depart(3, 2), u = p.etat.cartes.indexOf("dep-skraps");
  assert.ok(p.correspond(u, { cartes: ["loot-skraps"] })); assert.ok(!p.correspond(u, { cartes: ["loot-mekatana"] }));
  const ancienne = new Partie({ cartes, joueurs: [{ nom: "A" }, { nom: "B" }], graine: 3 });
  assert.ok(!ancienne.etat.cartes.some((id) => id.startsWith("dep-"))); assert.equal(ancienne.etat.pioches.depart.length, 0);
});

// ------------------------------------------------------------------ Missions ajoutées en 1.1
test("Trophée : une créature de 4 POWER ou plus, vaincue à l'instant", () => {
  const fort = { equip: [loot("mekatana"), loot("armure-pillow-mk2")], main: [loot("huile-de-violence")] };
  let t = table(fort, {}).tour(0); t.quete(ave("trophee")); t.pioche(ave("lapilope")); t.si("combat", "combattre"); t.si("depouille", "oui"); t.d; assert.equal(t.J(0).bastos, 2); assert.deepEqual(t.J(0).missions, [ave("trophee")]); verifierCartes(t.p);
  t = table(fort, {}).tour(0); t.quete(ave("trophee")); t.pioche(ave("zombie")); t.si("combat", "combattre"); assert.notEqual(t.d.contexte, "depouille", "3 POWER ne suffisent pas");
});
test("Trophée et Prime ensemble : le joueur choisit, une seule des deux", () => {
  const fort = { main: [loot("huile-de-violence")] }, partie = () => { const t = table(fort, {}).tour(0); t.quete(ave("trophee")); t.quete(ave("prime")); t.pioche(ave("raptor-laser")); t.si("combat", "boost"); t.si("combat", "combattre"); return t; };
  let t = partie(); assert.equal(t.ids().length, 3); t.rep(String(t.p.etat.quetes[1].uid)); t.d; assert.equal(t.J(0).bastos, 4); assert.deepEqual(t.J(0).missions, [ave("prime")]); assert.equal(t.p.etat.quetes.length, 1); verifierCartes(t.p);
  t = partie(); assert.equal(decider(t.p, 0, t.d, hasard(1)), String(t.p.etat.quetes[1].uid), "l'ordinateur prend la mieux payée");
  t = partie(); t.rep("non"); t.d; assert.equal(t.J(0).missions.length, 0); assert.equal(t.p.etat.quetes.length, 2);
  t = table(fort, {}).tour(0); t.quete(ave("trophee")); t.quete(ave("prime")); t.pioche(ave("lapilope")); t.si("combat", "boost"); t.si("combat", "combattre"); t.si("depouille", "oui"); assert.deepEqual(t.J(0).missions, [ave("trophee")]);
});
test("Ravitaillement : deux consommables, payé à celui qui pose le second", () => {
  let t = table({ main: [loot("soda-novacola"), loot("grenade-s-m-o-c-k"), loot("trou-dans-le-sol")] }, {}).tour(0); t.quete(ave("ravitaillement")); t.pioche(ave("beau-temps"));
  assert.equal(t.p.nomCible({ type: "consommable" }), "un consommable"); for (let n = 0; n < 5 && t.d.contexte !== "quete"; n++) t.rep(t.d.genre === "reaction" ? "passer" : "suite");
  assert.equal(t.d.contexte, "quete"); assert.equal(t.ids().filter((x) => x.startsWith("deposer:")).length, 2, "une Fourberie ne convient pas");
  t.si("quete", "deposer"); assert.equal(t.J(0).bastos, 0); t.si("quete", "deposer"); t.d; assert.equal(t.J(0).bastos, 2); assert.deepEqual(t.J(0).missions, [ave("ravitaillement")]); verifierCartes(t.p);
});
test("Une partie d'avant la 1.1 garde ses quantités et ses propres réglages", () => {
  const p = adapter(751141228, { joueurs: [], quantites: { "ave-exploration-entree": 12 } });
  assert.equal(p.quantites["ave-exploration-entree"], 12); assert.equal(p.quantites["ave-beau-temps"], 2); assert.equal(p.quantites["ave-trophee"], 0);
  assert.equal(p.quantites["ave-pneumocoq"], 5, "une carte changée seulement en 1.3 reprend aussi son ancienne quantité");
});
test("Une partie de la 1.1 ou de la 1.2 garde ses quantités, une partie neuve prend celles de l'auteur", () => {
  const p = adapter(185353517, { joueurs: [], quantites: { "loot-bastos-perdu": 6 } });
  assert.equal(p.quantites["loot-bastos-perdu"], 6); assert.equal(p.quantites["ave-trophee"], 5); assert.equal(p.quantites["ave-beau-temps"], 0); assert.equal(p.quantites["ave-exploration-entree"], 6);
  const neuve = { quantites: {} }; assert.equal(adapter(-910508862, neuve), neuve); assert.ok(!connue(-910508862));
  const de = (id) => cartes.find((c) => c.id === id).quantite;
  assert.deepEqual([de("ave-beau-temps"), de("ave-trophee"), de("ave-exploration-entree"), de("dep-bat-a-clou"), de("loot-bastos-perdu")], [5, 1, 10, 6, 6]);
});

// ------------------------------------------------------------------ Version 1.3 : pioche automatique après un changement de lieu
const passage = (...j) => new Table(j, { reglages: { piocheAuPassage: true } });
const piochees = (t) => t.p.etat.journal.slice(t.p.etat.debut.ligne).filter((l) => l.ton === "pioche").map((l) => t.p.def(l.uid).id);
test("Entrer dans un donjon fait piocher aussitôt une carte Exploration", () => {
  const t = passage({}, {}).tour(0);
  t.dessus(exp("salle-du-tresor-2")); t.pioche(ave("exploration-entree")); t.d;
  assert.equal(t.J(0).lieu, "interieur"); assert.equal(t.J(0).main.length, 2);
  verifierCartes(t.p);
});
test("Sortir d'un donjon fait piocher aussitôt une carte Aventure", () => {
  const t = passage({ lieu: "interieur" }, {}).tour(0);
  t.dessus(ave("la-gigabombe")); t.pioche(exp("par-ici-la-sortie")); t.d;
  assert.equal(t.J(0).lieu, "surface"); assert.ok(t.p.etat.quetes.some((q) => t.p.def(q.uid).id === ave("la-gigabombe")));
  verifierCartes(t.p);
});
test("Une seule pioche en plus, même si la seconde carte est encore une porte", () => {
  const t = passage({}, {}).tour(0);
  t.dessus(ave("la-gigabombe")); t.dessus(exp("par-ici-la-sortie")); t.pioche(ave("exploration-entree")); const l = piochees(t); t.d;
  assert.equal(t.J(0).lieu, "surface"); assert.equal(t.p.etat.quetes.length, 0);
  assert.equal(l.length, 1, "la seconde carte attend que la première soit lue");
});
test("Porte murée annule le passage et la pioche en plus", () => {
  const t = passage({}, { main: [loot("porte-muree")] }).tour(0);
  t.dessus(exp("salle-du-tresor-2")); t.pioche(ave("exploration-entree")); t.jouer(1, loot("porte-muree")); t.d;
  assert.equal(t.J(0).lieu, "surface"); assert.equal(t.J(0).main.length, 0);
});
test("Une Fourberie qui déplace un joueur ne le fait pas piocher", () => {
  const t = passage({ main: [loot("trou-dans-le-sol")] }, {}).tour(0), avant = t.p.etat.pioches.exploration.length;
  t.jouer(0, loot("trou-dans-le-sol")); if (t.d.contexte.startsWith("cible")) t.rep("0"); t.d;
  assert.equal(t.J(0).lieu, "interieur"); assert.equal(t.p.etat.pioches.exploration.length, avant);
});
test("Sans la règle, une ancienne partie garde un changement de lieu sans pioche", () => {
  const t = table({}, {}).tour(0);
  t.dessus(exp("salle-du-tresor-2")); t.pioche(ave("exploration-entree")); t.d;
  assert.equal(t.J(0).lieu, "interieur"); assert.equal(t.J(0).main.length, 0);
});
