// Choisir la partie d'une photo ou d'un dessin à montrer sur une carte, avec le doigt ou la souris.
import { el } from "./carte.js";

const LARGEUR = 620;
/** Ouvre un fichier image, en respectant le sens de la photo. */
async function ouvrir(fichier) {
  try { return await createImageBitmap(fichier, { imageOrientation: "from-image" }); } catch { /* certains formats passent seulement par une balise image */ }
  const url = URL.createObjectURL(fichier), i = new Image();
  try { i.src = url; await i.decode(); return i; } finally { URL.revokeObjectURL(url); }
}
const exporter = (c, type, qualite) => new Promise((r) => c.toBlob(r, type, qualite));

/**
 * Affiche l'outil de cadrage dans `zone`.
 * @param {HTMLElement} zone
 * @param {File} fichier
 * @param {number} hauteur  Hauteur voulue pour une largeur de 620 pixels
 * @returns {Promise<Blob|null>}  L'image recadrée et allégée, ou null si l'on renonce
 */
export async function cadrer(zone, fichier, hauteur) {
  const image = await ouvrir(fichier), l = image.naturalWidth || image.width, h = image.naturalHeight || image.height;
  if (!l || !h) throw new Error("image vide");
  const toile = el("canvas", "cadrage"), g = toile.getContext("2d"), mini = Math.max(LARGEUR / l, hauteur / h);
  toile.width = LARGEUR;
  toile.height = hauteur;
  toile.tabIndex = 0;
  toile.setAttribute("role", "img");
  toile.setAttribute("aria-label", "Aperçu de l'image. Les flèches du clavier la déplacent.");
  let zoom = 1, x = 0.5, y = 0.5; // point de l'image placé au centre, de 0 à 1
  const dessiner = () => {
    const k = mini * zoom, w = LARGEUR / 2 / (l * k), v = hauteur / 2 / (h * k);
    x = Math.min(1 - w, Math.max(w, x));
    y = Math.min(1 - v, Math.max(v, y));
    g.fillStyle = "#0b0f1a";
    g.fillRect(0, 0, LARGEUR, hauteur);
    g.imageSmoothingQuality = "high";
    g.drawImage(image, LARGEUR / 2 - x * l * k, hauteur / 2 - y * h * k, l * k, h * k);
  };
  const deplacer = (dx, dy) => { x -= dx / (l * mini * zoom); y -= dy / (h * mini * zoom); dessiner(); };
  const reglage = el("input");
  Object.assign(reglage, { type: "range", min: 1, max: 4, step: 0.01, value: 1 });
  reglage.oninput = () => { zoom = Number(reglage.value); dessiner(); };
  let prise = null;
  toile.onpointerdown = (e) => { toile.setPointerCapture(e.pointerId); prise = [e.clientX, e.clientY]; };
  toile.onpointermove = (e) => { if (!prise) return; const r = LARGEUR / toile.clientWidth; deplacer((e.clientX - prise[0]) * r, (e.clientY - prise[1]) * r); prise = [e.clientX, e.clientY]; };
  toile.onpointerup = toile.onpointercancel = () => { prise = null; };
  toile.onkeydown = (e) => { const d = { ArrowLeft: [20, 0], ArrowRight: [-20, 0], ArrowUp: [0, 20], ArrowDown: [0, -20] }[e.key]; if (d) { e.preventDefault(); deplacer(...d); } };
  dessiner();
  return new Promise((fini) => {
    const b = (texte, classe, action) => { const n = el("button", classe, texte); n.type = "button"; n.onclick = action; return n; };
    zone.replaceChildren(el("div", "zone-cadrage", toile, el("p", "", "Faites glisser l'image pour la placer."), el("label", "", "Zoom", reglage), el("div", "fiche-actions",
      b("Utiliser cette image", "bouton principal", async () => {
        // WebP quand le navigateur sait l'écrire, JPEG sinon.
        const webp = await exporter(toile, "image/webp", 0.86);
        fini(webp?.type === "image/webp" ? webp : await exporter(toile, "image/jpeg", 0.88));
      }), b("Annuler", "bouton", () => fini(null)))));
  });
}
