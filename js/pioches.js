// Les pioches posées sur la table, et le trajet des cartes entre pioches, joueurs, centre de la table et défausses.
import { adresseImage, el } from "./carte.js";
import * as anim from "./animations.js";

export const DOS = { aventure: "#d8660a", exploration: "#7b3fc4", loot: "#3f66d0", depart: "#12a594" };
const NOMS = { aventure: "Aventure", exploration: "Exploration", loot: "Loot", depart: "Départ" };
const RATIO = 840 / 1360; // largeur d'une carte pour une hauteur de 1
const VOL = 420, ECART = 80; // durée d'un trajet et décalage entre deux cartes, en millisecondes

const s = (n) => (n > 1 ? "s" : "");
export function dosDeCarte(pile, classe = "dos-pile") {
  const logo = el("img"), d = el("span", classe, logo);
  Object.assign(logo, { src: "images/logo-nova-dos.webp", alt: "" });
  d.style.setProperty("--cadre", DOS[pile] ?? "#4f7ae0");
  return d;
}

/** Endroit où se trouve chaque carte de la partie. */
export function places(E) {
  const ou = new Array(E.cartes.length).fill("centre"), poser = (l, x) => { for (const u of l) ou[u] = x; };
  for (const [p, l] of Object.entries(E.pioches)) poser(l, `pioche:${p}`);
  for (const [p, l] of Object.entries(E.defausses)) poser(l, `defausse:${p}`);
  for (const q of E.quetes) poser([q.uid, ...q.depots, ...q.objets, ...q.victimes, ...q.empilees], "tapis");
  if (E.environnement !== null) ou[E.environnement] = "tapis";
  for (const J of E.joueurs) { poser([...J.main, ...J.equip, ...J.devant], `joueur:${J.id}`); const h = J.heros ?? J.reserve; if (h !== null) ou[h] = "personnage"; }
  for (const [u, a] of Object.entries(E.attaches)) poser([...(a.pieces ?? []), ...(a.ensemble ?? []), ...(a.ameliorations ?? []), ...(a.colle !== undefined ? [a.colle] : [])], ou[u]);
  return ou;
}

/**
 * @param {HTMLElement} zone
 * @param {object} o
 * @param {object} o.partie
 * @param {string|null} o.prete  Pioche dans laquelle le joueur peut tirer maintenant
 * @param {() => void} o.tirer
 * @param {(pile: string) => void} o.voir  Ouvre le détail d'une pioche et de sa défausse
 */
export function dessinerPioches(zone, { partie, prete, tirer, voir }) {
  const E = partie.etat;
  // Une partie commencée avant la version 1.0 n'a pas de paquet de départ.
  zone.replaceChildren(...Object.keys(NOMS).filter((pile) => pile !== "depart" || partie.regles.paquetDepart).map((pile) => {
    const n = E.pioches[pile].length, l = E.defausses[pile], dessus = l.length ? partie.def(l.at(-1)) : null, aMoi = prete === pile;
    const reste = el("b", "reste", String(n)), pioche = el("button", "pioche", dosDeCarte(pile), reste), rebut = el("button", "rebut");
    pioche.type = rebut.type = "button";
    pioche.dataset.pioche = rebut.dataset.rebut = pile;
    pioche.style.setProperty("--epais", n ? Math.min(4, Math.ceil(n / 25)) : 0);
    pioche.setAttribute("aria-label", aMoi ? `Piocher une carte ${NOMS[pile]}` : `Pioche ${NOMS[pile]} : ${n} carte${s(n)}. Voir le détail`);
    pioche.onclick = aMoi ? tirer : () => voir(pile);
    if (dessus?.image) { const i = el("img"); Object.assign(i, { src: adresseImage(dessus.image), alt: "" }); rebut.append(i); }
    if (l.length) rebut.append(el("b", "", String(l.length)));
    rebut.setAttribute("aria-label", `Défausse ${NOMS[pile]} : ${l.length} carte${s(l.length)}${dessus ? `, dernière : ${dessus.nom}` : ""}. Voir le détail`);
    rebut.onclick = () => voir(pile);
    return el("div", `paquet${aMoi ? " prete" : ""}${n ? "" : " epuisee"}`, el("strong", "", NOMS[pile]), pioche, rebut);
  }));
}

/** Rectangle d'un endroit de la table, réduit à la taille d'une carte. */
function rectangle(lieu, { moi, centre }) {
  const [quoi, x] = lieu.split(":");
  if (quoi === "centre") return centre;
  const cible = { pioche: `#pioches [data-pioche="${x}"]`, defausse: `#pioches [data-rebut="${x}"]`, tapis: "#tapis .rangee", joueur: Number(x) === moi ? "#moi .zone-main" : `#rivaux [data-j="${x}"]` }[quoi];
  const r = cible && document.querySelector(cible)?.getBoundingClientRect();
  if (!r?.width) return null;
  if (quoi === "tapis" && r.top > document.querySelector(".table").getBoundingClientRect().bottom - 20) return null; // plus bas que la partie visible
  const l = quoi === "joueur" || quoi === "tapis" ? Math.min(46, r.height * RATIO) : r.width;
  // Un adversaire sorti de l'écran reste une destination : la carte file vers le bord.
  const dans = (v, max) => Math.min(max - 12, Math.max(12, v));
  return { x: dans(r.left + r.width / 2, innerWidth), y: dans(r.top + r.height / 2, innerHeight), l };
}
const cadre = (n) => { const r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, l: Math.min(r.width, r.height * RATIO) }; };

