// Choix du personnage : tous les personnages libres sont tenus en éventail entre les deux mains.
// Toucher une carte, ou glisser le doigt dessus, la sort de la main et la montre en grand.
import { dessinerCarte, el } from "./carte.js";

const HAUTEUR = 1360 / 840; // hauteur d'une carte pour une largeur de 1
const RAYON = 2.9; // courbure de l'éventail, en largeurs de carte
let garde = null; // personnage sorti de la main, conservé si l'écran est redessiné

/**
 * @param {object[]} options  Personnages encore libres
 * @param {object} o
 * @param {(uid: number) => object} o.def
 * @param {(id: string) => void} o.choisir
 * @param {(uid: number) => void} o.lire  Ouvre la carte en grand
 */
export function choixHeros(options, { def, choisir, lire }) {
  const n = options.length, seul = n === 1, milieu = (n - 1) / 2, pas = seul ? 0 : Math.min(9, 56 / (n - 1)) * Math.PI / 180;
  let place = seul ? 0 : options.findIndex((o) => o.uid === garde);
  const main = (nom, devant) => { const i = el("img", `${nom} ${devant ? "devant" : "derriere"}`); Object.assign(i, { src: `images/${nom}${devant ? "-pouce" : ""}.webp`, alt: "", draggable: false }); return i; };
  const noms = ["main-humaine", "main-robot"], mains = [...noms.map((x) => main(x, false)), ...noms.map((x) => main(x, true))];
  const pouvoir = el("p", "heros-pouvoir"), valider = el("button", "bouton principal");
  valider.type = "button";
  valider.onclick = () => { garde = null; choisir(options[place].id); };
  const cartes = options.map((o, i) => {
    const b = el("button", "heros-carte", dessinerCarte(def(o.uid)));
    b.type = "button";
    b.setAttribute("aria-label", def(o.uid).nom);
    b.onclick = (e) => { if (!e.detail) i === place ? lire(o.uid, b) : montrer(i); }; // clavier ; le doigt et la souris passent par la zone
    return b;
  });
  const vide = seul ? null : el("div", "heros-vide", el("span", "", "Touchez une carte pour la sortir de votre main"));
  const zone = el("div", `heros-tenu${seul ? " seul" : ""}`, vide, ...mains.slice(0, 2), ...cartes, ...mains.slice(2));
  let g = null; // mesures en pixels

  function placer() {
    const L = zone.clientWidth, H = zone.clientHeight;
    if (!L || !H) return;
    if (seul) {
      const c = Math.min(L * 0.69, H * 0.96 / HAUTEUR, 400);
      g = { c, f: c };
      Object.assign(cartes[0].style, { width: `${c}px`, transform: `translate(${(L - c) / 2}px, ${(H - c * HAUTEUR) / 2}px)` });
      return tenir(c * 1.25, L / 2 - c * 0.19, L / 2 + c * 0.19, H / 2 - c * 0.1, 10);
    }
    const f = Math.min(L * 0.26, H * 0.24, 170), cx = L / 2, cy = H - f, libre = cy - f * HAUTEUR / 2 - 10, c = Math.min(L * 0.74, libre / HAUTEUR, 380), sy = 2 + libre / 2;
    g = { f, c, cx, cy, sy };
    cartes.forEach((b, i) => {
      const a = (i - milieu) * pas, sortie = i === place, x = sortie ? cx : cx + RAYON * f * Math.sin(a), y = sortie ? sy : cy + RAYON * f * (1 - Math.cos(a));
      b.style.width = `${c}px`;
      b.style.zIndex = sortie ? 60 : i + 1;
      b.style.transform = `translate(${x - c / 2}px, ${y - c * HAUTEUR / 2}px) rotate(${sortie ? 0 : a}rad) scale(${sortie ? 1 : f / c})`;
    });
    Object.assign(vide.style, { width: `${c}px`, height: `${c * HAUTEUR}px`, left: `${cx - c / 2}px`, top: `${sy - c * HAUTEUR / 2}px` });
    const bout = milieu * pas, X = RAYON * f * Math.sin(bout), Y = cy + RAYON * f * (1 - Math.cos(bout));
    tenir(f * 1.95, cx - X + f * 0.12, cx + X - f * 0.12, Y - f * 0.12, 24);
  }
  /** Pose les deux mains : bord droit de la main humaine, bord gauche de la main robot. */
  function tenir(l, droite, gauche, haut, angle) {
    mains.forEach((m, i) => Object.assign(m.style, { width: `${l}px`, top: `${haut}px`, left: `${i % 2 ? gauche : droite - l}px`, rotate: `${i % 2 ? angle : -angle}deg` }));
  }
  function montrer(i) {
    place = i;
    garde = options[i]?.uid ?? null;
    cartes.forEach((b, k) => b.classList.toggle("hors-main", k === i));
    valider.disabled = i < 0;
    if (i < 0) { pouvoir.textContent = "Chaque personnage a son pouvoir."; valider.textContent = "Choisissez un personnage"; }
    else {
      const { nom, texte } = def(options[i].uid), [titre, ...suite] = texte.split("\n").at(-1).split(" : ");
      pouvoir.replaceChildren(el("strong", "", `${titre} : `), suite.join(" : "));
      valider.textContent = `Choisir ${nom.replace(/^L[ea] /, (m) => m.toLowerCase()).replace(/^L'/, "l'")}`;
    }
    placer();
  }
  /** Carte de l'éventail sous le doigt : celle du dessus d'abord, même si elle est déjà sortie. */
  function sous(x, y) {
    for (let i = n - 1; i >= 0; i--) {
      const a = (i - milieu) * pas, dx = x - g.cx - RAYON * g.f * Math.sin(a), dy = y - g.cy - RAYON * g.f * (1 - Math.cos(a));
      if (dx * Math.cos(a) + dy * Math.sin(a) >= -g.f / 2) return i;
    }
    return 0;
  }
  let geste = null;
  const point = (e) => { const r = zone.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  zone.onpointerdown = (e) => {
    if (e.button || !g) return;
    const [x, y] = point(e), haut = seul || (e.target.closest(".hors-main") && y < g.cy - g.f * HAUTEUR / 2);
    geste = { haut: haut || y < g.cy - g.f * HAUTEUR / 2 - 12, x, carte: Boolean(e.target.closest(".heros-carte")) };
    if (!geste.haut) montrer(sous(x, y));
  };
  zone.onpointermove = (e) => { if (geste && !geste.haut && e.buttons) { const i = sous(...point(e)); if (i !== place) montrer(i); } };
  zone.onpointerup = (e) => {
    const s = geste;
    geste = null;
    if (!s?.haut) return;
    const d = point(e)[0] - s.x;
    if (Math.abs(d) < 12) { if (s.carte && place >= 0) lire(options[place].uid, cartes[place]); } // la carte sortie se lit en grand
    else if (!seul && Math.abs(d) > 35) montrer(Math.min(n - 1, Math.max(0, d < 0 ? place + 1 : (place < 0 ? n : place) - 1)));
  };
  zone.onpointercancel = () => { geste = null; };
  montrer(place);
  let pret = false;
  new ResizeObserver(() => { zone.classList.toggle("fige", !pret); placer(); if (!pret && g) { pret = true; requestAnimationFrame(() => requestAnimationFrame(() => zone.classList.remove("fige"))); } }).observe(zone);
  return el("div", "heros", zone, el("div", "heros-choix", pouvoir, valider));
}
