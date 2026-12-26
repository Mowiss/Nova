// Regarder une carte de près : elle quitte sa place en tournant sur elle-même, le fond devient flou, puis elle y retourne.
import { dessinerCarte, el } from "./carte.js";
import { actif } from "./animations.js";
import { dosDeCarte } from "./pioches.js";

const ALLER = 620, RETOUR = 420;
const dialogue = document.body.appendChild(Object.assign(document.createElement("dialog"), { id: "focus", className: "focus" }));
let en = null; // { uid, zone, source, carte, ferme }

export const ouvert = () => dialogue.open;

/** Place de la carte dans la page : elle a pu être redessinée depuis. */
function origine() {
  if (en.source?.isConnected) return en.source;
  return en.zone?.isConnected ? en.zone.querySelector(`[data-uid="${en.uid}"]`) : null;
}
/** Transformation qui pose la grande carte exactement sur la petite. */
function surPlace(source, carte) {
  const a = source.getBoundingClientRect(), b = carte.getBoundingClientRect();
  if (!a.width || !b.width) return null;
  const angle = parseFloat(getComputedStyle(source).rotate) || 0, largeur = source.offsetWidth * (parseFloat(getComputedStyle(source).scale) || 1);
  return { x: a.left + a.width / 2 - b.left - b.width / 2, y: a.top + a.height / 2 - b.top - b.height / 2, k: largeur / b.width, angle };
}
const pose = (p, tour) => `translate(${p.x}px, ${p.y}px) scale(${p.k}) rotateZ(${p.angle}deg) rotateY(${tour}deg)`;
const cacher = (n, oui) => { if (n) n.style.visibility = oui ? "hidden" : ""; };

/**
 * @param {object} o
 * @param {number} o.uid
 * @param {object} o.carte  Fiche de la carte
 * @param {boolean} [o.interieur]
 * @param {string} o.texte
 * @param {string[]} o.infos  Ce que la carte imprimée ne dit pas
 * @param {HTMLElement[]} o.actions
 * @param {HTMLElement} [o.source]  Petite carte touchée
 */
export function regarder({ uid, carte, interieur, texte, infos, actions, source }) {
  fermer(true);
  const face = el("div", "focus-face", dessinerCarte(carte, { interieur })), objet = el("div", "focus-carte", face, dosDeCarte(carte.pile, "focus-dos")), fond = el("div", "focus-fond");
  objet.setAttribute("role", "img");
  objet.setAttribute("aria-label", `${carte.nom}. ${texte}`);
  const suite = el("div", "focus-suite", infos.length ? el("ul", "focus-infos", ...infos.map((t) => el("li", "", t))) : null, actions.length ? el("div", "focus-actions", ...actions) : null);
  dialogue.className = `focus${actions.length || infos.length ? "" : " seule"}`;
  dialogue.replaceChildren(fond, el("div", "focus-scene", objet), suite);
  dialogue.showModal();
  en = { uid, source, zone: source?.closest("#moi, #scene, #tapis, #fiche"), carte: objet, ferme: false };
  if (!actif()) return;
  const d = source && surPlace(source, objet);
  cacher(source, true);
  fond.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "ease-out" });
  suite.animate([{ opacity: 0, transform: "translateY(24px)" }, { opacity: 1, transform: "none" }], { duration: 240, delay: ALLER - 260, fill: "backwards", easing: "ease-out" });
  objet.animate(d ? [{ transform: pose(d, -360) }, { transform: pose({ x: 0, y: 0, k: 1, angle: 0 }, 0) }] : [{ transform: "scale(.4) rotateY(-360deg)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: ALLER, easing: "cubic-bezier(.25, .85, .3, 1)" });
}

/** @param {boolean} [vite]  Sans retour animé : la carte vient d'être jouée, ou une autre la remplace */
export function fermer(vite = false) {
  if (!dialogue.open || (en.ferme && !vite)) return;
  const place = origine(), finir = () => { if (!dialogue.open) return; cacher(en?.source, false); cacher(origine(), false); dialogue.close(); dialogue.replaceChildren(); en = null; };
  if (vite || !actif()) return finir();
  en.ferme = true;
  const ceci = en, options = { duration: RETOUR, easing: "cubic-bezier(.5, 0, .4, 1)", fill: "forwards" };
  if (place) cacher(place, true);
  const d = place && surPlace(place, en.carte);
  dialogue.querySelector(".focus-fond").animate([{ opacity: 1 }, { opacity: 0 }], options);
  dialogue.querySelector(".focus-suite").animate([{ opacity: 1 }, { opacity: 0 }], { ...options, duration: 140 });
  en.carte.animate(d ? [{ transform: pose({ x: 0, y: 0, k: 1, angle: 0 }, 0) }, { transform: pose(d, 360) }] : [{ transform: "none", opacity: 1 }, { transform: "scale(.5)", opacity: 0 }], options);
  setTimeout(() => { if (en === ceci) finir(); }, RETOUR);
}

// Toucher à côté de la carte la renvoie à sa place.
dialogue.addEventListener("click", (e) => { if (!e.target.closest(".focus-carte, button")) fermer(); });
dialogue.addEventListener("cancel", (e) => { e.preventDefault(); fermer(); });