/**
 * Compare la place de chaque carte avant et après une action, et fait voyager celles qui ont bougé.
 * @param {object} o
 * @param {string[]} o.avant
 * @param {string[]} o.apres
 * @param {object} o.partie
 * @param {number} o.moi  Ma place à la table
 * @param {object|null} o.centre  Emplacement de la dernière carte montrée au centre
 * @param {(j: number, n: number) => void} o.recevoir  Un adversaire vient de recevoir n cartes d'une pioche
 */
export function animerTrajets({ avant, apres, partie, moi, centre, recevoir }) {
  anim.arreterVols();
  if (!anim.actif() || avant.length !== apres.length) return;
  const montree = document.querySelector("#scene > .montree.retourne"), uid = montree ? Number(montree.dataset.uid) : null, contexte = { moi, centre };
  let depart = 0;
  if (montree && avant[uid] !== "centre") {
    // La carte du tour part de sa pioche (ou du joueur qui la joue), arrive au centre, puis se retourne.
    const de = rectangle(avant[uid], contexte), vers = cadre(montree);
    if (de && vers.l) {
      anim.voler(de, vers, { noeud: dosDeCarte(partie.def(uid).pile, "vol"), duree: VOL });
      montree.classList.add("vole");
      montree.style.setProperty("--vol", `${VOL}ms`);
      depart = 260;
    }
  }
  const groupes = new Map();
  apres.forEach((ou, u) => {
    const d = avant[u];
    if (ou === d || u === uid) return;
    const [de] = d.split(":"), [vers] = ou.split(":");
    const utile = vers === "joueur" ? de !== "personnage" : vers === "defausse" ? ["joueur", "centre", "tapis"].includes(de) : vers === "tapis" && ["centre", "joueur"].includes(de);
    if (utile) groupes.set(`${d}>${ou}`, [...(groupes.get(`${d}>${ou}`) ?? []), u]);
  });
  // D'abord ce qui sort des pioches, puis les échanges, puis les défausses.
  const rang = (c) => (c.startsWith("pioche") ? 0 : c.includes(">defausse") ? 2 : 1), parGroupe = groupes.size > 4 ? 3 : 5;
  let k = 0;
  for (const [cle, uids] of [...groupes].sort(([a], [b]) => rang(a) - rang(b))) {
    const [d, ou] = cle.split(">"), de = rectangle(d, contexte), [quoi, x] = ou.split(":"), aMoi = quoi === "joueur" && Number(x) === moi;
    if (!de) continue;
    const debut = depart + k * ECART;
    for (const u of uids.slice(0, parGroupe)) {
      if (k >= 18) break;
      const place = aMoi ? document.querySelector(`#moi [data-uid="${u}"]`) : null, vers = place ? cadre(place) : rectangle(ou, contexte);
      if (!vers) continue;
      if (place) { const main = place.closest(".rangee, .eventail").getBoundingClientRect(); vers.x = Math.min(main.right - 10, Math.max(main.left + 10, vers.x)); }
      const delai = depart + k++ * ECART, carte = partie.def(u);
      let noeud = dosDeCarte(carte.pile, "vol");
      if (quoi !== "joueur") { noeud = el("span", "vol face", carte.image ? el("img") : el("b", "", carte.nom)); if (carte.image) Object.assign(noeud.firstChild, { src: adresseImage(carte.image), alt: "" }); }
      anim.voler(de, vers, { noeud, delai, duree: VOL });
      if (place) { place.classList.add("arrive", "vole"); place.style.setProperty("--vol", `${delai + VOL - 60}ms`); }
    }
    if (quoi === "joueur" && !aMoi && d.startsWith("pioche")) recevoir(Number(x), uids.length, debut + VOL);
  }
  for (const pile of Object.keys(NOMS)) {
    const p = document.querySelector(`#pioches [data-pioche="${pile}"]`), sorties = apres.filter((ou, u) => avant[u] === `pioche:${pile}` && ou !== avant[u]).length, retours = apres.filter((ou, u) => ou === `pioche:${pile}` && avant[u] === `defausse:${pile}`).length;
    if (!p) continue;
    if (retours > 2) p.classList.add("melange");
    else if (sorties) p.classList.add("tiree");
    if (sorties || retours) anim.compter(p.querySelector(".reste").firstChild, avant.filter((ou) => ou === `pioche:${pile}`).length, apres.filter((ou) => ou === `pioche:${pile}`).length);
  }
}
