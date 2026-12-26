// Installation de NOVA comme une application, sur téléphone et ordinateur.
import { el } from "./carte.js";

let demande = null;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); demande = e; });
addEventListener("appinstalled", () => { demande = null; });

export const installee = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
/** Le fichier à double-cliquer et le jeu affiché dans un autre site ne s'installent pas. */
export const installable = () => location.protocol.startsWith("http") && self === top && Boolean(document.querySelector('link[rel="manifest"]')) && !installee();

/** Garde le jeu sur l'appareil, pour y jouer sans connexion. */
export async function preparerHorsLigne(cartes) {
  if (!("serviceWorker" in navigator) || !location.protocol.startsWith("http") || self !== top || !document.querySelector('link[rel="manifest"]')) return;
  try {
    await navigator.serviceWorker.register("sw.js");
    const { active } = await navigator.serviceWorker.ready;
    const deja = performance.getEntriesByType("resource").map((r) => r.name).filter((n) => n.startsWith(location.origin) && !n.endsWith("/sw.js"));
    const images = cartes.flatMap((c) => [c.image, c.imageInterieur]).filter(Boolean).map((i) => `images/cartes/${i}`);
    const mains = ["main-humaine", "main-humaine-pouce", "main-robot", "main-robot-pouce", "logo-nova-dos", "plateau", "table-nova", "table-nova-bois"].map((i) => `images/${i}.webp`);
    active.postMessage({ garder: [...new Set(["./", "docs/livret-regles.md", "manifest.webmanifest", "images/fond-atelier.webp", "polices/rajdhani-latin-600-normal.woff2", "polices/rajdhani-latin-700-normal.woff2", ...deja, ...mains, ...images].map((f) => new URL(f, location.href.split(/[?#]/)[0]).href))] });
  } catch { /* le jeu marche aussi sans copie */ }
}

/** Marche à suivre quand le navigateur ne propose pas l'installation lui-même. */
function etapes() {
  const u = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)) return ["Ouvrez cette page dans Safari.", "Touchez le bouton Partager (le carré avec une flèche).", "Choisissez « Sur l'écran d'accueil », puis « Ajouter »."];
  if (/Android/.test(u)) return ["Si la page s'est ouverte depuis une autre application, touchez ⋮ en haut à droite, puis « Ouvrir dans Chrome ».", "Dans Chrome, touchez ⋮, puis « Ajouter à l'écran d'accueil » ou « Installer l'application ».", "Validez avec « Installer »."];
  return ["Ouvrez cette page dans Chrome ou Edge.", "Cliquez sur l'icône d'installation, à droite dans la barre d'adresse.", "Validez avec « Installer »."];
}

/** @param {(...contenu: Node[]) => void} montrer  Affiche une fiche  @param {() => Node} fermer  Fabrique le bouton pour la fermer */
export async function installer(montrer, fermer) {
  if (demande) {
    const d = demande;
    demande = null; // une demande ne sert qu'une fois
    d.prompt();
    const { outcome } = await d.userChoice;
    if (outcome === "accepted") montrer(el("h2", "", "C'est installé"), el("p", "", "NOVA arrive parmi vos applications. Cela peut prendre quelques secondes."), fermer());
    return;
  }
  montrer(el("h2", "", "Installer l'appli"), el("ol", "etapes", ...etapes().map((t) => el("li", "", t))), fermer());
}
