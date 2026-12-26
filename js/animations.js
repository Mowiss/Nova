// Animations dans l'esprit des bornes d'arcade des années 2000. Elles accompagnent le jeu sans jamais bloquer un clic,
// et disparaissent si le joueur (ou son appareil) demande des mouvements réduits.
import { el } from "./carte.js";

const calme = matchMedia("(prefers-reduced-motion: reduce)");
let choix = null; // null : on suit le réglage de l'appareil
export const actif = () => choix ?? !calme.matches;
export function regler(valeur) { choix = valeur; document.documentElement.classList.toggle("anime", actif()); }

const calque = el("div", "effets");
calque.setAttribute("aria-hidden", "true");
document.body.append(calque);

/** Lettrage d'arcade : une lettre par élément, pour les faire tomber l'une après l'autre. */
export function lettrage(texte, ton = "gain", balise = "div") {
  let i = 0;
  return el(balise, `arcade a-${ton}`, ...texte.split(" ").map((mot) => {
    const m = el("span", "mot", ...[...mot].map((c) => { const l = el("span", "lettre", c); l.style.setProperty("--i", i++); return l; }));
    return m;
  }));
}

// ------------------------------------------------------------------ Bannières
let file = [], enCours = null;
/** Bandeaux qui traversent l'écran, l'un après l'autre. Une nouvelle situation remplace aussitôt la précédente. */
export function bannieres(liste) {
  if (!actif() || !liste.length) return;
  enCours?.remove();
  file = [...liste];
  suivante();
}
function suivante() {
  const x = file.shift();
  if (!x) { enCours = null; return; }
  const b = (enCours = el("div", `banniere a-${x.ton}`, el("i", "bande"), lettrage(x.texte, x.ton), x.sous ? el("p", "", x.sous) : null));
  calque.append(b);
  setTimeout(() => { if (enCours !== b) return; b.remove(); suivante(); }, 1150);
}
/** Le joueur a déjà agi : les bandeaux ne doivent plus cacher la table. */
export function couperBannieres() { file = []; enCours?.remove(); enCours = null; }
let surVidage = () => {};
/** Les scènes se servent du même calque : elles doivent savoir quand il est vidé. */
export const quandVide = (f) => { surVidage = f; };
export function vider() { surVidage(); file = []; calque.replaceChildren(); enCours = null; grains = []; }

// ------------------------------------------------------------------ Chiffres et secousses
/** Fait défiler un nombre jusqu'à sa nouvelle valeur. `noeud` est un nœud de texte. */
export function compter(noeud, de, a, duree = 450) {
  if (!actif() || !noeud || de === a) return;
  const debut = performance.now();
  noeud.data = String(de);
  const pas = (t) => {
    if (!noeud.isConnected) return;
    const x = Math.min(1, (t - debut) / duree);
    noeud.data = String(Math.round(de + (a - de) * x));
    if (x < 1) requestAnimationFrame(pas);
  };
  requestAnimationFrame(pas);
}
const milieu = (cible) => { const r = cible.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; };
/** « +3 » qui s'échappe d'un compteur. */
export function jaillir(cible, valeur, ton) {
  if (!actif() || !cible?.isConnected || !valeur) return;
  const [x, y] = milieu(cible), n = el("b", `jaillir j-${ton}`, `${valeur > 0 ? "+" : ""}${valeur}`);
  n.style.left = `${x}px`;
  n.style.top = `${y}px`;
  calque.append(n);
  setTimeout(() => n.remove(), 950);
}
export function secouer(cible, force = 7) {
  if (!actif() || !cible) return;
  const d = (x, y) => ({ transform: `translate(${x * force}px, ${y * force}px)` });
  cible.animate([d(0, 0), d(-1, 0.4), d(0.9, -0.5), d(-0.6, 0.3), d(0.4, -0.2), d(0, 0)], { duration: 300, easing: "steps(6, end)" });
}

