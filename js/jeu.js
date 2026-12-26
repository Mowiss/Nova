// Écran de jeu : affiche la partie, recueille les choix du joueur et fait jouer l'ordinateur.
import { adresseImage, dessinerCarte, el, icone, iconesDeTitre } from "./carte.js";
import { Partie } from "./moteur/partie.js";
import { decider } from "./moteur/ia.js";
import { appliquer, controle, deciderEnCommun } from "./moteur/commun.js";
import { humeur, replique, temperament } from "./moteur/negociation.js";
import { texteJournal, minutes, objectif, reglesEssai } from "./rapport.js";
import { dessinerRegles } from "./regles.js";
import * as anim from "./animations.js";
import { enScene, impression, tombe } from "./scenes.js";
import { Table, disponible, nettoyerCode } from "./enligne.js";
import { dessinerPlaces, dessinerSalon, formulaireEnLigne } from "./salon.js";
import * as retouches from "./retouches.js";
import { adapter, connue, modifiees } from "./moteur/quantites.js";
import * as tutoriel from "./tutoriel.js";
import { COULEURS_PIONS, dessinerPlateau, etoiles, pastille } from "./plateau.js";
import { fermer as quitterFocus, ouvert as enFocus, regarder } from "./focus.js";
import { etabli } from "./etabli.js";
import { choixHeros } from "./heros.js";
import { installable, installer, preparerHorsLigne } from "./installer.js";
import { animerTrajets, dessinerPioches, DOS, places } from "./pioches.js";

const $ = (s) => document.querySelector(s);
const VERSION = "2.8";
/** Version pour les testeurs, assemblée par outils/preparer-joueurs.sh : mêmes cartes que dans l'atelier, mais sans l'atelier. */
const JOUEURS = document.documentElement.dataset.version === "joueurs";
const montrerAtelier = JOUEURS ? null : (await import("./atelier.js")).montrerAtelier;
let lienAvis = null;
/** Empreinte du catalogue pour laquelle les parties des versions 0.8 à 1.2 restent valables, une fois leurs quantités rétablies. */
const REPRISE = -910508862;
const CLE = "nova-partie", CLE_PREFS = "nova-preferences-2", CLE_DERNIER = "nova-dernier-journal", CLE_LIGNE = "nova-partie-en-ligne";
const RYTHMES = [[0, "Je lis à mon rythme (conseillé)"], [1.6, "Défilement lent"], [0.7, "Défilement rapide"]];
const NOMS_IA = ["Lavabo", "Jasper", "Marley", "Pedro", "Justin"];
const COULEURS = { heros: "#e83030", quete: "#1c9a22", rencontre: "#f26d00", environnement: "#d3a821", creature: "#a83aab", bastos: "#ffd23f", fourberie: "#30c2e9" };
const ACTIONS = ["entretien", "preparation", "quete"];
const OBJECTIFS = [["3-20", "3 missions ou 20 Bastos"], ["2-10", "2 missions ou 10 Bastos (partie courte)"]];
const DELAIS_EN_LIGNE = [[10, "10 secondes (règle officielle)"], [20, "20 secondes (conseillé)"], [40, "40 secondes"], [0, "Sans limite"]];
const LECTURE = 20; // en ligne, temps de lecture d'un résumé avant de passer à la suite, en secondes
/** Ce que fait un joueur pendant que les autres attendent. */
const OCCUPATIONS = { heros: "choisit son personnage", garderArme: "choisit son arme de départ", rendre: "complète ses cartes de départ", preparation: "s'équipe", entretien: "s'équipe", aventure: "choisit sa carte", combat: "se prépare au combat", renfort: "se prépare au combat", promesse: "cherche de l'aide", marchandage: "marchande de l'aide", aide: "décide s'il faut aider", quete: "s'occupe de ses quêtes", defausser: "défausse des cartes", enchere: "réfléchit à son enchère", achat: "réfléchit à un achat", vendre: "réfléchit à une vente", fuite: "cherche à s'échapper", repromaton: "cherche à tromper la mort" };
/** La première partie guidée ne remplace ni la partie sauvegardée, ni le journal de la dernière. */
const enTutoriel = () => Boolean(parametres?.tutoriel) && !table;
let MOI = 0; // ma place à la table : toujours la première en solo

let cartes, reglagesBase, empreinte, partie, parametres, prefs = { nom: "", ia: 3, objectif: "3-20", delai: 0, rythme: 0, delaiEnLigne: 20, animations: null, mesQuantites: true };
let jeton = 0; // change à chaque nouvelle situation : les minuteries d'une situation passée sont ignorées
let selection = [], connues = new Set(), passerJusqua = false, allerAMonTour = false, debutScene = 0;
let vu = null, reperes = []; // dernière situation affichée, et emplacement des compteurs : sert à animer ce qui change
let parole = null; // ce que vient de dire un adversaire pendant une négociation : { j, texte }
// Partie en ligne : la table partagée, le choix que je viens d'envoyer, et l'écran arrêté dans l'attente d'une décision.
let table = null, attente = null, parquee = false, horloge = null, echeance = null, enLigne = false;
let debutPartie = 0, heures = [], annulations = 0; // heure de chaque ligne du journal, en secondes depuis le début

// ------------------------------------------------------------------ Mémoire du navigateur (peut être bloquée dans une page intégrée)
const lire = (cle) => { try { return JSON.parse(localStorage.getItem(cle)); } catch { return null; } };
const ecrire = (cle, v) => { try { v === null ? localStorage.removeItem(cle) : localStorage.setItem(cle, JSON.stringify(v)); } catch { /* sans mémoire, on joue quand même */ } };
function sauver() {
  noterHeures();
  if (enTutoriel()) return;
  if (table) { if (partie.etat.vainqueur !== null) { ecrire(CLE_LIGNE, null); ecrire(CLE_DERNIER, journalComplet()); } return; }
  if (partie.etat.vainqueur === null) return ecrire(CLE, { empreinte, parametres, suite: partie.suite, debutPartie, heures, annulations });
  ecrire(CLE, null);
  ecrire(CLE_DERNIER, journalComplet());
}
/** Le moteur ignore l'heure, pour rester rejouable à l'identique : c'est l'écran qui la note. */
function noterHeures() {
  const n = partie.etat.journal.length;
  if (heures.length > n) heures.length = n;
  while (heures.length < n) heures.push(Math.max(0, Math.round(((horloge ?? Date.now()) - debutPartie) / 1000)));
}
const journalComplet = () => texteJournal({ cartes, partie, parametres, heures, debutPartie, annulations, empreinte, version: VERSION, ...retouches.titresModifies() });

