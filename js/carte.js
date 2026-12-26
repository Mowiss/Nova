// Dessine une carte à partir de ses données. Module partagé par la galerie, le jeu et le mode créateur.
import { ICONES } from "./icones.js";

export const TYPES = {
  heros: "Personnage", quete: "Quête", rencontre: "Rencontre", environnement: "Environnement", creature: "Créature",
  armure: "Équipement", sac: "Sac", arme: "Arme", objet: "Objet", mod: "MOD", consommable: "Consommable", bastos: "Bastos", fourberie: "Fourberie",
};
export const PILES = { personnage: "Personnages", aventure: "Aventure", exploration: "Exploration", loot: "Loot", depart: "Départ" };
/** Les cartes du paquet de départ sont des copies de cartes Loot. */
const estLoot = (c) => c.pile === "loot" || c.pile === "depart";

/** Adresse d'une illustration : un fichier du jeu, ou une image ajoutée dans l'atelier. */
export const adresseImage = (fichier, racine = "") => (/^(\/_blob\/|data:image\/)/.test(fichier) ? fichier : `${racine}images/cartes/${fichier}`);

export function icone(nom) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "icone");
  svg.setAttribute("aria-hidden", "true");
  for (const [cle, valeur] of Object.entries({ fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" })) svg.setAttribute(cle, valeur);
  svg.innerHTML = ICONES[nom];
  return svg;
}

export function el(balise, classe, ...enfants) {
  const noeud = document.createElement(balise);
  if (classe) noeud.className = classe;
  // Espaces insécables : un guillemet ou un point d'interrogation ne se retrouve jamais seul en début de ligne.
  noeud.append(...enfants.filter((e) => e !== null && e !== undefined).map((e) => (typeof e === "string" ? e.replace(/« /g, "«\u00a0").replace(/ (?=[»?!:;])/g, "\u00a0") : e)));
  return noeud;
}

/** Icônes affichées à côté du titre (emplacement occupé, nombre de mains, nature de l'objet). */
export function iconesDeTitre(carte) {
  if (!estLoot(carte)) return [];
  if (carte.emplacement === "main") return Array(carte.mains || 1).fill("main");
  return [carte.emplacement || carte.type];
}

/** Plus grande taille de texte (en % de la largeur) qui tient dans le cadre. */
function tailleTexte(texte, hauteur) {
  for (let taille = 4.6; taille > 2.4; taille -= 0.1) {
    const parLigne = 78 / (taille * 0.5);
    const lignes = texte.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / parLigne)), 0);
    if (lignes * taille * 1.16 <= hauteur) return taille.toFixed(1);
  }
  return 2.4;
}

function valeur(cote, titre, contenu, nomIcone) {
  const texte = contenu === null || contenu === undefined ? "-" : String(contenu);
  const fort = el("strong", texte.length > 7 ? "long" : "", texte);
  if (nomIcone && texte !== "-") fort.append(" ", icone(nomIcone));
  return el("div", `carte-valeur ${cote}`, el("span", "", titre), fort);
}

/**
 * @param {object} carte  Une entrée de donnees/cartes.json
 * @param {object} [options]
 * @param {boolean} [options.interieur]  Affiche la face « Intérieur » d'un personnage
 * @param {string} [options.racine]  Chemin vers la racine du site
 */
export function dessinerCarte(carte, { interieur = false, racine = "" } = {}) {
  const icones = iconesDeTitre(carte);
  const titre = el("div", "carte-titre", el("span", "", carte.nom), icones.length ? el("span", "", ...icones.map(icone)) : null);
  titre.style.fontSize = `${Math.min(7.4, 128 / (carte.nom.length + icones.length * 2)).toFixed(2)}cqw`;

  const fichier = (interieur && carte.imageInterieur) || carte.image;
  let image;
  if (fichier) {
    const img = el("img");
    img.src = adresseImage(fichier, racine);
    img.alt = "";
    img.loading = "lazy";
    image = el("div", "carte-image", img);
  } else {
    image = el("div", "carte-image vide", icone(icones[0] || "objet"), "Visuel à créer");
  }

  const paragraphe = el("p", "", carte.texte.replaceAll("✋✋", "✋\u2060✋"));
  paragraphe.lang = "fr";
  const sansValeurs = carte.type === "fourberie" || carte.type === "heros" || carte.type === "environnement";
  paragraphe.style.fontSize = `${tailleTexte(carte.texte, sansValeurs && carte.type !== "heros" ? 51 : 33)}cqw`;

  let valeurs = null;
  if (!sansValeurs) {
    valeurs = carte.type === "bastos" ? el("div", "carte-valeurs seule", valeur("droite", "Bastos à encaisser", `+${carte.effets[0].valeur}`, "bastos"))
      : estLoot(carte)
      ? el("div", "carte-valeurs", valeur("gauche", "Bonus POWER", carte.bonus), valeur("droite", "Prix en Bastos", carte.prix, "bastos"))
      : el("div", "carte-valeurs", valeur("gauche", carte.type === "rencontre" && carte.power < 0 ? "Effet POWER" : "POWER nécessaire", carte.power),
          valeur("droite", "Récompenses", carte.recompense?.valeur, carte.recompense?.unite));
  }
  const cadre = el("div", `carte-cadre pile-${carte.pile} type-${carte.type}`, titre, image, el("div", "carte-texte", paragraphe), valeurs);
  return el("article", "carte", cadre);
}
