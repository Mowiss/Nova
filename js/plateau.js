// Le plateau, en haut de l'écran : une piste de Bastos en surface et sous terre, un pion par joueur, une étoile par mission.
import { el } from "./carte.js";
import { actif } from "./animations.js";

export const COULEURS_PIONS = ["#30e0f0", "#ff5a5a", "#ffd23f", "#b98cff", "#5dffa0", "#ff9a3d"];
/** Visage de chaque personnage dans son illustration : centre et largeur, en parts de la largeur de l'image. */
const VISAGES = { "hero-la-droide": [0.508, 0.19, 0.27], "hero-la-trifide": [0.49, 0.215, 0.27], "hero-le-troll": [0.458, 0.25, 0.3], "hero-le-demon": [0.467, 0.215, 0.26], "hero-l-elfe": [0.59, 0.165, 0.22], "hero-l-humain": [0.655, 0.215, 0.27], "hero-le-foghorien": [0.49, 0.105, 0.19], "hero-la-vantryxienne": [0.44, 0.145, 0.21] };
// Repères dans l'image, en parts de sa hauteur (y) ou de sa largeur (x).
const SOL = { surface: 0.425, interieur: 0.73 }, PUITS = [0.407, 0.623], BORD = 0.037;

/** Pastille ronde avec le visage du personnage. */
export function pastille(id, image, couleur) {
  const p = el("span", "pastille");
  p.style.setProperty("--joueur", couleur);
  if (!image) { p.append("?"); return p; }
  const [x, y, l] = VISAGES[id] ?? [0.5, 0.25, 0.5], i = el("img");
  Object.assign(i, { src: image, alt: "", draggable: false });
  Object.assign(i.style, { width: `${100 / l}%`, left: `${50 - (100 * x) / l}%`, top: `${50 - (100 * y) / l}%` });
  p.append(i);
  return p;
}
export const etoiles = (n) => { const s = el("span", "etoiles", "★".repeat(n)); s.setAttribute("aria-hidden", "true"); return s; };

let plateau = null, pions = [], places = [], enCours = null;

/**
 * @param {HTMLElement} zone
 * @param {object} o
 * @param {object} o.partie
 * @param {number} o.moi
 * @param {number} o.bandes  Bastos à réunir pour gagner
 * @param {(J: object) => { id: string|null, image: string|null }} o.visage
 * @param {(j: number) => object} o.compteurs  Compteurs invisibles posés sur le pion : les gains jaillissent de là
 * @param {(j: number) => boolean} o.absent
 * @param {(j: number) => void} o.voir
 * @param {() => void} o.voirTous
 */
export function dessinerPlateau(zone, { partie, moi, bandes, visage, compteurs, absent, voir, voirTous }) {
  const E = partie.etat, n = E.joueurs.length;
  if (enCours !== partie || !plateau?.isConnected || pions.length !== n) {
    const memes = enCours && pions.length === n && plateau?.isConnected;
    enCours = partie;
    if (!memes) places = [];
    plateau = el("div", "plateau", el("div", "bandes", ...Array.from({ length: bandes + 1 }, (_, i) => el("span", i ? (i === bandes ? "but-bastos" : "") : "zero", el("b", "", String(i))))));
    plateau.style.setProperty("--bandes", bandes + 1);
    pions = E.joueurs.map((J, j) => { const b = el("button", "pion"); b.type = "button"; b.onclick = (e) => { e.stopPropagation(); voir(j); }; return b; });
    plateau.append(...pions);
    plateau.onclick = voirTous;
    zone.replaceChildren(plateau);
  }
  const reperes = [], cases = new Map(), rangs = [];
  for (const J of E.joueurs) {
    const cle = `${Math.min(bandes, J.bastos)}:${J.lieu}`;
    cases.set(cle, [...(cases.get(cle) ?? []), J.id]);
  }
  for (const l of cases.values()) l.sort((a, b) => (b === moi) - (a === moi)).forEach((j, i) => { rangs[j] = [i, l.length]; });
  E.joueurs.forEach((J, j) => {
    const b = pions[j], c = compteurs(j), { id, image } = visage(J), [i, total] = rangs[j], col = Math.min(bandes, J.bastos);
    reperes[j] = c;
    b.dataset.j = j;
    b.className = `pion${j === moi ? " mien" : ""}${E.actif === j && E.tour ? " actif" : ""}${J.mort ? " mort" : ""}${absent(j) ? " hors-ligne" : ""}`;
    b.style.zIndex = E.actif === j ? 30 : 20 - i;
    b.replaceChildren(pastille(id, image, COULEURS_PIONS[j % COULEURS_PIONS.length]), el("span", "nom-pion", J.nom), J.missions.length ? etoiles(J.missions.length) : "", el("span", "repere", ...Object.values(c).filter(Boolean)));
    b.setAttribute("aria-label", `${J.nom} : ${J.bastos} Bastos, ${J.missions.length} mission${J.missions.length > 1 ? "s" : ""}, ${partie.nomLieu(J.lieu)}. Voir le détail`);
    // Plusieurs pions sur la même bande : empilés vers le haut, pour rester sur leur nombre de Bastos.
    const dessous = J.lieu === "interieur", pas = total > 1 ? Math.min(0.11, (dessous ? 0.17 : 0.3) / (total - 1)) : 0;
    const x = Math.min(1 - BORD, Math.max(BORD, (col + 0.5) / (bandes + 1)));
    b.classList.toggle("a-gauche", x < 0.12);
    b.classList.toggle("a-droite", x > 0.88);
    aller(j, { x, y: (dessous ? SOL.interieur + (total > 1 ? 0.06 : 0) : SOL.surface) - i * pas, lieu: J.lieu });
  });
  return reperes;
}

/** Déplace un pion le long de la piste ; pour changer de niveau, il emprunte un des deux puits. */
function aller(j, vers) {
  const b = pions[j], de = places[j], css = ({ x, y }) => ({ left: `${x * 100}%`, top: `${y * 100}%` });
  places[j] = vers;
  if (de && de.x === vers.x && de.y === vers.y && b.style.left) return;
  Object.assign(b.style, css(vers));
  if (!de || !actif()) return;
  const etapes = [de];
  if (de.lieu !== vers.lieu) { const p = PUITS.reduce((a, q) => (Math.abs(q - de.x) + Math.abs(q - vers.x) < Math.abs(a - de.x) + Math.abs(a - vers.x) ? q : a)); etapes.push({ x: p, y: SOL[de.lieu] }, { x: p, y: SOL[vers.lieu] }); }
  etapes.push(vers);
  const d = etapes.map((e, i) => (i ? Math.hypot(e.x - etapes[i - 1].x, (e.y - etapes[i - 1].y) * 0.43) : 0)), total = d.reduce((a, x) => a + x, 0) || 1;
  let fait = 0;
  b.getAnimations().forEach((a) => a.cancel());
  b.animate(etapes.map((e, i) => ({ ...css(e), offset: Math.min(1, (fait += d[i]) / total) })), { duration: Math.min(1800, 350 + total * 2200), easing: "ease-in-out" });
}
