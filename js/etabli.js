// L'établi : la table sous les mains. L'équipement s'y pose autour de la silhouette, relié à elle par un trait de craie.
import { el } from "./carte.js";
import { actif } from "./animations.js";

// Repères en parts de la largeur (x) et de la hauteur (y) de l'image.
const PLACES = { K: [0.361, 0.287], A: [0.223, 0.287], B: [0.081, 0.287], C: [0.223, 0.483], D: [0.081, 0.483], E: [0.223, 0.676], F: [0.081, 0.676], G: [0.778, 0.483], H: [0.92, 0.483], I: [0.778, 0.676], J: [0.92, 0.676] };
const CORPS = { tete: [0.479, 0.427], torse: [0.481, 0.583], gauche: [0.338, 0.58], droite: [0.67, 0.58], pieds: [0.452, 0.782], dos: [0.443, 0.508], puce: [0.558, 0.527], cote: [0.536, 0.682] };
const PREFERE = { tete: "KAB", torse: "ACB", pieds: "EFI", gauche: "CDA", droite: "GHI", sac: "BDF", mod: "HJI", autre: "JIF" };
const ORDRE = "GCEAIKHDJBF";
const SVG = "http://www.w3.org/2000/svg";

/** Trait dessiné à la main : deux passages un peu décalés, toujours les mêmes pour une carte donnée. */
function craie([x1, y1], [x2, y2], graine, neuf) {
  let n = (graine * 9301 + 49297) % 233280;
  const h = () => (n = (n * 9301 + 49297) % 233280) / 233280 - 0.5, g = document.createElementNS(SVG, "g");
  const X = (x) => x * 1000, Y = (y) => y * 767;
  for (let k = 0; k < 2; k++) {
    const p = document.createElementNS(SVG, "path"), m = [(X(x1) + X(x2)) / 2 + h() * 34, (Y(y1) + Y(y2)) / 2 + h() * 34];
    p.setAttribute("d", `M${X(x1) + h() * 5} ${Y(y1) + h() * 5} Q${m[0]} ${m[1]} ${X(x2) + h() * 7} ${Y(y2) + h() * 7}`);
    p.setAttribute("pathLength", 1);
    g.append(p);
  }
  const bout = document.createElementNS(SVG, "circle");
  for (const [c, v] of Object.entries({ cx: X(x2), cy: Y(y2), r: 9 })) bout.setAttribute(c, v);
  g.append(bout);
  if (neuf) g.setAttribute("class", "trace");
  return g;
}

let avant = new Set();
/**
 * @param {object} o
 * @param {{ uid: number, quoi: string, mains?: number, carte: HTMLElement }[]} o.objets  Équipement, avec sa place sur le corps
 * @param {HTMLElement} o.power  Bouton affiché dans l'écran
 * @param {() => void} o.voir  Toucher la silhouette montre son personnage
 */
export function etabli({ objets, power, voir }) {
  const libres = new Set(ORDRE), traits = document.createElementNS(SVG, "svg"), planche = el("div", "planche", traits);
  traits.setAttribute("viewBox", "0 0 1000 767");
  traits.setAttribute("aria-hidden", "true");
  traits.innerHTML = '<filter id="craie" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="2" result="b"/><feDisplacementMap in="SourceGraphic" in2="b" scale="5" result="d"/><feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="1" result="g"/><feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -5 3.5" result="m"/><feComposite in="d" in2="m" operator="in"/></filter>';
  const dessin = document.createElementNS(SVG, "g");
  dessin.setAttribute("filter", "url(#craie)");
  traits.append(dessin);
  const corps = el("button", "silhouette");
  corps.type = "button";
  corps.setAttribute("aria-label", "Voir mon personnage");
  corps.onclick = voir;
  planche.append(corps, power);
  let armes = 0, trop = 0;
  for (const { uid, quoi, mains = 0, carte } of objets) {
    const sorte = quoi === "arme" ? (armes++ % 2 ? "gauche" : "droite") : quoi;
    let lettre = [...(PREFERE[sorte] ?? PREFERE.autre), ...ORDRE].find((l) => libres.has(l)), decale = 0;
    if (lettre) libres.delete(lettre); else { lettre = ORDRE[trop % ORDRE.length]; decale = 0.028 * (1 + Math.floor(trop++ / ORDRE.length)); } // table pleine : on empile
    const [x, y] = PLACES[lettre], ici = [x + decale, y - decale], neuf = actif() && !avant.has(uid);
    const vers = mains > 1 ? [CORPS.droite, CORPS.gauche] : [CORPS[{ sac: "dos", mod: "puce", autre: "cote" }[sorte] ?? sorte] ?? CORPS.cote];
    for (const v of vers) dessin.append(craie(ici, v, uid + 1, neuf));
    Object.assign(carte.style, { left: `${ici[0] * 100}%`, top: `${ici[1] * 100}%`, rotate: `${((uid * 37) % 9) - 4}deg` });
    carte.classList.add("posee");
    if (neuf) carte.classList.add("se-pose");
    planche.append(carte);
  }
  avant = new Set(objets.map((o) => o.uid));
  return el("div", "etabli", planche);
}