// ------------------------------------------------------------------ Cartes en vol
/** Fait voyager un élément d'un point à un autre ({ x, y } : centre, l : largeur), en cloche. */
export function voler(de, vers, { noeud, delai = 0, duree = 400 }) {
  if (!actif()) return;
  noeud.style.width = `${vers.l}px`;
  calque.append(noeud);
  const h = noeud.offsetHeight, pos = (p, tour, haut = 0) => ({ opacity: 1, transform: `translate(${p.x - vers.l / 2}px, ${p.y - h / 2 - haut}px) scale(${p.l / vers.l}) rotate(${tour}deg)` });
  const milieu_ = { x: (de.x + vers.x) / 2, y: (de.y + vers.y) / 2, l: (de.l + vers.l) / 2 };
  const a = noeud.animate([pos(de, 0), pos(milieu_, vers.x < de.x ? -9 : 9, 26), pos(vers, 0)], { duration: duree, delay: delai, easing: "cubic-bezier(.35, 0, .3, 1)" });
  a.onfinish = () => noeud.remove();
}
export function arreterVols() { for (const v of calque.querySelectorAll(".vol")) v.remove(); }

// ------------------------------------------------------------------ Éclats de pixels
const PAS = 3; // un gros pixel couvre 3 pixels de l'écran
let grains = [], toile = null, tourne = false;
export const OR = ["#fff3b0", "#ffd23f", "#ff9f1c", "#34d399"], FEU = ["#ffffff", "#ff9d9d", "#e83030", "#7a1020"], GLACE = ["#ffffff", "#67d9f5", "#30c2e9"];
export function eclats(cible, couleurs = OR, nombre = 26, force = 1) {
  if (!actif() || !cible) return;
  const [x, y, largeur] = Array.isArray(cible) ? [...cible, 0] : milieu(cible);
  for (let i = 0; i < nombre; i++) {
    const a = Math.random() * Math.PI * 2, v = (1 + Math.random() * 3.2) * force;
    grains.push({ x: (x + (Math.random() - 0.5) * largeur * 0.5) / PAS, y: y / PAS, vx: Math.cos(a) * v * 0.6, vy: Math.sin(a) * v * 0.6 - 1.1 * force, t: 1 + Math.floor(Math.random() * 3), vie: 28 + Math.random() * 26, c: couleurs[i % couleurs.length] });
  }
  if (!tourne) { tourne = true; requestAnimationFrame(peindre); }
}
let dernier = 0;
function peindre(t) {
  if (t - dernier < 15) return requestAnimationFrame(peindre); // même vitesse sur un écran à 120 images par seconde
  dernier = t;
  toile ??= el("canvas", "eclats");
  if (!toile.isConnected) calque.append(toile);
  const l = Math.ceil(innerWidth / PAS), h = Math.ceil(innerHeight / PAS);
  if (toile.width !== l || toile.height !== h) { toile.width = l; toile.height = h; }
  const g = toile.getContext("2d");
  g.clearRect(0, 0, l, h);
  grains = grains.filter((p) => p.vie-- > 0 && p.y < h);
  for (const p of grains) {
    p.x += p.vx; p.y += p.vy; p.vy += 0.09;
    if (p.vie < 12 && Math.floor(p.vie) % 4 < 2) continue; // clignote avant de disparaître
    g.fillStyle = p.c;
    g.fillRect(Math.round(p.x), Math.round(p.y), p.t, p.t);
  }
  if (grains.length) requestAnimationFrame(peindre);
  else { tourne = false; toile.remove(); }
}

// ------------------------------------------------------------------ Grands moments
/** Rideau de bandes qui s'ouvre sur un nouvel écran. */
export function rideau() {
  if (!actif()) return;
  const r = el("div", "rideau", ...Array.from({ length: 6 }, (_, i) => { const b = el("i"); b.style.setProperty("--i", i); return b; }));
  calque.append(r);
  setTimeout(() => r.remove(), 900);
}
/** Écran de fin. La promesse est tenue à la fin de l'animation, ou dès que le joueur touche l'écran. */
export function finale(gagne, sous) {
  if (!actif()) return Promise.resolve();
  vider();
  return new Promise((fini) => {
    const ecran = el("div", `finale ${gagne ? "gagnee" : "perdue"}`, el("i", "rayons"), lettrage(gagne ? "Vous gagnez !" : "Partie perdue", gagne ? "gain" : "perte"), el("p", "", sous));
    const fermer = () => { if (!ecran.isConnected) return; clearInterval(feu); ecran.remove(); fini(); };
    const feu = setInterval(() => gagne && eclats([innerWidth * (0.15 + Math.random() * 0.7), innerHeight * (0.2 + Math.random() * 0.4)], OR, 34, 1.4), 260);
    ecran.onclick = fermer;
    calque.append(ecran);
    if (!gagne) secouer(ecran, 10);
    setTimeout(fermer, gagne ? 3000 : 2200);
  });
}