// ------------------------------------------------------------------ Petits éléments
/** Le texte parle-t-il de moi ? « Jo » ne doit pas réagir à « Jojo ». */
const parleDeMoi = (texte) => new RegExp(`(?<![\\p{L}\\p{N}])${partie.nom(MOI).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u").test(texte);
const bouton = (texte, action, classe = "bouton") => { const b = el("button", classe, texte); b.type = "button"; b.onclick = action; return b; };
const chiffre = (nom, classe, valeur, titre) => { const s = el("span", classe, icone(nom), String(valeur)); s.title = titre; return s; };
const def = (u) => partie.def(u);
/** Texte d'une carte. Les caches gardées n'existent plus que dans les parties d'avant la 0.8. */
const texteDe = (u) => [def(u).texte, partie.garde(u) ? `Cache gardée : il faut ${partie.garde(u)} POWER pour la prendre.` : ""].filter(Boolean).join(" ");
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

function vignette(u, { onclick, classes = "" } = {}) {
  const d = def(u), p = partie.profil(u);
  const b = el("button", `vignette ${classes}`);
  b.type = "button";
  b.dataset.uid = u;
  b.style.setProperty("--cadre", COULEURS[d.type] ?? "#4f7ae0");
  if (d.image) { const i = el("img"); i.src = adresseImage(d.image); i.alt = ""; b.append(i); }
  else b.append(el("span", "sans-image", icone(iconesDeTitre(d)[0] ?? "objet")));
  b.append(el("span", "nom", p.nom));
  const v = p.type === "arme" || p.type === "armure" || p.type === "mod" ? partie.bonusObjet(u) : partie.effet(u, "boost")?.valeur ?? partie.effet(u, "compagnon")?.valeur ?? (["creature", "quete"].includes(d.type) ? d.power : null);
  if (v) b.append(el("span", "badge g", p.type === "trophee" || p.type === "quete" ? String(v) : `+${v}`));
  const or = partie.effet(u, "encaisser")?.valeur;
  if (p.prix || or) b.append(el("span", "badge d", or ? `+${or} B` : `${p.prix} B`));
  b.setAttribute("aria-label", `${p.nom}${v ? `, ${v} POWER` : ""}${p.prix ? `, ${p.prix} Bastos` : ""}`);
  b.onclick = onclick ?? (() => ouvrirCarte(u, b));
  return b;
}
/** Carte du personnage, y compris pendant qu'un mort attend son retour. */
const personnage = (J) => J.heros ?? J.reserve;
const imageDe = (J) => { const u = personnage(J), d = u === null ? null : def(u); return d?.image ? adresseImage(J.lieu === "interieur" ? d.imageInterieur ?? d.image : d.image) : null; };
function portrait(J) {
  const u = personnage(J), d = u === null ? null : def(u);
  if (!d?.image) return el("span", "portrait-vide", d ? d.nom.replace(/^(L'|Le |La )/, "")[0] : "?");
  const i = el("img");
  i.src = imageDe(J);
  i.alt = "";
  return i;
}
const chiffres = (J) => ({
  missions: partie.regles.missionsVictoire ? chiffre("mission", "c-missions", J.missions.length, "Missions accomplies") : null,
  bastos: chiffre("bastos", "c-bastos", J.bastos, "Bastos"), power: chiffre("eclair", "c-power", partie.power(J.id).total, "POWER"), cartes: chiffre("cartes", "c-cartes", J.main.length, "Cartes en main"),
});
const lieu = (J) => el("span", `lieu ${J.lieu}`, J.mort ? "Mort" : partie.nomLieu(J.lieu));

// ------------------------------------------------------------------ Options de la décision en cours
const mesOptions = () => { const d = partie.demande; return !attente && d && d.genre !== "pause" && d.joueurs.includes(MOI) ? d.options[MOI] : []; };
const optionsDe = (u) => (ACTIONS.includes(partie.demande?.contexte) || partie.demande?.genre === "reaction" ? mesOptions().filter((o) => o.uid === u || o.quete === u) : []);

function repondre(choix) {
  if (attente) return; // le choix précédent est encore en route
  anim.couperBannieres();
  fermerFiche();
  selection = [];
  parole = null;
  connues = new Set(partie.J(MOI).main);
  jeton++;
  if (table) return envoyer(choix, cleDecision());
  partie.repondre(MOI, choix);
  sauver();
  avancer();
}

let armesVues = new Set(); // armes que le joueur a choisi de garder en main
/** Pioche la carte du tour, après avoir rappelé une arme restée en main alors qu'il y a la place de la tenir. Le rappel ne revient pas pour la même arme. */
function piocher() {
  const d = partie.demande, J = partie.J(MOI), libres = partie.mainsMax(J) - partie.mainsPrises(J), armes = new Map();
  if (d.contexte === "entretien" && d.pour === MOI) for (const o of mesOptions()) if (o.id.startsWith("equiper:") && partie.profil(o.uid).type === "arme" && partie.profil(o.uid).mains <= libres && !armesVues.has(o.uid)) armes.set(def(o.uid).id, o);
  if (!armes.size) return repondre("suite");
  const l = [...armes.values()], quandMeme = () => { for (const o of l) armesVues.add(o.uid); repondre("suite"); };
  ouvrirFiche(el("h2", "", l.length > 1 ? "Des armes sont restées en main" : "Une arme est restée en main"), el("p", "", `Elle${l.length > 1 ? "s ne vous donnent" : " ne vous donne"} aucun POWER tant que vous ne ${l.length > 1 ? "les " : "l'"}équipez pas. Votre POWER actuel : ${partie.power(MOI).total}.`),
    el("div", "rangee", ...l.map((o) => vignette(o.uid))), el("div", "choix", ...l.map((o, i) => bouton(`Équiper « ${def(o.uid).nom} »`, () => repondre(o.id), i ? "bouton" : "bouton principal")), bouton("Piocher quand même", quandMeme)));
}

// ------------------------------------------------------------------ Table en ligne
/** Identifie la question posée : si elle change pendant l'envoi, la réponse n'a plus de sens. */
const cleDecision = () => { const d = partie.demande, E = partie.etat; return JSON.stringify([E.tour, E.journal.length, d?.contexte, d?.moment, d?.titre, (d?.options?.[MOI] ?? []).map((o) => o.id)]); };
/** Prépare un envoi. Il part dès que l'écran a rattrapé les autres, et recommence si un autre joueur a été plus rapide. */
function envoyer(contenu, cle = null) {
  if (attente) return;
  attente = { contenu, cle };
  avancer();
}
async function tenter() {
  const a = attente, n = table.lu;
  if (a.n === n) return;
  if (a.cle !== null && a.cle !== cleDecision()) { attente = null; return; }
  a.n = n;
  try { await table.envoyer(n, a.contenu, controle(partie)); } catch (e) {
    console.warn(e);
    if (attente !== a) return;
    attente = null;
    passerJusqua = false;
    if (parquee) avancer();
  }
}
/** Applique le prochain choix reçu, quel que soit son auteur. */
function consommer() {
  const e = table.entrees[table.lu++], accord = e.e === controle(partie);
  horloge = e.t;
  appliquer(partie, { j: e.j, c: e.c, hote: e.u === table.hote });
  noterHeures();
  if (e.u === table.uid) attente = null;
  return accord;
}
/** Refait toute la partie à partir des choix enregistrés. Renvoie false si elle ne se rejoue pas à l'identique. */
function reconstruire() {
  let accord = true;
  parametres = JSON.parse(table.depart.p);
  partie = new Partie({ ...parametres, cartes });
  horloge = debutPartie = table.depart.t;
  heures = [];
  annulations = 0;
  noterHeures();
  table.lu = 0;
  while (partie.demande && table.entrees[table.lu]) {
    if (partie.demande.genre === "pause") { partie.continuer(); continue; }
    if (!jouerRobot()) accord = consommer() && accord;
  }
  parole = null;
  return accord;
}
/** Fait répondre l'ordinateur si c'est à lui. */
function jouerRobot() {
  const d = partie.demande, robot = d.joueurs.find((j) => partie.J(j).ia);
  if (robot === undefined) return false;
  const choix = table ? deciderEnCommun(partie, robot, d) : enTutoriel() ? tutoriel.role(partie, robot, d) : decider(partie, robot, d);
  ecouter(robot, d, choix);
  partie.repondre(robot, choix);
  noterHeures();
  return true;
}
const absent = (j) => Boolean(table) && j !== MOI && !partie.J(j).ia && !table.present(j);
/** Confie la place d'un absent à l'ordinateur : il pourra la reprendre à son retour. */
async function confier(j) {
  if (attente) return;
  try { await table.libererPlace(j); } catch (e) { return console.warn(e); } // il vient de revenir
  envoyer({ corriger: { quoi: "ia", j, valeur: true } });
}
let rappel = 0;
function surTable(quoi) {
  if (!table) return;
  // Au salon, plusieurs nouvelles arrivent souvent ensemble : on n'affiche que la dernière situation.
  if (!table.commencee) { clearTimeout(rappel); rappel = setTimeout(() => table && !table.commencee && montrerSalon(), 40); return; }
  if (quoi === "sieges" && table.place < 0) return placePerdue();
  if (quoi === "liaison") dessinerEtat();
  if (["suite", "sieges"].includes(quoi)) { if (parquee) avancer(); return; }
  if (parquee && !attente && !partie.demande?.joueurs.includes(MOI)) dessiner(); // présence ou connexion
}
function placePerdue() {
  ouvrirFiche(el("h2", "", "L'ordinateur joue à votre place"), el("p", "", "Votre connexion s'est interrompue, et votre place a été confiée à l'ordinateur pour ne pas bloquer la partie."),
    bouton("Reprendre ma place", reprendrePlace, "bouton principal"), bouton("Quitter la table", quitterTable));
}
async function reprendrePlace() {
  fermerFiche();
  if (!(await table.prendrePlace(MOI).catch(() => false))) ouvrirFiche(el("h2", "", "Place déjà reprise"), el("p", "", "Un autre joueur a pris votre place."), bouton("Quitter la table", quitterTable, "bouton principal"));
}
/** Entre dans une partie en ligne, au salon ou directement à la table si elle a commencé. */
function entrer(t) {
  table = t;
  t.surChangement = surTable;
  if (lire(CLE_LIGNE)?.code !== t.code) ecrire(CLE_LIGNE, { code: t.code });
  history.replaceState(null, "", `?partie=${t.code}`);
  montrerSalon();
}
function montrerSalon() {
  const zone = $("#accueil");
  $("#jeu").hidden = true;
  zone.hidden = false;
  if (!table.reglages || (!table.depart && !table.joueurs[table.uid])) return quitterTable({ partir: !table.jeSuisHote, message: table.reglages ? "L'hôte vous a retiré de la partie." : "L'hôte a annulé la partie." });
  if (!table.depart) return dessinerSalon(zone, table, { choix: { objectifs: OBJECTIFS, delais: DELAIS_EN_LIGNE }, prefs, garder: () => ecrire(CLE_PREFS, prefs), lancer: lancerEnLigne, quitter: () => quitterTable({ partir: true }) });
  if (!Object.keys(table.sieges).length) return; // les places arrivent un instant après le départ
  if (table.place >= 0) return ouvrirTable();
  // De retour après une absence : sa place est reprise à l'ordinateur sans rien demander, si elle est encore libre.
  const ancienne = lire(CLE_LIGNE)?.place;
  if (ancienne !== undefined && table.sieges[`s${ancienne}`] === "libre" && !table.retour) { table.retour = true; table.prendrePlace(ancienne).then((ok) => ok || montrerSalon(), montrerSalon); return; }
  dessinerPlaces(zone, table, JSON.parse(table.depart.p).joueurs.map((x) => x.nom), { prendre: (j) => table.prendrePlace(j).catch(() => {}), quitter: () => quitterTable({ partir: true }) });
}
function lancerEnLigne() {
  const R = table.reglages, [missionsVictoire, bastosVictoire] = R.objectif.split("-").map(Number), pris = new Set(), inscrits = table.inscrits();
  const unique = (nom) => { let x = nom; for (let k = 2; pris.has(x.toLowerCase()); k++) x = `${nom} ${k}`; pris.add(x.toLowerCase()); return x; };
  const joueurs = [...inscrits.map((x) => ({ nom: unique(x.nom) })), ...NOMS_IA.slice(0, R.ordis).map((n) => ({ nom: unique(n), ia: true }))];
  return table.lancer({ ...mesPaquets(), joueurs, graine: crypto.getRandomValues(new Uint32Array(1))[0], reglages: { ...reglagesBase, missionsVictoire, bastosVictoire, delaiReaction: R.delai } }, inscrits.map((x) => x.uid));
}
function ouvrirTable() {
  table.commencee = true;
  MOI = table.place;
  ecrire(CLE_LIGNE, { code: table.code, place: MOI });
  attente = null;
  const accord = reconstruire();
  preparerEcran();
  garderEveil();
  avancer();
  if (!accord) signalerDesaccord();
}
function signalerDesaccord() {
  table.alerte = true;
  ouvrirFiche(el("h2", "", "Les écrans ne sont plus d'accord"), el("p", "", "Cette partie ne montre plus la même chose à tous les joueurs. Gardez le journal pour l'analyse, puis relancez une partie."), ...boutonsJournal(journalComplet), bouton("Fermer", fermerFiche));
}
/** `partir` : ne plus revenir (salon quitté). Sinon la place est gardée. */
async function quitterTable({ partir = false, message = "" } = {}) {
  const t = table;
  table = attente = horloge = null;
  parquee = passerJusqua = allerAMonTour = false;
  jeton++;
  MOI = 0;
  fermerFiche();
  veille?.release().catch(() => {});
  document.title = "NOVA, le jeu de cartes";
  history.replaceState(null, "", location.pathname);
  if (partir) ecrire(CLE_LIGNE, null);
  montrerAccueil({ onglet: "plusieurs", message });
  await t.quitter({ partir });
}
/** Entre deux tours, l'écran du téléphone ne doit pas s'éteindre : la connexion serait coupée. */
let veille = null;
async function garderEveil() { try { veille = await navigator.wakeLock?.request("screen"); } catch { /* refusé par le téléphone */ } }
document.addEventListener("visibilitychange", () => { if (table?.commencee && document.visibilityState === "visible") garderEveil(); });

// ------------------------------------------------------------------ Fiches
const fiche = $("#fiche");
function ouvrirFiche(...contenu) { fiche.replaceChildren(el("div", "fiche-bloc", ...contenu)); if (!fiche.open) fiche.showModal(); fiche.scrollTop = 0; }
function fermerFiche() { quitterFocus(true); if (fiche.open) fiche.close(); }
fiche.addEventListener("click", (e) => { if (e.target === fiche) fermerFiche(); });

/** Montre une carte de près. `source` : la petite carte touchée, d'où elle part et où elle revient. */
function ouvrirCarte(u, source) {
  const d = def(u), a = partie.etat.attaches[u], q = partie.etat.quetes.find((x) => x.uid === u);
  const infos = [];
  for (const x of [...(a?.pieces ?? []), ...(a?.ensemble ?? []), ...(a?.ameliorations ?? [])]) infos.push(`Avec « ${def(x).nom} »`);
  if (a?.colle !== undefined) infos.push("Fixé avec de la colle");
  if (partie.regles.missionsVictoire && d.type === "quete") infos.push(partie.estMission(u) ? "Compte comme une mission une fois accomplie" : "Ne compte pas comme une mission");
  if (q) {
    for (const x of q.depots) infos.push(`Déjà fourni : ${def(x).nom}`);
    for (const e of partie.manquants(q)) infos.push(`Il manque : ${partie.nomCible(e)}`);
    for (const x of q.objets) infos.push(`En vente : ${def(x).nom} (${def(x).prix} Bastos)`);
    if (q.victimes.length) infos.push(`Victimes : ${q.victimes.length} sur 3`);
    if (q.empilees.length) infos.push(`Bombes posées : ${q.empilees.length + 1} sur 3`);
  }
  const actions = optionsDe(u).map((o) => bouton(partie.demande.genre === "reaction" ? "Jouer cette carte" : o.label, () => repondre(o.id), `bouton${o.secondaire ? "" : " principal"}`));
  const lieuHeros = partie.etat.joueurs.find((J) => J.heros === u)?.lieu;
  regarder({ uid: u, carte: d, interieur: lieuHeros === "interieur", texte: texteDe(u), infos, actions, source: source ?? document.querySelector(`#moi [data-uid="${u}"], #tapis [data-uid="${u}"]`) });
}
function detailPower(j) {
  const { total, lignes } = partie.power(j, partie.etat.combat);
  const dl = el("dl", "classement", ...lignes.flatMap((l) => [el("dt", "", l.texte), el("dd", "", `${l.valeur > 0 ? "+" : ""}${l.valeur}`)]));
  return [el("p", "", lignes.length ? `POWER : ${total}` : "POWER : 0, aucun bonus actif."), dl];
}
const visage = (J) => ({ id: personnage(J) === null ? null : partie.etat.cartes[personnage(J)], image: imageDe(J) });
/** Tous les joueurs, avec le POWER et les cartes que les pions du plateau ne montrent pas. */
function ouvrirJoueurs() {
  const E = partie.etat;
  ouvrirFiche(el("h2", "", "Les joueurs"), el("div", "joueurs", ...E.joueurs.map((J, j) => {
    const { id, image } = visage(J), b = el("button", `ligne-joueur${E.actif === j && E.tour ? " actif" : ""}`, pastille(id, image, COULEURS_PIONS[j % COULEURS_PIONS.length]), el("strong", "", j === MOI ? `${J.nom} (vous)` : J.nom, J.missions.length ? etoiles(J.missions.length) : null, absent(j) ? el("span", "lieu", "Hors ligne") : lieu(J)), el("span", "chiffres", ...Object.values(chiffres(J)).filter(Boolean)));
    b.type = "button";
    b.onclick = () => ouvrirJoueur(j);
    return b;
  })), bouton("Fermer", fermerFiche));
}
function ouvrirJoueur(j) {
  const J = partie.J(j);
  const range = (titre, uids) => (uids.length ? el("div", "", el("h3", "", titre), el("div", "rangee", ...uids.map((u) => vignette(u)))) : null);
  const missions = J.missions.map((id) => cartes.find((c) => c.id === id).nom);
  ouvrirFiche(el("h2", "", J.nom), J.ia ? el("p", "", `En négociation : ${temperament(partie, j).nom}. ${J.nom} ${humeur(partie, j, MOI)}.`) : null, missions.length ? el("p", "", `Missions accomplies : ${missions.join(", ")}`) : null, el("p", "", `${J.bastos} Bastos, ${J.main.length} carte${J.main.length > 1 ? "s" : ""} en main, ${partie.nomLieu(J.lieu)}`), ...detailPower(j),
    range(J.mort ? "Personnage (de retour à son prochain tour)" : "Personnage", personnage(J) === null ? [] : [personnage(J)]), range("Équipement", J.equip), range("Avec lui", J.devant), bouton("Fermer", fermerFiche));
}
/** Détail d'une pioche : ce qu'il reste, et les cartes déjà défaussées, visibles par tous. */
function ouvrirPioche(pile) {
  const E = partie.etat, n = E.pioches[pile].length, l = [...E.defausses[pile]].reverse(), nom = { aventure: "Aventure", exploration: "Exploration", loot: "Loot", depart: "Départ" }[pile];
  ouvrirFiche(el("h2", "", `Pioche ${nom}`), pile === "depart" ? el("p", "", "Réservée aux personnages neufs : 5 cartes, dont exactement une arme, au début de la partie et à chaque retour.") : null, el("p", "", `${n} carte${n > 1 ? "s" : ""} à piocher. Quand elle est vide, la défausse est remélangée.`),
    el("h3", "", l.length ? `Défausse (${l.length}), de la plus récente à la plus ancienne` : "La défausse est vide"), l.length ? el("div", "detail-pioche", ...l.map((u) => vignette(u))) : null, bouton("Fermer", fermerFiche));
}
const lignesJournal = (n) => el("ol", "", ...partie.etat.journal.slice(-n).reverse().map((l) => el("li", l.ton ? `t-${l.ton}` : "", recit(l))));
function ouvrirJournal() {
  noterHeures();
  const lignes = partie.etat.journal.map((l, i) => el("li", l.ton ? `t-${l.ton}` : "", el("time", "", minutes(heures[i])), l.texte)).reverse();
  ouvrirFiche(el("h2", "", "Journal"), el("div", "fiche-journal", el("ol", "", ...lignes)), ...boutonsJournal(journalComplet), bouton("Fermer", fermerFiche));
}
async function ouvrirRegles() {
  const contenu = el("div", "fiche-regles", "Chargement…"), chapitres = el("select", "chapitres");
  chapitres.setAttribute("aria-label", "Aller au chapitre");
  chapitres.hidden = true;
  ouvrirFiche(el("h2", "", "Règles"), chapitres, contenu, bouton("Fermer", fermerFiche));
  try {
    const r = await fetch("docs/livret-regles.md");
    if (!r.ok) throw new Error(r.status);
    contenu.replaceChildren(dessinerRegles((await r.text()).replace(/^# .*\n/, "").replace(/^.*\]\([^)]*\.md\).*$/gm, "") /* titre déjà affiché, renvois vers d'autres documents inutiles ici */));
    // Le livret est long : ce menu, toujours visible, mène au chapitre voulu.
    const titres = [...contenu.querySelectorAll("h3")];
    chapitres.append(new Option("Aller au chapitre…", ""), ...titres.map((t, i) => new Option(t.textContent, i)));
    chapitres.onchange = () => { if (chapitres.value) contenu.scrollTop += titres[chapitres.value].getBoundingClientRect().top - contenu.getBoundingClientRect().top; chapitres.value = ""; };
    chapitres.hidden = false;
  } catch { contenu.textContent = "Les règles n'ont pas pu être chargées. Vérifiez la connexion, puis réessayez."; }
}
/** Sur claude.ai, l'enregistrement d'un fichier passe par la page qui héberge le jeu. */
const heberge = Boolean(globalThis.claude?.use);
const enregistreur = heberge ? globalThis.claude.use("downloads").catch(() => null) : null;
/** Télécharger ou copier le journal, pendant la partie ou une fois terminée. */
function boutonsJournal(contenu) {
  const telecharger = bouton("Télécharger le journal", async () => {
    const { texte, fichier } = contenu(), a = el("a");
    if (heberge) {
      try { await (await enregistreur).save({ filename: fichier, data: texte }); telecharger.textContent = "Journal téléchargé"; } catch { telecharger.textContent = "Téléchargement impossible ici : utilisez « Copier »"; }
      return;
    }
    a.href = URL.createObjectURL(new Blob([texte], { type: "text/plain;charset=utf-8" }));
    a.download = fichier;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  });
  const copier = bouton("Copier le journal", async () => {
    const { texte } = contenu();
    try { await navigator.clipboard.writeText(texte); copier.textContent = "Journal copié"; } catch {
      // Copie interdite par le navigateur : on affiche le texte, déjà sélectionné.
      const zone = el("textarea", "zone-copie");
      zone.value = texte;
      zone.readOnly = true;
      copier.replaceWith(zone);
      zone.select();
    }
  });
  return [telecharger, copier];
}
/** Retour d'un testeur : un questionnaire en ligne, où il peut coller le journal de sa partie. */
function boutonAvis(contenu) {
  if (!lienAvis) return null;
  return bouton("Donner mon avis", () => {
    const lien = el("a", "bouton principal", "Ouvrir le questionnaire");
    Object.assign(lien, { href: lienAvis, target: "_blank", rel: "noopener" });
    ouvrirFiche(el("h2", "", "Donner mon avis"), el("p", "", contenu ? "Copiez d'abord le journal de la partie, puis collez-le dans le questionnaire : il aide à améliorer le jeu." : "Quelques questions sur votre partie."), ...(contenu ? boutonsJournal(contenu) : []), lien, bouton("Fermer", fermerFiche));
  });
}

/** Bulle du guide : la leçon en cours, l'explication de la situation et la sortie, toujours à portée. */
function dessinerGuide() {
  const zone = $("#guide"), g = enTutoriel() && tutoriel.guide(partie), l = enTutoriel() ? tutoriel.lecon(partie) : 0, n = tutoriel.LECONS.length - 1;
  $("#jeu").classList.toggle("tutoriel", enTutoriel());
  zone.hidden = !g;
  if (!g) return zone.replaceChildren();
  const texte = el("p", "", ...g.texte.split("**").map((t, i) => (i % 2 ? el("strong", "", t) : t)));
  zone.replaceChildren(el("div", "lecon", el("span", "", l ? `Leçon ${l} sur ${n} : ${tutoriel.LECONS[l]}` : tutoriel.LECONS[0]), bouton("Quitter", quitterTutoriel, "lien")), texte);
  $(".table").scrollTop = 0; // l'explication d'abord
  // La carte à toucher peut être hors de l'écran, au bout de la main.
  const carte = $("#moi .vignette.active");
  $("#jeu").classList.toggle("main-utile", Boolean(carte));
  carte?.scrollIntoView({ block: "nearest", inline: "center" });
}
const commencerTutoriel = () => { fermerFiche(); commencer(tutoriel.preparer(cartes, prefs.nom || "Joueur", reglagesBase), []); };
function quitterTutoriel() {
  jeton++;
  fermerFiche();
  parametres = null;
  $("#jeu").classList.remove("tutoriel");
  montrerAccueil();
}
function menuTutoriel() {
  const annuler = bouton("Annuler mon dernier choix", annulerChoix);
  annuler.disabled = dernierChoix() < 0;
  ouvrirFiche(el("h2", "", "Première partie guidée"), el("p", "", `Pour gagner : ${objectif(partie.regles)}.`), annuler, bouton("Lire les règles", ouvrirRegles), boutonInstaller(), bouton("Recommencer depuis le début", commencerTutoriel), bouton("Quitter la partie guidée", quitterTutoriel), bouton("Fermer", fermerFiche));
}
/** Fin de la partie guidée : ce qu'il reste à découvrir en jouant. */
function finTutoriel() {
  const suite = ["Une vraie partie se gagne à 3 missions ou 20 Bastos, ou à 2 missions ou 10 Bastos en partie courte.", "Gardez toujours une arme équipée : sans elle, la plupart des créatures vous battent.", "Certaines quêtes vendent des objets, d'autres se terminent toutes seules après un événement : touchez une carte pour la lire.", "Aider un adversaire rapporte du Loot, mais peut aussi l'approcher de la victoire.", "Vous jouerez votre première partie avec tous les choix possibles, et un ordre de cartes tiré au hasard."];
  ouvrirFiche(el("h2", "", "Vous savez jouer !"), el("p", "", "Vous avez gagné votre première partie. Avant la suivante, retenez ceci :"), el("ul", "", ...suite.map((t) => el("li", "", t))),
    bouton("Jouer une vraie partie", quitterTutoriel, "bouton principal"), bouton("Lire les règles", ouvrirRegles), bouton("Recommencer la partie guidée", commencerTutoriel));
}

/** Bouton d'installation, absent quand le jeu est déjà installé ou ne peut pas l'être. */
const boutonInstaller = () => (installable() ? bouton("Installer l'appli", () => installer(ouvrirFiche, () => bouton("Fermer", fermerFiche)), "bouton installer") : null);
function ouvrirMenu() {
  if (enTutoriel()) return menuTutoriel();
  const rythme = el("select");
  for (const [v, t] of RYTHMES) rythme.add(new Option(t, v, false, prefs.rythme === v));
  rythme.onchange = () => { prefs.rythme = Number(rythme.value); ecrire(CLE_PREFS, prefs); };
  const mouvement = el("select");
  for (const [v, t] of [[true, "Complètes"], [false, "Réduites"]]) mouvement.add(new Option(t, v, false, anim.actif() === v));
  mouvement.onchange = () => { prefs.animations = mouvement.value === "true"; ecrire(CLE_PREFS, prefs); anim.regler(prefs.animations); };
  const regles = bouton("Lire les règles", ouvrirRegles);
  const annulable = dernierChoix() >= 0, nouvelles = Object.keys(parametres.quantites ?? {}).length;
  const annuler = bouton("Annuler mon dernier choix", annulerChoix);
  annuler.disabled = !annulable;
  if (table) ouvrirFiche(el("h2", "", "Menu"), el("p", "", `Partie en ligne, code ${table.code}.`), el("div", "corriger", el("label", "", "Résumés des tours", rythme), el("label", "", "Animations", mouvement)), el("p", "", `Pour gagner : ${objectif(partie.regles)}.`), table.place < 0 ? bouton("Reprendre ma place", reprendrePlace) : null, table.jeSuisHote ? bouton("Corriger la partie", ouvrirCorrection) : null, bouton("Journal de la partie", ouvrirJournal), regles, boutonInstaller(), bouton("Quitter la table (vous pourrez revenir)", quitterTable), bouton("Fermer", fermerFiche));
  else ouvrirFiche(el("h2", "", "Menu"), el("div", "corriger", el("label", "", "Tours des adversaires", rythme), el("label", "", "Animations", mouvement)), el("p", "", `Pour gagner : ${objectif(partie.regles)}.${reglesEssai(partie.regles) ? ` Anciennes règles à l'essai : ${reglesEssai(partie.regles)}.` : ""}`), nouvelles && !JOUEURS ? el("p", "", `Paquets réglés dans l'atelier : ${nouvelles} carte${nouvelles > 1 ? "s" : ""} modifiée${nouvelles > 1 ? "s" : ""}.`) : null, annuler, JOUEURS ? null : bouton("Corriger la partie", ouvrirCorrection), bouton("Journal de la partie", ouvrirJournal), JOUEURS ? null : bouton("Atelier des cartes", () => ouvrirAtelier(true)), boutonAvis(journalComplet), regles, boutonInstaller(),
    bouton("Quitter (la partie est gardée)", () => { fermerFiche(); jeton++; montrerAccueil(); }), bouton("Fermer", fermerFiche));
}
/** Corrections manuelles : utiles pour un cas imprévu ou pour essayer une carte précise. */
function ouvrirCorrection() {
  const qui = el("select"), carte = el("select"), J = () => Number(qui.value);
  partie.etat.joueurs.forEach((x) => !x.mort && qui.add(new Option(`${x.nom} (${x.bastos} Bastos)`, x.id)));
  for (const pile of ["loot", ...(partie.regles.paquetDepart ? ["depart"] : []), "aventure", "exploration"]) {
    const g = el("optgroup");
    g.label = { loot: "Loot", depart: "Départ", aventure: "Aventure", exploration: "Exploration" }[pile];
    const dispo = new Set([...partie.etat.pioches[pile], ...partie.etat.defausses[pile]].map((u) => partie.etat.cartes[u]));
    g.append(...cartes.filter((c) => c.pile === pile && dispo.has(c.id)).sort((a, b) => a.nom.localeCompare(b.nom, "fr")).map((c) => new Option(c.recompense && c.type === "rencontre" && c.id.match(/\d$/) ? `${c.nom} (${c.recompense.valeur})` : c.nom, c.id)));
    carte.append(g);
  }
  const corriger = (c) => { if (table) { fermerFiche(); return envoyer({ corriger: c }); } jeton++; selection = []; vu = null; partie.corriger(c); sauver(); fermerFiche(); avancer(); };
  const enMain = bouton("Mettre dans sa main", () => corriger({ quoi: "main", j: J(), carte: carte.value }));
  carte.onchange = () => { enMain.disabled = !/^(loot|dep)-/.test(carte.value); };
  ouvrirFiche(el("h2", "", "Corriger la partie"), el("p", "", "Pour régler un cas imprévu ou essayer une carte."),
    el("div", "corriger", el("label", "", "Joueur", qui), el("div", "choix", bouton("+1 Bastos", () => corriger({ quoi: "bastos", j: J(), valeur: 1 })), bouton("-1 Bastos", () => corriger({ quoi: "bastos", j: J(), valeur: -1 })), bouton("Changer de lieu", () => corriger({ quoi: "lieu", j: J() }))),
      el("label", "", "Carte", carte), el("div", "choix", enMain, bouton("Placer au-dessus de la pioche", () => corriger({ quoi: "dessus", j: J(), carte: carte.value })))), bouton("Fermer", fermerFiche));
}
const dernierChoix = () => partie.suite.findLastIndex((x) => !Array.isArray(x) || (x[0] === MOI && x[1] !== "passer" && x[1] !== "ok"));
function annulerChoix() {
  const i = dernierChoix();
  if (i < 0) return;
  jeton++;
  selection = [];
  passerJusqua = allerAMonTour = false;
  annulations++;
  vu = parole = null;
  partie = Partie.rejouer(parametres, partie.suite.slice(0, i));
  connues = new Set(partie.J(MOI).main);
  sauver();
  fermerFiche();
  avancer();
}

// ------------------------------------------------------------------ Qui agit, et pourquoi
/** Texte d'un événement. Une perte d'objet nomme la carte responsable : sans cela, on croit que l'arme s'use en tirant. */
const recit = (l) => l.texte + (l.evenement?.type === "perdu" ? ` C'est l'effet de « ${def(l.evenement.cause).nom} ».` : "");
/** Lignes du tour en cours. */
const lignesDuTour = () => partie.etat.journal.slice(partie.etat.debut?.ligne ?? 0);
/** Dernier coup joué contre ce joueur pendant le tour en cours, ou undefined. */
const coupContre = (j, types = null) => lignesDuTour().findLast((l) => l.evenement?.type === "vise" && l.evenement.j === j && l.evenement.par !== j && (!types || types.includes(def(l.uid).effets[0].type)));
/** Ces cartes obligent leur cible à décider ou à combattre pendant le tour d'un autre. */
const COUPS_DE_COMBAT = ["detournerCreature", "refilerAventure", "detteDeSang", "abandonnerAllie"];
/** L'ordinateur vient de jouer une carte contre moi : l'écran s'arrête pour la montrer. */
function coupRecent(d) {
  const l = partie.etat.journal.at(-1);
  return d?.genre === "pause" && !d.bilan && l?.evenement?.type === "vise" && l.evenement.j === MOI && l.evenement.par !== MOI && !enTutoriel() ? l : null;
}
/** Ce que le coup change pour moi, en une phrase. */
function suiteDuCoup(l) {
  const par = partie.nom(l.evenement.par), carte = partie.etat.revelee === null ? null : `« ${def(partie.etat.revelee).nom} »`;
  switch (def(l.uid).effets[0].type) {
    case "detournerCreature": return `${carte} se tourne vers vous : c'est à vous de l'affronter. Si vous gagnez, le Loot est pour vous.`;
    case "refilerAventure": return `${carte} est maintenant pour vous : vous en subissez les effets, et vous gagnez ce qu'elle rapporte.`;
    case "volerEquipement": return `${par} vous prend un objet équipé.`;
    case "tomber": return "Vous passez en Intérieur.";
    case "ejecter": return "Vous passez en Surface.";
    case "trouerSac": return "Vous perdez une carte de votre main, au hasard.";
    case "courtCircuit": return "Vos mods ne comptent plus jusqu'à la fin du tour.";
    case "detteDeSang": return `Vous devez aider ${par} dans ce combat, sans rien recevoir.`;
    case "abandonnerAllie": return `${par} s'en va et vous laisse seul face à ${carte ?? "la créature"}.`;
    case "piraterControle": return `${par} décide à votre place jusqu'à la fin du tour.`;
    case "piraterMain": return `${par} regarde votre main.`;
    case "faireSauterTour": return "Vous sauterez votre prochain tour.";
    default: return "";
  }
}
/** Rappelle pourquoi une décision me revient pendant le tour d'un autre. */
function pourquoiMoi(d) {
  const E = partie.etat;
  if (!E.tour || E.actif === MOI || d.pour !== MOI || d.genre === "reaction" || d.bilan || enTutoriel()) return null;
  const l = coupContre(MOI, COUPS_DE_COMBAT), actif = partie.nom(E.actif), t = el("p", "pourquoi");
  if (l && E.revelee !== null && ["combat", "renfort", "fuite", "paisible", "defausser", "sacrifier", undefined].includes(d.contexte)) {
    const b = el("button", "mini"), c = def(l.uid);
    b.type = "button";
    b.style.setProperty("--cadre", COULEURS.fourberie);
    if (c.image) { const i = el("img"); i.src = adresseImage(c.image); i.alt = ""; b.append(i); } else b.append(icone("objet"));
    b.setAttribute("aria-label", `Lire « ${c.nom} »`);
    b.onclick = () => ouvrirCarte(l.uid, b);
    t.append(b, el("span", "", el("strong", "", `Tour de ${actif}, mais c'est à vous. `), `${partie.nom(l.evenement.par)} a joué « ${c.nom} » contre vous.`));
  } else if (d.genre !== "pause") t.append(el("span", "", el("strong", "", `Tour de ${actif}, mais c'est à vous de répondre.`)));
  else return null;
  return t;
}
/** Avertissements utiles avant de se battre. */
function conseilsCombat(d) {
  const l = [], c = d.sujet, J = partie.J(MOI);
  if (d.contexte !== "combat" || c.exploit || c.chef !== MOI) return l;
  if (J.equip.length && partie.effet(c.uid, "dissoutPireObjet")) {
    const v = J.equip.map((u) => partie.bonusObjet(u)), pires = [...new Set(J.equip.filter((_, i) => v[i] === Math.min(...v)).map((u) => partie.profil(u).nom))];
    l.push(el("p", "conseil t-perte", `Victoire ou défaite, « ${def(c.uid).nom} » détruira ensuite ${pires.length > 1 ? "un de vos objets équipés les plus faibles" : `« ${pires[0]} », votre objet équipé le plus faible`}.`));
  }
  if (d.options[MOI].some((o) => o.id.startsWith("activer:"))) l.push(el("p", "conseil", "Tirer coûte des Bastos, mais ne vous fait pas perdre l'arme."));
  return l;
}
/** La raison d'une mort, d'après le journal : la créature et, s'il y en a un, le joueur qui l'a envoyée. */
function raisonMort(j) {
  const J = partie.etat.journal, i = J.findLastIndex((l) => l.evenement?.type === "mort" && l.evenement.j === j);
  if (i < 0) return "";
  const tour = J.slice(0, i).filter((l) => l.tour === J[i].tour), perdu = tour.findLast((l) => l.evenement?.type === "defaite" && l.evenement.j === j);
  if (!perdu) return "";
  const envoi = tour.findLast((l) => l.evenement?.type === "vise" && l.evenement.j === j && l.evenement.par !== j && COUPS_DE_COMBAT.slice(0, 2).includes(def(l.uid).effets[0].type));
  return `, battu par « ${def(perdu.uid).nom} »${envoi ? ` à cause de « ${def(envoi.uid).nom} », joué par ${envoi.evenement.par === MOI ? "vous" : partie.nom(envoi.evenement.par)}` : ""}`;
}
/** Deuxième ligne de la barre du haut : ce qu'on attend de moi, là, maintenant. */
function consigne(d) {
  const E = partie.etat, aMoi = d && (d.genre === "pause" ? d.pour === MOI : d.joueurs.includes(MOI));
  if (!d || !E.tour) return "";
  if (E.actif === MOI) return { entretien: "Équipez-vous, puis piochez", aventure: "Résolvez votre carte", quete: "Missions et objets", fin: "Fin de tour" }[E.phase] ?? "";
  if (d.bilan) return "Rien à faire : lisez, continuez";
  if (d.genre === "pause" && aMoi) return "Lisez, puis continuez";
  return aMoi ? "À vous de répondre" : coupRecent(d) ? "On vous vise" : "Son tour est en cours";
}

// ------------------------------------------------------------------ Affichage
function dessinerEtat() {
  const E = partie.etat, coupe = table && !table.liaison;
  $("#etat-tour").classList.toggle("coupure", Boolean(coupe));
  $("#etat-tour").replaceChildren(coupe ? "Connexion perdue…" : E.tour ? `Tour ${E.tour} : ${E.actif === MOI ? "à vous" : partie.nom(E.actif)}` : "Préparation", el("small", "", coupe ? "" : consigne(partie.demande)));
}
function dessiner() {
  noterHeures(); // l'heure d'un événement est celle où il apparaît à l'écran, pas celle du choix suivant
  const E = partie.etat, d = partie.demande, moi = partie.J(MOI);
  $("#jeu").classList.toggle("interieur", moi.lieu === "interieur");
  // Au choix du personnage, il n'y a encore rien à lire sur la table : l'écran ne montre que lui.
  $("#jeu").classList.toggle("choix-heros", d?.contexte === "heros" && d.genre !== "pause" && d.joueurs.includes(MOI));
  reperes = [];
  dessinerEtat();
  reperes = dessinerPlateau($("#rivaux"), { partie, moi: MOI, bandes: partie.regles.bastosVictoire, visage, compteurs: (j) => chiffres(partie.J(j)), absent, voir: ouvrirJoueur, voirTous: ouvrirJoueurs });
  const tirer = !attente && d?.contexte === "entretien" && d.pour === MOI && d.joueurs.includes(MOI);
  dessinerPioches($("#pioches"), { partie, prete: tirer ? partie.pileAventure(MOI) : null, tirer: piocher, voir: ouvrirPioche });
  dessinerTapis();
  dessinerMoi(moi);
  $("#journal").replaceChildren(el("h3", "", "Journal"), lignesJournal(60));
  dessinerScene(d);
  dessinerGuide();
  $("#jeu").classList.remove("envoi");
  if (table) document.title = `${d && d.genre !== "pause" && d.joueurs.includes(MOI) ? "À vous ! " : ""}NOVA, partie ${table.code}`;
  animer();
}
/** Compare avec la situation précédente et anime ce qui a changé. */
function animer() {
  const E = partie.etat, avant = vu;
  vu = { missions: E.joueurs.map((J) => J.missions.length), bastos: E.joueurs.map((J) => J.bastos), power: E.joueurs.map((J) => partie.power(J.id).total), main: new Set(partie.J(MOI).main), ligne: E.journal.length, tour: E.tour, numero: partie.demande?.numero, places: places(E) };
  const auCentre = $("#scene > .montree")?.getBoundingClientRect();
  vu.centre = auCentre?.width ? { x: auCentre.left + auCentre.width / 2, y: auCentre.top + auCentre.height / 2, l: auCentre.width } : null;
  if (!avant || !anim.actif()) return;
  const ici = jeton;
  animerTrajets({ avant: avant.places, apres: vu.places, partie, moi: MOI, centre: avant.centre, recevoir: (j, n, delai) => setTimeout(() => ici === jeton && anim.jaillir(reperes[j]?.cartes, n, "carte"), delai) });
  E.joueurs.forEach((J, j) => {
    const r = reperes[j];
    if (!r) return;
    const db = vu.bastos[j] - avant.bastos[j], dp = vu.power[j] - avant.power[j];
    if (db) { anim.compter(r.bastos.childNodes[1], avant.bastos[j], vu.bastos[j]); anim.jaillir(r.bastos, db, db > 0 ? "gain" : "perte"); if (j === MOI) anim.eclats(r.bastos, db > 0 ? anim.OR : anim.FEU, Math.min(60, 12 + 6 * Math.abs(db))); }
    if (r.missions && vu.missions[j] !== avant.missions[j]) { anim.compter(r.missions.childNodes[1], avant.missions[j], vu.missions[j]); anim.jaillir(r.missions, vu.missions[j] - avant.missions[j], "power"); }
    if (dp && j === MOI) { anim.compter(r.power.lastChild.firstChild, avant.power[j], vu.power[j]); anim.jaillir(r.power, dp, dp > 0 ? "power" : "perte"); }
  });
  const evts = E.journal.slice(avant.ligne).filter((l) => l.evenement).map((l) => l.evenement), pour = (type, j) => evts.find((e) => e.type === type && (j === undefined || e.j === j));
  const image = $("#scene .montree"), duel = pour("victoire", MOI) ? "vaincue" : pour("defaite", MOI) ? "gagnante" : null;
  if (partie.demande?.genre === "pause" && !partie.demande.bilan && duel && image) image.classList.add(duel);
  const morts = evts.filter((e) => e.type === "mort").map((e) => E.joueurs[e.j]), retours = E.joueurs.filter((J) => pour("retour", J.id) && !J.mort);
  let bandeaux = [];
  const banniere = (texte, ton, sous = "") => bandeaux.push({ texte, ton, sous });
  if (pour("explosion")) { banniere("Boum !", "perte", "Tous ceux qui sont en Surface sont touchés"); anim.secouer($("#jeu"), 12); anim.eclats([innerWidth / 2, innerHeight / 2], anim.FEU, 90, 2); }
  else if (morts.length) { if (pour("mort", MOI)) anim.secouer($("#jeu"), 9); }
  else if (pour("quete", MOI)) { banniere("Mission !", "gain", partie.regles.missionsVictoire ? `${partie.J(MOI).missions.length} sur ${partie.regles.missionsVictoire}` : "Accomplie"); anim.eclats([innerWidth / 2, innerHeight / 2], anim.OR, 60, 1.5); }
  else if (pour("quete")) banniere("Mission", "info", `${partie.nom(pour("quete").j)} en a accompli une`);
  else if (pour("sauve", MOI)) banniere("Sauvé !", "info", "Vous trompez la mort");
  else if (pour("victoire", MOI)) { banniere("Victoire", "gain"); anim.eclats(image ?? [innerWidth / 2, innerHeight / 3], anim.OR, 40, 1.2); }
  else if (pour("defaite", MOI)) { banniere("Défaite", "perte"); anim.secouer(image ?? $("#scene")); }
  else if (pour("gardee", MOI)) { banniere("Trop gardée", "perte", "Il fallait plus de POWER"); anim.secouer(image ?? $("#scene")); }
  else if (pour("lieu", MOI)) banniere(partie.nomLieu(partie.J(MOI).lieu), "info", partie.J(MOI).lieu === "interieur" ? "Vous entrez en exploration" : "Vous retrouvez l'air libre");
  const avantScenes = morts.length || retours.length ? bandeaux.splice(0) : [];
  if (E.actif === MOI && E.tour !== avant.tour && E.vainqueur === null) banniere("À vous !", "info", `Tour ${E.tour}`);
  if (!morts.length && !retours.length) return anim.bannieres(bandeaux);
  jouerScenes(morts, retours, avantScenes, () => ici === jeton && anim.bannieres(bandeaux));
}
const enumerer = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} et ${l.at(-1)}` : l[0]);
/** Les missions accomplies survivent au personnage : on le rappelle au joueur. */
const acquises = () => { const n = partie.J(MOI).missions.length; return !partie.regles.missionsVictoire || !n ? "" : n > 1 ? `. Vos ${n} missions restent acquises.` : ". Votre mission reste acquise."; };
/** La tombe des morts, puis l'imprimante de ceux qui reviennent, et enfin les bandeaux habituels. */
async function jouerScenes(morts, retours, avant, apres) {
  // Un personnage mort puis revenu entre deux affichages n'est plus à pleurer.
  const partis = morts.filter((J) => !retours.includes(J)), qui = (l) => enumerer([...new Set(l)].map((J) => (J.id === MOI ? "vous" : J.nom)));
  const scenes = [];
  if (partis.length) scenes.push(() => tombe({ image: imageDe(partis.find((J) => J.id === MOI) ?? partis[0]), sous: partis.length === 1 ? (partis[0].id === MOI ? `Votre personnage est mort${raisonMort(MOI)}${acquises()}` : `${partis[0].nom} est mort${raisonMort(partis[0].id)}`) : `Morts : ${qui(partis)}` }));
  if (retours.length) scenes.push(() => impression({ cartes: retours.slice(0, 3).map((J) => dessinerCarte(def(personnage(J)))), sous: retours.length > 1 ? `Reviennent en jeu : ${qui(retours)}` : `${retours[0].id === MOI ? "Vous revenez" : `${retours[0].nom} revient`} en jeu : ${def(personnage(retours[0])).nom}${retours[0].id === MOI ? acquises() : ""}` }));
  if (avant.length) { anim.bannieres(avant); await attendre(1200); }
  await Promise.all(scenes.map((jouer) => jouer()));
  apres();
}
function dessinerTapis() {
  const E = partie.etat, l = [];
  if (E.environnement !== null) l.push(E.environnement);
  l.push(...E.quetes.map((q) => q.uid));
  $("#tapis").replaceChildren(...(l.length ? [el("h3", "", `Sur la table (${E.quetes.length} quête${E.quetes.length > 1 ? "s" : ""})`), el("div", "rangee", ...l.map((u) => {
    const v = vignette(u, { classes: optionsDe(u).length ? "active" : "" });
    if (partie.regles.missionsVictoire && partie.estMission(u)) { const b = el("span", "badge m", icone("mission")); b.title = "Compte comme une mission"; v.append(b); }
    return v;
  }))] : []));
}
/**
 * Les cartes tenues en main : en éventail entre le pouce et les doigts.
 * Une ou deux cartes tiennent dans la main humaine ; à partir de trois, la main robot vient soutenir l'autre côté.
 */
const DEUX_MAINS = 3;
let mainsAvant = 0;
function eventail(vignettes) {
  const n = vignettes.length, mains = n >= DEUX_MAINS ? 2 : 1, zone = el("div", `eventail${mains === 1 ? " une-main" : ""}`), milieu = (n - 1) / 2;
  const main = (nom, devant) => { const i = el("img", `${nom} ${devant ? "devant" : "derriere"}`); Object.assign(i, { src: `images/${nom}${devant ? "-pouce" : ""}.webp`, alt: "", draggable: false }); return i; };
  const noms = ["main-humaine", "main-robot"];
  if (mainsAvant && mainsAvant !== mains) zone.classList.add(mains === 2 ? "robot-arrive" : "robot-part");
  mainsAvant = mains;
  zone.style.setProperty("--n", n);
  vignettes.forEach((v, i) => { v.style.setProperty("--k", i - milieu); v.style.setProperty("--t", milieu ? (i - milieu) / milieu : 0); v.style.setProperty("--z", i + 1); });
  zone.append(...noms.map((x) => main(x, false)), ...vignettes, ...noms.map((x) => main(x, true)));
  // Le doigt glisse sur l'éventail : la carte survolée se lève, la relâcher l'ouvre.
  let levee = null, depart = null;
  const lever = (v) => { if (v === levee) return; levee?.classList.remove("levee"); levee = v; v?.classList.add("levee"); };
  // Zone de chaque carte selon sa bande visible, et non la carte levée qui recouvre ses voisines.
  const sous = (x) => { const g = zone.getBoundingClientRect().left; return vignettes.findLast((v) => x >= g + v.offsetLeft) ?? vignettes[0]; };
  zone.onpointerdown = (e) => { const v = e.target.closest(".vignette"); if (!v || e.button) return; depart = v; lever(v); };
  zone.onpointermove = (e) => { if (depart ? e.buttons : e.pointerType === "mouse" && e.target.closest(".vignette")) lever(sous(e.clientX)); };
  zone.onpointerup = (e) => {
    if (!depart) return;
    const v = levee, haut = zone.getBoundingClientRect().top;
    depart = null;
    if (e.pointerType !== "mouse") lever(null);
    if (e.clientY > haut - 60) v?.click(); // relâcher plus haut que la main : on renonce
  };
  zone.onpointercancel = zone.onpointerleave = () => { depart = null; lever(null); };
  // Le clic du navigateur ferait double emploi ; celui du clavier (sans position) passe.
  zone.addEventListener("click", (e) => { if (e.isTrusted && e.detail) { e.stopPropagation(); e.preventDefault(); } }, true);
  return zone;
}
function dessinerMoi(J) {
  const zone = $("#moi"), total = partie.power(MOI).total, power = el("button", "ecran-power", el("span", "", "POWER :"), el("b", "", String(total)));
  zone.className = `moi${partie.etat.actif === MOI && partie.etat.tour ? " actif" : ""}`;
  power.type = "button";
  power.setAttribute("aria-label", `POWER ${total}, voir le détail`);
  power.onclick = () => ouvrirFiche(el("h2", "", "Mon POWER"), ...detailPower(MOI), bouton("Fermer", fermerFiche));
  // Missions, Bastos et lieu se lisent sur le plateau.
  reperes[MOI] = { ...reperes[MOI], power: power };
  let rang = 0;
  const arrivee = (v, u) => { if (vu && !vu.main.has(u) && J.main.includes(u)) { v.classList.add("arrive"); v.style.setProperty("--i", rang++); } return v; };
  // Pendant une défausse, toucher une carte de la main la choisit, comme dans la liste ; les autres repères de couleur s'effacent.
  const d = partie.demande, jeter = d?.contexte === "defausser" && d.joueurs.includes(MOI) && d.pour === MOI && plusieurs(d) ? d : null;
  const reglage = (u) => {
    if (jeter && jeter.options[MOI].some((o) => o.uid === u)) return { classes: selection.includes(String(u)) ? "choisie" : "", onclick: () => basculer(String(u)) };
    if (jeter && J.main.includes(u)) return { classes: "bloquee" };
    return { classes: `${optionsDe(u).length ? "active" : ""} ${!jeter && connues.size && !connues.has(u) && J.main.includes(u) ? "nouvelle" : ""}` };
  };
  /** Où un objet se rattache au corps. */
  const place = (u) => { const p = partie.profil(u), e = def(u).emplacement; return J.devant.includes(u) ? "autre" : p.type === "arme" || p.mains ? "arme" : ["tete", "torse", "pieds", "sac", "mod"].includes(e) ? e : p.type; };
  const objets = [...J.equip, ...J.devant].map((u) => ({ uid: u, quoi: place(u), mains: partie.profil(u).mains, carte: arrivee(vignette(u, reglage(u)), u) }));
  zone.replaceChildren(etabli({ objets, power, voir: () => ouvrirJoueur(MOI) }),
    el("div", "zone-main", J.main.length ? eventail(J.main.map((u) => arrivee(vignette(u, reglage(u)), u))) : (mainsAvant = 0, el("p", "rien", "Aucune carte en main"))));
}

function recitReaction(d) {
  const c = d.sujet, nom = (j) => (j === MOI ? "vous" : partie.nom(j));
  if (d.moment === "fourberie") return `${partie.nom(c.par)} joue « ${def(c.uid).nom} »${c.visee !== c.par ? ` contre ${nom(c.visee)}` : ""}.`;
  if (d.moment === "combat") return `${partie.participants(c).map((j) => (j === MOI ? "Vous" : partie.nom(j))).join(" et ")} : ${partie.powerEquipe(c)} POWER contre ${partie.powerAdverse(c)} pour « ${def(c.uid).nom} ».`;
  if (d.moment === "butin") return `Butin : ${c.gains.map((g) => `${partie.nom(g.j)} ${g.uids.length} Loot`).join(", ")}.`;
  if (d.moment === "heritage") return `${partie.nom(c.mort)} est mort : son héritage va être partagé.`;
  return `${c.cible === MOI ? "Vous faites" : `${partie.nom(c.cible)} fait`} face à « ${def(c.uid).nom} ».`;
}
/** Réplique d'un adversaire pendant une négociation. */
function bulle() {
  const b = el("p", "parole", portrait(partie.J(parole.j)), el("span", "", el("strong", "", `${partie.nom(parole.j)} : `), `« ${parole.texte} »`));
  b.setAttribute("role", "status");
  return b;
}
/** Un adversaire négocie avec le joueur : sa phrase accompagne sa décision. */
function ecouter(j, d, choix) {
  const avec = d.contexte === "aide" ? d.sujet.chef : ["promesse", "marchandage"].includes(d.contexte) ? d.sujet.k : null;
  if (avec === MOI) parole = { j, texte: replique(partie, j, d, choix) };
}
let dernierDuel = null;
function duel(s) {
  const gagne = s.total >= s.besoin, max = Math.max(s.total, s.besoin, 1), cle = `${partie.etat.tour}:${s.uid}`, avant = dernierDuel?.cle === cle ? dernierDuel : null;
  dernierDuel = { cle, total: s.total, besoin: s.besoin };
  const cote = (n, ancien, classe) => { const f = el("strong", `${classe}${ancien !== undefined && ancien !== n ? " hausse" : ""}`, String(n)); if (ancien !== undefined) setTimeout(() => anim.compter(f.firstChild, ancien, n), 0); return f; };
  const jauge = (n, ancien = 0) => { const i = el("i", "jauge"); i.style.setProperty("--v", Math.max(0, n) / max); i.style.setProperty("--avant", Math.min(1, Math.max(0, ancien) / max)); return i; };
  const qui = s.exploit ? partie.nom(s.chef) : partie.participants(s).map((j) => partie.nom(j)).join(" et ");
  const enjeu = s.exploit ? "POWER nécessaire" : `${partie.lootCreature(s)} Loot à gagner`;
  const bloc = el("div", `duel${avant ? "" : " entree"}`, el("div", "", cote(s.total, avant?.total, gagne ? "gagne" : "perd"), jauge(s.total, avant?.total), el("span", "", qui)), anim.lettrage("VS", "gain", "b"), el("div", "", cote(s.besoin, avant?.besoin, ""), jauge(s.besoin, avant?.besoin), el("span", "", enjeu)));
  bloc.querySelector(".arcade").classList.add("vs");
  bloc.setAttribute("role", "img");
  bloc.setAttribute("aria-label", `${qui} : ${s.total} POWER, contre ${s.besoin}. ${enjeu}.`);
  return bloc;
}
function dessinerScene(d) {
  const E = partie.etat, scene = $("#scene"), bas = el("div", "suite-scene"), haut = el("div");
  const aMoi = d && (d.genre === "pause" ? d.pour === MOI : d.joueurs.includes(MOI));
  let montre = E.revelee ?? E.combat?.uid ?? null;
  if (d?.sujet?.uid !== undefined && !E.combat && d.genre !== "reaction") montre = d.sujet.uid;
  if (d?.moment === "fourberie") montre = d.sujet.uid;
  if (aMoi && d.contexte === "combat" && d.sujet.exploit) montre = d.sujet.uid;
  const recents = E.journal.slice(Math.max(debutScene, E.journal.length - 4));
  const evenements = () => el("ul", "evenements", ...recents.map((l) => el("li", l.ton ? `t-${l.ton}` : "", recit(l))));
  const coup = coupRecent(d);
  if (coup) montre = coup.uid;

  if (!d) haut.append(el("h2", "", "Partie terminée"), evenements());
  else if (d.bilan) {
    const lignes = E.journal.slice(E.debut.ligne).filter((l) => l.ton !== "tour");
    montre = lignes.find((l) => l.ton === "pioche")?.uid ?? null;
    haut.append(el("h2", "", d.titre));
    bas.append(deroule(lignes), ecarts() ?? "", el("div", "choix", Object.assign(bouton(suivant(), () => { jeton++; terminerBilan(); avancer(); }, "bouton principal"), { id: "continuer" }), enTutoriel() || suivant() === "Passer à mon tour" ? null : bouton("Aller à mon tour", () => { jeton++; allerAMonTour = true; terminerBilan(); avancer(); })));
  } else if (coup) {
    haut.append(el("h2", "", `${partie.nom(coup.evenement.par)} vous vise !`), el("p", "", `${partie.nom(coup.evenement.par)} joue « ${def(coup.uid).nom} » contre vous.`));
    bas.append(el("p", "effet-coup", suiteDuCoup(coup)), el("div", "choix", bouton("Continuer", () => { jeton++; anim.couperBannieres(); partie.continuer(); avancer(); }, "bouton principal")));
  } else if (d.genre === "pause") {
    haut.append(pourquoiMoi(d) ?? "", el("h2", "", d.titre || partie.nom(d.pour)));
    bas.append(evenements(), el("div", "choix", bouton("Continuer", () => { jeton++; anim.couperBannieres(); partie.continuer(); avancer(); }, "bouton principal")));
  } else if (!aMoi) montre = sceneSpectateur(d, haut, bas) ?? montre;
  else if (d.genre === "reaction") {
    haut.append(el("h2", "", d.titre), el("p", "", recitReaction(d)));
    // Mêmes cartes que celles entourées dans la main : on peut les jouer ici ou les toucher pour les lire.
    const jouer = d.options[MOI].filter((o) => o.uid !== undefined).map((o) => bouton(`Jouer « ${def(o.uid).nom} »`, () => repondre(o.id)));
    const passer = d.options[MOI].some((o) => o.id === "passer") ? bouton("Laisser faire", () => repondre("passer"), "bouton principal") : null; // le guide peut écarter ce choix
    if (passer) passer.id = "passer";
    if (recents.length) { const l = evenements(); l.classList.add("si-place"); bas.append(l); }
    bas.append(el("div", "choix", ...jouer, passer, E.actif !== MOI ? bouton("Laisser faire jusqu'à mon tour", () => { if (attente) return; passerJusqua = true; repondre("passer"); }) : null));
  } else {
    if (d.pour !== MOI) haut.append(el("p", "t-fourberie", `Vous décidez pour ${partie.nom(d.pour)}.`));
    haut.append(pourquoiMoi(d) ?? "", el("h2", "", d.titre));
    if (d.texte) haut.append(el("p", d.contexte === "aventure" ? "si-place" : "", d.texte));
    if (parole) haut.append(bulle());
    if (d.contexte === "entretien" && recents.length) bas.append(evenements());
    if (d.contexte === "combat" || d.contexte === "renfort") bas.append(duel(d.sujet), ...conseilsCombat(d));
    else if (E.combat && ["aide", "promesse", "marchandage"].includes(d.contexte)) {
      const c = E.combat, k = d.contexte === "aide" ? MOI : d.sujet.k, n = partie.power(k).total;
      bas.append(duel({ ...c, total: partie.powerEquipe(c), besoin: partie.powerAdverse(c) }), el("p", "", k === MOI ? `Votre aide apporterait ${n} POWER.${partie.regles.defaiteDefausse ? ` En cas de défaite, vous devrez ${partie.enjeuDefaite(MOI, c)}.` : ""}` : `${partie.nom(k)} apporterait ${n} POWER.${partie.J(k).ia ? ` Caractère ${temperament(partie, k).nom}, ${humeur(partie, k, MOI)}.` : ""}`));
    }
    if (d.montre) bas.append(el("div", "rangee", ...d.montre.map((u) => vignette(u))));
    const toutes = d.options[MOI], enCartes = !ACTIONS.includes(d.contexte) && !["combat", "renfort", "achat", "fuite"].includes(d.contexte);
    if (enCartes && toutes.some((o) => o.uid !== undefined)) bas.append(d.contexte === "heros" ? choixHeros(toutes, { def, choisir: repondre, lire: ouvrirCarte }) : dejaVisibles(d) ? el("p", "consigne", `Touchez ${d.min === d.max ? `${d.min} carte${d.min > 1 ? "s" : ""}` : "des cartes"} à défausser, dans votre main ou sur la table.`) : grilleCartes(toutes.filter((o) => o.uid !== undefined), d), indefaussables(d) ?? "");
    const boutons = toutes.filter((o) => (ACTIONS.includes(d.contexte) ? o.principal || o.enVue || o.quete !== undefined : !enCartes || o.uid === undefined));
    const rang = (o) => (o.mission ? -1 : o.principal ? 0 : o.danger ? 2 : 1); // une mission à portée passe toujours en premier
    const l = [...boutons].sort((a, b) => rang(a) - rang(b)).map((o) => { const b = bouton(o.enVue ? `Jouer « ${def(o.uid).nom} » : ${o.label[0].toLowerCase()}${o.label.slice(1)}` : o.label, () => (o.id === "suite" ? piocher() : repondre(o.id)), `bouton${o.principal || boutons.length === 1 ? " principal" : ""}${o.danger ? " danger" : ""}${o.mission ? " mission" : ""}`); if (o.mission) b.prepend(icone("mission"), " "); return b; });
    if (d.max > 1 || d.min !== 1) {
      const v = bouton(`Valider (${selection.length} sur ${d.min === d.max ? d.min : d.max})`, () => repondre(selection), "bouton principal");
      v.disabled = selection.length < d.min || selection.length > d.max;
      l.push(v);
    }
    if (l.length) bas.append(el("div", "choix", ...l));
  }
  scene.classList.toggle("bilan", Boolean(d?.bilan));
  scene.classList.toggle("reaction", d?.genre === "reaction");
  const imprevu = Boolean(coup || haut.querySelector(".pourquoi"));
  scene.classList.toggle("imprevu", imprevu);
  if (imprevu && d.numero !== vu?.numero) $(".table").scrollTop = 0; // l'explication doit se voir en premier
  scene.classList.toggle("sans-carte", montre === null || d?.contexte === "heros");
  const carte = montre === null || d?.contexte === "heros" ? null : el("button", "montree", dessinerCarte(def(montre)));
  if (carte) { carte.type = "button"; carte.setAttribute("aria-label", `Agrandir « ${def(montre).nom} ». ${texteDe(montre)}`); carte.onclick = () => ouvrirCarte(montre, carte); carte.dataset.uid = montre; if (scene.dataset.montre !== String(montre)) retournable(carte, def(montre)); }
  scene.classList.toggle("neuve", Boolean(d) && d.numero !== vu?.numero);
  // La carte dit déjà son nom et son texte : à côté, on ne garde que ce qu'elle ne dit pas.
  const titre = haut.querySelector("h2");
  titre?.classList.add("titre-scene");
  if (carte && titre && titre.textContent === el("h2", "", def(montre).nom).textContent) titre.classList.add("deja-lu");
  const nombre = bas.querySelectorAll(".bouton").length, aCote = Boolean(carte) && nombre <= (haut.querySelector(".parole") ? 2 : 3) && !bas.querySelector(".choix-cartes");
  scene.classList.toggle("a-cote", aCote);
  // Beaucoup de boutons : ils passent sous la carte, et le duel remplit la place libre à côté d'elle.
  if (carte && !aCote && bas.querySelector(".duel")) haut.append(bas.querySelector(".duel"));
  scene.dataset.montre = String(montre);
  scene.replaceChildren(...[carte, haut, bas].filter(Boolean));
  const recit_ = scene.querySelector(".evenements");
  if (recit_) recit_.scrollTop = recit_.scrollHeight; // le plus récent d'abord sous les yeux
}
/** En ligne, pendant qu'un autre joueur décide : la carte en jeu, ce qui s'est passé depuis le début du tour et qui l'on attend. */
function sceneSpectateur(d, haut, bas) {
  const E = partie.etat, lignes = E.journal.slice(E.debut?.ligne ?? 0).filter((l) => l.ton !== "tour"), hors = d.joueurs.filter(absent), qui = d.pour ?? d.joueurs[0];
  const carte = E.revelee ?? E.combat?.uid ?? lignes.findLast((l) => l.ton === "pioche")?.uid ?? null;
  haut.append(el("h2", "", !E.tour ? "Préparation" : E.actif === MOI ? "Votre tour" : `Tour de ${partie.nom(E.actif)}`));
  // Pendant les réactions, on ne nomme pas ceux qui hésitent : cela révélerait qu'ils ont une carte à jouer.
  haut.append(el("p", "attente-joueur", d.genre === "reaction" ? "Les autres joueurs peuvent réagir…" : `${partie.nom(qui)} ${OCCUPATIONS[d.contexte] ?? "réfléchit"}…`));
  if (hors.length) bas.append(el("div", "hors-ligne-avis", el("p", "", `${hors.map((j) => partie.nom(j)).join(" et ")} : connexion perdue.`), ...hors.map((j) => bouton(`Confier ${partie.nom(j)} à l'ordinateur`, () => confier(j)))));
  if (E.combat && !E.combat.exploit) bas.append(duel({ ...E.combat, total: partie.powerEquipe(E.combat), besoin: partie.powerAdverse(E.combat) }));
  if (lignes.length) bas.append(deroule(lignes));
  return carte;
}
/** Ajoute un dos de carte : l'animation la fait arriver face cachée, puis la retourne. */
function retournable(carte, d) {
  const logo = el("img");
  Object.assign(logo, { src: "images/logo-nova-dos.webp", alt: "" });
  carte.append(el("span", "dos", logo));
  carte.style.setProperty("--cadre", DOS[d.pile] ?? "#4f7ae0"); // le dos indique le paquet, pas le type de la carte
  carte.classList.add("retourne");
}
/** Récit d'un tour, dans l'ordre, avec l'image de chaque carte : la toucher permet de la lire. */
function deroule(lignes) {
  return el("ol", "deroule", ...lignes.map((l, i) => {
    const d = l.uid === null ? null : def(l.uid), li = el("li", `${l.ton ? `t-${l.ton}` : ""}${parleDeMoi(l.texte) ? " me-concerne" : ""}`);
    if (d) {
      const b = el("button", "mini");
      b.type = "button";
      b.style.setProperty("--cadre", COULEURS[d.type] ?? "#4f7ae0");
      if (d.image) { const i = el("img"); i.src = adresseImage(d.image); i.alt = ""; b.append(i); } else b.append(icone(iconesDeTitre(d)[0] ?? "objet"));
      b.setAttribute("aria-label", `Lire « ${d.nom} »`);
      b.onclick = () => ouvrirCarte(l.uid, b);
      li.append(b);
    }
    li.append(el("span", "", recit(l)));
    li.style.setProperty("--i", Math.min(i, 10));
    return li;
  }));
}
/** Ce que le tour a changé pour chaque joueur. */
function ecarts() {
  const { joueurs } = partie.etat.debut, lignes = [];
  joueurs.forEach((avant, j) => {
    const J = partie.J(j), apres = { missions: J.missions.length, bastos: J.bastos, power: partie.power(j).total, cartes: J.main.length };
    const l = [["missions", "mission", "Missions accomplies"], ["bastos", "bastos", "Bastos"], ["power", "eclair", "POWER"], ["cartes", "cartes", "Cartes en main"]].filter(([k]) => avant[k] !== apres[k]).map(([k, i, titre]) => chiffre(i, `c-${k}`, `${avant[k]} → ${apres[k]}`, titre));
    if (l.length) lignes.push(el("li", j === MOI ? "me-concerne" : "", el("strong", "", J.nom), ...l));
  });
  return lignes.length ? el("ul", "ecarts", ...lignes) : null;
}
/** Cartes à choisir : toucher l'image pour la lire, le bouton pour décider. */
const plusieurs = (d) => d.max > 1 || d.min !== 1;
/** Ajoute ou retire une carte du choix en cours. */
function basculer(id) {
  selection = selection.includes(id) ? selection.filter((x) => x !== id) : [...selection, id];
  dessinerScene(partie.demande);
  dessinerMoi(partie.J(MOI));
}
/** Cartes de la main impossibles à défausser : on l'explique au lieu de les faire disparaître sans un mot. */
function indefaussables(d) {
  const noms = d.contexte === "defausser" ? partie.J(d.pour).main.filter((u) => !partie.defaussable(u)).map((u) => def(u).nom) : [];
  if (!noms.length) return null;
  const l = [...new Set(noms)].map((n) => { const k = noms.filter((x) => x === n).length; return `${k > 1 ? `${k} ` : ""}« ${n} »`; }).join(" et ");
  return el("p", "note", `${l} : impossible à défausser, ${noms.length > 1 ? "ces cartes restent" : "cette carte reste"} en main.`);
}
/** Toutes les cartes à choisir sont déjà sous les yeux du joueur : inutile de les montrer une seconde fois. */
const dejaVisibles = (d) => d.contexte === "defausser" && d.pour === MOI && plusieurs(d) && d.options[MOI].every((o) => { const J = partie.J(MOI); return o.uid === undefined || J.main.includes(o.uid) || J.equip.includes(o.uid) || J.devant.includes(o.uid); });
function grilleCartes(options, d) {
  const multiple = plusieurs(d), aventure = d.contexte === "aventure", grand = aventure;
  return el("ul", `choix-cartes${grand ? " grandes" : ""}${aventure ? " duo" : ""}`, ...options.map((o, i) => {
    const pris = selection.includes(o.id);
    const choisir = () => {
      if (aventure) $("#scene").dataset.montre = o.uid; // déjà vue : inutile de la retourner une seconde fois
      if (!multiple) return repondre(o.id);
      basculer(o.id);
    };
    let image;
    if (grand) { image = el("button", "montree", dessinerCarte(def(o.uid))); image.type = "button"; image.setAttribute("aria-label", `Lire « ${o.label} »`); image.onclick = () => ouvrirCarte(o.uid, image); image.style.cssText = "padding:0;border:0;background:none;cursor:zoom-in"; if (aventure && d.numero !== vu?.numero) retournable(image, def(o.uid)); }
    else image = vignette(o.uid, { classes: pris ? "choisie" : "" });
    const b = bouton(pris ? "Retirer" : aventure ? "Garder" : "Choisir", choisir, "petit");
    b.setAttribute("aria-label", `${b.textContent} : ${o.label}`);
    const li = el("li", "", image, o.detail || o.label !== partie.profil(o.uid).nom ? el("span", "", o.detail ?? o.label) : null, b);
    li.style.setProperty("--i", i);
    if (aventure) {
      // À côté de la carte : ce qu'elle rapporte et le POWER demandé, sinon son texte.
      const a = partie.apercu(d.pour, o.uid), r = def(o.uid).recompense, unite = r && (a || (Number.isInteger(r.valeur) && !partie.effet(o.uid, "vendreA"))) ? { bastos: "Bastos", loot: "Loot" }[r.unite] : null;
      const plus = partie.effet(o.uid, "gagnerBastos") ? partie.somme(partie.J(d.pour), "bonusBastosTrouves") : 0;
      li.classList.add("ligne");
      image.after(...[el("strong", "", o.label), unite ? el("p", "gain-possible", `À gagner : ${plus ? r.valeur + plus : r.valeur} ${unite}`) : null, a ? el("p", `apercu ${a.total >= a.besoin ? "assez" : "trop-peu"}`, `${a.besoin} POWER demandé${a.besoin > 1 ? "s" : ""}, ${d.pour === MOI ? "vous en avez" : "le joueur en a"} ${a.total}`) : el("p", "apercu", def(o.uid).texte)].filter(Boolean));
      li.querySelector(".apercu").onclick = () => ouvrirCarte(o.uid);
    }
    return li;
  }));
}

// ------------------------------------------------------------------ Déroulement
/** Affiche la situation, puis fait jouer l'ordinateur (et, en ligne, les choix reçus) jusqu'à la prochaine décision. */
async function avancer() {
  const ici = ++jeton, perime = () => ici !== jeton;
  parquee = false;
  for (;;) {
    if (enTutoriel()) tutoriel.limiter(partie);
    const d = partie.demande;
    if (!d) {
      dessiner();
      sauver();
      const gagnant = partie.J(partie.etat.vainqueur);
      const motif = partie.etat.motifVictoire;
      await anim.finale(gagnant.id === MOI, gagnant.id === MOI ? `Vous ${motif.replace("atteint", "atteignez").replace("accomplit", "accomplissez")}` : `${gagnant.nom} ${motif}`);
      return perime() ? undefined : montrerFin();
    }
    const monTour = partie.etat.actif === MOI && partie.etat.tour > 0;
    if (monTour) passerJusqua = allerAMonTour = false;
    if (d.bilan) {
      if (d.pour !== MOI && !allerAMonTour) {
        dessiner();
        if ((!prefs.rythme || enTutoriel()) && !table) return; // le joueur lit à son rythme
        // En ligne, les autres attendent : le résumé finit par s'effacer.
        for (let s = prefs.rythme ? 0 : LECTURE; s > 0; s--) { const b = $("#continuer"); if (b) b.textContent = `${suivant()} (${s})`; await attendre(1000); if (perime()) return; }
        if (prefs.rythme) await attendre((2 + 0.9 * (partie.etat.journal.length - partie.etat.debut.ligne)) * 1000 * prefs.rythme);
        while ((fiche.open || enFocus() || enScene()) && !perime()) await attendre(200);
        if (perime()) return;
      }
      terminerBilan();
      continue;
    }
    if (d.genre === "pause") {
      const coup = coupRecent(d); // même en passant les tours, on montre un coup qui oblige à jouer
      if (d.pour === MOI || monTour || (coup && (!(passerJusqua || allerAMonTour) || COUPS_DE_COMBAT.includes(def(coup.uid).effets[0].type)))) return dessiner();
      partie.continuer(); // le résumé du tour montrera cet événement
      continue;
    }
    if (jouerRobot()) { sauver(); continue; }
    if (table) {
      if (table.entrees[table.lu]) {
        if (!consommer() && !table.alerte) {
          // Cet écran ne montre plus la même partie que les autres : on la refait depuis le début.
          selection = []; vu = null;
          if (!reconstruire()) signalerDesaccord();
        }
        if (partie.demande?.contexte !== "defausser") selection = [];
        continue;
      }
      parquee = true;
      const aMoi = d.joueurs.includes(MOI);
      if (!attente && table.place === MOI && partie.J(MOI).ia) attente = { contenu: { corriger: { quoi: "ia", j: MOI, valeur: false, nom: prefs.nom } }, cle: null };
      if (aMoi && passerJusqua && d.genre === "reaction" && !attente) attente = { contenu: "passer", cle: cleDecision() };
      if (attente) tenter();
      if (attente) return $("#jeu").classList.add("envoi"); // la réponse arrive en général en une fraction de seconde
      dessiner();
      if (aMoi && d.genre === "reaction" && d.duree) decompte(d.duree, perime);
      return;
    }
    if (d.genre === "reaction" && passerJusqua) { partie.repondre(MOI, "passer"); continue; }
    dessiner();
    if (d.genre === "reaction" && d.duree) decompte(d.duree, perime);
    return;
  }
}
/** Libellé du bouton qui ferme le résumé d'un tour. */
const suivant = () => { const E = partie.etat, J = partie.J(MOI), n = E.joueurs.length; return (E.actif + 1) % n === MOI && !J.sauts ? "Passer à mon tour" : "Tour suivant"; };
function terminerBilan() {
  if (!allerAMonTour || partie.demande.pour === MOI) debutScene = partie.etat.journal.length;
  partie.continuer();
}
async function decompte(duree, perime) {
  // En ligne, le compte à rebours continue si un autre joueur laisse faire entre-temps.
  const cle = table && cleDecision();
  if (!cle || echeance?.cle !== cle) echeance = { cle, reste: duree * 10, fin: Date.now() + duree * 1000 };
  for (let reste; (reste = table ? (echeance.fin - Date.now()) / 100 : echeance.reste--) > 0; ) {
    const b = $("#passer");
    if (b) b.textContent = `Laisser faire (${Math.ceil(reste / 10)})`;
    await attendre(100);
    while (!table && (fiche.open || enFocus() || enScene()) && !perime()) await attendre(100); // en solo, le temps s'arrête pendant la lecture d'une carte
    if (perime()) return;
  }
  repondre("passer");
}

function montrerFin() {
  if (enTutoriel()) return finTutoriel();
  const E = partie.etat, l = [...E.joueurs].sort((a, b) => (b.id === E.vainqueur) - (a.id === E.vainqueur) || partie.avance(b.id) - partie.avance(a.id));
  ouvrirFiche(el("h2", "", E.vainqueur === MOI ? "Vous avez gagné !" : `${partie.nom(E.vainqueur)} gagne la partie`), el("p", "", `Partie terminée au tour ${E.tour}, après ${minutes(heures.at(-1))} minutes. Le dernier tour :`), deroule(E.journal.slice(E.debut.ligne).filter((x) => x.ton !== "tour").slice(-6)),
    el("dl", "classement", ...l.flatMap((J) => [el("dt", "", J.nom), el("dd", "", `${J.missions.length} mission${J.missions.length > 1 ? "s" : ""}, ${J.bastos} Bastos`)])),
    bouton("Nouvelle partie", () => { fermerFiche(); table ? quitterTable() : montrerAccueil(); }, "bouton principal"), boutonAvis(journalComplet), ...boutonsJournal(journalComplet), bouton("Revoir la table", fermerFiche));
}

// ------------------------------------------------------------------ Atelier des cartes
/** Quantités à transmettre à une nouvelle partie. Une partie commencée garde les siennes. */
const mesPaquets = () => { const q = retouches.lireQuantites(); return (JOUEURS || prefs.mesQuantites) && Object.keys(q).length ? { quantites: q } : {}; };
let fermerAtelier = null, arreterAtelier = null;
function ouvrirAtelier(enPartie = false) {
  const zone = $("#atelier"), cache = enPartie ? $("#jeu") : $("#accueil");
  fermerFiche();
  jeton++; // la partie attend
  anim.vider();
  cache.hidden = true;
  zone.hidden = false;
  document.title = "Atelier des cartes NOVA";
  fermerAtelier = () => {
    fermerAtelier = null;
    arreterAtelier?.();
    fermerFiche();
    zone.hidden = true;
    zone.replaceChildren();
    document.title = "NOVA, le jeu de cartes";
    if (!enPartie) return montrerAccueil();
    cache.hidden = false;
    avancer();
  };
  // Le bouton « retour » du téléphone referme l'atelier au lieu de quitter le jeu.
  if (!heberge) history.pushState({ atelier: true }, "");
  arreterAtelier = montrerAtelier(zone, { cartes, fermer: () => (heberge ? fermerAtelier?.() : history.back()), retour: enPartie ? "Revenir à la partie" : "Retour" });
  scrollTo({ top: 0 });
}
addEventListener("popstate", () => fermerAtelier?.());

// ------------------------------------------------------------------ Accueil
/** Paramètres de l'accueil : chaque réglage est gardé dès qu'il change. */
function ouvrirParametres(change = () => {}) {
  const garder = () => { ecrire(CLE_PREFS, prefs); change(); };
  const champ = (titre, nom, choix, lireValeur = Number) => {
    const c = el("select");
    for (const [v, t] of choix) c.add(new Option(t, v, false, prefs[nom] === v));
    c.onchange = () => { prefs[nom] = lireValeur(c.value); garder(); };
    return el("label", "", titre, c);
  };
  const nom = el("input"), mouvement = el("select"), n = modifiees(cartes, retouches.lireQuantites()).length, dernier = lire(CLE_DERNIER);
  Object.assign(nom, { value: prefs.nom, maxLength: 16, placeholder: "Votre pseudo", autocomplete: "nickname" });
  nom.oninput = () => { prefs.nom = nom.value.trim(); garder(); };
  for (const [v, t] of [[true, "Complètes"], [false, "Réduites"]]) mouvement.add(new Option(t, v, false, anim.actif() === v));
  mouvement.onchange = () => { prefs.animations = mouvement.value === "true"; anim.regler(prefs.animations); garder(); };
  let paquets = null;
  if (n && !JOUEURS) {
    const c = el("input");
    Object.assign(c, { type: "checkbox", checked: prefs.mesQuantites });
    c.onchange = () => { prefs.mesQuantites = c.checked; garder(); };
    paquets = el("label", "case", c, el("span", "", "Jouer avec les quantités de l'atelier", el("small", "", `Nombre d'exemplaires changé pour ${n} carte${n > 1 ? "s" : ""}.`)));
  }
  ouvrirFiche(...[el("h2", "", "Paramètres"), el("div", "parametres", bouton("Lire les règles", ouvrirRegles), boutonInstaller()),
    el("div", "nouvelle", el("label", "", "Pseudo", nom), champ("Adversaires", "ia", [1, 2, 3, 4, 5].map((k) => [k, `${k} adversaire${k > 1 ? "s" : ""}`])), champ("Pour gagner", "objectif", OBJECTIFS, String), champ("Tours des adversaires", "rythme", RYTHMES),
      champ("Temps pour réagir", "delai", [[0, "Sans limite (conseillé en solo)"], [20, "20 secondes"], [10, "10 secondes (règle officielle)"]]), el("label", "", "Animations", mouvement), paquets),
    dernier && el("div", "nouvelle", el("p", "", `Journal de votre dernière partie terminée (${dernier.date})`), ...boutonsJournal(() => dernier)),
    el("p", "note", `NOVA, version ${VERSION}`), bouton("Fermer", fermerFiche)].filter(Boolean));
}
function montrerAccueil({ onglet = "seul", code = "", message = "" } = {}) {
  $("#jeu").hidden = true;
  const zone = $("#accueil"), sauvee = lire(CLE);
  zone.hidden = false;
  const logo = el("img");
  Object.assign(logo, { src: "images/logo-nova.webp", alt: "NOVA", width: 1200, height: 659, className: "logo" });
  const titre = el("h1", "", logo);
  const invite = el("p", "invite", "INSÉREZ UN BASTOS");
  invite.setAttribute("aria-hidden", "true");
  anim.vider();
  vu = null;
  const memoire = lire(CLE_LIGNE)?.code, auSalon = (o = {}) => ({ prefs, garder: () => ecrire(CLE_PREFS, prefs), version: VERSION, empreinte, lire, ecrire, entrer, ...o });
  const lancer = bouton("Jouer", async () => {
    lancer.disabled = true;
    await retouches.attendrePret(3000); // les cartes partagées arrivent en général en moins d'une seconde
    const [missionsVictoire, bastosVictoire] = prefs.objectif.split("-").map(Number);
    const joueurs = [{ nom: prefs.nom || "Joueur" }, ...NOMS_IA.filter((n) => n !== prefs.nom).slice(0, prefs.ia).map((n) => ({ nom: n, ia: true }))];
    commencer({ ...mesPaquets(), joueurs, graine: crypto.getRandomValues(new Uint32Array(1))[0], reglages: { ...reglagesBase, missionsVictoire, bastosVictoire, delaiReaction: prefs.delai } }, []);
  }, "bouton principal jouer");
  // Ce que « Jouer » va lancer ; le toucher ouvre les paramètres.
  const resume = bouton("", () => ouvrirParametres(majResume), "lien resume-partie");
  const majResume = () => { resume.textContent = `${prefs.ia} adversaire${prefs.ia > 1 ? "s" : ""}, ${OBJECTIFS.find(([v]) => v === prefs.objectif)?.[1] ?? ""}`; };
  majResume();
  const engrenage = el("button", "petit engrenage", icone("engrenage"));
  engrenage.type = "button";
  engrenage.setAttribute("aria-label", "Paramètres");
  engrenage.onclick = () => ouvrirParametres(majResume);
  let reprise = null;
  if (sauvee && (sauvee.empreinte === empreinte || (empreinte === REPRISE && connue(sauvee.empreinte)))) reprise = el("div", "reprise", el("p", "", `Une partie de ${sauvee.parametres.joueurs.length} joueurs est en cours.`), bouton("Reprendre la partie", () => commencer(adapter(sauvee.empreinte, sauvee.parametres), sauvee.suite, sauvee), "bouton principal"));
  else if (sauvee) reprise = el("div", "reprise", el("p", "", "Les cartes ont changé depuis votre dernière partie : elle ne peut pas être reprise."));
  const plusieurs_ = enLigne && onglet === "plusieurs";
  const onglets = el("div", "onglets", ...[["seul", "Jouer seul"], ["plusieurs", "À plusieurs"]].map(([o, t]) => { const b = bouton(t, () => montrerAccueil({ onglet: o }), ""); b.setAttribute("aria-pressed", String(o === (plusieurs_ ? "plusieurs" : "seul"))); return b; }));
  const guidee = bouton("Première partie guidée", async () => {
    guidee.disabled = true;
    await retouches.attendrePret(3000);
    commencerTutoriel();
  });
  const decouvrir = el("div", "decouvrir", guidee, JOUEURS ? null : bouton("Atelier des cartes", () => ouvrirAtelier()));
  let contenu = [reprise, el("div", "depart", lancer, resume)];
  if (plusieurs_) {
    const retour = memoire && !code ? el("div", "reprise", el("p", "", `Vous avez une partie en ligne, code ${memoire}.`), bouton("Revenir à la table", (e) => revenir(memoire, e.target), "bouton principal")) : null;
    contenu = [message ? el("p", "message", message) : null, retour, formulaireEnLigne(auSalon({ code }))];
  }
  // Dans une petite fenêtre d'un autre site, on propose de jouer en grand.
  const enGrand = JOUEURS && self !== top ? el("a", "bouton en-grand", "Jouer en plein écran") : null;
  if (enGrand) Object.assign(enGrand, { href: location.href, target: "_blank", rel: "noopener" });
  zone.replaceChildren(...[engrenage, titre, invite, enGrand, enLigne ? onglets : null, ...contenu, decouvrir, boutonAvis(null)].filter(Boolean));
}
/** Retour direct dans une partie en ligne déjà rejointe depuis cet appareil. */
async function revenir(code, b = null) {
  if (b) b.disabled = true;
  try { entrer(await Table.rejoindre(code, { nom: prefs.nom || "Joueur", version: VERSION, empreinte })); } catch (e) {
    console.warn(e);
    if (/permission|network|fetch|disconnect/i.test(`${e.code} ${e.message}`)) return montrerAccueil({ onglet: "plusieurs", message: "Connexion impossible pour l'instant. Vérifiez votre réseau, puis réessayez." });
    ecrire(CLE_LIGNE, null);
    montrerAccueil({ onglet: "plusieurs", message: e.message });
  }
}
function commencer(p, suite, memoire = {}) {
  table = attente = horloge = null;
  MOI = 0;
  parametres = p;
  try { partie = Partie.rejouer({ ...p, cartes }, suite); parametres = { ...p }; } catch (e) { console.error(e); ecrire(CLE, null); return montrerAccueil(); }
  Object.defineProperty(parametres, "cartes", { value: cartes, enumerable: false }); // utile au rejeu, inutile dans la sauvegarde
  debutPartie = memoire.debutPartie ?? Date.now();
  armesVues = new Set();
  heures = memoire.heures ?? [];
  annulations = memoire.annulations ?? 0;
  preparerEcran();
  avancer();
}
function preparerEcran() {
  connues = new Set(partie.J(MOI).main);
  selection = [];
  passerJusqua = allerAMonTour = false;
  debutScene = Math.max(0, partie.etat.journal.length - 4);
  vu = parole = null;
  dernierDuel = null;
  $("#accueil").hidden = true;
  $("#jeu").hidden = false;
  anim.rideau();
}

// À la souris, une rangée trop longue se fait glisser, ou défiler avec la molette (au doigt, le téléphone s'en charge).
let glisse = null;
const depasse = (r) => r && r.scrollWidth > r.clientWidth + 2;
document.addEventListener("pointerdown", (e) => { const r = e.pointerType === "mouse" && e.button === 0 && e.target.closest?.(".rangee, .rivaux"); glisse = depasse(r) ? { r, x: e.clientX, depart: r.scrollLeft, bouge: false } : null; });
document.addEventListener("pointermove", (e) => {
  if (!glisse || !e.buttons) return;
  if (Math.abs(e.clientX - glisse.x) > 6) glisse.bouge = true;
  if (glisse.bouge) glisse.r.scrollLeft = glisse.depart - (e.clientX - glisse.x);
});
document.addEventListener("click", (e) => { if (glisse?.bouge) { e.stopPropagation(); e.preventDefault(); } glisse = null; }, true);
document.addEventListener("dragstart", (e) => { if (e.target.closest?.(".rangee, .rivaux, .eventail")) e.preventDefault(); });
document.addEventListener("wheel", (e) => {
  const r = e.target.closest?.(".moi .rangee, .rivaux");
  if (!depasse(r) || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
  r.scrollLeft += e.deltaY * (e.deltaMode ? 24 : 1);
  e.preventDefault();
}, { passive: false });

$("#ouvrir-menu").append(icone("engrenage"));
$("#ouvrir-menu").onclick = ouvrirMenu;
$("#ouvrir-journal").append(icone("journal"));
$("#ouvrir-journal").onclick = ouvrirJournal;
try {
  const [c, r] = await Promise.all(["cartes", "reglages"].map(async (f) => { const x = await fetch(`donnees/${f}.json`, { cache: "no-cache" }); if (!x.ok) throw new Error(`${f} : ${x.status}`); return x.text(); }));
  cartes = JSON.parse(c).cartes;
  reglagesBase = JSON.parse(r);
  empreinte = retouches.empreinteDe(cartes);
  const { nom = "", ia = 3 } = lire("nova-preferences") ?? {}; // réglages de la version 0.2
  prefs = { ...prefs, nom, ia, ...lire(CLE_PREFS) };
  anim.regler(prefs.animations);
  if (JOUEURS) { const x = await fetch("donnees/version-joueurs.json", { cache: "no-cache" }).then((y) => (y.ok ? y.json() : {})).catch(() => ({})); retouches.demarrer(cartes, x.atelier ?? {}); lienAvis = /^https:\/\/(docs\.google\.com\/forms|forms\.gle)\//.test(x.lienAvis ?? "") ? x.lienAvis : null; } else retouches.demarrer(cartes);
  preparerHorsLigne(cartes);
  enLigne = await disponible();
  const invitation = nettoyerCode(new URLSearchParams(location.search).get("partie"));
  if (enLigne && invitation && lire(CLE_LIGNE)?.code === invitation) { montrerAccueil({ onglet: "plusieurs", code: invitation }); revenir(invitation); }
  else montrerAccueil(invitation.length === 5 ? { onglet: "plusieurs", code: invitation } : {});
} catch (e) {
  console.error(e);
  $("#accueil").replaceChildren(el("p", "", "Le jeu n'a pas pu être chargé. Vérifiez la connexion, puis rechargez la page."));
}
